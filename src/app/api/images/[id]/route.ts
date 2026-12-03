import { isLoggedIn } from "@/lib/auth";
import { getImageData, getImageInfo } from "@/lib/images";

// Bit 이미지 바이트 (spec: bit-images D6)
// 공개 Bit면 쿠키를 읽지 않고 CDN 캐시 1시간(비공개 전환이 1시간 안에 반영되게). 비공개면 오너만, 캐시 없음.
// 볼 수 있는지 먼저 확인하고 그다음에만 바이트를 읽는다 (막힌 요청이 DB에서 이미지를 읽지 않게)
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const info = await getImageInfo(id);
  if (!info) return notFound();
  if (info.isPrivate && !(await isLoggedIn())) return notFound();
  const data = await getImageData(id);
  if (!data) return notFound();
  return new Response(Buffer.from(data), {
    headers: {
      "Content-Type": info.mime,
      "Content-Length": String(data.byteLength),
      "Cache-Control": info.isPrivate ? "private, no-store" : "public, max-age=300, s-maxage=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
