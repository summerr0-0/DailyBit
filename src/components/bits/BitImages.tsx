"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { altText, MAX_IMAGES_PER_BIT as MAX_IMAGES, type BitImageView } from "@/lib/image-view";
import { ACCEPT_IMAGES, uploadMany } from "@/lib/client-image";

/** 여러 장일 때 칸 배치: 1장 전체 폭, 2장 2열, 3장 첫 장 전체 폭 + 2열, 4장 2×2 (spec: bit-images D4) */
export function imageLayout(count: number): ("full" | "half")[] {
  if (count <= 1) return count ? ["full"] : [];
  if (count === 3) return ["full", "half", "half"];
  return Array.from({ length: count }, () => "half" as const);
}

type Props = { bitId: string; images: BitImageView[]; editable?: boolean; canAdd?: boolean };

export function BitImages({ bitId, images, editable = false, canAdd = false }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const layout = imageLayout(images.length);
  const single = images.length === 1;

  async function add(files: FileList | null) {
    if (!files?.length || busy) return;
    setBusy(true);
    setError(null);
    const { messages } = await uploadMany(bitId, Array.from(files), MAX_IMAGES - images.length);
    if (messages.length) setError(messages.join(" "));
    setBusy(false);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  async function remove(imageId: string) {
    if (removing || !window.confirm("Remove this image?")) return;
    setRemoving(imageId);
    try {
      const res = await fetch(`/api/bits/${bitId}/images/${imageId}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) setError("Failed to remove the image. Please try again.");
    } catch {
      setError("Failed to remove the image. Please try again.");
    } finally {
      setRemoving(null);
      router.refresh();
    }
  }

  if (!images.length && !(editable && canAdd)) return null;

  return (
    <div style={{ marginTop: "10px" }}>
      {images.length > 0 && (
        <div data-testid="bit-images" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
          {images.map((img, i) => (
            <div key={img.id} style={{ position: "relative", gridColumn: layout[i] === "full" ? "1 / -1" : undefined }}>
              <a href={`/api/images/${img.id}`} target="_blank" rel="noreferrer" title="Open full size">
                {/* next/image는 비공개 이미지에 쿠키를 안 보내서 일반 img를 쓴다 (D4) */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/images/${img.id}`}
                  alt={altText(img.alt)}
                  width={img.width}
                  height={img.height}
                  loading="lazy"
                  style={{
                    display: "block",
                    width: "100%",
                    height: single ? "auto" : undefined,
                    maxHeight: single ? "560px" : undefined,
                    aspectRatio: single ? `${img.width} / ${img.height}` : "4 / 3",
                    objectFit: single ? "contain" : "cover",
                    background: "#F4EEE4",
                    borderRadius: "12px",
                    border: "1px solid #E8E1D2",
                  }}
                />
              </a>
              {editable && (
                <button
                  type="button"
                  onClick={() => void remove(img.id)}
                  disabled={removing !== null}
                  aria-label="Remove image"
                  style={{
                    position: "absolute", top: "6px", right: "6px", fontSize: "11.5px", fontWeight: 600,
                    padding: "3px 8px", borderRadius: "999px", border: "1px solid #E0D6C4",
                    background: "rgba(255,253,248,0.92)", color: "#9C4A1A", cursor: "pointer", fontFamily: "inherit",
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {editable && canAdd && images.length < MAX_IMAGES && (
        <div style={{ marginTop: images.length ? "8px" : 0 }}>
          <input ref={input} type="file" accept={ACCEPT_IMAGES} multiple hidden onChange={(e) => void add(e.target.files)} aria-label="Add images" />
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            style={{
              fontSize: "12px", fontWeight: 600, padding: "5px 10px", borderRadius: "999px",
              border: "1px dashed #E0D6C4", background: "transparent", color: "#B4AB97",
              cursor: busy ? "wait" : "pointer", fontFamily: "inherit",
            }}
          >
            {busy ? "Uploading..." : `+ Add image (${images.length}/${MAX_IMAGES})`}
          </button>
        </div>
      )}
      {error && <p style={{ fontSize: "12px", color: "#C0392B", marginTop: "6px" }}>{error}</p>}
    </div>
  );
}
