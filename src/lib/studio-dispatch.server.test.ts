import { expect, it, vi } from "vitest";
import { dispatchApprovedStudioJob } from "./studio-dispatch.server";

it("never calls the renderer without a confirmed, exclusive approval claim", async () => {
  const submit = vi.fn();
  const markProcessing = vi.fn();
  expect((await dispatchApprovedStudioJob({ claim: async () => false, submit, markProcessing })).ok).toBe(false);
  expect(submit).not.toHaveBeenCalled();
  expect(markProcessing).not.toHaveBeenCalled();
});

it("persists exactly one confirmed provider id across concurrent operator clicks", async () => {
  let claimed = false;
  const deps = {
    claim: async () => { if (claimed) return false; claimed = true; return true; },
    submit: vi.fn(async () => ({ ok: true as const, providerJobId: "provider-video" })),
    markProcessing: vi.fn(async () => true),
  };
  const results = await Promise.all([dispatchApprovedStudioJob(deps), dispatchApprovedStudioJob(deps)]);
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(deps.submit).toHaveBeenCalledTimes(1);
  expect(deps.markProcessing).toHaveBeenCalledTimes(1);
  expect(deps.markProcessing).toHaveBeenCalledWith("provider-video");
});

it("holds an ambiguous submit without automatically retrying or granting delivery", async () => {
  let claimed = false;
  const deps = {
    claim: async () => { if (claimed) return false; claimed = true; return true; },
    submit: vi.fn(async () => { throw new Error("connection lost"); }),
    markProcessing: vi.fn(),
  };
  expect((await dispatchApprovedStudioJob(deps)).ok).toBe(false);
  expect((await dispatchApprovedStudioJob(deps)).ok).toBe(false);
  expect(deps.submit).toHaveBeenCalledTimes(1);
  expect(deps.markProcessing).not.toHaveBeenCalled();
});
