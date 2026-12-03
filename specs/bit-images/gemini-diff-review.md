제시된 diff와 기획서 기준으로 **버그, 미처리 엣지케이스, 보안, 불필요한 복잡성** 관점에서 8건을 정리했습니다.

---

### 1. [높음 / 버그] `BitComposer` 공개 전환 `PATCH` 실패 미처리 및 토글 방식의 상태 불일치
- 대상: [BitComposer.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitComposer.tsx)
- `submit()` 마지막의 `PATCH /api/bits/${bitId}`(`{ action: "private" }`)가 `res.ok`를 검사하지 않습니다. 요청이 실패해도 폼이 초기화되어 정상 게시된 것처럼 보이지만 실제 Bit는 비공개로 남습니다.
- `{ action: "private" }`가 명시적 값(`{ private: false }`)이 아닌 **토글**이라서, 이미지 부분 실패 후 `router.refresh()`로 피드에 보인 비공개 Bit를 사용자가 메뉴에서 먼저 공개로 전환한 뒤 작성창에서 `Retry`를 누르면 오히려 다시 비공개로 바뀝니다.
- `PATCH` 실패를 예외 처리하더라도 그 시점에는 이미 업로드된 `files`와 `pendingBitId`가 정리되지 않은 상태라, 재시도 시 이미지가 중복 업로드되거나 새 Bit가 중복 생성될 수 있습니다. 공개 전환 API에 명시적 상태 지정 또는 단계별 상태 정리가 필요합니다.

### 2. [높음 / 버그·엣지케이스] `addBitImage`의 4장 제한·`order` 부여 동시성 경쟁 조건
- 대상: [images.ts](file:///Users/jeong-ilin/study/dailybit/src/lib/images.ts), [schema.prisma](file:///Users/jeong-ilin/study/dailybit/prisma/schema.prisma)
- PostgreSQL 기본 격리 수준(`READ COMMITTED`)에서는 `$transaction` 안에 `findMany` → `create`를 넣어도 동시 요청을 직렬화하지 못합니다.
- 멀티 탭이나 동시 요청이 들어오면 두 트랜잭션이 동일한 `existing.length`(예: 3)와 최대 `order`를 동시에 읽어 **5장 이상 저장**되거나 **중복 `order`**가 들어갈 수 있습니다(`@@index([bitId, order])`만 있고 유니크 제약 없음).
- 트랜잭션 시작 시 부모 `bits` 행에 `SELECT ... FOR UPDATE` 잠금을 걸거나 `Serializable` 격리 수준(+ 재시도)을 적용해야 스펙 D2의 트랜잭션 보장이 실제로 작동합니다.

### 3. [중간 / 버그·엣지케이스] `BitComposer` 재시도(`pendingBitId`) 상태의 탈출 불가·본문 유실 및 제출 중 조작
- 대상: [BitComposer.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitComposer.tsx)
- `pendingBitId !== null` 상태에서 `RichTextarea`가 비활성화되지 않아 본문을 고칠 수 있지만, `Retry` 시 본문 업데이트 요청을 보내지 않아 수정 내용이 조용히 버려집니다.
- `pendingBitId`를 취소/초기화하는 수단이 없어, 사용자가 피드에서 해당 비공개 Bit를 삭제하면 새로고침하기 전까지 작성창이 404 상태에 갇힙니다.
- `submitting === true`인 동안 미리보기의 `×` 삭제 버튼과 `Image` / `Private` 버튼이 막히지 않아, 업로드 도중 파일을 추가·삭제해도 클로저의 이전 `files`로 업로드가 진행되고 완료 시 새로 추가한 파일까지 `setFiles([])`로 지워집니다.

### 4. [중간 / 버그·엣지케이스] `shrinkForUpload`의 극단 비율 0px, 4MB 초과 폴백, 불필요한 GIF 재압축
- 대상: [client-image.ts](file:///Users/jeong-ilin/study/dailybit/src/lib/client-image.ts)
- 극단적인 비율(예: `10000×1`) 이미지에서 `Math.round(bmp.height * scale)`이 `0`이 되어 `canvas.toBlob`이 `null`을 반환하고 축소 없이 원본이 그대로 올라갑니다(`Math.max(1, ...)` 필요).
- 품질 `0.7`까지 줄여도 4MB를 넘으면 더 큰 원본 `file`을 그대로 반환해 Vercel 4.5MB 본문 제한(413, 비-JSON 응답)에 걸리며, 크기 초과 이유 대신 일반 오류(`"Upload failed."`)만 표시됩니다.
- `scale === 1 && file.size <= MAX_BYTES && file.type !== "image/gif"` 때문에 이미 2000px·4MB 이하인 GIF도 강제로 흰 배경 JPEG(0.9)로 손실 변환한 뒤 서버에서 다시 WebP로 재압축합니다. 서버(`sharp`, `animated: false`)가 어차피 첫 프레임만 WebP로 변환하므로 해당 GIF 예외는 투명도·화질만 불필요하게 훼손합니다.

### 5. [중간 / 버그·엣지케이스] `BitImages` 삭제 중복 클릭·예외 미처리 및 `BitActionsMenu` 음수 `room`·진행 상태 누락
- 대상: [BitImages.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitImages.tsx), [BitActionsMenu.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitActionsMenu.tsx)
- `BitImages.remove()`에 `try/catch`와 진행 중 잠금이 없어 네트워크 오류 시 미처리 rejection이 발생하고, `Remove`를 연타하면 두 번째 요청이 404를 받아 삭제 성공 후에도 실패 alert가 뜹니다.
- `BitActionsMenu`의 `const room = 4 - imageCount`가 오래된 props나 동시성으로 음수가 되면 `Array.from(files).slice(0, room)`이 빈 배열이 아니라 끝에서 요소를 자른 배열을 반환합니다(`Math.max(0, ...)` 필요). 또한 `handleFiles`에 `uploading` 재진입 가드가 없고, 메뉴가 닫힌 뒤에는 업로드 진행 중임을 알 수 없습니다.
- `BitImages.add()`에서 `files.length > room`과 `failed > 0`이 동시에 발생하면 두 번째 `setError`가 첫 번째 건너뜀 안내를 덮어씁니다.

### 6. [낮음 / 보안·리소스] 비공개 이미지 404 시에도 매 요청마다 `BYTEA` 전체 조회 및 업로드 전 크기 미검사
- 대상: [images.ts](file:///Users/jeong-ilin/study/dailybit/src/lib/images.ts), [route.ts](file:///Users/jeong-ilin/study/dailybit/src/app/api/images/%5Bid%5D/route.ts), [route.ts](file:///Users/jeong-ilin/study/dailybit/src/app/api/bits/%5Bid%5D/images/route.ts)
- `GET /api/images/[id]`가 `isLoggedIn()` 확인 전에 `getImageForServe`로 `data` 바이트까지 함께 읽습니다. 공개였다가 비공개로 전환된 이미지 URL은 404 응답이 `no-store`라 CDN에 캐시되지 않으므로, 비인증 요청·크롤러가 반복 접근할 때마다 Postgres에서 전체 이미지 바이트를 읽어와 버리게 됩니다(Supabase egress 낭비).
- `POST /api/bits/[id]/images`에서 `await file.arrayBuffer()` 호출 전에 `file.size > MAX_UPLOAD_BYTES`를 먼저 검사하면 초과 파일의 불필요한 메모리 할당을 막을 수 있습니다.

### 7. [낮음 / 버그·메모리] `BitComposer` 언마운트 시 Object URL 미해제
- 대상: [BitComposer.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitComposer.tsx)
- `addFiles`에서 `URL.createObjectURL(file)`로 만든 미리보기 URL을 개별 제거·제출 시에만 해제하고, 이미지를 첨부한 채 다른 경로로 이동(언마운트)할 때 해제하는 `useEffect` cleanup이 없습니다.

### 8. [낮음 / 불필요한 복잡성] 업로드 로직·상수 3중 중복 및 무관한 파일 포함
- 대상: [BitComposer.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitComposer.tsx), [BitImages.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitImages.tsx), [BitActionsMenu.tsx](file:///Users/jeong-ilin/study/dailybit/src/components/bits/BitActionsMenu.tsx), [worklog.md](file:///Users/jeong-ilin/study/dailybit/specs/internal-thread-links/worklog.md)
- 최대 개수(`4` / `MAX_IMAGES`)와 다중 파일 순차 업로드·개수 제한·오류 수집·`router.refresh()` 흐름이 세 컴포넌트에 중복 구현되어 있고 오류 UX(`setError` vs `window.alert`)도 제각각입니다. 상수는 [image-view.ts](file:///Users/jeong-ilin/study/dailybit/src/lib/image-view.ts)에서 공유하고 기존 Bit 업로드 헬퍼를 하나로 통합하는 편이 안전합니다.
- 스펙 D3에 없는 `BitImages`의 `canAdd` 경로가 Thread 화면용으로 추가되어 업로드 진입점이 3개로 늘어났습니다.
- 이번 기능과 무관한 [worklog.md](file:///Users/jeong-ilin/study/dailybit/specs/internal-thread-links/worklog.md) 수정이 diff에 섞여 있습니다.
