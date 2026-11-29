export type InlineImage = { data: string; mime_type: "image/jpeg" };

/** Resize an image (File or URL) in the browser and return base64 JPEG. */
export async function toInlineImage(src: File | string, max = 1024): Promise<InlineImage> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("Image illisible"));
    img.src = url;
  });
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  if (typeof src !== "string") URL.revokeObjectURL(url);
  return { data: c.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "", mime_type: "image/jpeg" };
}

/** Split a total duration into clips of at most 10 s (AI limit per clip). */
export function splitDuration(total: number): number[] {
  if (total <= 10) return [total];
  const second = Math.max(3, total - 10);
  return [total - second, second];
}

