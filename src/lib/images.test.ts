// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import sharp from "sharp";

// prisma는 트랜잭션 안의 조회·생성만 흉내 낸다
const tx = {
  $queryRaw: vi.fn(),
  bitImage: { findMany: vi.fn(), create: vi.fn() },
};
const deleteMany = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    bitImage: { deleteMany: (...a: unknown[]) => deleteMany(...a) },
  },
}));

import { addBitImage, altText, cleanAlt, deleteBitImage, ImageError, IMAGE_SELECT, processImage } from "./images";

const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#c96820" } }).png().toBuffer();

beforeEach(() => {
  vi.clearAllMocks();
  tx.$queryRaw.mockResolvedValue([{ id: "b1" }]);
  tx.bitImage.findMany.mockResolvedValue([]);
  tx.bitImage.create.mockImplementation(({ data }: { data: { width: number; height: number; alt: string; order: number } }) =>
    Promise.resolve({ id: "img1", width: data.width, height: data.height, alt: data.alt }),
  );
});

describe("processImage", () => {
  it("긴 변을 1600px 이하로 줄이고 WebP로 바꾼다", async () => {
    const out = await processImage(await png(3200, 1000));
    expect(out.width).toBe(1600);
    expect(out.height).toBe(500);
    expect((await sharp(out.data).metadata()).format).toBe("webp");
  });

  it("작은 이미지는 키우지 않는다", async () => {
    const out = await processImage(await png(300, 200));
    expect([out.width, out.height]).toEqual([300, 200]);
  });

  it("EXIF 방향대로 돌리고 메타데이터는 남기지 않는다", async () => {
    // 세로로 찍힌 사진: 저장은 400x200, 방향 6(90도 회전)
    const jpg = await sharp({ create: { width: 400, height: 200, channels: 3, background: "#333" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const out = await processImage(jpg);
    expect([out.width, out.height]).toEqual([200, 400]);
    const meta = await sharp(out.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("이미지가 아니거나 허용 안 된 형식은 거부한다 (파일 내용으로 판단)", async () => {
    await expect(processImage(Buffer.from("hello, not an image"))).rejects.toMatchObject({ code: "bad_format" });
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    await expect(processImage(svg)).rejects.toMatchObject({ code: "bad_format" });
  });

  it("4MB가 넘으면 거부한다", async () => {
    await expect(processImage(Buffer.alloc(4 * 1024 * 1024 + 1))).rejects.toMatchObject({ code: "too_large" });
  });
});

describe("alt", () => {
  it("앞뒤 공백을 지우고 200자를 넘으면 거부, 그릴 때 빈 값은 Image", () => {
    expect(cleanAlt("  exam screen ")).toBe("exam screen");
    expect(cleanAlt(undefined)).toBe("");
    expect(() => cleanAlt("x".repeat(201))).toThrow(ImageError);
    expect(altText("   ")).toBe("Image");
    expect(altText("a chart")).toBe("a chart");
  });
});

describe("addBitImage", () => {
  it("순서는 지금 가장 큰 order + 1 (중간을 지운 뒤에도 겹치지 않게)", async () => {
    tx.bitImage.findMany.mockResolvedValue([{ order: 0 }, { order: 2 }]);
    await addBitImage("b1", await png(100, 100), "");
    expect(tx.bitImage.create.mock.calls[0][0].data.order).toBe(3);
  });

  it("한 Bit에 4장이 넘으면 거부한다", async () => {
    tx.bitImage.findMany.mockResolvedValue([{ order: 0 }, { order: 1 }, { order: 2 }, { order: 3 }]);
    await expect(addBitImage("b1", await png(100, 100), "")).rejects.toMatchObject({ code: "too_many" });
    expect(tx.bitImage.create).not.toHaveBeenCalled();
  });

  it("Bit 행을 잠근 뒤 센다 (FOR UPDATE)", async () => {
    await addBitImage("b1", await png(100, 100), "");
    expect((tx.$queryRaw.mock.calls[0][0] as string[]).join("?")).toContain("FOR UPDATE");
  });

  it("Bit가 없으면 not_found", async () => {
    tx.$queryRaw.mockResolvedValue([]);
    await expect(addBitImage("nope", await png(100, 100), "")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("deleteBitImage / 목록 조회", () => {
  it("그 Bit 소속 이미지만 지운다", async () => {
    deleteMany.mockResolvedValue({ count: 0 });
    expect(await deleteBitImage("b1", "img-of-other-bit")).toBe(false);
    expect(deleteMany).toHaveBeenCalledWith({ where: { id: "img-of-other-bit", bitId: "b1" } });
  });

  it("목록용 select에는 바이트(data)가 없다", () => {
    expect(Object.keys(IMAGE_SELECT.select)).not.toContain("data");
  });
});
