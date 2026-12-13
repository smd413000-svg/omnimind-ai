/**
 * Downloads an image as a universally compatible PNG by re-encoding it through
 * an offscreen HTML5 canvas, so WebP/JPEG/other sources always land as `.png`.
 * Falls back to the original blob if the canvas step fails for any reason.
 */
export async function downloadImageAsPng(blob: Blob, filename: string) {
  const pngName = `${filename.replace(/\.[^.]+$/, "")}.png`;
  const objectUrl = URL.createObjectURL(blob);
  let downloaded = false;

  try {
    const image = await loadImage(objectUrl);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");

    if (!context || !width || !height) {
      throw new Error("Canvas is unavailable");
    }

    context.drawImage(image, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/png");
    const anchor = document.createElement("a");

    anchor.href = dataUrl;
    anchor.download = pngName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    downloaded = true;
  } catch {
    // Fall back to the original bytes rather than leaving the user empty-handed.
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  if (downloaded) return;

  const fallbackUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = fallbackUrl;
  anchor.download = pngName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(fallbackUrl), 1500);
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();

    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image could not be decoded"));
    image.src = src;
  });
}
