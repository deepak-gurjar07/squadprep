import { Download, ExternalLink, FileText, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { type CurrentAffairsPdf } from '@/data/currentAffairsPdfs';
import {
  getDriveEmbedUrl,
  getDriveDownloadUrl,
  getDriveViewUrl,
  isTelegramUrl,
} from '@/lib/drivePdfUtils';

interface PdfViewerModalProps {
  pdf: CurrentAffairsPdf | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function PdfViewerModal({ pdf, isOpen, onClose }: PdfViewerModalProps) {
  if (!pdf) return null;

  const isTelegram = isTelegramUrl(pdf.driveUrlOrId);
  const embedUrl = getDriveEmbedUrl(pdf.driveUrlOrId);
  const downloadUrl = getDriveDownloadUrl(pdf.driveUrlOrId);
  const viewUrl = getDriveViewUrl(pdf.driveUrlOrId);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-4xl w-[95vw] h-[90vh] p-0 gap-0 overflow-hidden flex flex-col bg-card border-border shadow-2xl">
        {/* Header Bar */}
        <DialogHeader className="px-4 py-3 sm:px-6 border-b border-border bg-muted/40 shrink-0 flex flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              {isTelegram ? <Send className="w-4 h-4 text-sky-500" /> : <FileText className="w-4 h-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-sm sm:text-base font-semibold text-foreground truncate" title={pdf.title}>
                {pdf.title}
              </DialogTitle>
              <p className="text-xs text-muted-foreground truncate mt-0.5">
                {pdf.period} · {pdf.type.toUpperCase()} {isTelegram && '· TELEGRAM'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {downloadUrl && !isTelegram && (
              <Button asChild size="sm" className="h-8 px-3 gap-1.5 text-xs font-semibold bg-cta hover:bg-cta-hover text-white shadow-sm">
                <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download>
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download PDF</span>
                </a>
              </Button>
            )}

            <Button asChild size="sm" variant={isTelegram ? 'default' : 'outline'} className={`h-8 px-3 gap-1.5 text-xs ${isTelegram ? 'bg-sky-600 hover:bg-sky-700 text-white' : ''}`}>
              <a href={viewUrl} target="_blank" rel="noopener noreferrer" title={isTelegram ? 'Open in Telegram' : 'Open in Google Drive'}>
                {isTelegram ? <Send className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />}
                <span className="hidden sm:inline">{isTelegram ? 'Open in Telegram' : 'Drive'}</span>
              </a>
            </Button>

            <Button
              size="icon"
              variant="ghost"
              onClick={onClose}
              className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
              aria-label="Close PDF viewer"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </DialogHeader>

        {/* Embedded Viewer (Google Drive or Telegram Post) */}
        <div className="flex-1 w-full bg-slate-900/90 relative flex flex-col items-center justify-center overflow-auto">
          {embedUrl ? (
            <iframe
              src={embedUrl}
              title={pdf.title}
              className="w-full h-full border-0 bg-background"
              allow="autoplay"
              loading="lazy"
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full p-6 text-center text-white">
              <p className="text-base font-medium mb-2">Could not load preview.</p>
              <p className="text-xs text-slate-400 mb-4">You can view the post or file directly on Telegram or Google Drive.</p>
              <Button asChild className="bg-sky-600 text-white hover:bg-sky-700">
                <a href={viewUrl} target="_blank" rel="noopener noreferrer">
                  Open Source Link
                </a>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
