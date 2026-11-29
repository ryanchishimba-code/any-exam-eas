/**
 * Display sizes for blog covers. The stored JPEG is about 1168×784.
 * The page asks the cover route for a WebP at the width it actually paints.
 */

const MIN_WIDTH = 320;
const MAX_WIDTH = 1200;

export function coverResizeWidth(raw: string | null): number | null {
  if (!raw || !/^\d{2,4}$/.test(raw)) return null;
  const width = Number(raw);
  if (width < MIN_WIDTH) return MIN_WIDTH;
  if (width > MAX_WIDTH) return MAX_WIDTH;
  return width;
}

export async function resizeCoverToWebp(
  bytes: Buffer,
  width: number
): Promise<{ body: Buffer; contentType: "image/webp" } | null> {
  try {
    const sharp = (await import("sharp")).default;
    const body = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
    if (body.length === 0) return null;
    return { body, contentType: "image/webp" };
  } catch {
    return null;
  }
}
