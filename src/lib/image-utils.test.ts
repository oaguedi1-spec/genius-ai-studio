import { describe, it, expect } from "vitest";
import { splitDuration } from "./image-utils";

describe("splitDuration", () => {
  it("keeps clips up to 10 s in one part", () => expect(splitDuration(10)).toEqual([10]));
  it("splits 15 s into 10 + 5", () => expect(splitDuration(15)).toEqual([10, 5]));
  it("splits 12 s into 9 + 3 respecting 3 s minimum", () => expect(splitDuration(12)).toEqual([9, 3]));
});

