#!/usr/bin/env node
/**
 * SquadPrep Auto-Rebuild Pack & Manifest Pipeline
 *
 * Designed to run automatically via GitHub Actions whenever a contributor's PR
 * adding/updating a paper JSON in `public/pyq-static/<snapshot>/papers/` is merged
 * into `main` (or locally via `npm run rebuild:packs`).
 *
 * What it does:
 *   1. Scans ALL `.json` files in `<snapshotDir>/papers/` (both existing manifest
 *      entries and newly uploaded PR paper/patch files).
 *   2. Extracts any embedded `data:image/...;base64,...` diagrams (question stem,
 *      passage, explanation, or option A–D images) into static optimized files under
 *      `public/question-images/pyq_<exam>/` and replaces data URLs with clean
 *      `/question-images/...` paths.
 *   3. Merges any newly uploaded files that target an existing `paperId` (supports
 *      single-question typo fixes and multi-batch subject uploads for the same paper).
 *   4. Canonicalizes any new/modified paper into `<slug>.<12-char-sha256>.json`
 *      and removes old/temporary filenames.
 *   5. Rebuilds affected `subjects/<exam>-<subject>.<12-char-sha256>.json` packs
 *      directly from all canonical papers.
 *   6. Updates `manifest.json` (papers, subjects, topics/subtopics, years,
 *      sourceCounts, totalQuestions, and SHA-256 hashes).
 *   7. 100% idempotent — untouched packs and manifest remain byte-identical when
 *      nothing changed.
 *
 * Usage:
 *   node scripts/rebuild-packs.mjs
 *   node scripts/rebuild-packs.mjs --manifest public/pyq-static/2026-08-17/manifest.json
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const manifestArgIdx = args.indexOf('--manifest');
const manifestRel =
  manifestArgIdx !== -1 && args[manifestArgIdx + 1]
    ? args[manifestArgIdx + 1]
    : 'public/pyq-static/2026-08-17/manifest.json';

const repoRoot = process.cwd();
const manifestPath = path.resolve(repoRoot, manifestRel);
const snapshotDir = path.dirname(manifestPath);
const publicDir = path.resolve(repoRoot, 'public');
const snapshotPublicPrefix = '/' + path.relative(publicDir, snapshotDir).replace(/\\/g, '/');
const papersDir = path.join(snapshotDir, 'papers');
const subjectsDir = path.join(snapshotDir, 'subjects');
const imagesRootDir = path.join(publicDir, 'question-images');

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/i;

const MIME_TO_EXT = {
  png: 'png',
  jpeg: 'jpg',
  jpg: 'jpg',
  webp: 'webp',
  gif: 'gif',
  'svg+xml': 'svg',
};

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function safeFileToken(str) {
  return String(str || 'q')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'q';
}

function stripHashSuffix(filename) {
  return filename.replace(/\.[a-f0-9]{12}\.json$/i, '').replace(/\.json$/i, '');
}

function normalizeRelFile(fileField) {
  return '/' + String(fileField || '').replace(/^\/+/, '');
}

let extractedImagesCount = 0;

/**
 * If `value` is a `data:image/...;base64,...` URI, decode and save it under
 * `public/question-images/pyq_<exam>/` and return the clean `/question-images/...` URL.
 * Otherwise return `{ url: value, changed: false }`.
 */
function extractDataImage(value, exam, codeToken, slot) {
  if (typeof value !== 'string') return { url: value, changed: false };
  const trimmed = value.trim();
  const match = trimmed.match(DATA_IMAGE_RE);
  if (!match) return { url: value, changed: false };

  const mimeSub = match[1].toLowerCase();
  const ext = MIME_TO_EXT[mimeSub] || 'png';
  const base64Body = match[2].replace(/\s+/g, '');
  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length === 0) return { url: value, changed: false };

  const hash8 = sha256Buffer(buf).slice(0, 8);
  const folderName = `pyq_${String(exam || 'general').toLowerCase()}`;
  const outDir = path.join(imagesRootDir, folderName);
  fs.mkdirSync(outDir, { recursive: true });

  const fileName = `${safeFileToken(codeToken)}_${slot}_${hash8}.${ext}`;
  const outPath = path.join(outDir, fileName);
  if (!fs.existsSync(outPath)) {
    fs.writeFileSync(outPath, buf);
    extractedImagesCount += 1;
  }

  return {
    url: `/question-images/${folderName}/${fileName}`,
    changed: true,
  };
}

function extractImagesFromQuestion(q, fallbackIdx) {
  let changed = false;
  const next = { ...q };
  const codeToken = q.questionCode || q.id || `q_${fallbackIdx + 1}`;
  const exam = q.exam || 'general';
  const origImageUrl = typeof q.image_url === 'string' ? q.image_url.trim() : '';

  for (const field of ['image_url', 'passage_image_url', 'explanation_image_url']) {
    if (typeof next[field] === 'string' && next[field].startsWith('data:image/')) {
      const slot = field === 'image_url' ? 'stem' : field.replace('_image_url', '');
      const res = extractDataImage(next[field], exam, codeToken, slot);
      if (res.changed) {
        next[field] = res.url;
        changed = true;
      }
    }
  }

  if (Array.isArray(next.question_image_urls)) {
    let stemArrChanged = false;
    const updatedUrls = next.question_image_urls.map((u, idx) => {
      if (typeof u === 'string' && u.startsWith('data:image/')) {
        if (idx === 0 && origImageUrl && u.trim() === origImageUrl && typeof next.image_url === 'string') {
          stemArrChanged = true;
          return next.image_url;
        }
        const res = extractDataImage(u, exam, codeToken, `stem_${idx + 1}`);
        if (res.changed) {
          stemArrChanged = true;
          return res.url;
        }
      }
      return u;
    });
    if (stemArrChanged) {
      next.question_image_urls = updatedUrls;
      changed = true;
    }
  }

  if (Array.isArray(next.option_image_urls)) {
    let optChanged = false;
    const updatedOptUrls = next.option_image_urls.map((u, idx) => {
      if (typeof u === 'string' && u.startsWith('data:image/')) {
        const letter = String.fromCharCode(97 + idx); // a, b, c, d
        const res = extractDataImage(u, exam, codeToken, `opt_${letter}`);
        if (res.changed) {
          optChanged = true;
          return res.url;
        }
      }
      return u;
    });
    if (optChanged) {
      next.option_image_urls = updatedOptUrls;
      changed = true;
    }
  }

  return { question: next, changed };
}

function inferPaperMeta(parsed, questions, filename, existingEntry) {
  const parsedTitle =
    typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : undefined;

  if (existingEntry) {
    return {
      id: existingEntry.id,
      exam: existingEntry.exam,
      year: existingEntry.year,
      session: existingEntry.session ?? null,
      paper: existingEntry.paper ?? 1,
      pool: existingEntry.pool,
      title: existingEntry.title ?? parsedTitle,
      baseSlug: stripHashSuffix(path.basename(existingEntry.file)),
    };
  }

  const first = questions[0] || {};
  const exam = first.exam || 'CDS';
  const year = typeof first.pyqYear === 'number' ? first.pyqYear : undefined;
  const session =
    typeof first.pyqSession === 'number'
      ? first.pyqSession
      : first.pyqSession === null
        ? null
        : undefined;
  const paper = typeof first.pyqPaper === 'number' ? first.pyqPaper : 1;

  const rawPaperId =
    (typeof parsed.paperId === 'string' && parsed.paperId.trim()) ||
    (typeof first.paperId === 'string' && first.paperId.trim()) ||
    '';

  const id =
    rawPaperId ||
    (year ? `${exam}-${year}-${session ?? 0}-${paper}` : `${exam}-${slugify(stripHashSuffix(filename)).toUpperCase()}`);

  const baseSlug = year
    ? session
      ? `${exam.toLowerCase()}-${year}-session-${session}-paper-${paper}`
      : `${exam.toLowerCase()}-${year}-paper-${paper}`
    : slugify(stripHashSuffix(filename)) || slugify(id);

  return {
    id,
    exam,
    year,
    session: session ?? null,
    paper,
    pool: parsed.pool,
    title: parsedTitle,
    baseSlug,
  };
}

function buildSubjectCounts(questions) {
  const counts = {};
  for (const q of questions) {
    if (q?.subject) {
      counts[q.subject] = (counts[q.subject] || 0) + 1;
    }
  }
  const sortedSubjects = Object.keys(counts).sort((a, b) => a.localeCompare(b));
  const sortedCounts = {};
  for (const s of sortedSubjects) {
    sortedCounts[s] = counts[s];
  }
  return { subjects: sortedSubjects, subjectCounts: sortedCounts };
}

function comparePapers(a, b) {
  if (a.exam !== b.exam) return a.exam.localeCompare(b.exam);
  const yearDiff = (b.year ?? 0) - (a.year ?? 0);
  if (yearDiff !== 0) return yearDiff;
  const sessDiff = (b.session ?? 0) - (a.session ?? 0);
  if (sessDiff !== 0) return sessDiff;
  const paperDiff = (a.paper ?? 1) - (b.paper ?? 1);
  if (paperDiff !== 0) return paperDiff;
  return a.id.localeCompare(b.id);
}

function buildTopicsSummary(questions) {
  const topicMap = new Map();
  for (const q of questions) {
    const topicName = (q.topic || 'General').trim();
    if (!topicMap.has(topicName)) {
      topicMap.set(topicName, { name: topicName, count: 0, subtopics: new Set() });
    }
    const entry = topicMap.get(topicName);
    entry.count += 1;
    if (typeof q.subtopic === 'string' && q.subtopic.trim()) {
      entry.subtopics.add(q.subtopic.trim());
    }
  }
  return Array.from(topicMap.values())
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({
      name: t.name,
      count: t.count,
      subtopics: Array.from(t.subtopics).sort((a, b) => a.localeCompare(b)),
    }));
}

if (!fs.existsSync(manifestPath)) {
  console.error(`Manifest not found at ${manifestPath}`);
  process.exit(1);
}

const manifestRawBefore = fs.readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(manifestRawBefore);
const existingPapersByFile = new Map();
for (const p of manifest.papers || []) {
  existingPapersByFile.set(normalizeRelFile(p.file), p);
}

const existingSubjectsById = new Map();
for (const s of manifest.subjects || []) {
  existingSubjectsById.set(s.id, s);
}

// 1. Scan all JSON files currently in papersDir
fs.mkdirSync(papersDir, { recursive: true });
fs.mkdirSync(subjectsDir, { recursive: true });

const paperFilenames = fs
  .readdirSync(papersDir)
  .filter((f) => f.endsWith('.json'))
  .sort((a, b) => a.localeCompare(b));

/** @type {Map<string, { meta: any, existingRecord: any | null, patchRecords: any[] }>} */
const paperGroups = new Map();

for (const filename of paperFilenames) {
  const fullPath = path.join(papersDir, filename);
  const relFile = `${snapshotPublicPrefix}/papers/${filename}`;
  const rawBuf = fs.readFileSync(fullPath);
  const actualSha = sha256Buffer(rawBuf);

  let parsed;
  try {
    parsed = JSON.parse(rawBuf.toString('utf8'));
  } catch (err) {
    console.error(`❌ Invalid JSON in ${relFile}: ${err.message}`);
    process.exit(1);
  }

  const questions = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
      ? parsed.questions
      : null;

  if (!questions || questions.length === 0) {
    console.error(`❌ ${relFile}: missing non-empty 'questions' array`);
    process.exit(1);
  }

  const existingEntry = existingPapersByFile.get(relFile) || null;
  const meta = inferPaperMeta(Array.isArray(parsed) ? {} : parsed, questions, filename, existingEntry);

  const record = {
    filename,
    fullPath,
    relFile,
    actualSha,
    questions,
    existingEntry,
    meta,
  };

  if (!paperGroups.has(meta.id)) {
    paperGroups.set(meta.id, {
      meta,
      existingRecord: existingEntry ? record : null,
      patchRecords: existingEntry ? [] : [record],
    });
  } else {
    const grp = paperGroups.get(meta.id);
    if (existingEntry && !grp.existingRecord) {
      grp.existingRecord = record;
      grp.meta = meta;
    } else {
      grp.patchRecords.push(record);
    }
  }
}

// 2. Process each paper group: extract images, merge patches, write canonical file if changed
const nextPaperEntries = [];
const allPaperQuestionSets = []; // { paperEntry, questions, changed }
const dirtySubjectKeys = new Set();
let changedPapersCount = 0;

const orderedGroups = Array.from(paperGroups.values()).sort((a, b) => comparePapers(a.meta, b.meta));

for (const group of orderedGroups) {
  const { meta, existingRecord, patchRecords } = group;
  const hasPatches = patchRecords.length > 0;

  let mergedQuestions;
  let needsRewrite = false;
  const filesToDeleteAfterWrite = [];

  if (existingRecord && !hasPatches) {
    mergedQuestions = existingRecord.questions;
    // Check if existing file hash mismatches manifest or has embedded data images
    if (
      !existingRecord.existingEntry?.sha256 ||
      existingRecord.existingEntry.sha256.toLowerCase() !== existingRecord.actualSha.toLowerCase()
    ) {
      needsRewrite = true;
    }
  } else if (existingRecord && hasPatches) {
    // Merge patch questions into existing paper by question id
    const byId = new Map();
    for (const q of existingRecord.questions) {
      byId.set(q.id, q);
    }
    for (const patch of patchRecords) {
      for (const q of patch.questions) {
        byId.set(q.id, q);
      }
      if (patch.meta?.title) {
        meta.title = patch.meta.title;
      }
      filesToDeleteAfterWrite.push(patch.fullPath);
    }
    mergedQuestions = Array.from(byId.values());
    needsRewrite = true;
  } else {
    // Brand new paper (1 or more unhashed PR files sharing the same paperId)
    const byId = new Map();
    for (const patch of patchRecords) {
      for (const q of patch.questions) {
        byId.set(q.id, q);
      }
      if (patch.meta?.title) {
        meta.title = patch.meta.title;
      }
      filesToDeleteAfterWrite.push(patch.fullPath);
    }
    mergedQuestions = Array.from(byId.values());
    needsRewrite = true;
  }

  // Extract any embedded base64 images
  let imagesExtractedHere = false;
  mergedQuestions = mergedQuestions.map((q, idx) => {
    const res = extractImagesFromQuestion(q, idx);
    if (res.changed) imagesExtractedHere = true;
    return res.question;
  });

  if (imagesExtractedHere) {
    needsRewrite = true;
  }

  let finalRelFile;
  let finalSha;

  if (!needsRewrite && existingRecord) {
    finalRelFile = existingRecord.relFile;
    finalSha = existingRecord.actualSha;
  } else {
    const canonicalPayload = JSON.stringify({
      version: 1,
      ...(meta.title ? { title: meta.title } : {}),
      questions: mergedQuestions,
    });
    const buf = Buffer.from(canonicalPayload, 'utf8');
    finalSha = sha256Buffer(buf);
    const shortHash = finalSha.slice(0, 12);
    const finalFilename = `${meta.baseSlug}.${shortHash}.json`;
    const finalFullPath = path.join(papersDir, finalFilename);
    finalRelFile = `${snapshotPublicPrefix}/papers/${finalFilename}`;

    fs.writeFileSync(finalFullPath, buf);

    if (existingRecord && existingRecord.fullPath !== finalFullPath && fs.existsSync(existingRecord.fullPath)) {
      fs.unlinkSync(existingRecord.fullPath);
    }
    for (const oldPath of filesToDeleteAfterWrite) {
      if (oldPath !== finalFullPath && fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    changedPapersCount += 1;
    for (const q of mergedQuestions) {
      if (q?.exam && q?.subject) {
        dirtySubjectKeys.add(`${q.exam}::${q.subject}`);
      }
    }
    if (existingRecord) {
      for (const q of existingRecord.questions) {
        if (q?.exam && q?.subject) {
          dirtySubjectKeys.add(`${q.exam}::${q.subject}`);
        }
      }
    }
  }

  const { subjects, subjectCounts } = buildSubjectCounts(mergedQuestions);

  // Preserve exact manifest paper entry shape
  const paperEntry = {
    id: meta.id,
    exam: meta.exam,
    ...(meta.pool ? { pool: meta.pool } : {}),
    ...(typeof meta.year === 'number' ? { year: meta.year } : {}),
    session: meta.session ?? null,
    ...(typeof meta.paper === 'number' ? { paper: meta.paper } : {}),
    ...(meta.title ? { title: meta.title } : {}),
    subjects,
    subjectCounts,
    count: mergedQuestions.length,
    file: finalRelFile,
    sha256: finalSha,
  };

  nextPaperEntries.push(paperEntry);
  allPaperQuestionSets.push({ paperEntry, questions: mergedQuestions, changed: needsRewrite });
}

// 3. Rebuild subject packs from all canonical papers
/** @type {Map<string, { exam: string, subject: string, questionsById: Map<string, any>, years: Set<number> }>} */
const subjectBuckets = new Map();

for (const { paperEntry, questions } of allPaperQuestionSets) {
  for (const q of questions) {
    if (!q?.exam || !q?.subject) continue;
    const key = `${q.exam}::${q.subject}`;
    if (!subjectBuckets.has(key)) {
      subjectBuckets.set(key, {
        exam: q.exam,
        subject: q.subject,
        questionsById: new Map(),
        years: new Set(),
      });
    }
    const bucket = subjectBuckets.get(key);
    bucket.questionsById.set(q.id, q);
    const yr = typeof q.pyqYear === 'number' ? q.pyqYear : paperEntry.year;
    if (typeof yr === 'number') bucket.years.add(yr);
  }
}

const nextSubjectEntries = [];
let changedSubjectsCount = 0;

const orderedSubjects = Array.from(subjectBuckets.values()).sort((a, b) => {
  if (a.exam !== b.exam) return a.exam.localeCompare(b.exam);
  return a.subject.localeCompare(b.subject);
});

for (const bucket of orderedSubjects) {
  const subjectSlug = slugify(bucket.subject);
  const subjectId = `${bucket.exam}-${subjectSlug}`;
  const key = `${bucket.exam}::${bucket.subject}`;
  const existingSubj = existingSubjectsById.get(subjectId) || null;
  const allQuestions = Array.from(bucket.questionsById.values());

  let reuseExisting = false;
  if (existingSubj && !dirtySubjectKeys.has(key)) {
    const existingFullPath = path.resolve(publicDir, existingSubj.file.replace(/^\/+/, ''));
    if (fs.existsSync(existingFullPath)) {
      const existingSha = sha256Buffer(fs.readFileSync(existingFullPath));
      if (
        existingSha.toLowerCase() === String(existingSubj.sha256 || '').toLowerCase() &&
        existingSubj.count === allQuestions.length
      ) {
        reuseExisting = true;
      }
    }
  }

  if (reuseExisting) {
    nextSubjectEntries.push(existingSubj);
    continue;
  }

  // Write canonical subject pack
  const canonicalPayload = JSON.stringify({ version: 1, questions: allQuestions });
  const buf = Buffer.from(canonicalPayload, 'utf8');
  const sha256 = sha256Buffer(buf);
  const shortHash = sha256.slice(0, 12);
  const filename = `${bucket.exam.toLowerCase()}-${subjectSlug}.${shortHash}.json`;
  const fullPath = path.join(subjectsDir, filename);
  const relFile = `${snapshotPublicPrefix}/subjects/${filename}`;

  fs.writeFileSync(fullPath, buf);

  if (existingSubj) {
    const oldPath = path.resolve(publicDir, existingSubj.file.replace(/^\/+/, ''));
    if (oldPath !== fullPath && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  changedSubjectsCount += 1;
  nextSubjectEntries.push({
    id: subjectId,
    exam: bucket.exam,
    subject: bucket.subject,
    count: allQuestions.length,
    years: Array.from(bucket.years).sort((a, b) => b - a),
    topics: buildTopicsSummary(allQuestions),
    file: relFile,
    sha256,
  });
}

// 4. Compute sourceCounts & totalQuestions
const sourceCounts = {};
let totalQuestions = 0;
for (const p of nextPaperEntries) {
  const key = `pyq_${p.exam.toLowerCase()}`;
  sourceCounts[key] = (sourceCounts[key] || 0) + p.count;
  totalQuestions += p.count;
}

// Preserve original sourceCounts key order for existing exams so unchanged manifests stay identical
const orderedSourceCounts = {};
for (const k of Object.keys(manifest.sourceCounts || {})) {
  if (sourceCounts[k] != null) orderedSourceCounts[k] = sourceCounts[k];
}
for (const k of Object.keys(sourceCounts)) {
  if (orderedSourceCounts[k] == null) orderedSourceCounts[k] = sourceCounts[k];
}

const nextManifestNoTimestamp = {
  ...manifest,
  sourceCounts: orderedSourceCounts,
  totalQuestions,
  papers: nextPaperEntries,
  subjects: nextSubjectEntries,
};

const manifestChanged =
  changedPapersCount > 0 ||
  changedSubjectsCount > 0 ||
  JSON.stringify({ ...manifest, generatedAt: '' }) !==
    JSON.stringify({ ...nextManifestNoTimestamp, generatedAt: '' });

if (manifestChanged) {
  const finalManifest = {
    ...nextManifestNoTimestamp,
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(finalManifest, null, 2) + '\n', 'utf8');
  console.log(
    `✅ Rebuilt packs: ${changedPapersCount} paper(s) updated, ${changedSubjectsCount} subject pack(s) updated, ${extractedImagesCount} diagram image(s) extracted. Total: ${nextPaperEntries.length} papers / ${totalQuestions} Qs.`,
  );
} else {
  console.log(
    `✅ Packs already up to date (${nextPaperEntries.length} papers, ${nextSubjectEntries.length} subjects, ${totalQuestions} Qs) — no changes written.`,
  );
}
