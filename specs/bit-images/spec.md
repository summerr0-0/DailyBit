# Spec: bit-images (Bit에 이미지 첨부)

## Meta
- **Created**: 2026-12-03 · **Status**: approved 2026-12-03 (사용자 "ㅇㅇㅇ") · Gemini 기획 리뷰 11건 중 10건 반영(`gemini-spec-review.md`) · 구현 기록 `worklog.md`
- 계기: Band Up 프로젝트 Thread에 화면 캡처 3장(AI 해설 / AI 문제 만들기 / 시험 화면)을 붙이고 싶음. 지금 Bit는 글자만 된다.

## Goal
Irin이 Bit에 이미지를 몇 장 붙이고, 방문자는 Bit 글 아래에서 그 이미지를 본다.

## Decisions (제안 — 승인 필요, Gemini 리뷰 반영)
- D1 **저장 위치: Postgres(Supabase DB)에 바이트로 저장** (`BitImage.data Bytes`). 새 서비스·키·대시보드 설정이 없다. 1인 블로그라 이미지 수가 적고, WebP로 줄여 장당 보통 100~300KB. Supabase 무료 DB 500MB 안에서 충분.
  - 대안: Supabase Storage / Vercel Blob — 더 정석이지만 키 발급과 Vercel 환경변수 설정을 사용자가 해야 함. 이미지 주소는 `/api/images/<id>` 하나로만 나가서 나중에 옮기기 쉽다.
- D2 **한 Bit에 최대 4장.** png/jpeg/webp/gif(첫 프레임).
  - Vercel 요청 본문 4.5MB 제한 때문에 **브라우저에서 먼저 줄인다**: canvas로 긴 변 2000px 이하 JPEG(0.9)로 만든 뒤 올림. 서버 상한은 4MB(넘으면 400).
  - 서버(sharp): 형식은 Content-Type이 아니라 `metadata()`(매직 바이트)로 확인, `limitInputPixels` 40MP, `.rotate()`로 방향 맞춘 뒤 긴 변 1600px 이하 WebP(quality 82), 메타데이터(EXIF·위치) 제거.
  - 4장 검사와 `order` 부여(`max(order)+1`)는 한 트랜잭션에서.
- D3 **붙이는 곳 두 군데**
  - 새 Bit 작성창(BitComposer)의 "Image" 버튼 → 여러 장 선택 → 미리보기(장마다 빼기) → Post.
    - 이미지가 있으면 Bit를 **먼저 비공개로 만들고**, 이미지가 다 올라가면 사용자가 고른 공개 여부로 바꾼다. 일부 실패하면 작성창에 실패한 이미지와 "다시 올리기"가 남고, 글은 비공개로 남아 반쯤 된 글이 피드에 보이지 않는다.
  - 이미 있는 Bit의 메뉴(BitActionsMenu, 오너만)에 "Add image"(여러 장 선택) / 이미지 위 "Remove"(확인창 후 삭제). Band Up Thread처럼 이미 쓴 글에 붙이기 위해.
- D4 **보이는 방식** (Bit 글 아래, 일반 `<img>` — `next/image`는 비공개 이미지에 쿠키가 안 가서 쓰지 않는다. 이미 1600px WebP라 최적화도 필요 없음)
  - 1장: 전체 폭, 원래 비율, 최대 높이 560px(넘으면 contain).
  - 2장: 2열. 3장: 첫 장 전체 폭 + 아래 2열. 4장: 2×2.
  - 여러 장일 때 칸은 4:3 비율로 맞추고 `object-fit: cover`. width/height 저장해서 로딩 중 레이아웃이 흔들리지 않게.
  - 누르면 원본(1600px)을 새 탭으로.
- D5 **대체 글(alt)**: 올릴 때 선택 입력. 앞뒤 공백 제거, 200자 넘으면 400. 비어 있으면 **화면에 그릴 때** `"Image"`로 채운다(DB에는 빈 값). 올린 뒤 alt 고치기는 이번 범위 밖.
- D6 **이미지 주소 `/api/images/<id>`와 캐시**
  - DB에서 이미지와 Bit 공개 여부를 먼저 본다. 공개면 쿠키·세션을 읽지 않고 `Cache-Control: public, max-age=300, s-maxage=3600` (Bit를 나중에 비공개로 바꿔도 최대 1시간 안에 캐시가 풀림 — 1년 immutable은 쓰지 않는다).
  - 비공개면 그때만 오너인지 확인 → 아니면 404, 오너면 `private, no-store`.
  - 헤더: `Content-Type: image/webp`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`.
- D7 이미지는 500자에 안 들어간다. **글 없이 이미지만 있는 Bit는 안 됨**(지금처럼 글 1자 이상). Garden 점수 그대로.
- D8 Bit 삭제 시 이미지도 삭제(onDelete: Cascade). `DELETE /api/bits/:id/images/:imageId`는 이미지가 그 Bit 소속인지 확인.
- D9 **`data` 실수로 읽기 방지**: Prisma 클라이언트에 전역 `omit: { bitImage: { data: true } }`를 걸고, 바이트가 필요한 `/api/images/<id>` 한 곳에서만 `omit: { data: false }`로 읽는다.

## Data
```prisma
model BitImage {
  id        String   @id @default(cuid())
  bitId     String
  bit       Bit      @relation(fields: [bitId], references: [id], onDelete: Cascade)
  data      Bytes
  mime      String   @default("image/webp")
  width     Int
  height    Int
  alt       String   @default("") @db.VarChar(200)
  order     Int      @default(0)
  createdAt DateTime @default(now())
  @@index([bitId, order])
  @@map("bit_images")
}
```
- 피드·Thread 조회는 `images: { select: { id, width, height, alt }, orderBy: { order } }`.
- 운영 DB 반영: 새 테이블만 추가(additive). 이 저장소는 migrations 폴더 없이 `schema.prisma`가 기준이고 운영 반영은 `prisma migrate diff … | prisma db execute`로 해 왔다(Gemini의 마이그레이션 이력 지적은 해당 없음). 머지 전에 사용자 승인 후 적용.

## API
- `POST /api/bits/:id/images` (오너) multipart `file`, `alt?` → 변환·저장 → `{ id, width, height, alt }`. 4장 초과·형식·크기·alt 길이 오류는 400.
- `DELETE /api/bits/:id/images/:imageId` (오너) → 204.
- `GET /api/images/:id` → WebP 바이트 (D6).

## Out of scope
- 이미지 편집·자르기, 드래그로 순서 바꾸기, 붙여넣기(Ctrl+V) 업로드, 댓글 이미지, 외부 저장소 이전.

## Tests
- 단위: 변환(방향 보정, 긴 변 1600 이하, WebP, 메타데이터 제거, 픽셀 상한), 매직 바이트로 형식 거부, 4장 제한·order, 비공개 이미지 404·공개 캐시 헤더, 다른 Bit의 이미지 삭제 거부, 목록 조회에 data 미포함.
- 컴포넌트: BitCard 1·2·3·4장 레이아웃, alt 기본값, 작성창 부분 실패 시 다시 올리기.
- e2e: 오너 로그인 → Bit 작성 + 이미지 1장 → 피드에 보임 → 이미지 삭제.

## Rollout
1. 스펙 승인 → `/gemini-review` 반영 → `feature/bit-images` 브랜치 구현 → 테스트 → diff 리뷰 → worklog → PR.
2. 머지 전 운영 DB에 테이블 추가(사용자 승인).
3. 머지·배포 뒤 Band Up Thread에 캡처 3장 붙이기: 1번 글(소개) 아래 시험 화면, 2번 글(AI 피드백·문제 생성) 아래 AI 해설·AI 문제 만들기.
