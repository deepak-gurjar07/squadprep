import { useState, useEffect } from 'react';
import { Download, CheckCircle2, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { generateQuiz } from '@/lib/quiz-utils';
import { saveOfflineQuiz, deleteOfflineQuiz, isQuizDownloaded, preCacheQuizImages } from '@/lib/offline-storage';
import { QuizConfig } from '@/types/exam';
import { toast } from 'sonner';

interface OfflineDownloadButtonProps {
  config: QuizConfig;
  title: string;
  onStateChange?: () => void;
}

export default function OfflineDownloadButton({ config, title, onStateChange }: OfflineDownloadButtonProps) {
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    isQuizDownloaded(config).then(downloaded => {
      if (active) setIsDownloaded(downloaded);
    });
    return () => { active = false; };
  }, [config]);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setLoading(true);
    try {
      // 1. Fetch questions from cloud
      const questions = await generateQuiz(config);
      if (!questions || questions.length === 0) {
        toast.error('Failed to download test: No questions found.');
        setLoading(false);
        return;
      }
      
      // 2. Pre-cache images in background
      await preCacheQuizImages(questions);

      // 3. Save to IndexedDB local offline store
      await saveOfflineQuiz(config, questions, title);
      
      setIsDownloaded(true);
      toast.success(`"${title}" downloaded for offline use.`);
      if (onStateChange) onStateChange();
    } catch (err: any) {
      console.error('Failed to download offline quiz:', err);
      toast.error('Failed to download offline quiz: ' + (err.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const confirmDelete = window.confirm(`Remove "${title}" from offline downloads?`);
    if (!confirmDelete) return;

    setLoading(true);
    try {
      await deleteOfflineQuiz(config);
      setIsDownloaded(false);
      toast.success('Offline download removed.');
      if (onStateChange) onStateChange();
    } catch (err: any) {
      console.error('Failed to delete offline quiz:', err);
      toast.error('Failed to delete download.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Button variant="outline" size="icon" className="h-9 w-9 shrink-0 cursor-not-allowed" disabled title="Downloading...">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
      </Button>
    );
  }

  if (isDownloaded) {
    return (
      <div className="flex items-center gap-0.5 shrink-0 bg-success/5 border border-success/20 rounded-md p-1 h-9 select-none">
        <div className="flex items-center justify-center h-7 w-7 text-success shrink-0" title="Offline Ready">
          <CheckCircle2 className="w-4 h-4 fill-success/10" />
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
          onClick={handleDelete}
          title="Delete offline download"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  return (
    <Button
      variant="outline"
      size="icon"
      className="h-9 w-9 shrink-0 text-muted-foreground hover:text-success hover:border-success/30"
      onClick={handleDownload}
      title="Download for offline use"
    >
      <Download className="w-4 h-4" />
    </Button>
  );
}

