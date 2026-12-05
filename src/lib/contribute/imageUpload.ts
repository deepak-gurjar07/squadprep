/**
 * Client-side diagram/image compression for SquadPrep Contribute.
 *
 * Converts user-selected PNG/JPG/WebP/GIF/SVG files into compact `data:image/...;base64,...`
 * data URLs so:
 *   1. Live Exam Preview works immediately in the browser without external hosting.
 *   2. Everything travels inside one single `.json` paper file on GitHub PR upload.
 *   3. On PR merge, `scripts/rebuild-packs.mjs` automatically extracts every embedded
 *      data URL into `public/question-images/pyq_<exam>/` and replaces it with a clean
 *      `/question-images/...` static path.
 */

const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024; // 10 MB raw upload limit
const MAX_OUTPUT_BYTES = 1.5 * 1024 * 1024; // 1.5 MB encoded limit (CI cap is 2 MB)

export interface CompressedImageResult {
  dataUrl: string;
  sizeKb: number;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((base64Len * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image file.'));
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1200,
): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, WebP, GIF, or SVG).');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image is too large (max 10 MB). Please crop or resize it first.');
  }

  // Keep small SVGs verbatim so vector diagrams stay razor-sharp
  if (file.type === 'image/svg+xml' && file.size <= 250 * 1024) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      dataUrl,
      sizeKb: Math.max(1, Math.round(estimateDataUrlBytes(dataUrl) / 1024)),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Could not read image dimensions.');
    }

    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }

    // Crisp diagram scaling
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP (supports transparency + ~3-5x smaller than PNG)
    let dataUrl = canvas.toDataURL('image/webp', 0.86);
    if (!dataUrl.startsWith('data:image/webp')) {
      // Fallback for browsers without WebP canvas encoding
      dataUrl = canvas.toDataURL('image/png');
    }

    // If still bulky, retry with slightly lower WebP quality or JPEG on white background
    if (estimateDataUrlBytes(dataUrl) > 450 * 1024) {
      const lowerWebp = canvas.toDataURL('image/webp', 0.72);
      if (lowerWebp.startsWith('data:image/webp') && lowerWebp.length < dataUrl.length) {
        dataUrl = lowerWebp;
      } else {
        const jpgCanvas = document.createElement('canvas');
        jpgCanvas.width = targetW;
        jpgCanvas.height = targetH;
        const jCtx = jpgCanvas.getContext('2d');
        if (jCtx) {
          jCtx.fillStyle = '#ffffff';
          jCtx.fillRect(0, 0, targetW, targetH);
          jCtx.drawImage(img, 0, 0, targetW, targetH);
          const jpgUrl = jpgCanvas.toDataURL('image/jpeg', 0.82);
          if (jpgUrl.length < dataUrl.length) {
            dataUrl = jpgUrl;
          }
        }
      }
    }

    const bytes = estimateDataUrlBytes(dataUrl);
    if (bytes > MAX_OUTPUT_BYTES) {
      throw new Error('Compressed image is still over 1.5 MB. Please crop the diagram closer.');
    }

    return {
      dataUrl,
      sizeKb: Math.max(1, Math.round(bytes / 1024)),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isEmbeddedDataImage(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.trim().startsWith('data:image/');
}
