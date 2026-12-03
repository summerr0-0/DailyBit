import { describe, it, expect } from "vitest";
import { imageLayout } from "./BitImages";

describe("imageLayout", () => {
  it("1장 전체 폭, 2장 2열, 3장 첫 장 전체 폭 + 2열, 4장 2×2", () => {
    expect(imageLayout(0)).toEqual([]);
    expect(imageLayout(1)).toEqual(["full"]);
    expect(imageLayout(2)).toEqual(["half", "half"]);
    expect(imageLayout(3)).toEqual(["full", "half", "half"]);
    expect(imageLayout(4)).toEqual(["half", "half", "half", "half"]);
  });
});
