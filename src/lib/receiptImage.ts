export interface PreparedReceiptFile {
  base64: string;
  mimeType: string;
  /** URL temporária para pré-visualização (lembre de revogar com URL.revokeObjectURL se começar com blob:). */
  previewUrl: string | null;
  fileName: string;
  originalSize: number;
  processedSize: number;
  isPdf: boolean;
  wasCompressed: boolean;
}

const MAX_UPLOAD_BYTES = 3_800_000; // ~3,8 MB binário -> ~5,06 MB base64 (< 6 MB Netlify Function cap)
const MAX_DIMENSION_PRIMARY = 1600;
const MAX_DIMENSION_FALLBACK = 1240;

const SUPPORTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Não foi possível ler o conteúdo do arquivo.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Formato de imagem não decodificável pelo navegador.'));
    img.src = objectUrl;
  });
}

function renderToJpegBlob(
  source: HTMLImageElement | ImageBitmap,
  width: number,
  height: number,
  maxDimension: number,
  quality: number,
): Promise<Blob> {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('Canvas 2D indisponível neste navegador.'));
  }

  // Fundo branco evita transparência ficar preta em PNGs de comprovante PIX
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Não foi possível comprimir a imagem da nota.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

function inferMimeType(file: File): string {
  const raw = file.type.trim().toLowerCase();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (raw) return raw;

  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return '';
}

/**
 * Otimiza fotos de notas fiscais (redimensionando para manter nitidez de texto térmico
 * sem estourar o limite de 6 MB da Netlify Function) e aceita comprovantes em PDF.
 */
export async function prepareReceiptFile(file: File): Promise<PreparedReceiptFile> {
  const mimeType = inferMimeType(file);
  const fileName = file.name || (mimeType === 'application/pdf' ? 'comprovante.pdf' : 'nota.jpg');

  if (mimeType === 'application/pdf') {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error(
        `O PDF selecionado tem ${formatFileSize(file.size)} (limite: 3,8 MB). Envie um arquivo menor ou tire um print/foto da página principal.`,
      );
    }
    const base64 = await readBlobAsBase64(file);
    return {
      base64,
      mimeType: 'application/pdf',
      previewUrl: null,
      fileName,
      originalSize: file.size,
      processedSize: file.size,
      isPdf: true,
      wasCompressed: false,
    };
  }

  if (!SUPPORTED_IMAGE_TYPES.has(mimeType)) {
    throw new Error(
      'Formato não suportado. Use foto (JPG, PNG, WEBP, HEIC) ou comprovante em PDF.',
    );
  }

  // Tenta otimizar via canvas (respeita orientação EXIF em navegadores modernos)
  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  try {
    let source: HTMLImageElement | ImageBitmap;
    let width = 0;
    let height = 0;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
      } catch {
        objectUrl = URL.createObjectURL(file);
        const img = await loadImageElement(objectUrl);
        source = img;
        width = img.naturalWidth || img.width;
        height = img.naturalHeight || img.height;
      }
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await loadImageElement(objectUrl);
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    }

    // Se a imagem já é pequena e leve em JPEG/PNG/WEBP, ainda normalizamos PNG grande
    let blob = await renderToJpegBlob(source, width, height, MAX_DIMENSION_PRIMARY, 0.85);
    if (blob.size > 2_200_000) {
      blob = await renderToJpegBlob(source, width, height, MAX_DIMENSION_FALLBACK, 0.74);
    }
    if (blob.size > MAX_UPLOAD_BYTES) {
      blob = await renderToJpegBlob(source, width, height, 1024, 0.65);
    }

    if (blob.size > MAX_UPLOAD_BYTES) {
      throw new Error('A imagem continuou muito grande após compressão. Tente outra foto.');
    }

    // Se a original já for menor (ex: print PNG nítido de 180 KB), mantém a original
    const useOriginal =
      file.size <= blob.size &&
      file.size <= 1_500_000 &&
      Math.max(width, height) <= MAX_DIMENSION_PRIMARY &&
      (mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp');

    const finalBlob = useOriginal ? file : blob;
    const finalMime = useOriginal ? mimeType : 'image/jpeg';
    const base64 = await readBlobAsBase64(finalBlob);
    const previewUrl = URL.createObjectURL(finalBlob);

    return {
      base64,
      mimeType: finalMime,
      previewUrl,
      fileName,
      originalSize: file.size,
      processedSize: finalBlob.size,
      isPdf: false,
      wasCompressed: !useOriginal && finalBlob.size < file.size,
    };
  } catch (err) {
    // Fallback para HEIC/HEIF quando o navegador desktop não decodifica no canvas
    if ((mimeType === 'image/heic' || mimeType === 'image/heif') && file.size <= MAX_UPLOAD_BYTES) {
      const base64 = await readBlobAsBase64(file);
      return {
        base64,
        mimeType,
        previewUrl: null,
        fileName,
        originalSize: file.size,
        processedSize: file.size,
        isPdf: false,
        wasCompressed: false,
      };
    }
    throw err instanceof Error ? err : new Error('Não foi possível processar a imagem.');
  } finally {
    if (bitmap) bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/** Captura o frame atual de um `<video>` da câmera ao vivo em um File JPEG nítido. */
export async function captureVideoFrameAsFile(video: HTMLVideoElement): Promise<File> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) {
    throw new Error('A câmera ainda está inicializando. Aguarde um instante e tente novamente.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível capturar o quadro da câmera.');

  ctx.drawImage(video, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) {
          reject(new Error('Falha ao gerar foto da câmera.'));
          return;
        }
        resolve(result);
      },
      'image/jpeg',
      0.9,
    );
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return new File([blob], `nota-${stamp}.jpg`, { type: 'image/jpeg' });
}
