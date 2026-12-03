// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const addBitImage = vi.fn();
vi.mock("@/lib/images", async () => {
  const actual = await vi.importActual<typeof import("@/lib/image-view")>("@/lib/image-view");
  class ImageError extends Error {
    constructor(public code: string) {
      super(code);
    }
  }
  return { ...actual, ImageError, MAX_IMAGES_PER_BIT: 4, MAX_ALT_LENGTH: 200, MAX_UPLOAD_BYTES: 4 * 1024 * 1024, addBitImage: (...a: unknown[]) => addBitImage(...a) };
});
const requireAuth = vi.fn();
vi.mock("@/lib/auth", () => ({ requireAuth: () => requireAuth() }));

import { POST } from "./route";
import { ImageError } from "@/lib/images";

const ctx = { params: Promise.resolve({ id: "b1" }) };
const formReq = (withFile = true) => {
  const fd = new FormData();
  if (withFile) fd.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "a.png");
  fd.append("alt", "screen");
  return new Request("http://test", { method: "POST", body: fd });
};

beforeEach(() => {
  vi.clearAllMocks();
  requireAuth.mockResolvedValue(null);
});

describe("POST /api/bits/[id]/images", () => {
  it("오너가 아니면 막는다", async () => {
    requireAuth.mockResolvedValue(new Response(null, { status: 401 }));
    expect((await POST(formReq(), ctx)).status).toBe(401);
    expect(addBitImage).not.toHaveBeenCalled();
  });

  it("파일이 없으면 400", async () => {
    expect((await POST(formReq(false), ctx)).status).toBe(400);
  });

  it("성공하면 201과 이미지 정보", async () => {
    addBitImage.mockResolvedValue({ id: "img1", width: 10, height: 10, alt: "screen" });
    const res = await POST(formReq(), ctx);
    expect(res.status).toBe(201);
    expect(addBitImage.mock.calls[0][0]).toBe("b1");
    expect(addBitImage.mock.calls[0][2]).toBe("screen");
  });

  it("4장 초과는 400, 없는 Bit는 404", async () => {
    addBitImage.mockRejectedValueOnce(new ImageError("too_many"));
    expect((await POST(formReq(), ctx)).status).toBe(400);
    addBitImage.mockRejectedValueOnce(new ImageError("not_found"));
    expect((await POST(formReq(), ctx)).status).toBe(404);
  });
});