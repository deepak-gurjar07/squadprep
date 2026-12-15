import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/offline/db';
import { ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';
import type { ExamType, Question, QuizConfig } from '@/types/exam';
import {
  Bookmark,
  BookmarkFolder,
  createBookmarkFolder,
  deleteBookmarkById,
  deleteBookmarkFolder,
  getBookmarkFolders,
  getUserBookmarks,
  hydrateBookmarkedQuestions,
  isHydratedBookmarkQuestion,
  renameBookmarkFolder,
  updateBookmarkFolder,
  updateBookmarkNotes,
} from '@/lib/bookmark-utils';
import {
  BookmarkXIcon,
  BookOpen,
  Check,
  Edit2,
  Flag,
  Folder,
  FolderOpen,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import LatexRenderer from '@/components/LatexRenderer';
import ReportModal from '@/components/ReportModal';
import AskAiQuestionButton from '@/components/ai/AskAiQuestionButton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import SEO from '@/components/SEO';
import MistakesToRecallDialog from '@/components/recall/MistakesToRecallDialog';
import {
  getOptionImageUrl,
  getStemImageUrls,
  getTransformedImageUrl,
  onTransformError,
} from '@/lib/question-images';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface BookmarksVaultPanelProps {
  embedded?: boolean;
  onCountChange?: (count: number) => void;
}

export function BookmarksVaultPanel({
  embedded = false,
  onCountChange,
}: BookmarksVaultPanelProps) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [questionMap, setQuestionMap] = useState<Map<string, Question>>(new Map());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!loading) {
      onCountChange?.(bookmarks.length);
    }
  }, [bookmarks.length, loading, onCountChange]);

  // Modal state
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string | null>(null);
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [reportingQuestion, setReportingQuestion] = useState<Question | null>(null);

  // Filters
  const [examFilter, setExamFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [notesOnly, setNotesOnly] = useState(false);

  // Practice & Recall actions
  const [practiceMode, setPracticeMode] = useState<'learn' | 'timed'>('learn');
  const [launchingPractice, setLaunchingPractice] = useState(false);
  const [recallDialogOpen, setRecallDialogOpen] = useState(false);
  const [recallQuestions, setRecallQuestions] = useState<Question[]>([]);
  const [preparingRecall, setPreparingRecall] = useState(false);

  // Folder CRUD state
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  // Inline note editing state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadData() {
      setLoading(true);
      const [bookmarksRes, foldersRes] = await Promise.all([
        getUserBookmarks(user!.id),
        getBookmarkFolders(user!.id),
      ]);

      if (!active) return;

      const loadedBookmarks = !bookmarksRes.error && bookmarksRes.data ? bookmarksRes.data : [];
      setBookmarks(loadedBookmarks);
      if (!foldersRes.error && foldersRes.data) {
        setFolders(foldersRes.data);
      }

      if (loadedBookmarks.length > 0) {
        const hydrated = await hydrateBookmarkedQuestions(loadedBookmarks, false);
        if (active) setQuestionMap(hydrated);
      }
      if (active) setLoading(false);
    }

    loadData();
    return () => {
      active = false;
    };
  }, [user]);

  const viewQuestion = async (bookmark: Bookmark) => {
    setSelectedBookmarkId(bookmark.id);
    setIsModalOpen(true);
    setModalLoading(true);
    setSelectedQuestion(null);

    try {
      let found: Question | undefined =
        questionMap.get(bookmark.question_id) ?? (await db.questions.get(bookmark.question_id));
      if (!isHydratedBookmarkQuestion(found) && bookmark.exam) {
        await ensureQuestionsForExamSubject(
          bookmark.exam as ExamType,
          bookmark.subject || undefined,
        );
        found = await db.questions.get(bookmark.question_id);
      }
      if (isHydratedBookmarkQuestion(found)) {
        setSelectedQuestion(found);
        setQuestionMap((prev) => {
          if (prev.has(found!.id)) return prev;
          const next = new Map(prev);
          next.set(found!.id, found!);
          return next;
        });
      }
    } catch (err) {
      console.error('Failed to load bookmarked question from Dexie:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const removeBookmarkLocally = (id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    if (editingNoteId === id) {
      setEditingNoteId(null);
      setNoteDraft('');
    }
  };

  const startEditingNote = (bookmark: Bookmark) => {
    setEditingNoteId(bookmark.id);
    setNoteDraft(bookmark.notes || '');
  };

  const cancelEditingNote = () => {
    setEditingNoteId(null);
    setNoteDraft('');
  };

  const handleSaveNote = async (bookmarkId: string) => {
    const trimmed = noteDraft.trim();
    setSavingNoteId(bookmarkId);
    const { error } = await updateBookmarkNotes(bookmarkId, trimmed);
    setSavingNoteId(null);

    if (error) {
      toast.error('Failed to save note.');
      return;
    }

    setBookmarks((prev) =>
      prev.map((b) => (b.id === bookmarkId ? { ...b, notes: trimmed } : b)),
    );
    setEditingNoteId(null);
    setNoteDraft('');
    toast.success(trimmed ? 'Note saved.' : 'Note cleared.');
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !user) return;
    const { data, error } = await createBookmarkFolder(user.id, newFolderName.trim());
    if (error) {
      toast.error('Failed to create folder.');
    } else if (data) {
      setFolders((prev) => [...prev, data]);
      setNewFolderName('');
      setIsCreatingFolder(false);
      toast.success(`Folder "${data.name}" created.`);
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!editingFolderName.trim()) return;
    const { error } = await renameBookmarkFolder(folderId, editingFolderName.trim());
    if (error) {
      toast.error('Failed to rename folder.');
    } else {
      setFolders((prev) =>
        prev.map((f) => (f.id === folderId ? { ...f, name: editingFolderName.trim() } : f)),
      );
      setEditingFolderId(null);
      toast.success('Folder renamed.');
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    const { error } = await deleteBookmarkFolder(folderId);
    if (error) {
      toast.error('Failed to delete folder.');
    } else {
      setFolders((prev) => prev.filter((f) => f.id !== folderId));
      setBookmarks((prev) =>
        prev.map((b) => (b.folder_id === folderId ? { ...b, folder_id: null } : b)),
      );
      if (selectedFolderId === folderId) {
        setSelectedFolderId('ALL');
      }
      setConfirmDeleteFolderId(null);
      toast.success('Folder deleted. Saved questions moved to Uncategorized.');
    }
  };

  const handleMoveBookmark = async (bookmarkId: string, folderId: string | null) => {
    const { error } = await updateBookmarkFolder(bookmarkId, folderId);
    if (error) {
      toast.error('Failed to move bookmark.');
    } else {
      setBookmarks((prev) =>
        prev.map((b) => (b.id === bookmarkId ? { ...b, folder_id: folderId } : b)),
      );
      const targetFolder = folders.find((f) => f.id === folderId);
      toast.success(
        folderId
          ? `Moved to "${targetFolder?.name || 'folder'}".`
          : 'Moved to Uncategorized.',
      );
    }
  };

  const handleRestoreDefaults = async () => {
    if (!user) return;
    setLoading(true);
    const defaultFolders = ['Revision', 'Conceptual Errors', 'Important Trivia', 'Calculation Mistakes'];
    const createdFolders: BookmarkFolder[] = [];

    for (const name of defaultFolders) {
      const { data, error } = await createBookmarkFolder(user.id, name);
      if (!error && data) {
        createdFolders.push(data);
      }
    }

    if (createdFolders.length > 0) {
      setFolders(createdFolders);
      const initKey = `sp_folders_init_${user.id}`;
      try {
        localStorage.setItem(initKey, 'true');
      } catch {
        // ignore
      }
      toast.success('Default folders restored.');
    } else {
      toast.error('Failed to initialize default folders.');
    }
    setLoading(false);
  };

  const folderCounts = useMemo(
    () =>
      bookmarks.reduce((acc, b) => {
        if (b.folder_id) {
          acc[b.folder_id] = (acc[b.folder_id] || 0) + 1;
        }
        return acc;
      }, {} as Record<string, number>),
    [bookmarks],
  );

  const notesCount = useMemo(
    () => bookmarks.filter((b) => Boolean(b.notes?.trim())).length,
    [bookmarks],
  );

  const filteredBookmarks = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (examFilter !== 'ALL' && b.exam !== examFilter) return false;
      if (subjectFilter !== 'ALL' && b.subject !== subjectFilter) return false;

      if (selectedFolderId === 'UNCATEGORIZED') {
        if (b.folder_id) return false;
      } else if (selectedFolderId !== 'ALL') {
        if (b.folder_id !== selectedFolderId) return false;
      }

      if (notesOnly && !b.notes?.trim()) return false;

      if (needle) {
        const hydrated = questionMap.get(b.question_id);
        const haystack = [
          b.exam,
          b.subject,
          b.topic,
          b.subtopic,
          b.notes,
          hydrated?.question,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }, [bookmarks, examFilter, subjectFilter, selectedFolderId, notesOnly, searchQuery, questionMap]);

  const subjects = useMemo(
    () => Array.from(new Set(bookmarks.map((b) => b.subject).filter(Boolean))) as string[],
    [bookmarks],
  );

  const activeFolderLabel = useMemo(() => {
    if (selectedFolderId === 'ALL') return 'All Bookmarks';
    if (selectedFolderId === 'UNCATEGORIZED') return 'Uncategorized';
    return folders.find((f) => f.id === selectedFolderId)?.name || 'Folder';
  }, [selectedFolderId, folders]);

  const handlePracticeFiltered = async () => {
    if (filteredBookmarks.length === 0 || launchingPractice) return;
    setLaunchingPractice(true);

    try {
      const hydratedMap = await hydrateBookmarkedQuestions(filteredBookmarks, true);
      setQuestionMap((prev) => {
        const merged = new Map(prev);
        hydratedMap.forEach((val, key) => merged.set(key, val));
        return merged;
      });

      const chosen: Question[] = [];
      const seenIds = new Set<string>();
      for (const b of filteredBookmarks) {
        if (seenIds.has(b.question_id)) continue;
        const q = hydratedMap.get(b.question_id);
        if (isHydratedBookmarkQuestion(q)) {
          seenIds.add(b.question_id);
          chosen.push(q);
        }
      }

      if (chosen.length === 0) {
        toast.error(
          'Saved question text is not cached on this device yet. Download the pack in Offline Library and try again.',
        );
        return;
      }

      if (chosen.length < filteredBookmarks.length) {
        toast.info(
          `Loaded ${chosen.length} of ${filteredBookmarks.length} saved questions available offline.`,
        );
      }

      const primaryExam: ExamType =
        examFilter !== 'ALL' ? (examFilter as ExamType) : (chosen[0]?.exam || 'CDS');

      const config: QuizConfig = {
        exam: primaryExam,
        count: chosen.length,
        subject: subjectFilter !== 'ALL' ? (subjectFilter as QuizConfig['subject']) : undefined,
        mode: 'mixed',
        isTimed: practiceMode === 'timed',
        timeLimit: practiceMode === 'timed' ? Math.max(60, chosen.length * 60) : undefined,
        order: 'sequential',
      };

      navigate('/quiz?fresh=true', {
        state: {
          config,
          customQuestions: chosen,
          customTitle: `${activeFolderLabel} · Bookmarks (${chosen.length} Qs)`,
          returnTo: '/mistakes?tab=bookmarks',
        },
      });
    } catch (err) {
      console.error('Failed to launch bookmark folder practice:', err);
      toast.error('Could not start folder practice. Please try again.');
    } finally {
      setLaunchingPractice(false);
    }
  };

  const handleOpenRecallExport = async () => {
    if (filteredBookmarks.length === 0 || preparingRecall) return;
    setPreparingRecall(true);
    try {
      const hydratedMap = await hydrateBookmarkedQuestions(filteredBookmarks, true);
      const chosen: Question[] = [];
      const seenIds = new Set<string>();
      for (const b of filteredBookmarks) {
        if (seenIds.has(b.question_id)) continue;
        const q = hydratedMap.get(b.question_id);
        if (isHydratedBookmarkQuestion(q)) {
          seenIds.add(b.question_id);
          chosen.push(q);
        }
      }

      if (chosen.length === 0) {
        toast.error('No hydrated questions available to export. Sync packs in Offline Library first.');
        return;
      }

      setRecallQuestions(chosen);
      setRecallDialogOpen(true);
    } catch (err) {
      console.error('Failed to prepare bookmarks for Recall export:', err);
      toast.error('Could not prepare questions for Recall.');
    } finally {
      setPreparingRecall(false);
    }
  };

  const activeModalBookmark = useMemo(
    () => (selectedBookmarkId ? bookmarks.find((b) => b.id === selectedBookmarkId) ?? null : null),
    [selectedBookmarkId, bookmarks],
  );

  if (loading) {
    return (
      <div className={`flex justify-center items-center ${embedded ? 'py-16' : 'h-[50vh]'}`}>
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className={embedded ? '' : 'container mx-auto px-4 py-8 max-w-5xl'}>
      {!embedded && (
        <>
          <SEO
            title="Saved Questions & Bookmarks"
            description="Organize bookmarked questions into folders, add personal shortcuts, and practice any folder offline."
            noIndex
          />

          <div className="mb-7">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Saved Questions</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Organize bookmarks into folders, attach personal formula or trick notes, and practice any folder as a quiz.
            </p>
          </div>
        </>
      )}

      {bookmarks.length > 0 ? (
        <div className="flex flex-col md:flex-row gap-6">
          {/* Filters Sidebar */}
          <aside className="w-full md:w-64 shrink-0 space-y-5">
            {/* Folders Card */}
            <div className="bg-card border border-border rounded-xl p-4">
              <h2 className="font-semibold text-sm mb-3 flex items-center gap-2 text-foreground">
                <FolderOpen size={15} className="text-primary" />
                Folders
              </h2>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setSelectedFolderId('ALL')}
                  className={`flex items-center justify-between w-full px-3 py-2 rounded-md text-sm transition-colors ${
                    selectedFolderId === 'ALL'
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'hover:bg-muted text-muted-foreground'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FolderOpen size={14} className="shrink-0" />
                    <span className="truncate">All Bookmarks</span>
                  </span>
                  <span className="text-xs tabular-nums opacity-80 shrink-0 ml-2">
                    {bookmarks.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedFolderId('UNCATEGORIZED')}
                  className={`flex items-center justify-between w-full px-3 py-2 rounded-md text-sm transition-colors ${
                    selectedFolderId === 'UNCATEGORIZED'
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'hover:bg-muted text-muted-foreground'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Folder size={14} className="shrink-0" />
                    <span className="truncate">Uncategorized</span>
                  </span>
                  <span className="text-xs tabular-nums opacity-80 shrink-0 ml-2">
                    {bookmarks.filter((b) => !b.folder_id).length}
                  </span>
                </button>

                {folders.length > 0 && <hr className="my-2 border-border" />}

                <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
                  {folders.map((folder) => {
                    const isSelected = selectedFolderId === folder.id;
                    const isEditing = editingFolderId === folder.id;
                    const isConfirmingDelete = confirmDeleteFolderId === folder.id;

                    if (isEditing) {
                      return (
                        <form
                          key={folder.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameFolder(folder.id);
                          }}
                          className="flex items-center gap-1 px-1 py-1"
                        >
                          <input
                            type="text"
                            value={editingFolderName}
                            onChange={(e) => setEditingFolderName(e.target.value)}
                            className="flex-1 min-w-0 bg-background border border-input rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="p-1 text-success hover:bg-success/10 rounded"
                            title="Save"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingFolderId(null)}
                            className="p-1 text-muted-foreground hover:bg-muted rounded"
                            title="Cancel"
                          >
                            <X size={14} />
                          </button>
                        </form>
                      );
                    }

                    if (isConfirmingDelete) {
                      return (
                        <div
                          key={folder.id}
                          className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs space-y-1.5"
                        >
                          <p className="text-foreground font-medium">
                            Delete &ldquo;{folder.name}&rdquo;?
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Questions stay saved under Uncategorized.
                          </p>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => handleDeleteFolder(folder.id)}
                            >
                              Delete
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => setConfirmDeleteFolderId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={folder.id}
                        className={`group flex items-center justify-between w-full rounded-md text-sm transition-colors ${
                          isSelected
                            ? 'bg-primary text-primary-foreground font-medium'
                            : 'hover:bg-muted text-muted-foreground'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(folder.id)}
                          className="flex items-center gap-2 flex-1 min-w-0 px-3 py-2 text-left"
                        >
                          <Folder size={14} className="shrink-0" />
                          <span className="truncate">{folder.name}</span>
                        </button>
                        <div className="flex items-center gap-1 pr-2 shrink-0">
                          <span className="text-xs tabular-nums opacity-80 group-hover:hidden">
                            {folderCounts[folder.id] || 0}
                          </span>
                          <div className="hidden group-hover:flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFolderId(folder.id);
                                setEditingFolderName(folder.name);
                              }}
                              className={`p-1 rounded transition-colors ${
                                isSelected
                                  ? 'hover:bg-primary-foreground/20 text-primary-foreground'
                                  : 'hover:bg-background text-muted-foreground hover:text-foreground'
                              }`}
                              title="Rename folder"
                            >
                              <Edit2 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFolderId(folder.id)}
                              className={`p-1 rounded transition-colors ${
                                isSelected
                                  ? 'hover:bg-primary-foreground/20 text-primary-foreground'
                                  : 'hover:bg-background text-muted-foreground hover:text-destructive'
                              }`}
                              title="Delete folder"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {folders.length === 0 && !isCreatingFolder && (
                    <div className="py-2 text-center">
                      <button
                        type="button"
                        onClick={handleRestoreDefaults}
                        className="text-xs text-primary hover:underline font-medium"
                      >
                        + Restore Default Folders
                      </button>
                    </div>
                  )}
                </div>

                {isCreatingFolder ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleCreateFolder();
                    }}
                    className="mt-2 pt-2 border-t border-border space-y-2"
                  >
                    <input
                      type="text"
                      placeholder="Folder name..."
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      className="w-full bg-background border border-input rounded-md px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                      autoFocus
                    />
                    <div className="flex gap-1.5">
                      <Button type="submit" size="sm" className="h-7 text-xs flex-1">
                        Create
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs px-2"
                        onClick={() => {
                          setIsCreatingFolder(false);
                          setNewFolderName('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCreatingFolder(true)}
                    className="flex items-center gap-2 w-full px-3 py-2 mt-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md transition-colors border border-dashed border-border"
                  >
                    <Plus size={14} />
                    New Folder
                  </button>
                )}
              </div>
            </div>

            {/* Filter by Exam */}
            <div className="bg-card border border-border rounded-xl p-4">
              <h2 className="font-semibold text-sm mb-2.5 text-foreground">Exam</h2>
              <div className="grid grid-cols-2 gap-1.5">
                {['ALL', 'CDS', 'NDA', 'AFCAT', 'CAPF'].map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => setExamFilter(e)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium text-left transition-colors ${
                      examFilter === e
                        ? 'bg-primary text-primary-foreground'
                        : 'hover:bg-muted text-muted-foreground'
                    }`}
                  >
                    {e === 'ALL' ? 'All Exams' : e}
                  </button>
                ))}
              </div>
            </div>

            {subjects.length > 0 && (
              <div className="bg-card border border-border rounded-xl p-4">
                <h2 className="font-semibold text-sm mb-2.5 text-foreground">Subject</h2>
                <div className="space-y-1 max-h-56 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => setSubjectFilter('ALL')}
                    className={`block w-full text-left px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      subjectFilter === 'ALL'
                        ? 'bg-primary text-primary-foreground'
                        : 'hover:bg-muted text-muted-foreground'
                    }`}
                  >
                    All Subjects
                  </button>
                  {subjects.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSubjectFilter(s)}
                      className={`block w-full text-left px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors truncate ${
                        subjectFilter === s
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-muted text-muted-foreground'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Main Bookmarks Panel */}
          <div className="flex-1 min-w-0 space-y-4">
            {/* Folder Practice & Search Toolbar */}
            <div className="bg-card border border-border rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-foreground truncate">
                    {activeFolderLabel}
                  </h2>
                  <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                    {filteredBookmarks.length} saved{' '}
                    {filteredBookmarks.length === 1 ? 'question' : 'questions'}
                    {notesCount > 0 && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {filteredBookmarks.filter((b) => Boolean(b.notes?.trim())).length} with notes
                      </>
                    )}
                  </p>
                </div>

                {filteredBookmarks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Learn / Timed segmented toggle */}
                    <div
                      className="inline-flex items-center p-0.5 rounded-md bg-muted border border-border/60"
                      role="group"
                      aria-label="Practice mode"
                    >
                      {(['learn', 'timed'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPracticeMode(m)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                            practiceMode === m
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {m === 'learn' ? 'Learn' : 'Timed'}
                        </button>
                      ))}
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      onClick={handlePracticeFiltered}
                      disabled={launchingPractice}
                      className="h-8 gap-1.5 text-xs font-semibold bg-cta text-cta-foreground hover:bg-cta/90 whitespace-nowrap"
                    >
                      {launchingPractice ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      Practice ({filteredBookmarks.length})
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleOpenRecallExport}
                      disabled={preparingRecall}
                      className="h-8 gap-1.5 text-xs whitespace-nowrap"
                    >
                      {preparingRecall ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      Recall Cards
                    </Button>
                  </div>
                )}
              </div>

              {/* Search + Notes filter row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-border/60">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search questions, topics, or your notes..."
                    className="w-full h-8 pl-8 pr-8 rounded-md border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {notesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setNotesOnly((prev) => !prev)}
                    className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                      notesOnly
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    With notes only
                  </button>
                )}
              </div>
            </div>

            {/* Bookmark Cards */}
            {filteredBookmarks.length === 0 ? (
              <div className="bg-card border border-border rounded-xl p-10 text-center space-y-2">
                <p className="text-sm font-medium text-foreground">No bookmarks match your filters.</p>
                <p className="text-xs text-muted-foreground">
                  Try clearing your search or switching to All Bookmarks.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredBookmarks.map((bookmark) => {
                  const hydrated = questionMap.get(bookmark.question_id);
                  const folderName = bookmark.folder_id
                    ? folders.find((f) => f.id === bookmark.folder_id)?.name
                    : null;
                  const isEditingThisNote = editingNoteId === bookmark.id;
                  const hasNote = Boolean(bookmark.notes?.trim());

                  return (
                    <article
                      key={bookmark.id}
                      className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3 hover:border-border/80 transition-colors"
                    >
                      {/* Clean unboxed metadata header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{bookmark.exam}</span>
                          {bookmark.subject && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{bookmark.subject}</span>
                            </>
                          )}
                          {bookmark.topic && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{bookmark.topic}</span>
                            </>
                          )}
                          {bookmark.subtopic && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{bookmark.subtopic}</span>
                            </>
                          )}
                          {folderName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-primary font-medium">{folderName}</span>
                            </>
                          )}
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                          {new Date(bookmark.created_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>

                      {/* Question Text Preview */}
                      <div className="text-sm text-foreground leading-relaxed">
                        {hydrated ? (
                          <div className="line-clamp-3">
                            <LatexRenderer content={hydrated.question} />
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">
                            Question preview unavailable offline — open Review to load from pack.
                          </p>
                        )}
                      </div>

                      {/* Personal Note Display / Inline Editor */}
                      {isEditingThisNote ? (
                        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                          <label
                            htmlFor={`bm-note-${bookmark.id}`}
                            className="text-xs font-medium text-foreground flex items-center gap-1.5"
                          >
                            <StickyNote className="w-3.5 h-3.5 text-primary" />
                            Personal Note (formula, trick, or reminder)
                          </label>
                          <Textarea
                            id={`bm-note-${bookmark.id}`}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveNote(bookmark.id);
                              }
                            }}
                            placeholder="e.g. Shortcut: use 3-4-5 right triangle, or watch out for 'NOT' in the question..."
                            rows={2}
                            className="text-xs bg-background resize-y"
                            autoFocus
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted-foreground">
                              Saved locally &amp; included in JSON backups
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={cancelEditingNote}
                                disabled={savingNoteId === bookmark.id}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-3 text-xs"
                                onClick={() => handleSaveNote(bookmark.id)}
                                disabled={savingNoteId === bookmark.id}
                              >
                                {savingNoteId === bookmark.id ? 'Saving...' : 'Save Note'}
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : hasNote ? (
                        <div className="rounded-lg border border-border/70 bg-muted/35 px-3 py-2 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2 min-w-0">
                            <StickyNote className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                            <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed break-words">
                              {bookmark.notes}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditingNote(bookmark)}
                            className="text-[11px] font-medium text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
                          >
                            Edit
                          </button>
                        </div>
                      ) : null}

                      {/* Card Actions Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                        <div className="flex items-center gap-3">
                          {!isEditingThisNote && (
                            <button
                              type="button"
                              onClick={() => startEditingNote(bookmark)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <StickyNote className="w-3.5 h-3.5" />
                              {hasNote ? 'Edit note' : 'Add note'}
                            </button>
                          )}

                          {/* Move to Folder Dropdown */}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                              >
                                <Folder className="w-3.5 h-3.5" />
                                {folderName ? 'Move folder' : 'Add to folder'}
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-56">
                              <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">
                                Move to Folder
                              </DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => handleMoveBookmark(bookmark.id, null)}
                                className="flex items-center justify-between text-sm cursor-pointer"
                              >
                                <span className="flex items-center gap-2">
                                  <FolderOpen size={14} className="text-muted-foreground" />
                                  Uncategorized
                                </span>
                                {!bookmark.folder_id && <Check size={14} className="text-primary" />}
                              </DropdownMenuItem>
                              {folders.map((f) => (
                                <DropdownMenuItem
                                  key={f.id}
                                  onClick={() => handleMoveBookmark(bookmark.id, f.id)}
                                  className="flex items-center justify-between text-sm cursor-pointer"
                                >
                                  <span className="flex items-center gap-2 truncate max-w-[160px]">
                                    <Folder size={14} className="text-primary shrink-0" />
                                    <span className="truncate">{f.name}</span>
                                  </span>
                                  {bookmark.folder_id === f.id && (
                                    <Check size={14} className="text-primary shrink-0" />
                                  )}
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => viewQuestion(bookmark)}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            Review
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                            title="Remove bookmark"
                            onClick={async () => {
                              const { error } = await deleteBookmarkById(bookmark.id);
                              if (!error) {
                                removeBookmarkLocally(bookmark.id);
                                toast.success('Bookmark removed.');
                              }
                            }}
                          >
                            <BookmarkXIcon size={15} />
                          </Button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="text-center py-20 bg-card border border-border rounded-xl px-4">
          <BookmarkXIcon className="w-11 h-11 text-muted-foreground/50 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">No bookmarks yet</h2>
          <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
            While taking tests or reviewing solutions, tap the bookmark icon to save tricky questions here, add your own notes, and practice folders anytime.
          </p>
          <Button asChild>
            <Link to="/exams">Take a Practice Test</Link>
          </Button>
        </div>
      )}

      {/* Question Review Modal (with Personal Note view/edit) */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Question Review</DialogTitle>
            <DialogDescription>
              Review your saved question, personal note, and detailed explanation.
            </DialogDescription>
          </DialogHeader>

          {modalLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : selectedQuestion ? (
            <div className="mt-3 space-y-5">
              {/* Personal note inside Review Modal */}
              {activeModalBookmark && (
                <div className="rounded-lg border border-border bg-muted/35 p-3">
                  {editingNoteId === activeModalBookmark.id ? (
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                        <StickyNote className="w-3.5 h-3.5 text-primary" />
                        Your Personal Note
                      </label>
                      <Textarea
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        rows={2}
                        placeholder="Add your shortcut, formula, or takeaway..."
                        className="text-xs bg-background"
                      />
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={cancelEditingNote}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => handleSaveNote(activeModalBookmark.id)}
                          disabled={savingNoteId === activeModalBookmark.id}
                        >
                          Save Note
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 min-w-0">
                        <StickyNote className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed">
                          {activeModalBookmark.notes?.trim()
                            ? activeModalBookmark.notes
                            : 'No personal note yet — add a formula or trick to remember this faster.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEditingNote(activeModalBookmark)}
                        className="text-xs font-medium text-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        {activeModalBookmark.notes?.trim() ? 'Edit' : 'Add note'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                {selectedQuestion.passage_image_url && (
                  <img
                    src={getTransformedImageUrl(selectedQuestion.passage_image_url, 800)}
                    onError={onTransformError}
                    alt="Passage"
                    loading="lazy"
                    decoding="async"
                    className="max-w-full rounded-md mb-4 bg-white"
                  />
                )}
                {selectedQuestion.passage && (
                  <LatexRenderer
                    content={selectedQuestion.passage}
                    className="bg-muted/50 p-4 rounded-md mb-4 text-sm text-foreground border border-border leading-relaxed italic"
                  />
                )}
                <LatexRenderer
                  content={selectedQuestion.question}
                  className="text-base text-foreground font-medium"
                />
                {getStemImageUrls(selectedQuestion).map((url, i) => (
                  <img
                    key={i}
                    src={getTransformedImageUrl(url, 800)}
                    onError={onTransformError}
                    alt={`Question diagram ${i + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="max-w-full rounded-md mt-4 bg-white"
                  />
                ))}
              </div>

              <div className="space-y-2 border-t border-border pt-4">
                {selectedQuestion.options?.map((opt: string, i: number) => {
                  const optImg = getOptionImageUrl(selectedQuestion, i);
                  const cls =
                    i === selectedQuestion.correctAnswer
                      ? 'text-success font-semibold'
                      : 'text-muted-foreground';
                  const letter = String.fromCharCode(65 + i);
                  return (
                    <div key={i} className={`exam-text text-sm ${cls} flex items-start gap-2`}>
                      <span className="shrink-0">{letter}.</span>
                      {optImg && (
                        <img
                          src={getTransformedImageUrl(optImg, 600)}
                          onError={onTransformError}
                          alt={`Option ${letter}`}
                          loading="lazy"
                          decoding="async"
                          className="inline-block max-h-24 max-w-full rounded border border-border bg-white"
                        />
                      )}
                      {opt && <LatexRenderer content={opt} as="span" className="inline-block" />}
                    </div>
                  );
                })}
              </div>

              <div className="bg-muted/60 border border-border/70 p-4 rounded-lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-semibold text-muted-foreground">Explanation</p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setReportingQuestion(selectedQuestion);
                        setIsModalOpen(false);
                      }}
                      title="Report an issue or wrong answer key"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      Report
                    </Button>
                    <AskAiQuestionButton question={selectedQuestion} />
                  </div>
                </div>
                {selectedQuestion.explanation_image_url && (
                  <img
                    src={getTransformedImageUrl(selectedQuestion.explanation_image_url, 800)}
                    onError={onTransformError}
                    alt="Explanation diagram"
                    loading="lazy"
                    decoding="async"
                    className="max-w-full rounded-md border border-border mb-3 bg-white p-1"
                  />
                )}
                {selectedQuestion.explanation ? (
                  <LatexRenderer
                    content={selectedQuestion.explanation}
                    className="text-sm text-foreground leading-relaxed"
                  />
                ) : !selectedQuestion.explanation_image_url ? (
                  <p className="text-sm italic text-muted-foreground">No explanation available for this question yet.</p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Could not load question details offline. Sync the question pack in Offline Library and try again.
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dual-mode Bookmarks → Recall Flashcards Dialog */}
      <MistakesToRecallDialog
        open={recallDialogOpen}
        onOpenChange={setRecallDialogOpen}
        questions={recallQuestions}
        defaultDeckName={`Bookmarks · ${activeFolderLabel}`}
      />

      {reportingQuestion && (
        <ReportModal
          question={reportingQuestion}
          onClose={() => setReportingQuestion(null)}
        />
      )}
    </div>
  );
}

export default function BookmarksPage() {
  return <BookmarksVaultPanel />;
}
