import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { addBitImage, ImageError, MAX_IMAGES_PER_BIT, MAX_ALT_LENGTH, MAX_UPLOAD_BYTES } from "@/lib/images";

// Bit에 이미지 1장 추가 (오너, spec: bit-images)
const MESSAGES: Record<ImageError["code"], [number, string]> = {
  too_large: [400, "Image must be 4MB or smaller."],
  bad_format: [400, "Use a PNG, JPEG, WebP or GIF image."],
  too_many: [400, `Up to ${MAX_IMAGES_PER_BIT} images per Bit.`],
  bad_alt: [400, `Alt text must be ${MAX_ALT_LENGTH} characters or fewer.`],
  not_found: [404, "Bit not found."],
};

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAuth();
  if (authError) return authError;
  const { id } = await params;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Send the image as multipart form data." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) return NextResponse.json({ error: "No image file." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: MESSAGES.too_large[1] }, { status: 400 });

  try {
    const image = await addBitImage(id, Buffer.from(await file.arrayBuffer()), form.get("alt"));
    return NextResponse.json(image, { status: 201 });
  } catch (e) {
    if (e instanceof ImageError) {
      const [status, error] = MESSAGES[e.code];
      return NextResponse.json({ error }, { status });
    }
    console.error(`이미지 추가 실패 (bit=${id}):`, e);
    return NextResponse.json({ error: "Failed to add the image." }, { status: 500 });
  }
}
