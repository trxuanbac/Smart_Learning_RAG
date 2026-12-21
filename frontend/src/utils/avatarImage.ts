/** Largest photo accepted from the device before it is shrunk. */
export const AVATAR_SOURCE_LIMIT = 15 * 1024 * 1024;
export const AVATAR_SIZE = 256;

export class AvatarImageError extends Error {}

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  );
}

/**
 * Centre-crop a photo to a square, shrink it to 256 px and re-encode it.
 * Re-encoding drops EXIF data (camera, GPS) and keeps uploads well under the
 * server's 512 KB limit.
 */
export async function squareAvatar(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/i.test(file.type))
    throw new AvatarImageError("Hãy chọn một tệp ảnh (JPG, PNG hoặc WebP).");
  if (file.size > AVATAR_SOURCE_LIMIT)
    throw new AvatarImageError("Ảnh quá lớn; hãy chọn ảnh dưới 15 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new AvatarImageError("Không đọc được ảnh này; hãy thử ảnh khác.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new AvatarImageError("Trình duyệt không xử lý được ảnh.");
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIZE,
    AVATAR_SIZE,
  );
  bitmap.close();
  const blob =
    (await encode(canvas, "image/webp", 0.86)) ??
    (await encode(canvas, "image/jpeg", 0.86));
  // Safari may hand back PNG when asked for WebP; any of the three is fine.
  if (!blob) throw new AvatarImageError("Không nén được ảnh; hãy thử lại.");
  return blob;
}
