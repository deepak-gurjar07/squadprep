import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/offline/db';
import { ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';
import type { ExamType } from '@/types/exam';
import { 
  Bookmark, 
  getUserBookmarks,
  BookmarkFolder,
  getBookmarkFolders,
  createBookmarkFolder,
  deleteBookmarkFolder,
  renameBookmarkFolder,
  updateBookmarkFolder,
  deleteBookmarkById,
} from '@/lib/bookmark-utils';
import { 
  BookmarkXIcon, 
  ExternalLink, 
  Loader2, 
  BookOpen,
  Folder,
  FolderOpen,
  Plus,
  Check,
  X,
  Edit2,
  Trash2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import LatexRenderer from '@/components/LatexRenderer';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import SEO from '@/components/SEO';
import { getStemImageUrls, getOptionImageUrl, getTransformedImageUrl, onTransformError } from '@/lib/question-images';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

export default function BookmarksPage() {
  const { user } = useAuth();
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modal state
  const [selectedQuestion, setSelectedQuestion] = useState<any>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  
  // Filters
  const [examFilter, setExamFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('ALL');

  // Folder CRUD state
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');

  useEffect(() => {
    if (!user) return;
    
    async function loadData() {
      setLoading(true);
      const [bookmarksRes, foldersRes] = await Promise.all([
        getUserBookmarks(user!.id),
        getBookmarkFolders(user!.id)
      ]);
      
      if (!bookmarksRes.error && bookmarksRes.data) {
        setBookmarks(bookmarksRes.data);
      }
      if (!foldersRes.error && foldersRes.data) {
        setFolders(foldersRes.data);
      }
      setLoading(false);
    }

    loadData();
  }, [user]);

  const viewQuestion = async (bookmark: Bookmark) => {
    setIsModalOpen(true);
    setModalLoading(true);
    setSelectedQuestion(null);

    try {
      let found = await db.questions.get(bookmark.question_id);
      if (!found && bookmark.exam) {
        await ensureQuestionsForExamSubject(bookmark.exam as ExamType, bookmark.subject || undefined);
        found = await db.questions.get(bookmark.question_id);
      }
      if (found) {
        setSelectedQuestion({
          id: found.id,
          question: found.question,
          options: found.options,
          correct_answer: found.correctAnswer,
          explanation: found.explanation,
          image_url: found.image_url,
          passage: found.passage,
          passage_image_url: found.passage_image_url,
          explanation_image_url: found.explanation_image_url,
          question_image_urls: found.question_image_urls,
          option_image_urls: found.option_image_urls,
        });
      }
    } catch (err) {
      console.error('Failed to load bookmarked question from Dexie:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const removeBookmarkLocally = (id: string) => {
    setBookmarks(prev => prev.filter(b => b.id !== id));
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !user) return;
    const { data, error } = await createBookmarkFolder(user.id, newFolderName.trim());
    if (error) {
      toast.error('Failed to create folder.');
    } else if (data) {
      setFolders(prev => [...prev, data]);
      setNewFolderName('');
      setIsCreatingFolder(false);
      toast.success(`Folder "${data.name}" created successfully.`);
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!editingFolderName.trim()) return;
    const { error } = await renameBookmarkFolder(folderId, editingFolderName.trim());
    if (error) {
      toast.error('Failed to rename folder.');
    } else {
      setFolders(prev => prev.map(f => f.id === folderId ? { ...f, name: editingFolderName.trim() } : f));
      setEditingFolderId(null);
      toast.success('Folder renamed successfully.');
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    const confirmDelete = window.confirm(
      'Are you sure you want to delete this folder? The bookmarks inside it will not be deleted, they will just become uncategorized.'
    );
    if (!confirmDelete) return;

    const { error } = await deleteBookmarkFolder(folderId);
    if (error) {
      toast.error('Failed to delete folder.');
    } else {
      setFolders(prev => prev.filter(f => f.id !== folderId));
      // Uncategorize bookmarks locally
      setBookmarks(prev => prev.map(b => b.folder_id === folderId ? { ...b, folder_id: null } : b));
      if (selectedFolderId === folderId) {
        setSelectedFolderId('ALL');
      }
      toast.success('Folder deleted successfully.');
    }
  };

  const handleMoveBookmark = async (bookmarkId: string, folderId: string | null) => {
    const { error } = await updateBookmarkFolder(bookmarkId, folderId);
    if (error) {
      toast.error('Failed to move bookmark.');
    } else {
      setBookmarks(prev => prev.map(b => b.id === bookmarkId ? { ...b, folder_id: folderId } : b));
      const targetFolder = folders.find(f => f.id === folderId);
      toast.success(targetFolder ? `Moved to "${targetFolder.name}"` : 'Moved to Uncategorized');
    }
  };

  const handleCreateDefaultFolders = async () => {
    if (!user) return;
    setLoading(true);
    const defaults = ['Revision', 'Conceptual Errors', 'Important Trivia', 'Calculation Mistakes'];
    const created: BookmarkFolder[] = [];
    for (const name of defaults) {
      const { data, error } = await createBookmarkFolder(user.id, name);
      if (!error && data) {
        created.push(data);
      } else if (error) {
        console.error("Error creating default folder:", error);
      }
    }
    if (created.length > 0) {
      setFolders(created);
      const initKey = `sp_folders_init_${user.id}`;
      localStorage.setItem(initKey, 'true');
      toast.success('Readymade folders loaded successfully!');
    } else {
      toast.error('Failed to initialize default folders.');
    }
    setLoading(false);
  };

  const folderCounts = bookmarks.reduce((acc, b) => {
    if (b.folder_id) {
      acc[b.folder_id] = (acc[b.folder_id] || 0) + 1;
    }
    return acc;
  }, {} as Record<string, number>);

  const filteredBookmarks = bookmarks.filter(b => {
    if (examFilter !== 'ALL' && b.exam !== examFilter) return false;
    if (subjectFilter !== 'ALL' && b.subject !== subjectFilter) return false;
    
    // Folder filter
    if (selectedFolderId === 'UNCATEGORIZED') {
      if (b.folder_id) return false;
    } else if (selectedFolderId !== 'ALL') {
      if (b.folder_id !== selectedFolderId) return false;
    }
    
    return true;
  });

  const subjects = Array.from(new Set(bookmarks.map(b => b.subject).filter(Boolean)));

  if (loading) {
    return (
      <div className="flex justify-center items-center h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <SEO
        title="Saved Questions"
        description="Review your bookmarked questions and improve your weak topics for CDS, NDA, and AFCAT exams."
        noIndex
      />
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-foreground">Saved Questions</h1>
        <p className="text-muted-foreground mt-2">Review your bookmarked questions and weak links.</p>
      </div>

      {bookmarks.length > 0 ? (
        <div className="flex flex-col md:flex-row gap-6">
          {/* Filters Sidebar */}
          <div className="w-full md:w-64 shrink-0 space-y-6">
            {/* Folders Card */}
            <div className="bg-card border border-border rounded-xl p-4 shadow-sm">
              <h3 className="font-semibold text-sm mb-3 flex items-center gap-2">
                <FolderOpen size={16} className="text-amber-500" />
                Folders
              </h3>
              <div className="space-y-1">
                <button
                  onClick={() => setSelectedFolderId('ALL')}
                  className={`flex items-center justify-between w-full px-3 py-2 rounded-md text-sm transition-colors ${
                    selectedFolderId === 'ALL'
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'hover:bg-muted text-muted-foreground'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <FolderOpen size={15} className={selectedFolderId === 'ALL' ? 'text-primary-foreground' : 'text-muted-foreground'} />
                    All Bookmarks
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    selectedFolderId === 'ALL' ? 'bg-primary-foreground/20 text-primary-foreground font-normal' : 'bg-muted-foreground/15 text-muted-foreground'
                  }`}>
                    {bookmarks.length}
                  </span>
                </button>

                <button
                  onClick={() => setSelectedFolderId('UNCATEGORIZED')}
                  className={`flex items-center justify-between w-full px-3 py-2 rounded-md text-sm transition-colors ${
                    selectedFolderId === 'UNCATEGORIZED'
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'hover:bg-muted text-muted-foreground'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Folder size={15} className={selectedFolderId === 'UNCATEGORIZED' ? 'text-primary-foreground' : 'text-muted-foreground'} />
                    Uncategorized
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    selectedFolderId === 'UNCATEGORIZED' ? 'bg-primary-foreground/20 text-primary-foreground font-normal' : 'bg-muted-foreground/15 text-muted-foreground'
                  }`}>
                    {bookmarks.filter(b => !b.folder_id).length}
                  </span>
                </button>

                {folders.length > 0 && <hr className="my-2 border-border" />}

                <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                  {folders.map(folder => {
                    const isSelected = selectedFolderId === folder.id;
                    const isEditing = editingFolderId === folder.id;

                    if (isEditing) {
                      return (
                        <form
                          key={folder.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameFolder(folder.id);
                          }}
                          className="flex items-center gap-1 mt-1 px-1"
                        >
                          <input
                            type="text"
                            value={editingFolderName}
                            onChange={(e) => setEditingFolderName(e.target.value)}
                            className="flex-1 px-2 py-1 text-xs border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            autoFocus
                            maxLength={30}
                          />
                          <button
                            type="submit"
                            className="p-1 rounded hover:bg-muted text-green-600 shrink-0"
                            title="Save"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingFolderId(null)}
                            className="p-1 rounded hover:bg-muted text-destructive shrink-0"
                            title="Cancel"
                          >
                            <X size={14} />
                          </button>
                        </form>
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
                          onClick={() => setSelectedFolderId(folder.id)}
                          className="flex-1 flex items-center justify-between px-3 py-2 text-left min-w-0"
                        >
                          <span className="flex items-center gap-2 truncate pr-1">
                            <Folder size={15} className={isSelected ? 'text-primary-foreground' : 'text-amber-500 fill-amber-500/10'} />
                            <span className="truncate">{folder.name}</span>
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${
                            isSelected ? 'bg-primary-foreground/20 text-primary-foreground font-normal' : 'bg-muted-foreground/15 text-muted-foreground'
                          }`}>
                            {folderCounts[folder.id] || 0}
                          </span>
                        </button>
                        
                        <div className={`hidden group-hover:flex items-center gap-0.5 pr-2 shrink-0 ${isSelected ? 'text-primary-foreground' : 'text-muted-foreground'}`}>
                          <button
                            onClick={() => {
                              setEditingFolderId(folder.id);
                              setEditingFolderName(folder.name);
                            }}
                            title="Rename folder"
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            onClick={() => handleDeleteFolder(folder.id)}
                            title="Delete folder"
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 hover:text-red-500"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  
                  {folders.length === 0 && !isCreatingFolder && (
                    <div className="text-center py-3 px-2 border border-dashed border-border rounded-lg bg-muted/20 space-y-2 mt-1">
                      <p className="text-xs text-muted-foreground italic">
                        No folders yet.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleCreateDefaultFolders}
                        className="w-full text-xs font-semibold h-7 px-2"
                      >
                        Load Readymade Folders
                      </Button>
                    </div>
                  )}
                </div>

                {isCreatingFolder ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleCreateFolder();
                    }}
                    className="flex items-center gap-1 mt-2 px-1"
                  >
                    <input
                      type="text"
                      placeholder="Folder name..."
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      className="flex-1 px-2 py-1 text-xs border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      autoFocus
                      maxLength={30}
                    />
                    <button
                      type="submit"
                      className="p-1 rounded hover:bg-muted text-green-600 shrink-0"
                      title="Create"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingFolder(false);
                        setNewFolderName('');
                      }}
                      className="p-1 rounded hover:bg-muted text-destructive shrink-0"
                      title="Cancel"
                    >
                      <X size={14} />
                    </button>
                  </form>
                ) : (
                  <button
                    onClick={() => setIsCreatingFolder(true)}
                    className="flex items-center gap-1.5 w-full px-3 py-2 rounded-md text-xs text-primary hover:bg-primary/5 transition-colors font-medium border border-dashed border-primary/20 mt-2"
                  >
                    <Plus size={13} />
                    New Folder
                  </button>
                )}
              </div>
            </div>

            {/* Filter by Exam */}
            <div className="bg-card border border-border rounded-xl p-4 shadow-sm">
              <h3 className="font-semibold text-sm mb-3">Filter by Exam</h3>
              <div className="space-y-2">
                {['ALL', 'CDS', 'NDA', 'AFCAT'].map(e => (
                  <button 
                    key={e}
                    onClick={() => setExamFilter(e)}
                    className={`block w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${examFilter === e ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted text-muted-foreground'}`}
                  >
                    {e === 'ALL' ? 'All Exams' : e}
                  </button>
                ))}
              </div>
            </div>

            {subjects.length > 0 && (
              <div className="bg-card border border-border rounded-xl p-4 shadow-sm">
                <h3 className="font-semibold text-sm mb-3">Filter by Subject</h3>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  <button 
                    onClick={() => setSubjectFilter('ALL')}
                    className={`block w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${subjectFilter === 'ALL' ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted text-muted-foreground'}`}
                  >
                    All Subjects
                  </button>
                  {subjects.map(s => (
                    <button 
                      key={s!}
                      onClick={() => setSubjectFilter(s!)}
                      className={`block w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${subjectFilter === s ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted text-muted-foreground'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bookmarks List */}
          <div className="flex-1 space-y-4">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm text-muted-foreground font-medium">
                Showing {filteredBookmarks.length} saved questions
              </span>
            </div>

            {filteredBookmarks.length === 0 ? (
              <div className="bg-card border border-border rounded-xl p-8 text-center text-muted-foreground">
                No bookmarks match your filters.
              </div>
            ) : (
              filteredBookmarks.map(bookmark => (
                <div key={bookmark.id} className="bg-card border-l-4 border-l-amber-500 border-y border-r border-border p-5 rounded-r-xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                    <div className="space-y-3 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold px-2.5 py-1 bg-muted text-muted-foreground rounded-md border border-border">
                          {bookmark.exam}
                        </span>
                        {bookmark.subject && (
                          <span className="text-xs font-medium px-2 py-1 bg-secondary/50 text-secondary-foreground rounded">
                            {bookmark.subject}
                          </span>
                        )}
                        {bookmark.topic && (
                          <span className="text-xs font-medium text-muted-foreground">
                            {bookmark.topic}
                          </span>
                        )}
                        {bookmark.subtopic && (
                          <span className="text-xs font-bold px-2 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded">
                            {bookmark.subtopic}
                          </span>
                        )}
                        {bookmark.folder_id && (
                          <span className="text-xs font-medium px-2 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded flex items-center gap-1">
                            <Folder size={12} className="fill-amber-500/10" />
                            {folders.find(f => f.id === bookmark.folder_id)?.name || 'Folder'}
                          </span>
                        )}
                      </div>
                      
                      <p className="text-xs text-muted-foreground">
                        Bookmarked on {new Date(bookmark.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    
                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                      {/* Move to Folder Dropdown */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className="text-muted-foreground hover:text-amber-500 hover:bg-amber-500/5 shrink-0"
                            title={bookmark.folder_id ? `In folder: ${folders.find(f => f.id === bookmark.folder_id)?.name || 'Folder'}` : 'Assign to folder'}
                          >
                            <Folder size={16} className={bookmark.folder_id ? 'text-amber-500 fill-amber-500/10' : ''} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">Move to Folder</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleMoveBookmark(bookmark.id, null)}
                            className="flex items-center justify-between text-sm cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <FolderOpen size={14} className="text-muted-foreground" />
                              Uncategorized
                            </span>
                            {!bookmark.folder_id && <Check size={14} className="text-primary font-bold" />}
                          </DropdownMenuItem>
                          {folders.map(f => (
                            <DropdownMenuItem
                              key={f.id}
                              onClick={() => handleMoveBookmark(bookmark.id, f.id)}
                              className="flex items-center justify-between text-sm cursor-pointer"
                            >
                              <span className="flex items-center gap-2 truncate max-w-[150px]">
                                <Folder size={14} className="text-amber-500 fill-amber-500/10" />
                                {f.name}
                              </span>
                              {bookmark.folder_id === f.id && <Check size={14} className="text-primary font-bold" />}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <Button 
                        onClick={() => viewQuestion(bookmark)}
                        className="flex-1 sm:flex-none gap-2"
                      >
                        <BookOpen size={16} />
                        Review Question
                      </Button>
                      <Button 
                        variant="outline" 
                        size="icon" 
                        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                        title="Remove bookmark"
                        onClick={async () => {
                          const { error } = await deleteBookmarkById(bookmark.id);
                          if (!error) removeBookmarkLocally(bookmark.id);
                        }}
                      >
                        <BookmarkXIcon size={16} />
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="text-center py-20 bg-card border border-border rounded-xl">
          <BookmarkXIcon className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">No bookmarks yet</h2>
          <p className="text-muted-foreground mb-6 max-w-md mx-auto">
            While taking tests, click the bookmark icon to save difficult questions here for later review.
          </p>
          <Button asChild>
            <Link to="/exams">Take a Practice Test</Link>
          </Button>
        </div>
      )}

      {/* Question Review Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Question Review</DialogTitle>
            <DialogDescription>Review your saved question and its explanation.</DialogDescription>
          </DialogHeader>
          
          {modalLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : selectedQuestion ? (
            <div className="mt-4 space-y-6">
              <div>
                {selectedQuestion.passage_image_url && (
                  <img src={getTransformedImageUrl(selectedQuestion.passage_image_url, 800)} onError={onTransformError} alt="Passage" loading="lazy" decoding="async" className="max-w-full rounded-md mb-4 bg-white" />
                )}
                {selectedQuestion.passage && (
                  <LatexRenderer 
                    content={selectedQuestion.passage} 
                    className="bg-muted/50 p-4 rounded-md mb-4 text-sm text-foreground border-l-2 border-primary/50 leading-relaxed italic" 
                  />
                )}
                <LatexRenderer content={selectedQuestion.question} className="text-base text-foreground font-medium" />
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

              <div className="pl-4 border-l-2 border-border/50 space-y-2">
                {selectedQuestion.options?.map((opt: string, i: number) => {
                  const optImg = getOptionImageUrl(selectedQuestion, i);
                  const cls = i === selectedQuestion.correct_answer ? 'text-success font-semibold' : 'text-muted-foreground';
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
              
              <div className="bg-muted p-4 rounded-md mt-6">
                <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Explanation</p>
                {selectedQuestion.explanation_image_url && (
                  <img src={getTransformedImageUrl(selectedQuestion.explanation_image_url, 800)} onError={onTransformError} alt="Explanation" loading="lazy" decoding="async" className="max-w-full rounded-md mb-3 bg-white" />
                )}
                <LatexRenderer content={selectedQuestion.explanation} className="text-sm text-foreground leading-relaxed" />
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              Failed to load question details. The question might have been deleted from the database.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
