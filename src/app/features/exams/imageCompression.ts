/**
 * Shrinks a question screenshot in the browser before it is uploaded.
 * Text stays readable: only images wider than MAX_WIDTH are scaled down.
 * If anything goes wrong, the original file is uploaded unchanged.
 */

const MAX_WIDTH = 1400;
const WEBP_QUALITY = 0.82;
const JPEG_QUALITY = 0.85;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  );
}

export async function compressImage(file: File): Promise<File> {
  // Canvas would flatten animated GIFs and rasterise SVGs.
  if (!file.type.startsWith("image/") || /gif|svg/.test(file.type)) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // White backing so transparent screenshots don't turn black as JPEG.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    let blob = await toBlob(canvas, "image/webp", WEBP_QUALITY);
    // Browsers that can't encode WebP silently hand back a PNG.
    if (!blob || blob.type !== "image/webp") {
      blob = await toBlob(canvas, "image/jpeg", JPEG_QUALITY);
    }
    if (!blob || blob.size >= file.size) return file;

    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "question";
    return new File([blob], `${baseName}.${ext}`, { type: blob.type });
  } catch (e) {
    console.warn("Image compression skipped", e);
    return file;
  }
}
