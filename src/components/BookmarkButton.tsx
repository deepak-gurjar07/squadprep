import { useState, useEffect } from 'react';
import { BookmarkIcon, ChevronDown, Folder, FolderOpen, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { 
  Bookmark,
  BookmarkFolder,
  getBookmark,
  toggleBookmark,
  getBookmarkFolders,
  updateBookmarkFolder 
} from '@/lib/bookmark-utils';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

interface BookmarkButtonProps {
  questionId: string;
  source: string;
  exam: string;
  subject?: string;
  topic?: string;
  subtopic?: string;
  /** State supplied after the parent page's one bulk bookmark request. */
  bookmarkState?: {
    bookmark: Bookmark | null;
    loading: boolean;
    onChange: (bookmark: Bookmark | null) => void;
  };
}

export default function BookmarkButton({
  questionId,
  source,
  exam,
  subject,
  topic,
  subtopic,
  bookmarkState,
}: BookmarkButtonProps) {
  const { user } = useAuth();
  const [localBookmark, setLocalBookmark] = useState<Bookmark | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const bookmark = bookmarkState ? bookmarkState.bookmark : localBookmark;

  const updateBookmark = (next: Bookmark | null) => {
    if (bookmarkState) bookmarkState.onChange(next);
    else setLocalBookmark(next);
  };

  useEffect(() => {
    if (bookmarkState) return;
    if (user) {
      getBookmark(user.id, questionId, source).then(setLocalBookmark);
    } else {
      setLocalBookmark(null);
    }
  }, [bookmarkState, user, questionId, source]);

  const loadFolders = async () => {
    if (!user || foldersLoaded) return;
    const { data } = await getBookmarkFolders(user.id);
    if (data) {
      setFolders(data);
      setFoldersLoaded(true);
    }
  };

  const handleToggle = async () => {
    if (!user) {
      toast.error('You must be logged in to bookmark questions.');
      return;
    }

    setIsLoading(true);
    const wasBookmarked = !!bookmark;
    const previousBookmark = bookmark;

    // Optimistic UI update
    updateBookmark(wasBookmarked ? null : {
      id: 'temp-id',
      user_id: user.id,
      question_id: questionId,
      question_source: source,
      exam,
      created_at: new Date().toISOString()
    });

    const { isBookmarked: newState, bookmark: newBookmark, error } = await toggleBookmark(
      user.id,
      questionId,
      source,
      exam,
      subject,
      topic,
      subtopic
    );

    if (error) {
      toast.error('Failed to update bookmark.');
      updateBookmark(previousBookmark); // Revert
    } else {
      updateBookmark(newBookmark);
      toast.success(newState ? 'Question bookmarked' : 'Bookmark removed');
    }
    
    setIsLoading(false);
  };

  const handleMoveBookmark = async (folderId: string | null) => {
    if (!bookmark) return;
    const { error } = await updateBookmarkFolder(bookmark.id, folderId);
    if (error) {
      toast.error('Failed to move bookmark.');
    } else {
      updateBookmark(bookmark ? { ...bookmark, folder_id: folderId } : null);
      const targetFolder = folders.find(f => f.id === folderId);
      toast.success(targetFolder ? `Moved to "${targetFolder.name}"` : 'Moved to Uncategorized');
    }
  };

  if (bookmark) {
    return (
      <div className="inline-flex items-center bg-transparent rounded-md border border-amber-500/20 hover:border-amber-500/40 transition-colors">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1 px-2 text-amber-500 hover:text-amber-600 rounded-r-none h-8 border-r border-amber-500/20"
          onClick={handleToggle}
          disabled={isLoading || bookmarkState?.loading}
        >
          <BookmarkIcon className="w-3.5 h-3.5 fill-current" />
          <span className="hidden sm:inline text-xs">Bookmarked</span>
        </Button>
        <DropdownMenu onOpenChange={(open) => open && loadFolders()}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="px-1 text-amber-500 hover:text-amber-600 rounded-l-none h-8"
              disabled={isLoading || bookmarkState?.loading}
              title="Organize bookmark"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">Move to Folder</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => handleMoveBookmark(null)}
              className="flex items-center justify-between text-sm cursor-pointer animate-none"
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
                onClick={() => handleMoveBookmark(f.id)}
                className="flex items-center justify-between text-sm cursor-pointer animate-none"
              >
                <span className="flex items-center gap-2 truncate max-w-[120px]">
                  <Folder size={14} className="text-amber-500 fill-amber-500/10" />
                  {f.name}
                </span>
                {bookmark.folder_id === f.id && <Check size={14} className="text-primary font-bold" />}
              </DropdownMenuItem>
            ))}
            {folders.length === 0 && foldersLoaded && (
              <div className="px-2 py-2 text-[11px] text-muted-foreground italic text-center">
                No folders. Create one in the Bookmarks page.
              </div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className="gap-1 px-2 text-muted-foreground hover:text-amber-500 h-8 border border-transparent hover:border-border"
      onClick={handleToggle}
      disabled={isLoading || bookmarkState?.loading}
    >
      <BookmarkIcon className="w-3.5 h-3.5" />
      <span className="hidden sm:inline text-xs">Bookmark</span>
    </Button>
  );
}
