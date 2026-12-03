import Link from "next/link";
import { renderBitContent } from "./bit-content";
import type { BitWithAuthor } from "@/lib/bits";
import type { LinkTargets } from "@/lib/wiki-links";
import { RebitButton } from "./RebitButton";
import { LikeButton } from "./LikeButton";
import { CommentSection } from "./CommentSection";
import { ThreadReplyButton } from "./ThreadReplyButton";
import { BitImages } from "./BitImages";

type Props = { bit: BitWithAuthor; isLoggedIn?: boolean; links?: LinkTargets };

export function BitCard({ bit, isLoggedIn = false, links }: Props) {
  return (
    <article
      style={{
        background: "#FFFDF8",
        border: "1px solid #E8E1D2",
        borderRadius: "18px",
        padding: "18px 20px",
        boxShadow: "0 1px 2px rgba(60,50,30,0.03)",
        animation: "dbFade 0.3s ease both",
        transition: "border-color 0.15s, box-shadow 0.15s",
      }}
      className="hover:[border-color:#E8C9A5] hover:[box-shadow:0_4px_16px_rgba(60,50,30,0.07)]"
    >
      <div style={{ fontSize: "13px", color: "#A89E89", display: "flex", alignItems: "center", gap: "6px" }}>
        <span>{bit.createdAtLabel}</span>
        {bit.pinned && (
          <span style={{ color: "#D4A017", fontWeight: 600 }}>· Pinned</span>
        )}
        {bit.private && (
          <span style={{
            display: "inline-flex", alignItems: "center", gap: "3px",
            background: "#F4EEE4", color: "#9C4A1A", fontSize: "11px",
            fontWeight: 600, borderRadius: "6px", padding: "1px 6px",
          }}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/>
            </svg>
            Private
          </span>
        )}
      </div>

      {bit.thread && (
        <Link
          href={`/threads/${bit.thread.id}`}
          style={{ display: "block", fontSize: "12.5px", color: "#C96820", fontWeight: 600, marginTop: "4px", textDecoration: "none" }}
        >
          Thread: {bit.thread.title}
          {bit.thread.bitCount && bit.thread.bitCount > 1 ? ` · ${bit.thread.bitCount} bits →` : " →"}
        </Link>
      )}

      <p style={{ marginTop: "5px", fontSize: "15.5px", lineHeight: 1.68, color: "#33302A", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        {renderBitContent(bit.content, links)}
      </p>

      <BitImages bitId={bit.id} images={bit.images} editable={isLoggedIn} />

      {/* Action bar — flex-wrap so comment panel falls to next row */}
      <div style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "4px",
        marginTop: "12px",
        paddingTop: "10px",
        borderTop: "1px solid #F4EEE4",
      }}>
        <LikeButton bitId={bit.id} likeCount={bit.likeCount} />
        <RebitButton bitId={bit.id} rebitCount={bit.rebitCount} isLoggedIn={isLoggedIn} />
        <CommentSection bitId={bit.id} commentCount={bit.commentCount} isLoggedIn={isLoggedIn} />
        {isLoggedIn && <ThreadReplyButton bitId={bit.id} hasThread={bit.thread !== null} defaultTitle={Array.from(bit.content.replace(/\s+/g, " ").trim()).slice(0, 60).join("")} />}
      </div>
    </article>
  );
}
