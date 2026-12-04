# Ghi chú học trên code

Mỗi mục nối khái niệm với code, ví dụ, lỗi thường gặp và cách xác minh. Đọc file được liên kết trước khi trình bày; tên hàm/contract có thể thay đổi cùng triển khai.

| Khái niệm                     | Code và ví dụ                                                                                                                                             | Bẫy                                                                                                                         | Xác minh                                                                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| JavaScript ES Modules         | [package.json](../server/package.json) có `type: module`; [db.js](../server/src/db.js) dùng `import`/`export`; đường dẫn nội bộ có đuôi `.js`             | Trộn `require` với ESM, dùng đường dẫn tương đối phụ thuộc thư mục chạy                                                     | Chạy `npm run db:migrate` từ root; đọc cách `fileURLToPath(new URL(..., import.meta.url))` xác định đường dẫn trong migrate                                                          |
| Git và secret                 | [.gitignore](../.gitignore) loại `.env`, `.local`, CV, backup và build; `git status --short` xem thay đổi trước commit                                    | Commit mật khẩu DB hoặc CV; bỏ qua lockfile khiến dependency khác giữa hai máy                                              | `git check-ignore .env .local/pgdata/PG_VERSION` phải nhận diện các file riêng; `package-lock.json` phải được quản lý                                                                |
| HTTP và hợp đồng API          | [OpenAPI](openapi.yaml), [api.js](../client/src/api.js): GET trả `{data, meta}`, lỗi trả `{error: {code, fields}}`; frontend dịch theo mã                 | Coi mọi lỗi là 500, kiểm `fetch` resolve mà quên `response.ok`, dịch nội dung người dùng                                    | DevTools Network kiểm 401/403/404/409/422; đổi vi/en khi form đang lỗi và kiểm cùng mã API                                                                                           |
| SQL migration                 | [migrate.js](../server/scripts/migrate.js) ghi tên file vào `schema_migrations`, chạy SQL và metadata trong transaction có advisory lock                  | Sửa migration đã áp dụng, chạy hai tiến trình đồng thời, ghi version dù SQL thất bại                                        | Chạy migrate hai lần trên DB test: lần hai không áp dụng lại; kiểm bảng `schema_migrations`                                                                                          |
| Argon2id và xác minh mật khẩu | [app.js](../server/src/app.js): `argon2.hash(password, {type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1})`; đăng nhập dùng `verify` | Lưu plaintext, dùng hash nhanh, trả hash qua API, đổi mật khẩu mà không hủy session                                         | DB chứa chuỗi `$argon2id$`; API user không có hash; mật khẩu sai bị từ chối và đổi mật khẩu yêu cầu đăng nhập lại                                                                    |
| URL state và dữ liệu tạm      | [Search.jsx](../client/src/Search.jsx): `useSearchParams` giữ bộ lọc và điểm thủ công; GPS chỉ ở React state                                              | Ghi GPS vào URL khi xác nhận lại điểm, mất draft khi chuyển locale, reload kỳ vọng khôi phục GPS                            | [search-race.spec.js](../tests/e2e/search-race.spec.js) gửi response cũ đến muộn; test GPS trong [recruitment.spec.js](../tests/e2e/recruitment.spec.js) kiểm URL trước/sau xác nhận |
| React form có state           | [client/src/shared.jsx](../client/src/shared.jsx), các form theo vai trò; input value/onChange rồi submit                                                 | Remount khi đổi locale làm mất draft/file; `type=submit` mặc định gây gửi ngoài ý muốn                                      | Điền form/chọn PDF rồi đổi vi/en, dữ liệu giữ nguyên                                                                                                                                 |
| Effect và request bất đồng bộ | [Search.jsx](../client/src/Search.jsx), [api.js](../client/src/api.js); AbortController cho list/map                                                      | Kết quả request cũ đến sau ghi đè bộ lọc mới; unmount update state                                                          | Đổi bộ lọc nhanh với mạng chậm, chỉ kết quả cuối hiện                                                                                                                                |
| Fetch/cookie/CSRF             | [api.js](../client/src/api.js), [app.js](../server/src/app.js); `GET /auth/csrf` rồi `X-CSRF-Token`                                                       | Cookie HttpOnly không thay CSRF; token cũ hết hợp lệ sau regenerate                                                         | POST thiếu token403; login rồi lấy token mới                                                                                                                                         |
| SQL tham số và allowlist      | [search.js](../server/src/search.js); `WHERE city_id=$1`, order lấy enum                                                                                  | Nội suy trực tiếp keyword/sort dễ injection; `%`/`_` wildcard ngoài ý muốn                                                  | Query dấu nháy và wildcard không mở rộng quyền/kết quả                                                                                                                               |
| FK và UNIQUE                  | [001_initial.sql](../server/migrations/001_initial.sql); `UNIQUE(candidate_id,job_id)`                                                                    | Chỉ check bằng SELECT không chặn hai request đồng thời                                                                      | Apply kép có một201, một409, một event ban đầu                                                                                                                                       |
| Index                         | Cuối [migration](../server/migrations/001_initial.sql); jobs public order và applications job/status                                                      | Có index không đồng nghĩa mọi LIKE/unaccent nhanh                                                                           | Seed500 và EXPLAIN ANALYZE, ghi môi trường/thời gian                                                                                                                                 |
| Transaction và khóa           | [db.js](../server/src/db.js), [app.js](../server/src/app.js); BEGIN, job FOR UPDATE, insert application/event, COMMIT                                     | Ghi event ngoài transaction; race close/apply; thứ tự khóa không nhất quán                                                  | Hai connection test race; rollback không để dữ liệu nửa vời                                                                                                                          |
| Ownership/RBAC                | `mustRole`, `getJob`, `getApplication` trong [app.js](../server/src/app.js)                                                                               | UUID khó đoán vẫn không phải phân quyền; userId do body giả mạo                                                             | Candidate→employer403; employerA→CV củaB404                                                                                                                                          |
| Session/authVersion           | [app.js](../server/src/app.js); userId/authVersion/authenticatedAt                                                                                        | Rolling cookie kéo dài session; unlock revive session                                                                       | Sau block/unblock session cũ data=null; login mới hợp lệ                                                                                                                             |
| Vòng đời CV                   | [app.js](../server/src/app.js), bảng cvs/applications; PDF mỗi upload tên UUID mới                                                                        | Archive vẫn chiếm quota; file đã tải bên ngoài không thể thu hồi                                                            | Archive vẫn tải own được; đơn cũ giữ cvId; withdrawn employer404                                                                                                                     |
| Snapshot bất biến             | `candidate_snapshot`, `job_snapshot` và CV FK trong [migration](../server/migrations/001_initial.sql)                                                     | Đọc profile hiện tại thay snapshot phá lịch sử                                                                              | Sửa profile/job sau apply, đơn cũ không đổi                                                                                                                                          |
| Haversine và NULL             | [search.js](../server/src/search.js); R=6371.0088km, clamp trước asin                                                                                     | Tọa độ0 là hợp lệ; NULL mới là thiếu; đường thẳng khác đường đi                                                             | Điểm gần/xa/biên, remote no-pin, tuple tọa độ thiếu422                                                                                                                               |
| i18n                          | [i18n.js](../client/src/i18n.js); paired vi/en + localStorage                                                                                             | Dịch UGC; key thiếu; error code backend không khớp dictionary                                                               | Tất cả nhãn/roles/categories/error vi/en; draft/file/filter giữ                                                                                                                      |
| Interpolation và nhãn bản đồ  | [MapView.jsx](../client/src/MapView.jsx): truyền `latitude`/`longitude` vào `t('groupMarker', ...)`; cập nhật cả DOM marker/zoom khi locale đổi           | `lng` là option chọn ngôn ngữ của i18next, không dùng làm tên biến kinh độ; Leaflet không tự cập nhật ARIA theo options mới | Đổi vi→en khi bản đồ có ghim nhóm và điểm chọn; kiểm nhãn đọc màn hình, zoom và trạng thái List/Map, không chỉ chữ nhìn thấy                                                         |
| Accessibility                 | [shared.jsx](../client/src/shared.jsx), UI forms/navigation                                                                                               | Placeholder thay label, màu thay trạng thái, modal mất focus                                                                | Tab/Enter/Escape, mobile, label đúng và focus trở lại                                                                                                                                |
| Test thật                     | [tests/](../tests/), [server/tests/](../server/tests/)                                                                                                    | Test lặp implementation; mock DB che UNIQUE/lock; chạy nhầm DB                                                              | Unit+PG integration+browser; guard DB trước mutation                                                                                                                                 |
| Backup/restore                | [backup.ps1](../scripts/backup.ps1), [restore.ps1](../scripts/restore.ps1)                                                                                | Dump DB thiếu file, copy khi đang upload, restore ghi đè source                                                             | Dừng app, checksum, target mới/rỗng, auditCV+tải đơn cũ                                                                                                                              |

## Ví dụ để tự giải thích

Sau cải tiến giao diện, xem thêm:

- [authNavigation.js](../client/src/authNavigation.js): `next` giữ đích tin qua login/register, nhưng phải là đường dẫn nội bộ hợp lệ. Dấu gạch chéo ngược, protocol-relative URL và chuỗi mã hóa nhiều lớp cần được kiểm tra; đây không thay thế phân quyền API.
- [searchState.js](../client/src/searchState.js): tiêu chí đã áp dụng lấy từ URL/GPS hiện tại; phần đang chỉnh nằm trong `draft`. Sort/page thay đổi kết quả, không được tự áp dụng hoặc xóa draft. Một chip lương đại diện cả khoảng min/max; chip vị trí đại diện cả điểm và bán kính.
- [PublicPages.jsx](../client/src/PublicPages.jsx): Clipboard có thể bị trình duyệt từ chối. Chỉ báo thành công sau khi `writeText` resolve; khi lỗi, giữ email/mật khẩu demo có thể chọn thủ công. Lưu mã phản hồi trong state để thông báo đổi đúng theo vi/en.

Bài tập tự kiểm chứng: đến login từ một tin rồi đăng ký và quay lại đúng tin; sửa bộ lọc chưa áp dụng rồi đổi sort/page; đổi vi/en khi báo copy thành công/thất bại. Test unit và browser phải kiểm hành vi, không chỉ nút có xuất hiện.

```http
POST /api/v1/jobs/<job-uuid>/applications
Content-Type: application/json
X-CSRF-Token: <token mới của session>

{"cvId":"<own-cv-uuid>","coverLetter":"Tôi quan tâm vị trí này."}
```

CandidateId lấy từ session. Backend khóa các user liên quan theo thứ tự UUID, rồi job và CV, kiểm điều kiện rồi chụp profile/tin; UNIQUE bảo vệ apply kép. Event ban đầu và đơn cùng transaction. Khi lỗi bất kỳ câu SQL nào, rollback.

```sql
BEGIN;
SELECT * FROM jobs WHERE id = $1 FOR UPDATE;
-- Kiểm published, hidden=false, owner active, due_at > now().
-- Kiểm CV ownership/archived và chụp dữ liệu trong cùng transaction.
INSERT INTO applications(job_id,candidate_id,cv_id,candidate_snapshot,job_snapshot)
VALUES ($1,$2,$3,$4,$5);
-- INSERT application_events bằng id đơn vừa tạo.
COMMIT;
```

Đây là minh họa trình tự, không chạy nguyên văn vì placeholders cần bind và còn kiểm tra quyền. Trong code thực tế dùng `transaction(pool, callback)` để đảm bảo trả connection ở cả success/error.

Tự sửa một thay đổi nhỏ trước khi commit: thêm một lỗi form có bản dịch hai ngôn ngữ, hoặc viết truy vấn lọc cùng điều kiện mới, rồi chứng minh không phá test quyền/snapshot. Không sửa enum trạng thái chỉ ở frontend; phải cập nhật Zod, DB check, graph, i18n, OpenAPI và test cùng đợt.

## Kỹ năng nổi bật: mảng có thứ tự và snapshot

**Khái niệm:** `text[]` giữ thứ tự phần tử; snapshot JSONB là dữ liệu lúc nộp, không phải liên kết tới hồ sơ hiện tại.

**Dùng ở đâu:** `shared/skills.js`, schema profile trong `server/src/domain.js`, migration `002_profile_skills.sql`, editor trong `client/src/Skills.jsx` và transaction ứng tuyển trong `server/src/app.js`.

**Ví dụ:** `PATCH /api/v1/me/profile` với `{"skills":[" SQL ","Giao   tiếp","sql","C++"]}` lưu `["SQL","Giao tiếp","C++"]`. API chuẩn hóa NFC và khoảng trắng, bỏ trùng không phân biệt hoa/thường. Đổi thứ tự array đổi thứ tự ưu tiên; ba phần tử đầu được dùng trong list nhà tuyển dụng. Bỏ trường skills giữ dữ liệu cũ; `[]` xóa danh sách.

```sql
SELECT skills, skills[1:3] AS highlighted FROM candidate_profiles WHERE user_id = $1;
SELECT candidate_snapshot->'skills' FROM applications WHERE id = $1;
```

**Lỗi thường gặp:** xóa dấu làm đổi nội dung kỹ năng; tách theo dấu phẩy làm hỏng tên tự nhập; nối hồ sơ hiện tại vào đơn cũ làm thay đổi lịch sử; backfill skills vào snapshot cũ gây giả lịch sử. `FormData` chỉ tạo chuỗi, nên form gửi array từ state thay vì gửi draft input trực tiếp. Kỹ năng đang nhập nhưng chưa Thêm phải được xử lý trước khi lưu.

**Tự kiểm chứng:** thêm React/SQL/C++ bằng Enter, sắp thứ tự bằng bàn phím, lưu và reload. Ứng tuyển rồi sửa skills; snapshot đơn cũ vẫn giữ giá trị đã nộp. Rút đơn: response employer list/detail không còn candidateSnapshot/skills. API từ chối >10 kỹ năng, chuỗi rỗng và phần tử >40 ký tự.

## Xem PDF: HTTP nhị phân và quyền truy cập

**Khái niệm:** `fetch(...).blob()` nhận bytes vào trình duyệt; header attachment không ép lưu file khi dùng fetch. Preview vẫn phải truyền dữ liệu CV tới máy người xem.

**Dùng ở đâu:** `client/src/api.js` (`fetchFile`, `checkFileAccess`), `CvPreviewButton.jsx`, API `/me/cvs/:id/download` và `/employer/applications/:id/cv`.

**Ví dụ:** `fetchFile(path, {signal})` gửi cookie same-origin và `cache: 'no-store'`; chỉ sau response thành công mới tạo `Uint8Array` cho PDF.js. HEAD cùng URL kiểm quyền lại khi focus và mỗi 30 giây nếu đang mở. Express dùng chung GET handler cho HEAD nên quyền, ownership và khóa transaction được giữ nguyên.

**Lỗi thường gặp:** nhúng file static hoặc viewer bên ngoài làm lộ CV; đổi header inline nhưng bỏ kiểm quyền; coi preview là không gửi file ra trình duyệt; hứa thu hồi mọi bản sao sau rút. HTTP 401/403/404 phải xóa nội dung đang hiển thị, không chỉ giấu nút tải.

**Tự kiểm chứng:** DevTools Network thấy PDF và worker cùng origin, `Cache-Control: private,no-store`; employer khác/admin/khách bị từ chối. Rút hồ sơ trong cửa sổ khác rồi focus lại viewer: canvas/text bị xóa và hiện thông báo. Bản PDF đã được sao chép ra ngoài không thể thu hồi tuyệt đối.

## PDF.js, worker và vòng đời tài nguyên

**Khái niệm:** loading task tải/phân tích tài liệu, worker xử lý PDF, render task vẽ trang; text layer tạo văn bản có thể chọn. Mỗi tài nguyên có vòng đời riêng.

**Dùng ở đâu:** `client/src/PdfPreview.jsx`, lazy import trong `CvPreviewButton.jsx`, plugin assets trong `client/vite.config.js`. Thư viện hiện cài `pdfjs-dist` 6.4.299 và được khóa trong lockfile.

**Ví dụ:** đặt workerSrc vào asset Vite, `getDocument({data, isEvalSupported:false, enableXfa:false, useWasm:false})`, gọi `getPage(page)` và render trang hiện tại. Font chuẩn/CMap phục vụ local. Ở phiên bản này gọi `PDFDocumentLoadingTask.destroy()` để hủy worker; không giả định `PDFDocumentProxy.destroy()` tồn tại. Render task và text layer dùng `cancel()`.

**Lỗi thường gặp:** render đồng thời vào cùng canvas; response cũ vẽ đè CV mới; worker không cùng phiên bản; thiếu file worker trên build production; kết quả async quay lại sau khi đóng. Chỉ vẽ trang đang đọc và giới hạn pixel canvas, thay vì render toàn bộ PDF nhiều trang. Không bật PDF script/XFA/annotation để tạo một trình sửa PDF ngoài phạm vi.

**Tự kiểm chứng:** PDF hai trang đổi trang/zoom; đóng rồi mở lại; thử PDF một trang, scan, có mật khẩu và hỏng. Kiểm trên build Express có CSP, không chỉ Vite dev. PDF scan vẫn hiện ảnh nhưng không có lớp chữ; UI nêu đúng giới hạn này, không hứa OCR.

## Accessibility và lỗi trong thao tác hồ sơ

**Khái niệm:** thẻ kỹ năng là dữ liệu có thứ tự, các thao tác di chuyển/xóa là button; màu sắc không thay thế nhãn. Modal cần focus, Escape và trả focus về nơi mở.

**Dùng ở đâu:** `Skills.jsx`, `Modal`/`ActionForm` trong `shared.jsx`, `PdfPreview.jsx` và token border trong `styles.css`/`DESIGN.md`.

**Ví dụ:** nút có nhãn “Đưa SQL lên trước”, ô nhập có `aria-describedby` và `aria-invalid`; feedback dùng `role=status`. Input được tăng tương phản viền tối thiểu 3:1 trên trắng. PDF có selector Việt–Anh trong modal để không phải đóng viewer khi đổi ngôn ngữ.

**Lỗi thường gặp:** chỉ hỗ trợ kéo thả bằng chuột; nhấn Enter trong skill input vô tình submit cả form; remount khi đổi locale làm mất draft/file; mọi HTTP409 đều hiện STATUS_CONFLICT dù thật ra đã hết quota CV.

**Tự kiểm chứng:** chỉ dùng Tab/Enter để thêm/sắp/xóa kỹ năng; Escape đóng viewer, focus trở về Xem CV. Đổi Việt–Anh khi đang nhập và khi đọc trang 2 ở 125%; form/file và trang/zoom giữ nguyên. Lỗi quota chỉ hiện đúng lỗi nghiệp vụ, không thêm thông báo xung đột trạng thái.
