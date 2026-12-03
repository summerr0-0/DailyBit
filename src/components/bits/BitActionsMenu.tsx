"use client";

import { useRef, useState } from "react";
import { ACCEPT_IMAGES, uploadMany } from "@/lib/client-image";
import { MAX_IMAGES_PER_BIT } from "@/lib/image-view";
import { useRouter } from "next/navigation";
import { Menu } from "@base-ui/react/menu";
import { MoreHorizontal } from "lucide-react";

type Props = { bitId: string; pinned?: boolean; isPrivate?: boolean; imageCount?: number };

export function BitActionsMenu({ bitId, pinned = false, isPrivate = false, imageCount = 0 }: Props) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [privating, setPrivating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const room = Math.max(0, MAX_IMAGES_PER_BIT - imageCount);

  // 이미 쓴 Bit에 이미지 붙이기 (spec: bit-images D3)
  async function handleFiles(files: FileList | null) {
    if (!files?.length || uploading) return;
    setUploading(true);
    const { messages } = await uploadMany(bitId, Array.from(files), room);
    setUploading(false);
    if (fileInput.current) fileInput.current.value = "";
    if (messages.length) window.alert(messages.join("\n"));
    router.refresh();
  }

  async function handleDelete() {
    if (deleting) return;
    if (!window.confirm("Delete this Bit?")) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/bits/${bitId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      router.refresh();
    } catch {
      setDeleting(false);
      window.alert("Failed to delete. Please try again.");
    }
  }

  async function handlePin() {
    if (pinning) return;
    setPinning(true);
    try {
      const res = await fetch(`/api/bits/${bitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pin" }),
      });
      if (res.ok) router.refresh();
    } finally {
      setPinning(false);
    }
  }

  async function handlePrivate() {
    if (privating) return;
    setPrivating(true);
    try {
      const res = await fetch(`/api/bits/${bitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "private" }),
      });
      if (res.ok) router.refresh();
    } finally {
      setPrivating(false);
    }
  }

  return (
    <>
    <input ref={fileInput} type="file" accept={ACCEPT_IMAGES} multiple hidden aria-label="Add images" onChange={(e) => void handleFiles(e.target.files)} />
    <Menu.Root>
      <Menu.Trigger
        aria-label="Bit menu"
        className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-20">
          <Menu.Popup className="min-w-32 overflow-hidden rounded-md border border-border bg-background py-1 shadow-md outline-none">
            <Menu.Item
              onClick={handlePrivate}
              disabled={privating}
              className="cursor-pointer select-none px-3 py-2 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted"
            >
              {isPrivate ? "Make public" : "Make private"}
            </Menu.Item>
            {room > 0 && (
              <Menu.Item
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className="cursor-pointer select-none px-3 py-2 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted"
              >
                {uploading ? "Uploading..." : "Add image"}
              </Menu.Item>
            )}
            <Menu.Item
              onClick={handlePin}
              disabled={pinning}
              className="cursor-pointer select-none px-3 py-2 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted"
            >
              {pinned ? "Unpin" : "Pin"}
            </Menu.Item>
            <Menu.Item
              onClick={handleDelete}
              disabled={deleting}
              className="cursor-pointer select-none px-3 py-2 text-sm text-destructive outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted"
            >
              Delete
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
    </>
  );
}
