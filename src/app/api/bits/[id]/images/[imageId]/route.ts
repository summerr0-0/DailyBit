import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { deleteBitImage } from "@/lib/images";

// Bit 이미지 삭제 (오너). 그 Bit 소속이 아니면 404 (spec: bit-images D8)
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const authError = await requireAuth();
  if (authError) return authError;
  const { id, imageId } = await params;
  const ok = await deleteBitImage(id, imageId);
  if (!ok) return NextResponse.json({ error: "Image not found." }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}
