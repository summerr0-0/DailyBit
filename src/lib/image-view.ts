// 브라우저·서버 공용: Bit 이미지 정보와 alt 규칙 (spec: bit-images). 서버 전용 처리는 lib/images.ts
/** 한 Bit에 붙일 수 있는 이미지 수 (D2) */
export const MAX_IMAGES_PER_BIT = 4;

export type BitImageView = { id: string; width: number; height: number; alt: string };

/** 화면에 그릴 alt — 비어 있으면 "Image" (D5) */
export const altText = (alt: string) => alt.trim() || "Image";
