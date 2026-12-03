// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const getImageInfo = vi.fn();
const getImageData = vi.fn();
vi.mock("@/lib/images", () => ({
  getImageInfo: (...a: unknown[]) => getImageInfo(...a),
  getImageData: (...a: unknown[]) => getImageData(...a),
}));
const isLoggedIn = vi.fn();
vi.mock("@/lib/auth", () => ({ isLoggedIn: () => isLoggedIn() }));

import { GET } from "./route";

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const img = (isPrivate: boolean) => ({ mime: "image/webp", isPrivate });

beforeEach(() => {
  vi.clearAllMocks();
  getImageData.mockResolvedValue(new Uint8Array([1, 2, 3]));
});

describe("GET /api/images/[id]", () => {
  it("공개 이미지는 로그인 확인 없이 CDN 캐시 1시간", async () => {
    getImageInfo.mockResolvedValue(img(false));
    const res = await GET(new Request("http://test"), ctx("i1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=3600");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Type")).toBe("image/webp");
    expect(isLoggedIn).not.toHaveBeenCalled();
  });

  it("비공개 이미지는 방문자에게 404", async () => {
    getImageInfo.mockResolvedValue(img(true));
    isLoggedIn.mockResolvedValue(false);
    expect((await GET(new Request("http://test"), ctx("i1"))).status).toBe(404);
    expect(getImageData).not.toHaveBeenCalled();
  });

  it("비공개 이미지는 오너에게 캐시 없이", async () => {
    getImageInfo.mockResolvedValue(img(true));
    isLoggedIn.mockResolvedValue(true);
    const res = await GET(new Request("http://test"), ctx("i1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("없는 이미지는 404", async () => {
    getImageInfo.mockResolvedValue(null);
    expect((await GET(new Request("http://test"), ctx("x"))).status).toBe(404);
  });
});