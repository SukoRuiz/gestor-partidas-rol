/* Imágenes: se guardan como JPEG comprimido (data URL) dentro de un documento, que en Firestore no
 * puede pasar de 1 MB. Por eso se reducen de tamaño y calidad hasta que quepan. */

export interface CompressedImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface CompressOptions {
  /** Lado mayor máximo en px. */
  maxSide: number;
  /** Tamaño máximo del resultado (en caracteres del data URL ≈ bytes). */
  maxBytes: number;
}

/** Plantillas de layout: buena resolución para imprimir. */
export const PAGE_IMAGE: CompressOptions = { maxSide: 2200, maxBytes: 900_000 };
/** Retratos. */
export const PORTRAIT_IMAGE: CompressOptions = { maxSide: 900, maxBytes: 350_000 };
/** Fotos de las sesiones. */
export const SESSION_PHOTO: CompressOptions = { maxSide: 1600, maxBytes: 400_000 };

function load(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se ha podido leer la imagen. ¿Es un PNG, JPG o WebP?')); };
    img.src = url;
  });
}

export async function compressImage(file: Blob, o: CompressOptions): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) throw new Error('El archivo no es una imagen.');
  const img = await load(file);
  let max = Math.min(o.maxSide, Math.max(img.naturalWidth, img.naturalHeight));
  let q = 0.88;
  for (;;) {
    const k = max / Math.max(img.naturalWidth, img.naturalHeight);
    const width = Math.max(1, Math.round(img.naturalWidth * k));
    const height = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; // las transparencias, en blanco (como el papel)
    g.fillRect(0, 0, width, height);
    g.drawImage(img, 0, 0, width, height);
    const dataUrl = c.toDataURL('image/jpeg', q);
    if (dataUrl.length <= o.maxBytes || max <= 300) return { dataUrl, width, height };
    if (q > 0.65) q -= 0.07;
    else max = Math.round(max * 0.85);
  }
}

/** Abre el selector de archivos del sistema y devuelve las imágenes elegidas (vacío si se cancela). */
export function pickImages(): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/webp,image/gif';
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/** Abre el selector de archivos del sistema y devuelve la imagen elegida (o null). */
export function pickImage(): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/gif';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
