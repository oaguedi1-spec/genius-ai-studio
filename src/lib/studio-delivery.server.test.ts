import { expect, it, vi } from "vitest";
import { parseStudioVideoStatus, readStudioMP4, STUDIO_OUTPUT_MAX_BYTES, studioOutputKey } from "./studio-delivery.server";

const completed = {
  id: "video_1", status: "completed", duration: 12, video_url: "https://media.heygen.ai/a.mp4?private=yes",
};

it("only releases a completed video with a matching provider ID and verified duration", () => {
  expect(parseStudioVideoStatus({ data: completed }, "video_1", 12)).toEqual({ state: "ready", url: completed.video_url });
  expect(parseStudioVideoStatus(completed, "wrong_id", 12).state).toBe("wait");
  expect(parseStudioVideoStatus({ ...completed, duration: undefined }, "video_1", 12).state).toBe("wait");
  expect(parseStudioVideoStatus({ ...completed, status: "processing" }, "video_1", 12).state).toBe("wait");
});
it("flags a definite failure or excessive duration without releasing a file", () => {
  expect(parseStudioVideoStatus({ ...completed, status: "failed" }, "video_1", 12).state).toBe("failed");
  expect(parseStudioVideoStatus({ ...completed, duration: 15.1 }, "video_1", 20).state).toBe("failed");
  expect(parseStudioVideoStatus(completed, "video_1", 9).state).toBe("failed");
});
it("never fetches unapproved destinations or follows redirects", async () => {
  const r = vi.fn<typeof fetch>();
  for (const url of ["http://media.heygen.ai/clip", "https://media.heygen.ai.example.com/clip", "https://private.invalid/clip"]) {
    await expect(readStudioMP4(url, "media.heygen.ai,private.invalid", r)).rejects.toThrow("Unverified");
  }
  expect(r).not.toHaveBeenCalled();
  r.mockResolvedValue(new Response("", { status: 302, headers: { Location: "https://private.invalid" } }));
  await expect(readStudioMP4(completed.video_url, "media.heygen.ai", r)).rejects.toThrow("Invalid");
  expect(r.mock.calls[0]?.[1]?.redirect).toBe("error");
});
it("accepts an MP4-shaped payload and rejects oversized or non-MP4 data", async () => {
  const mp4 = new Uint8Array([0,0,0,12,102,116,121,112,109,112,52,50]);
  const options = { headers: { "content-type": "video/mp4" } };
  await expect(readStudioMP4(completed.video_url, "media.heygen.ai", async () => new Response(mp4, options))).resolves.toMatchObject({ size: 12 });
  await expect(readStudioMP4(completed.video_url, "media.heygen.ai", async () =>
    new Response("not a movie ", options))).rejects.toThrow("header");
  await expect(readStudioMP4(completed.video_url, "media.heygen.ai", async () =>
    new Response(null, { headers: { ...options.headers, "content-length": String(STUDIO_OUTPUT_MAX_BYTES + 1) } }))).rejects.toThrow();
});
it("uses owner-only deterministic storage keys and refuses traversal", () => {
  const id = "11111111-2222-3333-4444-555555555555";
  expect(studioOutputKey(id, id)).toBe(`${id}/${id}.mp4`);
  expect(studioOutputKey(id, "../x")).toBeNull();
});
