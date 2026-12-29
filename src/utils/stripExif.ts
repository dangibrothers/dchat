/**
 * Strips all EXIF, GPS, camera, and embedded metadata from an image by redrawing
 * it onto a fresh HTML5 canvas and re-encoding it as a clean JPEG/WebP Data URL.
 */
export async function stripImageExif(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> {
  const { maxDimension = 1024, quality = 0.78 } = options;

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = bitmapUrl;
    });

    let { naturalWidth: width, naturalHeight: height } = img;
    if (width > maxDimension || height > maxDimension) {
      const ratio = Math.min(maxDimension / width, maxDimension / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    // JPEG canvas export completely drops all EXIF/IPTC/XMP/ICC metadata segments
    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, quality);
    return { dataUrl, width, height, mimeType };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Generates a compact thumbnail avatar with EXIF stripped (256x256 max).
 */
export async function stripAvatarExif(file: File): Promise<string> {
  const { dataUrl } = await stripImageExif(file, { maxDimension: 256, quality: 0.8 });
  return dataUrl;
}

/**
 * Reads a non-image file (document, short video, or audio) into a Data URL.
 */
export function readFileAsDataUrl(file: File, maxBytes = 600_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      reject(
        new Error(
          `File is too large for direct Burn-After-Delivery relay (${Math.round(
            file.size / 1024
          )} KB). Please choose a file under ${Math.round(maxBytes / 1024)} KB.`
        )
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Computes lowercase SHA-256 hex digest of an email address for privacy-preserving exact lookup.
 */
export async function hashEmail(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9_]{3,32}$/.test(username);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
