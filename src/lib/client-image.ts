// 브라우저에서 올리기 전에 이미지를 줄인다 (Vercel 요청 4.5MB 제한, spec: bit-images D2)
const MAX_SIDE = 2000;
const MAX_BYTES = 4 * 1024 * 1024;

export const ACCEPT_IMAGES = "image/png,image/jpeg,image/webp,image/gif";

/** 긴 변 2000px 이하 JPEG로. 줄일 필요가 없거나 브라우저가 못 그리면 원본 그대로 (서버가 다시 검사한다). */
export async function shrinkForUpload(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size <= MAX_BYTES) {
    bmp.close();
    return file; // 줄일 필요 없음 (GIF 첫 프레임·투명도는 서버가 처리)
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bmp.close();
    return file;
  }
  ctx.fillStyle = "#fff"; // 투명 PNG가 JPEG에서 검게 되지 않게
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  for (const q of [0.9, 0.8, 0.7]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  if (file.size <= MAX_BYTES) return file;
  throw new Error("Image is too large (over 4MB even after shrinking).");
}

/** Bit에 이미지 1장 올리기. 실패하면 서버 메시지로 Error. */
export async function uploadBitImage(bitId: string, file: File, alt = ""): Promise<void> {
  const body = new FormData();
  body.append("file", await shrinkForUpload(file), file.name);
  if (alt) body.append("alt", alt);
  const res = await fetch(`/api/bits/${bitId}/images`, { method: "POST", body });
  if (!res.ok) {
    if (res.status === 413) throw new Error("Image is too large.");
    const msg = await res.json().then((j: { error?: string }) => j.error).catch(() => undefined);
    throw new Error(msg ?? "Upload failed.");
  }
}

/** 이미 있는 Bit에 여러 장을 차례로 올린다. 자리(room)가 모자라면 넘친 만큼 건너뛴다. 실패한 파일과 안내 문구를 돌려준다. */
export async function uploadMany<T extends File | { file: File }>(bitId: string, items: T[], room: number): Promise<{ failed: T[]; messages: string[] }> {
  const take = items.slice(0, Math.max(0, room));
  const failed: T[] = [];
  const messages: string[] = [];
  for (const it of take) {
    try {
      await uploadBitImage(bitId, it instanceof File ? it : it.file);
    } catch (e) {
      failed.push(it);
      messages.push(e instanceof Error ? e.message : "Upload failed.");
    }
  }
  if (items.length > take.length) messages.push(`Up to 4 images per Bit — ${items.length - take.length} skipped.`);
  if (failed.length) messages.unshift(`${failed.length} image${failed.length > 1 ? "s" : ""} failed to upload.`);
  return { failed, messages: [...new Set(messages)] };
}
