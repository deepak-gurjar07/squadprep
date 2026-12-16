import { db, getSyncConfig, saveSyncConfig, type GitHubSyncConfig, type QuestionPool, type StoredPack, type StoredPaper, type StoredQuestion } from './db';
import {
  ManifestSchema,
  PackFileSchema,
  type CanonicalManifest,
  type CanonicalManifestPaper,
  type CanonicalManifestSubject,
} from './schema';
import {
  collectQuestionImageUrls,
  getStorageHealth,
  precacheQuestionImages,
  requestPersistentStorage,
} from './storageHealth';
import type { ExamType, Question } from '@/types/exam';

async function precacheImagesNonBlocking(
  rows: StoredQuestion[],
  maxWaitMs = 1500,
): Promise<{ cached: number; total: number }> {
  const total = collectQuestionImageUrls(rows).length;
  if (total === 0) return { cached: 0, total: 0 };

  const task = precacheQuestionImages(rows).catch(() => ({ cached: 0, total }));
  const timer = new Promise<null>((resolve) => {
    window.setTimeout(() => resolve(null), maxWaitMs);
  });

  const finished = await Promise.race([task, timer]);
  return finished ?? { cached: 0, total };
}

export const BUNDLED_MANIFEST_URL = '/pyq-static/2026-08-17/manifest.json';

export const DEFAULT_GITHUB_SYNC_TARGET = {
  owner: 'deepak-gurjar07',
  repo: 'squadprep',
  branch: 'main',
  manifestPath: 'public/pyq-static/2026-08-17/manifest.json',
} as const;

let cachedManifest: CanonicalManifest | null = null;
let manifestPromise: Promise<CanonicalManifest> | null = null;

function isSafeRelativePath(path: string): boolean {
  return Boolean(path) && !path.includes('..') && !/^https?:\/\//i.test(path);
}

function buildRemoteUrls(config: GitHubSyncConfig, relativePath: string): string[] {
  const cleanRel = relativePath.replace(/^\/+/, '');
  if (config.mode === 'github') {
    const owner = encodeURIComponent((config.owner || DEFAULT_GITHUB_SYNC_TARGET.owner).trim());
    const repo = encodeURIComponent((config.repo || DEFAULT_GITHUB_SYNC_TARGET.repo).trim());
    const branch = encodeURIComponent((config.branch || DEFAULT_GITHUB_SYNC_TARGET.branch).trim());
    if (owner && repo) {
      // Support manifest paths under public/ or repo root
      const repoPath = cleanRel.startsWith('pyq-static/') ? `public/${cleanRel}` : cleanRel;
      return [
        `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${repoPath}`,
        `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${repoPath}`,
      ];
    }
  }
  return [relativePath.startsWith('/') ? relativePath : `/${cleanRel}`];
}

async function sha256ArrayBufferHex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function fetchJsonWithFallback(
  urls: string[],
  options?: { cacheMode?: RequestCache; expectedSha256?: string },
): Promise<unknown> {
  const cacheMode = options?.cacheMode ?? 'default';
  const expectedSha256 = options?.expectedSha256?.trim().toLowerCase();
  let lastError: unknown = null;
  for (const url of urls) {
    try {
      const isSameOrigin =
        url.startsWith('/') ||
        (typeof window !== 'undefined' && url.startsWith(window.location.origin));
      const res = await fetch(url, {
        credentials: isSameOrigin ? 'same-origin' : 'omit',
        cache: cacheMode,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status} fetching ${url}`);
        continue;
      }
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        lastError = new Error(`Expected JSON from ${url} but received HTML`);
        continue;
      }
      const buf = await res.arrayBuffer();
      if (expectedSha256 && typeof crypto !== 'undefined' && crypto.subtle) {
        const actualSha256 = await sha256ArrayBufferHex(buf);
        if (actualSha256 !== expectedSha256) {
          lastError = new Error(
            `Checksum mismatch fetching ${url} (expected ${expectedSha256.slice(0, 12)}, got ${actualSha256.slice(0, 12)})`,
          );
          continue;
        }
      }
      const text = new TextDecoder().decode(buf);
      return JSON.parse(text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to fetch question pack JSON.');
}

function getQuestionPackIds(q: Pick<StoredQuestion, 'packId' | 'packIds'> | undefined): string[] {
  if (!q) return [];
  const raw = Array.isArray(q.packIds) ? q.packIds : [];
  if (q.packId && !raw.includes(q.packId)) {
    return [q.packId, ...raw];
  }
  return [...raw];
}

function mergePackIds(existing: StoredQuestion | undefined, packId: string): string[] {
  return Array.from(new Set([...getQuestionPackIds(existing), packId]));
}

async function detachStaleQuestionsFromPack(packId: string, nextIds: Set<string>): Promise<void> {
  const [byArray, byPrimary] = await Promise.all([
    db.questions.where('packIds').equals(packId).toArray(),
    db.questions.where('packId').equals(packId).toArray(),
  ]);
  const staleMap = new Map<string, StoredQuestion>();
  [...byArray, ...byPrimary].forEach((q) => {
    if (!nextIds.has(q.id)) staleMap.set(q.id, q);
  });
  if (staleMap.size === 0) return;

  const idsToDelete: string[] = [];
  const rowsToUpdate: StoredQuestion[] = [];
  staleMap.forEach((q) => {
    const remaining = getQuestionPackIds(q).filter((id) => id !== packId);
    if (remaining.length === 0) {
      idsToDelete.push(q.id);
    } else {
      rowsToUpdate.push({ ...q, packId: remaining[0], packIds: remaining });
    }
  });
  if (idsToDelete.length > 0) await db.questions.bulkDelete(idsToDelete);
  if (rowsToUpdate.length > 0) await db.questions.bulkPut(rowsToUpdate);
}

function derivePaperIdFromQuestion(q: Question, fallbackPaperId?: string | null): string | null {
  if (fallbackPaperId) return fallbackPaperId;
  if ('mockId' in q && (q as { mockId?: string }).mockId) {
    return `MOCK-${q.exam}-${(q as { mockId: string }).mockId}`;
  }
  if (q.pyqYear && q.pyqPaper) {
    return `${q.exam}-${q.pyqYear}-${q.pyqSession ?? 1}-${q.pyqPaper}`;
  }
  return null;
}

export async function fetchManifest(forceRefresh = false): Promise<CanonicalManifest> {
  if (cachedManifest && !forceRefresh) return cachedManifest;
  if (manifestPromise && !forceRefresh) return manifestPromise;

  const work = (async () => {
    const config = await getSyncConfig();
    const resolvedOwner = (config.owner || DEFAULT_GITHUB_SYNC_TARGET.owner).trim();
    const resolvedRepo = (config.repo || DEFAULT_GITHUB_SYNC_TARGET.repo).trim();
    const manifestRel =
      config.mode === 'github' && resolvedOwner && resolvedRepo
        ? config.manifestPath || DEFAULT_GITHUB_SYNC_TARGET.manifestPath
        : BUNDLED_MANIFEST_URL;

    const urls = buildRemoteUrls(config, manifestRel);
    // Always fall back to bundled static manifest when offline or if custom GitHub repo fails
    if (!urls.includes(BUNDLED_MANIFEST_URL)) {
      urls.push(BUNDLED_MANIFEST_URL);
    }

    try {
      const raw = await fetchJsonWithFallback(urls, {
        cacheMode: forceRefresh ? 'no-store' : 'no-cache',
      });
      const parsed = ManifestSchema.parse(raw);
      cachedManifest = parsed;
      await persistManifestIndex(parsed);
      await saveSyncConfig({ lastCheckedAt: new Date().toISOString() });
      return parsed;
    } catch (err) {
      // Offline fallback: reconstruct manifest view from Dexie papers & packs
      const [papers, packs] = await Promise.all([db.papers.toArray(), db.packs.toArray()]);
      if (papers.length > 0 || packs.length > 0) {
        const offlineManifest: CanonicalManifest = {
          schemaVersion: 1,
          snapshotVersion: 'local-cache',
          totalQuestions: papers.reduce((sum, p) => sum + p.count, 0),
          papers: papers.map((p) => ({
            id: p.paperId,
            exam: p.exam,
            pool: p.pool,
            year: p.year,
            session: p.session,
            paper: p.paper,
            mockId: p.mockId,
            title: p.title,
            subjects: p.subjects,
            subjectCounts: p.subjectCounts,
            count: p.count,
            file: p.file,
            sha256: p.sha256,
          })),
          subjects: packs
            .filter((pk) => pk.packId.startsWith('subject:') || !pk.paperIds?.length)
            .map((pk) => ({
              id: pk.packId.replace(/^subject:/, ''),
              exam: pk.exam,
              pool: pk.pool,
              subject: pk.subject,
              count: pk.questionCount,
              years: pk.years,
              topics: pk.topics ?? [],
              file: pk.file,
              sha256: pk.sha256,
            })),
        };
        cachedManifest = offlineManifest;
        return offlineManifest;
      }
      throw err;
    }
  })();

  manifestPromise = work;
  try {
    return await work;
  } finally {
    if (manifestPromise === work) manifestPromise = null;
  }
}

async function persistManifestIndex(manifest: CanonicalManifest): Promise<void> {
  const existingPapers = await db.papers.toArray();
  const syncedAtMap = new Map(existingPapers.map((p) => [p.paperId, p.syncedAt ?? null]));

  const paperRows: StoredPaper[] = manifest.papers.map((p) => ({
    paperId: p.id,
    exam: p.exam,
    pool: p.pool ?? 'pyq',
    year: p.year,
    session: p.session ?? null,
    paper: p.paper,
    mockId: p.mockId,
    title:
      p.title ||
      (p.year
        ? `${p.exam} ${p.year}${p.session ? ` (${p.session === 1 ? 'I' : 'II'})` : ''} — Paper ${p.paper ?? 1}`
        : `${p.exam} ${p.id}`),
    subjects: p.subjects,
    subjectCounts: p.subjectCounts,
    count: p.count,
    file: p.file,
    sha256: p.sha256,
    syncedAt: syncedAtMap.get(p.id) ?? null,
  }));

  if (paperRows.length > 0) {
    await db.papers.bulkPut(paperRows);
  }
}

export async function syncSubjectPack(
  subjectPack: CanonicalManifestSubject,
  options?: { force?: boolean; waitForImages?: boolean },
): Promise<{ synced: boolean; count: number; imagesCached: number; imagesTotal: number }> {
  const packId = `subject:${subjectPack.id}`;
  const existing = await db.packs.get(packId);
  if (!options?.force && existing && existing.sha256 === subjectPack.sha256) {
    const cachedCount = await db.questions.where('packIds').equals(packId).count();
    if (cachedCount > 0) {
      return { synced: false, count: cachedCount, imagesCached: 0, imagesTotal: 0 };
    }
  }

  if (!isSafeRelativePath(subjectPack.file)) {
    throw new Error(`Unsafe pack path: ${subjectPack.file}`);
  }

  const config = await getSyncConfig();
  const urls = buildRemoteUrls(config, subjectPack.file);
  if (config.mode === 'github' && subjectPack.file.startsWith('/pyq-static/')) {
    urls.push(subjectPack.file);
  }

  const raw = await fetchJsonWithFallback(urls, { expectedSha256: subjectPack.sha256 });
  const parsed = PackFileSchema.parse(raw);
  const pool: QuestionPool = subjectPack.pool ?? parsed.pool ?? 'pyq';

  const rows: StoredQuestion[] = parsed.questions.map((q) => ({
    ...q,
    passage: q.passage ?? undefined,
    packId,
    packIds: [packId],
    paperId: derivePaperIdFromQuestion(q as Question, q.paperId),
    pool,
    mockId: q.mockId ?? null,
  }));

  const now = new Date().toISOString();
  const packRecord: StoredPack = {
    packId,
    exam: subjectPack.exam,
    pool,
    subject: subjectPack.subject,
    title: `${subjectPack.exam} — ${subjectPack.subject}`,
    file: subjectPack.file,
    sha256: subjectPack.sha256,
    version: String(parsed.version ?? '1'),
    questionCount: rows.length,
    years: subjectPack.years,
    paperIds: Array.from(new Set(rows.map((r) => r.paperId).filter(Boolean) as string[])),
    topics: subjectPack.topics,
    syncedAt: now,
    source:
      config.mode === 'github' && (config.owner || DEFAULT_GITHUB_SYNC_TARGET.owner).trim()
        ? 'github'
        : 'local-static',
  };

  await db.transaction('rw', [db.questions, db.packs], async () => {
    const nextIds = new Set(rows.map((r) => r.id));
    await detachStaleQuestionsFromPack(packId, nextIds);
    const existingRows = await db.questions.bulkGet(rows.map((r) => r.id));
    const existingMap = new Map<string, StoredQuestion>();
    existingRows.forEach((row) => {
      if (row) existingMap.set(row.id, row);
    });
    const mergedRows: StoredQuestion[] = rows.map((row) => {
      const prev = existingMap.get(row.id);
      return {
        ...row,
        packId: prev?.packId || packId,
        packIds: mergePackIds(prev, packId),
        paperId: row.paperId ?? prev?.paperId ?? null,
      };
    });
    await db.questions.bulkPut(mergedRows);
    await db.packs.put(packRecord);
  });

  void requestPersistentStorage();
  let imgResult = { cached: 0, total: 0 };
  if (options?.waitForImages === false) {
    void precacheQuestionImages(rows).catch(() => undefined);
  } else {
    imgResult = await precacheImagesNonBlocking(rows);
  }

  window.dispatchEvent(new CustomEvent('squadprep:packs-updated'));
  return {
    synced: true,
    count: rows.length,
    imagesCached: imgResult.cached,
    imagesTotal: imgResult.total,
  };
}

export async function syncPaperPack(
  paper: CanonicalManifestPaper,
  options?: { force?: boolean },
): Promise<{
  synced: boolean;
  count: number;
  questions: StoredQuestion[];
  imagesCached: number;
  imagesTotal: number;
}> {
  const packId = `paper:${paper.id}`;
  const existing = await db.packs.get(packId);
  if (!options?.force && existing && existing.sha256 === paper.sha256) {
    const cachedByPack = await db.questions.where('packIds').equals(packId).toArray();
    const cached =
      cachedByPack.length > 0
        ? cachedByPack
        : await db.questions.where('paperId').equals(paper.id).toArray();
    if (cached.length > 0) {
      return { synced: false, count: cached.length, questions: cached, imagesCached: 0, imagesTotal: 0 };
    }
  }

  if (!isSafeRelativePath(paper.file)) {
    throw new Error(`Unsafe paper path: ${paper.file}`);
  }

  const config = await getSyncConfig();
  const urls = buildRemoteUrls(config, paper.file);
  if (config.mode === 'github' && paper.file.startsWith('/pyq-static/')) {
    urls.push(paper.file);
  }

  const raw = await fetchJsonWithFallback(urls, { expectedSha256: paper.sha256 });
  const parsed = PackFileSchema.parse(raw);
  const pool: QuestionPool = paper.pool ?? parsed.pool ?? 'pyq';

  const rows: StoredQuestion[] = parsed.questions.map((q) => ({
    ...q,
    passage: q.passage ?? undefined,
    packId,
    packIds: [packId],
    paperId: paper.id,
    pool,
    mockId: paper.mockId ?? q.mockId ?? null,
  }));

  const now = new Date().toISOString();
  const packRecord: StoredPack = {
    packId,
    exam: paper.exam,
    pool,
    subject: paper.subjects.length === 1 ? paper.subjects[0] : 'Full',
    title:
      paper.title ||
      (paper.year
        ? `${paper.exam} ${paper.year}${paper.session ? ` (${paper.session === 1 ? 'I' : 'II'})` : ''} Paper ${paper.paper ?? 1}`
        : paper.id),
    file: paper.file,
    sha256: paper.sha256,
    version: String(parsed.version ?? '1'),
    questionCount: rows.length,
    years: paper.year ? [paper.year] : undefined,
    paperIds: [paper.id],
    syncedAt: now,
    source:
      config.mode === 'github' && (config.owner || DEFAULT_GITHUB_SYNC_TARGET.owner).trim()
        ? 'github'
        : 'local-static',
  };

  await db.transaction('rw', [db.questions, db.packs, db.papers], async () => {
    const nextIds = new Set(rows.map((r) => r.id));
    await detachStaleQuestionsFromPack(packId, nextIds);
    const existingRows = await db.questions.bulkGet(rows.map((r) => r.id));
    const existingMap = new Map<string, StoredQuestion>();
    existingRows.forEach((row) => {
      if (row) existingMap.set(row.id, row);
    });
    const mergedRows: StoredQuestion[] = rows.map((row) => {
      const prev = existingMap.get(row.id);
      return {
        ...row,
        packId: prev?.packId || packId,
        packIds: mergePackIds(prev, packId),
      };
    });
    await db.questions.bulkPut(mergedRows);
    await db.packs.put(packRecord);
    const existingPaper = await db.papers.get(paper.id);
    if (existingPaper) {
      await db.papers.put({ ...existingPaper, syncedAt: now, sha256: paper.sha256 });
    }
  });

  void requestPersistentStorage();
  const imgResult = await precacheImagesNonBlocking(rows);

  window.dispatchEvent(new CustomEvent('squadprep:packs-updated'));
  return {
    synced: true,
    count: rows.length,
    questions: rows,
    imagesCached: imgResult.cached,
    imagesTotal: imgResult.total,
  };
}

export async function syncAllSubjectPacks(
  examFilter?: ExamType,
  onProgress?: (done: number, total: number, label: string) => void,
): Promise<{ syncedPacks: number; totalQuestions: number; imagesCached: number; failedPacks: number }> {
  const manifest = await fetchManifest(true);
  const subjects = examFilter
    ? manifest.subjects.filter((s) => s.exam === examFilter)
    : manifest.subjects;

  let syncedPacks = 0;
  let totalQuestions = 0;
  let imagesCached = 0;
  let failedPacks = 0;
  for (let i = 0; i < subjects.length; i += 1) {
    const s = subjects[i];
    onProgress?.(i, subjects.length, `${s.exam} · ${s.subject}`);
    try {
      const res = await syncSubjectPack(s);
      if (res.synced) syncedPacks += 1;
      totalQuestions += res.count;
      imagesCached += res.imagesCached;
    } catch (err) {
      console.error(`Failed to sync pack ${s.id}:`, err);
      failedPacks += 1;
    }
  }
  onProgress?.(subjects.length, subjects.length, 'Complete');
  return { syncedPacks, totalQuestions, imagesCached, failedPacks };
}

export async function deleteCachedPack(packId: string): Promise<void> {
  await db.transaction('rw', [db.questions, db.packs, db.papers], async () => {
    const pack = await db.packs.get(packId);
    await detachStaleQuestionsFromPack(packId, new Set());
    await db.packs.delete(packId);
    if (pack?.paperIds?.length) {
      for (const pid of pack.paperIds) {
        if (!packId.startsWith('paper:') && (await db.packs.get(`paper:${pid}`))) {
          continue;
        }
        const paper = await db.papers.get(pid);
        if (paper) await db.papers.put({ ...paper, syncedAt: null });
      }
    }
  });
  window.dispatchEvent(new CustomEvent('squadprep:packs-updated'));
}

/**
 * Ensures the IndexedDB question packs for `(exam, subject)` are downloaded
 * and up to date WITHOUT loading thousands of rows into JS memory.
 * Falls back to syncing all subjects for the exam if `subject` doesn't match a
 * manifest subject name (e.g., NDA GAT sub-subjects or legacy labels).
 */
export async function warmPacksForExamSubject(
  exam: ExamType,
  subject?: string,
): Promise<boolean> {
  const manifest = await fetchManifest(false);
  const examSubjects = manifest.subjects.filter((s) => s.exam === exam);
  if (examSubjects.length === 0) return false;

  let matchingSubjects = examSubjects;
  if (subject && subject !== 'Full') {
    const lower = subject.toLowerCase();
    const exact = examSubjects.filter((s) => s.subject.toLowerCase() === lower);
    if (exact.length > 0) {
      matchingSubjects = exact;
    }
  }

  let downloadedAny = false;
  for (const s of matchingSubjects) {
    const packId = `subject:${s.id}`;
    const existing = await db.packs.get(packId);
    if (!existing || existing.sha256 !== s.sha256) {
      try {
        const res = await syncSubjectPack(s, { waitForImages: false });
        if (res.synced) downloadedAny = true;
      } catch {
        // Offline: proceed with whatever is already cached
      }
    }
  }

  return downloadedAny;
}

export async function ensureQuestionsForExamSubject(
  exam: ExamType,
  subject?: string,
): Promise<StoredQuestion[]> {
  await warmPacksForExamSubject(exam, subject);

  let rows = await db.questions.where('exam').equals(exam).toArray();
  if (subject && subject !== 'Full') {
    const lower = subject.toLowerCase();
    rows = rows.filter((q) => q.subject.toLowerCase() === lower);
  }
  return rows;
}

export async function ensurePaperQuestions(params: {
  exam: ExamType;
  pyqYear: number;
  pyqSession?: number | null;
  pyqPaper?: number;
  subject?: string;
}): Promise<StoredQuestion[]> {
  const manifest = await fetchManifest(false);
  const matchingPaper = manifest.papers.find((p) => {
    if (p.exam !== params.exam) return false;
    if (p.year !== params.pyqYear) return false;
    if (params.pyqSession != null && p.session != null && p.session !== params.pyqSession) return false;
    if (params.pyqPaper != null && p.paper != null && p.paper !== params.pyqPaper) return false;
    if (params.subject && params.subject !== 'Full' && !p.subjects.includes(params.subject)) return false;
    return true;
  });

  if (matchingPaper) {
    try {
      const res = await syncPaperPack(matchingPaper);
      return res.questions;
    } catch {
      // Fallback to cached questions in Dexie
    }
  }

  const cached = await db.questions.where('exam').equals(params.exam).toArray();
  return cached.filter((q) => {
    if (q.pyqYear !== params.pyqYear) return false;
    if (params.pyqSession != null && q.pyqSession != null && q.pyqSession !== params.pyqSession) return false;
    if (params.pyqPaper != null && q.pyqPaper != null && q.pyqPaper !== params.pyqPaper) return false;
    if (params.subject && params.subject !== 'Full' && q.subject !== params.subject) return false;
    return true;
  });
}

export async function getStorageSummary(): Promise<{
  cachedPacks: number;
  cachedQuestions: number;
  attemptsCount: number;
  bookmarksCount: number;
  draftsCount: number;
  estimatedBytes?: number;
  quotaBytes?: number;
  usagePercent?: number;
  persisted?: boolean | null;
}> {
  const [cachedPacks, cachedQuestions, attemptsCount, bookmarksCount, draftsCount, storageHealth] =
    await Promise.all([
      db.packs.count(),
      db.questions.count(),
      db.attempts.count(),
      db.bookmarks.count(),
      db.drafts.count(),
      getStorageHealth(),
    ]);

  return {
    cachedPacks,
    cachedQuestions,
    attemptsCount,
    bookmarksCount,
    draftsCount,
    estimatedBytes: storageHealth.supported ? storageHealth.usageBytes : undefined,
    quotaBytes: storageHealth.supported ? storageHealth.quotaBytes : undefined,
    usagePercent: storageHealth.supported ? storageHealth.usagePercent : undefined,
    persisted: storageHealth.persisted,
  };
}
