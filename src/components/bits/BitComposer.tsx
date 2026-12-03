"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { RichTextarea } from "./RichTextarea";
import { ACCEPT_IMAGES, uploadMany } from "@/lib/client-image";
import { MAX_IMAGES_PER_BIT as MAX_IMAGES } from "@/lib/image-view";
/** 고른 이미지와 미리보기 주소 (빼거나 다 올리거나 화면을 떠나면 주소 해제) */
type Picked = { file: File; url: string };
const MAX_LENGTH = 500;
const WARN_THRESHOLD = MAX_LENGTH - 50;

export function BitComposer() {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 붙일 이미지 (spec: bit-images D3). 올리다 실패하면 pendingBitId 에 글을 남겨 두고 실패한 것만 다시 올린다
  const [files, setFiles] = useState<Picked[]>([]);
  const [pendingBitId, setPendingBitId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const latestFiles = useRef<Picked[]>([]);
  useEffect(() => {
    latestFiles.current = files;
  }, [files]);
  useEffect(() => () => latestFiles.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  const isEmpty = content.trim().length === 0;
  const isOverLimit = content.length > MAX_LENGTH;
  const isNearLimit = !isOverLimit && content.length >= WARN_THRESHOLD;
  const canSubmit = (pendingBitId !== null || (!isEmpty && !isOverLimit)) && !submitting;

  function reset() {
    files.forEach((f) => URL.revokeObjectURL(f.url));
    setContent("");
    setIsPrivate(false);
    setFiles([]);
    setPendingBitId(null);
  }

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      let bitId = pendingBitId;
      const heldPrivate = pendingBitId !== null || files.length > 0;
      if (!bitId) {
        // 이미지가 있으면 먼저 비공개로 만들고 다 올라간 뒤 공개로 바꾼다 — 반쯤 된 글이 피드에 안 보이게 (D3)
        const res = await fetch("/api/bits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content, private: isPrivate || files.length > 0 }),
        });
        if (!res.ok) throw new Error("request failed");
        bitId = ((await res.json()) as { id: string }).id;
      }
      if (files.length) {
        const { failed, messages } = await uploadMany(bitId, files, MAX_IMAGES);
        if (messages.includes("Bit not found.")) {
          // 그사이 글이 지워졌다 — 다시 처음부터 쓰게 한다
          setPendingBitId(null);
          setError("The Bit was deleted. Post again.");
          return;
        }
        if (failed.length) {
          setPendingBitId(bitId);
          files.filter((f) => !failed.includes(f)).forEach((f) => URL.revokeObjectURL(f.url));
          setFiles(failed);
          setError(`${messages.join(" ")} The Bit is saved as private — press Retry, or Discard to stop here.`);
          router.refresh();
          return;
        }
      }
      let note: string | null = null;
      if (heldPrivate && !isPrivate) {
        // 이미지 때문에 잠깐 비공개로 둔 글을 원래 고른 대로 공개 (토글이 아니라 값으로)
        const res = await fetch(`/api/bits/${bitId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "private", value: false }),
        }).catch(() => null);
        if (!res?.ok) note = "Posted, but it's still private — use the Bit menu to make it public.";
      }
      reset();
      setError(note);
      router.refresh();
    } catch {
      setError("Failed to post. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  /** 실패한 이미지는 포기하고 여기서 멈춘다 (글은 비공개로 남는다) */
  function discard() {
    reset();
    setError("Stopped. The Bit stays private with the images that did upload.");
    router.refresh();
  }

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const room = MAX_IMAGES - files.length;
    const added = Array.from(list).slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    if (list.length > room) setError(`Up to ${MAX_IMAGES} images per Bit.`);
    setFiles([...files, ...added]);
    if (fileInput.current) fileInput.current.value = "";
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
  }

  const counterClass = isOverLimit
    ? "text-xs text-destructive"
    : isNearLimit
      ? "text-xs text-amber-500"
      : "text-xs text-muted-foreground";

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        background: "#FFFDF8",
        border: "1px solid #E8E1D2",
        borderRadius: "18px",
        padding: "18px 20px",
        boxShadow: "0 1px 2px rgba(60,50,30,0.04)",
      }}
    >
      <div className="space-y-2">
          <RichTextarea
            value={content}
            // 이미지 재시도 중에는 글이 이미 저장돼 있어서 고칠 수 없다
            onChange={pendingBitId ? () => undefined : setContent}
            onKeyDown={handleKeyDown}
            placeholder="What are you learning today? Try #tags, **bold**, # heading, [[link]]"
            rows={6}
            ariaLabel="Bit content"
            className="w-full resize-y bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
            style={{ minHeight: 120 }}
          />

          {files.length > 0 && (
            <div data-testid="composer-images" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}>
              {files.map((f) => (
                <div key={f.url} style={{ position: "relative" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={f.file.name} style={{ width: 84, height: 63, objectFit: "cover", borderRadius: 10, border: "1px solid #E8E1D2", display: "block" }} />
                  <button
                    type="button"
                    aria-label={`Remove ${f.file.name}`}
                    disabled={submitting}
                    onClick={() => {
                      URL.revokeObjectURL(f.url);
                      setFiles(files.filter((x) => x !== f));
                    }}
                    style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 999, border: "1px solid #E0D6C4", background: "#FFFDF8", color: "#9C4A1A", fontSize: 12, lineHeight: "16px", cursor: "pointer" }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Counter + controls + submit */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "10px", borderTop: "1px solid #F0EADC", paddingTop: "13px", gap: "8px" }}>
            <span style={{ fontSize: "12.5px", color: "#B4AB97" }}>
              Type <span style={{ color: "#C96820", fontWeight: 600 }}>#tag</span>
              {" "}· <span className={counterClass}>{content.length}/{MAX_LENGTH}</span>
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <input ref={fileInput} type="file" accept={ACCEPT_IMAGES} multiple hidden aria-label="Attach images" onChange={(e) => addFiles(e.target.files)} />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={files.length >= MAX_IMAGES || pendingBitId !== null || submitting}
                title={`Attach up to ${MAX_IMAGES} images`}
                style={{
                  fontSize: "12px", fontWeight: 600, padding: "5px 10px", borderRadius: "999px",
                  border: "1px solid #E0D6C4", background: "transparent", color: "#B4AB97",
                  cursor: files.length >= MAX_IMAGES ? "not-allowed" : "pointer", fontFamily: "inherit",
                }}
              >
                Image{files.length ? ` ${files.length}/${MAX_IMAGES}` : ""}
              </button>
              {pendingBitId && (
                <button type="button" onClick={discard} disabled={submitting} style={{ fontSize: "12px", fontWeight: 600, padding: "5px 10px", borderRadius: "999px", border: "1px solid #E0D6C4", background: "transparent", color: "#9C4A1A", cursor: "pointer", fontFamily: "inherit" }}>
                  Discard
                </button>
              )}
              <button
                type="button"
                disabled={submitting || pendingBitId !== null}
                onClick={() => setIsPrivate((v) => !v)}
                title={isPrivate ? "Private — only you can see this" : "Public — visible to everyone"}
                style={{
                  display: "inline-flex", alignItems: "center", gap: "4px",
                  fontSize: "12px", fontWeight: 600, padding: "5px 10px",
                  borderRadius: "999px", border: "1px solid",
                  cursor: "pointer", fontFamily: "inherit",
                  background: isPrivate ? "#FEF3E8" : "transparent",
                  borderColor: isPrivate ? "#E8A56A" : "#E0D6C4",
                  color: isPrivate ? "#9C4A1A" : "#B4AB97",
                  transition: "all 0.15s",
                }}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                  {isPrivate
                    ? <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/>
                    : <path d="M12 1C8.676 1 6 3.676 6 7v1H4c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2h-2V7c0-3.324-2.676-6-6-6zm0 2c2.276 0 4 1.724 4 4v1H8V7c0-2.276 1.724-4 4-4zm0 9c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2z"/>
                  }
                </svg>
                {isPrivate ? "Private" : "Public"}
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  fontFamily: "inherit",
                  padding: "9px 20px",
                  borderRadius: "999px",
                  border: "none",
                  cursor: canSubmit ? "pointer" : "not-allowed",
                  background: canSubmit ? "#C96820" : "#E0D6C4",
                  color: canSubmit ? "#fff" : "#B4AB97",
                  transition: "background 0.15s, opacity 0.15s",
                }}
              >
                {submitting ? "Posting..." : pendingBitId ? "Retry" : "Post"}
              </button>
            </div>
          </div>

          {error && <p className="text-xs" style={{ color: "#C0392B" }}>{error}</p>}
      </div>
    </form>
  );
}

