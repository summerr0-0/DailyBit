import sharp from "sharp";
import { prisma } from "@/lib/prisma";

// Bit 이미지 첨부 (spec: bit-images)
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel 요청 본문 4.5MB 제한 안쪽 (D2)
export const MAX_ALT_LENGTH = 200;
const MAX_SIDE = 1600;
const MAX_INPUT_PIXELS = 40_000_000;
const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp", "gif"]);

export { altText, MAX_IMAGES_PER_BIT, type BitImageView } from "@/lib/image-view";
import { MAX_IMAGES_PER_BIT, type BitImageView } from "@/lib/image-view";

/** 목록 조회에서 같이 읽는 이미지 정보 (바이트 제외) */
export const IMAGE_SELECT = {
  select: { id: true, width: true, height: true, alt: true },
  orderBy: { order: "asc" },
} as const;

export class ImageError extends Error {
  constructor(public code: "too_large" | "bad_format" | "too_many" | "bad_alt" | "not_found") {
    super(code);
  }
}

/**
 * 올린 파일 → 저장할 WebP. 형식은 파일 내용(매직 바이트)으로 판단하고,
 * 방향을 바로잡은 뒤 긴 변 1600px 이하로 줄이며 메타데이터(EXIF·위치)는 남기지 않는다 (D2).
 */
export async function processImage(input: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ImageError("too_large");
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
  } catch {
    throw new ImageError("bad_format");
  }
  if (!format || !ALLOWED_FORMATS.has(format)) throw new ImageError("bad_format");
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ImageError("bad_format");
  }
}

export function cleanAlt(alt: unknown): string {
  const a = typeof alt === "string" ? alt.trim() : "";
  if (a.length > MAX_ALT_LENGTH) throw new ImageError("bad_alt");
  return a;
}

/** Bit에 이미지 추가. 4장 검사와 순서 매기기는 한 트랜잭션에서 (D2). Bit가 없으면 not_found. */
export async function addBitImage(bitId: string, file: Buffer, alt: unknown): Promise<BitImageView> {
  const cleanedAlt = cleanAlt(alt);
  const { data, width, height } = await processImage(file);
  return prisma.$transaction(async (tx) => {
    // Bit 행을 잠가 동시에 올린 요청이 4장 검사·order를 같이 읽지 않게 한다 (READ COMMITTED에서 직렬화)
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM bits WHERE id = ${bitId} FOR UPDATE`;
    if (!locked.length) throw new ImageError("not_found");
    const existing = await tx.bitImage.findMany({ where: { bitId }, select: { order: true } });
    if (existing.length >= MAX_IMAGES_PER_BIT) throw new ImageError("too_many");
    const order = existing.reduce((m, x) => Math.max(m, x.order), -1) + 1;
    return tx.bitImage.create({
      data: { bitId, data: new Uint8Array(data), width, height, alt: cleanedAlt, order },
      select: { id: true, width: true, height: true, alt: true },
    });
  });
}

/** 이미지 삭제. 그 Bit 소속이 아니면 false (D8). */
export async function deleteBitImage(bitId: string, imageId: string): Promise<boolean> {
  const { count } = await prisma.bitImage.deleteMany({ where: { id: imageId, bitId } });
  return count > 0;
}

/** 이미지의 공개 여부 (바이트는 읽지 않는다) */
export async function getImageInfo(id: string): Promise<{ mime: string; isPrivate: boolean } | null> {
  const row = await prisma.bitImage.findUnique({ where: { id }, select: { mime: true, bit: { select: { private: true } } } });
  return row ? { mime: row.mime, isPrivate: row.bit.private } : null;
}

/** 이미지 바이트 (/api/images/<id> 에서 볼 수 있다고 확인한 뒤에만). 전역 omit 대신 여기서만 data를 고른다 */
export async function getImageData(id: string): Promise<Uint8Array | null> {
  const row = await prisma.bitImage.findUnique({ where: { id }, select: { data: true } });
  return row?.data ?? null;
}
