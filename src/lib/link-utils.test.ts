import { describe, it, expect } from "vitest";
import { normalizeUrl, siteName } from "./link-utils";

describe("normalizeUrl", () => {
  it("adds https to a bare domain", () => expect(normalizeUrl("exemple.com")).toBe("https://exemple.com/"));
  it("keeps a full product URL", () =>
    expect(normalizeUrl("https://ma-boutique.com/parfum")).toBe("https://ma-boutique.com/parfum"));
  it("is null when empty", () => expect(normalizeUrl("   ")).toBeNull());
  it("rejects javascript: links", () => expect(normalizeUrl("javascript:alert(1)")).toBeNull());
  it("rejects garbage", () => expect(normalizeUrl("ht!tp://x")).toBeNull());
  it("rejects a word with no domain", () => expect(normalizeUrl("boutique")).toBeNull());
});

describe("siteName", () => {
  it("drops www and the path", () =>
    expect(siteName("https://www.ma-boutique.com/parfum")).toBe("ma-boutique.com"));
});

