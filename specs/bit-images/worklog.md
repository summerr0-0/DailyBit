# Bit 이미지 첨부 — worklog (2026-12-03)

- 사용자 "1번"(이미지 기능 만들기) → 기획서 → Gemini 기획 리뷰 11건 중 10건 반영 → 사용자 승인("ㅇㅇㅇ").
- 옛 `omc ask gemini`·`gemini` CLI는 더 이상 안 됨(Code Assist 개인 등급 종료) → `agy -p … --model "Gemini 4 Neon (High)"`로 리뷰.
- 스펙과 다른 점: Thread 페이지에는 Bit 메뉴가 없어서 오너에게 Bit 아래 "+ Add image" 버튼을 둠(`BitImages canAdd`). 피드·태그 페이지는 메뉴의 "Add image".
- 공개 전환 API: `PATCH /api/bits/:id { action: "private", value: boolean }` — value가 있으면 그 값으로, 없으면 예전처럼 토글(기존 메뉴 호환).

## 운영 DB (머지 전, 사용자 승인 후)
`prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` 결과는 CREATE TABLE `bit_images` + 인덱스 + FK(ON DELETE CASCADE)뿐(추가만). 다른 테이블처럼 RLS 켬.

## Gemini diff 리뷰 (gemini-diff-review.md) — 8건 모두 반영
- #1 공개 전환 PATCH 미검사·토글 → 값으로 지정(`value: false`), 실패 시 "still private" 안내.
- #2 4장·order 동시성 → 트랜잭션 안에서 `SELECT … FROM bits … FOR UPDATE`로 Bit 행 잠금.
- #3 재시도 상태 → 재시도 중 글 수정 막음, Discard 버튼, 글이 지워졌으면 처음부터, 올리는 중 버튼 잠금.
- #4 축소 → 0px 방지, 4MB 넘으면 안내와 함께 중단, 작은 GIF는 그대로(서버가 첫 프레임).
- #5 삭제 연타·예외, 음수 room, 업로드 중복 → 잠금·try/catch·`Math.max(0, …)`, 오류 문구 합침.
- #6 막힌 요청도 바이트를 읽음 → 공개 여부 먼저(`getImageInfo`), 볼 수 있을 때만 `getImageData`. 업로드는 `file.size`로 먼저 거름.
- #7 미리보기 주소 해제 → 화면을 떠날 때도 해제.
- #8 중복 → 상수 `MAX_IMAGES_PER_BIT`(image-view.ts) 공유, 여러 장 올리기 `uploadMany` 하나로.

## 검증
tsc, eslint, vitest 415(새로: images 변환·방향·형식·4장·order·잠금, 이미지 API 캐시·비공개, 업로드 API, 카드 레이아웃·alt·Remove, 작성창 비공개→공개·재시도), `pnpm build`. e2e는 운영 DB에 테이블이 생긴 뒤 CI에서.
