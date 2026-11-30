import { MAX_STUDIO_VIDEO_SECONDS } from "./studio-config";

export const STUDIO_OUTPUT_BUCKET = "studio-video-results";
export const STUDIO_OUTPUT_MAX_BYTES = 24 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function studioOutputKey(userId: string, jobId: string) {
  if (!uuid.test(userId) || !uuid.test(jobId)) return null;
  return `${userId}/${jobId}.mp4`;
}

export function parseStudioVideoStatus(input: unknown, jobId: string, approvedSeconds: number) {
  if (!input || typeof input !== "object") return { state: "wait" } as const;
  const envelope = input as Record<string, unknown>;
  const video = (envelope["data"] ?? envelope) as Record<string, unknown>;
  if (!video || (video["id"] ?? video["video_id"]) !== jobId) return { state: "wait" } as const;
  if (video["status"] === "failed") return { state: "failed", reason: "Le fournisseur n’a pas pu terminer le rendu." } as const;
  if (video["status"] !== "completed") return { state: "wait" } as const;
  if (typeof video["duration"] !== "number" || !Number.isFinite(video["duration"]) || video["duration"] <= 0) {
    return { state: "wait" } as const;
  }
  if (!Number.isFinite(approvedSeconds) || approvedSeconds <= 0) return { state: "wait" } as const;
  if (video["duration"] > Math.min(approvedSeconds, MAX_STUDIO_VIDEO_SECONDS)) {
    return { state: "failed", reason: "La vidéo dépasse la durée approuvée. Le crédit vous est rendu." } as const;
  }
  if (typeof video["video_url"] !== "string") return { state: "wait" } as const;
  return { state: "ready", url: video["video_url"] } as const;
}

export async function readStudioMP4(rawUrl: string, approvedHosts: string, request: typeof fetch = fetch) {
  const url = new URL(rawUrl);
  const hosts = approvedHosts.split(",").map((x) => x.trim().toLowerCase()).filter((x) =>
    /^(?:[a-z0-9-]+\.)+heygen\.(?:ai|com)$/.test(x));
  if (url.protocol !== "https:" || url.username || url.password || url.port || !hosts.includes(url.hostname)) {
    throw new Error("Unverified download host");
  }
  const r = await request(url, { redirect: "error", signal: AbortSignal.timeout(12_000) });
  if (!r.ok || !r.body || r.headers.get("content-type")?.split(";")[0] !== "video/mp4" ||
    Number(r.headers.get("content-length")) > STUDIO_OUTPUT_MAX_BYTES) {
    await r.body?.cancel();
    throw new Error("Invalid MP4 response");
  }
  const reader = r.body.getReader();
  const buffers: Uint8Array<ArrayBuffer>[] = [];
  const header = new Uint8Array(8);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length < header.length) header.set(value.subarray(0, header.length - length), length);
      length += value.byteLength;
      if (length > STUDIO_OUTPUT_MAX_BYTES) throw new Error("MP4 too large");
      buffers.push(Uint8Array.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (length < 12 || new TextDecoder().decode(header.subarray(4)) !== "ftyp") throw new Error("Invalid MP4 header");
  return new Blob(buffers, { type: "video/mp4" });
}
