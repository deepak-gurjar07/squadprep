import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SEO from '@/components/SEO';
import JsonLd, { buildBreadcrumbJsonLd } from '@/components/JsonLd';
import InstallPWAButton from '@/components/InstallPWAButton';
import DataBackupPanel from '@/components/DataBackupPanel';
import { listOfflineQuizzes, deleteOfflineQuiz, type OfflineQuiz } from '@/lib/offline-storage';
import { examTypeToSlug, quizConfigToSectionSlug } from '@/lib/exam-routing';
import { encodeQuizConfig } from '@/lib/quiz-url-state';
import {
  db,
  DEFAULT_SYNC_CONFIG,
  getSyncConfig,
  saveSyncConfig,
  type GitHubSyncConfig,
  type StoredPack,
} from '@/lib/offline/db';
import {
  deleteCachedPack,
  fetchManifest,
  getStorageSummary,
  syncAllSubjectPacks,
  syncPaperPack,
  syncSubjectPack,
} from '@/lib/offline/githubSync';
import { requestPersistentStorage } from '@/lib/offline/storageHealth';
import type {
  CanonicalManifest,
  CanonicalManifestPaper,
  CanonicalManifestSubject,
} from '@/lib/offline/schema';
import type { ExamType } from '@/types/exam';
import {
  CheckCircle2,
  Trash2,
  BookOpen,
  Download,
  RefreshCw,
  HardDrive,
  Database,
  GitBranch,
  Loader2,
  CloudOff,
  Check,
  AlertCircle,
  FileEdit,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OfflineExamsPage() {
  const navigate = useNavigate();

  // Manifest & Pack Sync state
  const [manifest, setManifest] = useState<CanonicalManifest | null>(null);
  const [cachedPacks, setCachedPacks] = useState<Map<string, StoredPack>>(new Map());
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof getStorageSummary>> | null>(null);

  // Sync Source Config
  const [syncConfig, setSyncConfig] = useState<GitHubSyncConfig>(DEFAULT_SYNC_CONFIG);
  const [showRepoConfig, setShowRepoConfig] = useState(false);

  // Loading & Progress states
  const [loading, setLoading] = useState(true);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [syncingPackId, setSyncingPackId] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  // Filters
  const [examFilter, setExamFilter] = useState<'ALL' | ExamType>('ALL');
  const [paperSearch, setPaperSearch] = useState('');

  // Legacy single-paper offline downloads
  const [offlineQuizzes, setOfflineQuizzes] = useState<OfflineQuiz[]>([]);

  const loadLocalState = useCallback(async (forceManifest = false) => {
    try {
      const [cfg, packsArr, stor, quizzes] = await Promise.all([
        getSyncConfig(),
        db.packs.toArray(),
        getStorageSummary(),
        listOfflineQuizzes(),
      ]);
      setSyncConfig(cfg);
      setCachedPacks(new Map(packsArr.map((p) => [p.packId, p])));
      setSummary(stor);
      setOfflineQuizzes(quizzes);

      const mf = await fetchManifest(forceManifest);
      setManifest(mf);
    } catch (err) {
      console.error('Failed to load offline library state:', err);
      toast.error('Could not check for new question packs. Showing packs already saved on your device.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocalState(false);
    const onPacksUpdated = () => void loadLocalState(false);
    window.addEventListener('squadprep:packs-updated', onPacksUpdated);
    window.addEventListener('squadprep:data-restored', onPacksUpdated);
    window.addEventListener('squadprep:storage-updated', onPacksUpdated);
    return () => {
      window.removeEventListener('squadprep:packs-updated', onPacksUpdated);
      window.removeEventListener('squadprep:data-restored', onPacksUpdated);
      window.removeEventListener('squadprep:storage-updated', onPacksUpdated);
    };
  }, [loadLocalState]);

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      await loadLocalState(true);
      toast.success('Question pack list updated.');
    } catch {
      toast.error('Could not check for updates (are you offline?).');
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleSaveSourceConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveSyncConfig({
        mode: syncConfig.mode,
        owner: syncConfig.owner.trim(),
        repo: syncConfig.repo.trim(),
        branch: syncConfig.branch.trim() || 'main',
        manifestPath: syncConfig.manifestPath.trim() || 'public/pyq-static/2026-08-17/manifest.json',
      });
      toast.success('Source saved. Checking for question packs...');
      await handleCheckUpdates();
      setShowRepoConfig(false);
    } catch {
      toast.error('Failed to save source settings.');
    }
  };

  const handleSyncAll = async () => {
    setBulkProgress({ done: 0, total: 1, label: 'Checking question packs...' });
    try {
      const targetExam = examFilter === 'ALL' ? undefined : examFilter;
      const res = await syncAllSubjectPacks(targetExam, (done, total, label) => {
        setBulkProgress({ done, total, label });
      });
      const diagramSuffix =
        res.imagesCached > 0 ? ` + ${res.imagesCached} diagrams cached` : '';
      toast.success(
        `Saved ${res.syncedPacks} question pack${res.syncedPacks === 1 ? '' : 's'} (${res.totalQuestions.toLocaleString()} questions${diagramSuffix} ready offline).`,
      );
      await loadLocalState(false);
    } catch (err) {
      console.error('Sync all failed:', err);
      toast.error('Download failed. Check your internet connection and try again.');
    } finally {
      setBulkProgress(null);
    }
  };

  const handleSyncSubject = async (subj: CanonicalManifestSubject) => {
    const id = `subject:${subj.id}`;
    setSyncingPackId(id);
    try {
      const res = await syncSubjectPack(subj, { force: true });
      const diagramSuffix =
        res.imagesCached > 0 ? ` + ${res.imagesCached} diagrams` : '';
      toast.success(`Saved ${subj.exam} · ${subj.subject} (${res.count} Qs${diagramSuffix}) on your device.`);
      await loadLocalState(false);
    } catch (err) {
      console.error(err);
      toast.error(`Failed to download ${subj.exam} · ${subj.subject}.`);
    } finally {
      setSyncingPackId(null);
    }
  };

  const handleSyncPaper = async (paper: CanonicalManifestPaper) => {
    const id = `paper:${paper.id}`;
    setSyncingPackId(id);
    try {
      const res = await syncPaperPack(paper, { force: true });
      const diagramSuffix =
        res.imagesCached > 0 ? ` + ${res.imagesCached} diagrams` : '';
      toast.success(`Saved ${paper.id} (${res.count} Qs${diagramSuffix}) for offline practice.`);
      await loadLocalState(false);
    } catch (err) {
      console.error(err);
      toast.error(`Failed to download ${paper.id}.`);
    } finally {
      setSyncingPackId(null);
    }
  };

  const handleProtectStorage = async () => {
    const granted = await requestPersistentStorage(true);
    await loadLocalState(false);
    if (granted) {
      toast.success('Device storage protected! Your browser will keep your downloaded packs safe.');
    } else {
      toast.info('Your browser manages storage automatically. Installing SquadPrep as an app also helps keep packs protected.');
    }
  };

  const handleDeletePack = async (packId: string, label: string) => {
    setSyncingPackId(packId);
    try {
      await deleteCachedPack(packId);
      toast.success(`Removed "${label}" from your device.`);
      await loadLocalState(false);
    } catch (err) {
      console.error(err);
      toast.error('Failed to remove question pack.');
    } finally {
      setSyncingPackId(null);
    }
  };

  const attemptOfflineQuiz = (quiz: OfflineQuiz) => {
    const section = quizConfigToSectionSlug(quiz.config);
    const c = encodeQuizConfig(quiz.config);
    navigate(`/exams/${examTypeToSlug(quiz.config.exam)}/${section}/session?c=${c}`, {
      state: { config: quiz.config },
    });
  };

  const removeOfflineQuiz = async (quiz: OfflineQuiz) => {
    try {
      await deleteOfflineQuiz(quiz.config);
      setOfflineQuizzes(await listOfflineQuizzes());
      toast.success('Offline download removed.');
    } catch {
      toast.error('Failed to remove download.');
    }
  };

  const filteredSubjects = useMemo(() => {
    if (!manifest) return [];
    return manifest.subjects.filter((s) => examFilter === 'ALL' || s.exam === examFilter);
  }, [manifest, examFilter]);

  const filteredPapers = useMemo(() => {
    if (!manifest) return [];
    const q = paperSearch.trim().toLowerCase();
    return manifest.papers
      .filter((p) => {
        if (examFilter !== 'ALL' && p.exam !== examFilter) return false;
        if (!q) return true;
        return (
          p.id.toLowerCase().includes(q) ||
          p.exam.toLowerCase().includes(q) ||
          String(p.year ?? '').includes(q) ||
          p.subjects.some((s) => s.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.session ?? 0) - (a.session ?? 0));
  }, [manifest, examFilter, paperSearch]);

  const subjectSyncCounts = useMemo(() => {
    if (!manifest) return { synced: 0, updates: 0, total: 0 };
    let synced = 0;
    let updates = 0;
    manifest.subjects.forEach((s) => {
      const local = cachedPacks.get(`subject:${s.id}`);
      if (!local) return;
      if (local.sha256 === s.sha256) synced += 1;
      else updates += 1;
    });
    return { synced, updates, total: manifest.subjects.length };
  }, [manifest, cachedPacks]);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8 bg-background">
      <SEO
        title="Offline Library & Question Packs — SquadPrep"
        description="Download question packs to your device for 100% offline CDS, NDA, AFCAT, and CAPF practice."
        keywords="offline exams, offline practice, cds offline, nda offline, afcat offline, question packs"
      />
      <JsonLd
        id="breadcrumb-offline-exams"
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Offline Library', path: '/offline-exams' },
        ])}
      />
      <div className="container mx-auto px-4 max-w-4xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-1.5 flex items-center gap-2.5">
              <HardDrive className="w-7 h-7 text-primary shrink-0" />
              Offline Library
            </h1>
            <p className="text-muted-foreground text-sm">
              Download question packs to your device once, then practice timed mocks and PYQs anytime — even without internet.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <InstallPWAButton variant="button" showInstalledBadge />
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link to="/contribute">
                <FileEdit className="w-4 h-4" />
                Add or Fix a Question
              </Link>
            </Button>
          </div>
        </div>

        {/* Device Storage Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Saved on Your Device</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {(summary?.cachedQuestions ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              of {(manifest?.totalQuestions ?? 0).toLocaleString()} available
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Question Packs</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {subjectSyncCounts.synced} / {subjectSyncCounts.total}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {subjectSyncCounts.updates > 0
                ? `${subjectSyncCounts.updates} update${subjectSyncCounts.updates > 1 ? 's' : ''} ready`
                : 'Up to date'}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Your Progress</p>
            <p className="text-2xl font-bold text-foreground mt-1">{summary?.attemptsCount ?? 0}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {summary?.bookmarksCount ?? 0} bookmarks · {summary?.draftsCount ?? 0} drafts
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Storage Used</p>
              {summary?.persisted === true ? (
                <span
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-success"
                  title="Browser persistent storage is enabled"
                >
                  <Lock className="w-2.5 h-2.5" />
                  Protected
                </span>
              ) : summary?.persisted === false ? (
                <button
                  type="button"
                  onClick={handleProtectStorage}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary hover:underline"
                  title="Ask your browser not to auto-clear your offline question packs"
                >
                  <Lock className="w-2.5 h-2.5" />
                  Protect
                </button>
              ) : null}
            </div>
            <p className="text-2xl font-bold text-foreground mt-1">{formatBytes(summary?.estimatedBytes)}</p>
            {summary?.quotaBytes && summary.quotaBytes > 0 ? (
              <div className="mt-1.5 space-y-1">
                <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.max(2, Math.min(100, summary.usagePercent ?? 0))}%` }}
                  />
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Pack v{manifest?.snapshotVersion ?? '—'}
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Pack version {manifest?.snapshotVersion ?? '—'}
              </p>
            )}
          </div>
        </div>

        {/* Download Controls & Source Bar */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm mb-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <GitBranch className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  Source:{' '}
                  {syncConfig.mode === 'github' && syncConfig.owner && syncConfig.repo
                    ? `github.com/${syncConfig.owner}/${syncConfig.repo}@${syncConfig.branch}`
                    : 'Built-in Question Packs (Default)'}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {syncConfig.lastCheckedAt
                    ? `Last checked ${new Date(syncConfig.lastCheckedAt).toLocaleString()}`
                    : 'Verified question packs ready to download'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowRepoConfig((v) => !v)}
              >
                Change Source
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCheckUpdates}
                disabled={checkingUpdates || Boolean(bulkProgress)}
                className="gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                Check for Updates
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSyncAll}
                disabled={Boolean(bulkProgress) || loading}
                className="gap-1.5"
              >
                {bulkProgress ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {examFilter === 'ALL' ? 'Download All Packs' : `Download All ${examFilter}`}
              </Button>
            </div>
          </div>

          {bulkProgress && (
            <div className="space-y-1.5 pt-2 border-t border-border/60">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Downloading {bulkProgress.label}</span>
                <span>
                  {bulkProgress.done} / {bulkProgress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{
                    width: `${Math.round((bulkProgress.done / Math.max(1, bulkProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {showRepoConfig && (
            <form
              onSubmit={handleSaveSourceConfig}
              className="pt-4 border-t border-border/60 space-y-4 text-sm"
            >
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSyncConfig((c) => ({ ...c, mode: 'bundled' }))}
                  className={`px-3 py-1.5 rounded-md border text-xs font-medium ${
                    syncConfig.mode === 'bundled'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Built-in Question Packs (Default)
                </button>
                <button
                  type="button"
                  onClick={() => setSyncConfig((c) => ({ ...c, mode: 'github' }))}
                  className={`px-3 py-1.5 rounded-md border text-xs font-medium ${
                    syncConfig.mode === 'github'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Custom GitHub Repository (Advanced)
                </button>
              </div>

              {syncConfig.mode === 'github' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      GitHub Username
                    </label>
                    <input
                      type="text"
                      value={syncConfig.owner}
                      onChange={(e) => setSyncConfig((c) => ({ ...c, owner: e.target.value }))}
                      placeholder="deepak-gurjar07"
                      required
                      className="w-full px-3 py-1.5 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Repository Name
                    </label>
                    <input
                      type="text"
                      value={syncConfig.repo}
                      onChange={(e) => setSyncConfig((c) => ({ ...c, repo: e.target.value }))}
                      placeholder="squadprep"
                      required
                      className="w-full px-3 py-1.5 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Branch
                    </label>
                    <input
                      type="text"
                      value={syncConfig.branch}
                      onChange={(e) => setSyncConfig((c) => ({ ...c, branch: e.target.value }))}
                      placeholder="main"
                      className="w-full px-3 py-1.5 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Pack List Path (Advanced)
                    </label>
                    <input
                      type="text"
                      value={syncConfig.manifestPath}
                      onChange={(e) => setSyncConfig((c) => ({ ...c, manifestPath: e.target.value }))}
                      placeholder="public/pyq-static/2026-08-17/manifest.json"
                      className="w-full px-3 py-1.5 text-sm font-mono border border-border rounded-md bg-background"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowRepoConfig(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm">
                  Save &amp; Check Packs
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Exam Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {(['ALL', 'CDS', 'NDA', 'AFCAT', 'CAPF'] as const).map((ex) => (
              <button
                key={ex}
                onClick={() => setExamFilter(ex)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                  examFilter === ex
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        <Tabs defaultValue="subjects" className="w-full">
          <TabsList className="grid w-full grid-cols-4 h-auto mb-5">
            <TabsTrigger value="subjects" className="text-xs sm:text-sm">
              Subject Packs ({filteredSubjects.length})
            </TabsTrigger>
            <TabsTrigger value="papers" className="text-xs sm:text-sm">
              Full Papers ({filteredPapers.length})
            </TabsTrigger>
            <TabsTrigger value="saved" className="text-xs sm:text-sm">
              Pinned Tests ({offlineQuizzes.length})
            </TabsTrigger>
            <TabsTrigger value="backup" className="text-xs sm:text-sm">
              Backup &amp; Restore
            </TabsTrigger>
          </TabsList>

          {/* ── SUBJECT PACKS TAB ── */}
          <TabsContent value="subjects" className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-7 h-7 animate-spin text-primary" />
              </div>
            ) : filteredSubjects.length === 0 ? (
              examFilter === 'CAPF' ? (
                <div className="border border-border rounded-xl bg-card p-8 text-center space-y-2.5">
                  <p className="text-xs font-medium text-muted-foreground">CAPF (AC) · Coming soon</p>
                  <p className="text-base font-semibold text-foreground">
                    CAPF offline question packs are being prepared
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Verified Paper I packs aren&apos;t published yet. You can check CAPF historical cutoffs and exam details now, or help add CAPF papers.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link to="/exams/capf">CAPF Guide &amp; Cutoffs</Link>
                    </Button>
                    <Button asChild size="sm">
                      <Link to="/contribute">Contribute CAPF Papers</Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-border rounded-xl p-10 text-center text-sm text-muted-foreground">
                  No question packs available for {examFilter}.
                </div>
              )
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredSubjects.map((subj) => {
                  const packId = `subject:${subj.id}`;
                  const local = cachedPacks.get(packId);
                  const isSynced = Boolean(local && local.sha256 === subj.sha256);
                  const hasUpdate = Boolean(local && local.sha256 !== subj.sha256);
                  const busy = syncingPackId === packId;

                  return (
                    <div
                      key={subj.id}
                      className="rounded-xl border border-border bg-card p-4 shadow-sm flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                            {subj.exam}
                          </span>
                          {isSynced ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
                              <Check className="w-3.5 h-3.5" />
                              Saved Offline
                            </span>
                          ) : hasUpdate ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              <RefreshCw className="w-3 h-3" />
                              Update Available
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <CloudOff className="w-3 h-3" />
                              Not Downloaded
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-foreground">{subj.subject}</h3>
                        <p className="text-xs text-muted-foreground mt-1">
                          {subj.count.toLocaleString()} questions
                          {subj.years?.length
                            ? ` · ${Math.min(...subj.years)}–${Math.max(...subj.years)}`
                            : ''}
                          {subj.topics?.length ? ` · ${subj.topics.length} topics` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant={isSynced ? 'outline' : 'default'}
                          className="flex-1 h-8 text-xs gap-1.5"
                          onClick={() => handleSyncSubject(subj)}
                          disabled={busy || Boolean(bulkProgress)}
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isSynced ? (
                            <RefreshCw className="w-3.5 h-3.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          {isSynced ? 'Re-download' : hasUpdate ? 'Update Pack' : 'Download Pack'}
                        </Button>
                        {isSynced && (
                          <Button asChild size="sm" variant="secondary" className="h-8 text-xs">
                            <Link to={`/exams/${examTypeToSlug(subj.exam)}/pyq-topic-wise`}>Practice</Link>
                          </Button>
                        )}
                        {local && (
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                            onClick={() => handleDeletePack(packId, `${subj.exam} · ${subj.subject}`)}
                            disabled={busy}
                            title="Remove from device"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── PAPER PACKS TAB ── */}
          <TabsContent value="papers" className="space-y-4">
            <input
              type="text"
              value={paperSearch}
              onChange={(e) => setPaperSearch(e.target.value)}
              placeholder="Search papers by year, exam, or subject (e.g. 2025, CDS, Mathematics)..."
              className="w-full px-3 py-2 text-sm border border-border rounded-md bg-card"
            />
            {filteredPapers.length === 0 ? (
              examFilter === 'CAPF' ? (
                <div className="border border-border rounded-xl bg-card p-8 text-center space-y-2.5">
                  <p className="text-xs font-medium text-muted-foreground">CAPF (AC) · Coming soon</p>
                  <p className="text-base font-semibold text-foreground">
                    CAPF full year-wise papers are coming soon
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Once Paper I PYQ sets are verified, you&apos;ll be able to download them for offline practice right here.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link to="/exams/capf">CAPF Guide &amp; Cutoffs</Link>
                    </Button>
                    <Button asChild size="sm">
                      <Link to="/contribute">Contribute CAPF Papers</Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-border rounded-xl p-10 text-center text-sm text-muted-foreground">
                  No matching papers found.
                </div>
              )
            ) : (
              <div className="space-y-2">
                {filteredPapers.map((paper) => {
                  const packId = `paper:${paper.id}`;
                  const local = cachedPacks.get(packId);
                  const isSynced = Boolean(local && local.sha256 === paper.sha256);
                  const busy = syncingPackId === packId;

                  return (
                    <div
                      key={paper.id}
                      className="rounded-lg border border-border bg-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-muted text-foreground border border-border">
                            {paper.exam}
                          </span>
                          <span className="text-sm font-semibold text-foreground">{paper.id}</span>
                          {isSynced && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Saved Offline
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          {paper.count} questions · {paper.subjects.join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant={isSynced ? 'outline' : 'secondary'}
                          className="h-8 text-xs gap-1.5"
                          onClick={() => handleSyncPaper(paper)}
                          disabled={busy}
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          {isSynced ? 'Update' : 'Save Offline'}
                        </Button>
                        {local && (
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDeletePack(packId, paper.id)}
                            disabled={busy}
                            title="Remove from device"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── PINNED SINGLE TESTS TAB ── */}
          <TabsContent value="saved">
            {offlineQuizzes.length === 0 ? (
              <div className="border border-dashed border-border rounded-xl p-10 text-center bg-card/50">
                <BookOpen className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
                <h3 className="text-base font-semibold text-foreground mb-1">No Pinned Tests Yet</h3>
                <p className="text-xs text-muted-foreground mb-4 max-w-md mx-auto">
                  Tap the download icon on any individual mock or PYQ paper in the Exam Hub to pin it here for instant one-click offline launch.
                </p>
                <Button asChild size="sm">
                  <Link to="/exams">Browse Exam Hubs</Link>
                </Button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {offlineQuizzes.map((quiz) => (
                  <div
                    key={quiz.key}
                    className="border border-border rounded-lg p-5 bg-card flex flex-col justify-between shadow-sm"
                  >
                    <div>
                      <div className="flex justify-between items-start gap-2 mb-2">
                        <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                          {quiz.config.exam}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          Saved {new Date(quiz.downloadedAt).toLocaleDateString()}
                        </span>
                      </div>
                      <h2 className="text-base font-semibold text-foreground mb-1 leading-snug">{quiz.title}</h2>
                      <p className="text-xs text-muted-foreground mb-4">
                        {quiz.totalQuestions} Questions · {quiz.config.subject || 'All Subjects'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button onClick={() => attemptOfflineQuiz(quiz)} className="flex-1 text-xs h-9">
                        Attempt Offline
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => removeOfflineQuiz(quiz)}
                        className="text-muted-foreground hover:text-destructive shrink-0 h-9 w-9"
                        title="Remove pinned test"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── BACKUP & RESTORE TAB ── */}
          <TabsContent value="backup" className="space-y-4">
            <DataBackupPanel onRestored={() => void loadLocalState(false)} />
            <div className="rounded-lg border border-border bg-muted/20 p-4 flex items-start gap-3 text-xs text-muted-foreground">
              <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Want to manage your display name or target exam goals? Visit your{' '}
                <Link to="/profile" className="text-primary font-medium hover:underline">
                  Profile &amp; Backup page
                </Link>
                .
              </p>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
