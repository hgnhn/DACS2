# Lộ trình học để hiểu và tự bảo vệ đồ án

Cập nhật **04/12/2026** theo JobRadius hiện tại. Bảng 10 tuần cuối tài liệu gợi ý cách phân bổ thời gian học cùng đồ án.

Đọc theo thứ tự dưới đây nếu nền tảng còn chưa chắc. Mục tiêu là tự giải thích được code, tự sửa một chức năng nhỏ và chứng minh sửa đúng. Không cần học hết thư viện trước khi bắt đầu.

Ghi chú chi tiết từng khái niệm, lỗi thường gặp và cách kiểm chứng nằm trong [learning-notes.md](learning-notes.md). Sơ đồ hệ thống, ERD và các luồng nằm trong [architecture.md](architecture.md).

Nếu đã nắm các phần nền tảng, ưu tiên mục **6 → 7 → 8 → 9** cho đợt cập nhật này. Mỗi phần chỉ coi là đã hiểu khi tự làm được bài tập và giải thích được kết quả. Đánh dấu tiến độ học của mình riêng; kết quả test chạy qua không đồng nghĩa đã hiểu toàn bộ code.

## 1. Nền tảng web, JavaScript và Git

- HTML: cấu trúc, form, label và button. CSS: box model, Flexbox/Grid, khoảng cách, responsive.
- JavaScript: object/array, destructuring, `map`/`filter`, function, `import`/`export`, Promise, `async`/`await`, `try`/`catch`.
- Git: xem diff, commit theo một thay đổi, branch, `.gitignore`; giữ secret và CV ngoài repo.
- Đọc [api.js](../client/src/api.js), nhất là `queryString` và `api`.
- Bài tập: tự viết hàm biến object bộ lọc thành query string, bỏ giá trị rỗng; giải thích vì sao `fetch` phải kiểm `response.ok`.
- Nguồn: [MDN Learn Web Development](https://developer.mozilla.org/en-US/docs/Learn_web_development).

## 2. React và giao diện có trạng thái

- Component, JSX, props, state, event; controlled form; `useEffect` và cleanup; Context và Router.
- Hiểu dữ liệu nhập, dữ liệu từ API và dữ liệu trong URL là ba phần khác nhau.
- Đọc [Search.jsx](../client/src/Search.jsx), [shared.jsx](../client/src/shared.jsx), [PublicPages.jsx](../client/src/PublicPages.jsx).
- Bài tập: thêm một trường hoặc một thông báo lỗi nhỏ; đổi vi/en mà dữ liệu đang nhập vẫn còn. Giải thích vì sao response cũ đến muộn bị bỏ qua.
- Nguồn: [React Learn](https://react.dev/learn).

## 3. HTTP, Express và validation

- Request/response, method, status, JSON, header, cookie; route/middleware; Zod; xử lý lỗi theo mã.
- Đọc [app.js](../server/src/app.js), [domain.js](../server/src/domain.js) và [OpenAPI](openapi.yaml).
- Bài tập: lần theo một request ứng tuyển từ nút bấm đến response; giải thích 401, 403, 404, 409 và 422 trong chính đồ án.
- Nguồn: [HTTP overview — MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview), [Express routing](https://expressjs.com/en/guide/routing/).

## 4. PostgreSQL và thiết kế dữ liệu

- `SELECT`, `JOIN`, `INSERT`, `UPDATE`; khóa chính/ngoại, `UNIQUE`, `CHECK`, `NULL`, index, migration.
- Học tiếp `BEGIN`/`COMMIT`/`ROLLBACK`, khóa hàng `FOR UPDATE` và race condition.
- Đọc [migration](../server/migrations/001_initial.sql), [db.js](../server/src/db.js) và ERD trong [architecture.md](architecture.md).
- Bài tập: viết truy vấn việc theo công ty; giải thích vì sao check bằng SELECT chưa đủ chặn hai đơn ứng tuyển trùng. Tạo đơn và event phải cùng thành công hoặc cùng rollback.
- Nguồn: [PostgreSQL 18 tutorial](https://www.postgresql.org/docs/18/tutorial.html), [Transactions](https://www.postgresql.org/docs/18/tutorial-transactions.html).

## 5. Xác thực, quyền và vòng đời CV

- Argon2id; cookie/session; CSRF; role và ownership; `authVersion` và session hết hạn.
- Multipart/PDF, quota, archive, file riêng tư, tải attachment; snapshot và lịch sử đơn.
- Đọc các route auth, CV, application trong [app.js](../server/src/app.js) và [test API](../server/tests/api.test.js).
- Bài tập: giải thích vì sao UUID không thay thế kiểm tra quyền; vì sao admin không tải CV; sau rút đơn, mọi API employer phải bỏ dữ liệu cá nhân, kể cả khi nút tải đã ẩn.
- Tự kiểm chứng bằng test quyền, khóa–mở tài khoản và snapshot cũ sau sửa hồ sơ.

## 6. Kỹ năng nổi bật và dữ liệu hồ sơ có thứ tự

- Học `text[]` của PostgreSQL, thứ tự array, chuẩn hóa Unicode NFC, khoảng trắng và bỏ trùng không phân biệt hoa/thường. Giữ dấu và các ký hiệu trong C++, C#, .NET.
- Phân biệt input đang nhập với danh sách đã Thêm và dữ liệu đã lưu. `FormData` tạo chuỗi, nên khi gửi JSON phải lấy array từ React state.
- Hiểu PATCH: thiếu `skills` thì giữ nguyên, `skills: []` xóa danh sách. API chặn quá 10 kỹ năng, phần tử rỗng hoặc quá 40 ký tự; frontend vẫn cần thông báo dễ hiểu.
- Đọc [normalize dùng chung](../shared/skills.js), [Skills.jsx](../client/src/Skills.jsx), [migration kỹ năng](../server/migrations/002_profile_skills.sql), schema profile và transaction ứng tuyển trong [app.js](../server/src/app.js).
- Bài tập: nhập ` SQL `, `sql`, `Giao   tiếp`, `C++`; giải thích vì sao còn ba kỹ năng sau chuẩn hóa. Đổi thứ tự, lưu/reload rồi ứng tuyển; sửa skills của hồ sơ và chứng minh snapshot đơn cũ giữ nguyên. Snapshot cũ thiếu trường không được điền bằng dữ liệu mới.
- Tự kiểm chứng: dùng bàn phím thêm/xóa/di chuyển, đổi Việt–Anh khi đang nhập, gửi PATCH sai trực tiếp và xem lỗi 422. Sau rút đơn, API employer list/detail không được trả skills hay snapshot cá nhân.

## 7. Xem PDF trong ứng dụng và vòng đời tài nguyên

- Học response nhị phân: `Blob`, `ArrayBuffer`, `Uint8Array`; phân biệt fetch để đọc với thao tác lưu file xuống máy. Header attachment vẫn dùng được khi fetch dữ liệu để render.
- Học PDF.js theo thứ tự: tải module khi mở → cấu hình worker cùng origin → loading task → lấy trang → render canvas → text layer → hủy và giải phóng. Chỉ render trang đang đọc, không dựng toàn bộ CV nhiều trang cùng lúc.
- Nắm sự khác nhau giữa `AbortController.abort()`, `renderTask.cancel()`, `TextLayer.cancel()` và `PDFDocumentLoadingTask.destroy()`. Trong phiên bản đang dùng, không gọi `destroy()` trên document proxy như thể đó là cùng một đối tượng.
- Đọc [CvPreviewButton.jsx](../client/src/CvPreviewButton.jsx), [PdfPreview.jsx](../client/src/PdfPreview.jsx), `fetchFile`/`checkFileAccess` trong [api.js](../client/src/api.js) và [cấu hình build](../client/vite.config.js).
- Học cookie/ownership khi đọc CV, `Cache-Control: private, no-store`, CSP `worker-src 'self'`, HEAD kiểm quyền lại. Preview sử dụng endpoint CV hiện có; không tạo URL công khai hoặc gửi CV sang dịch vụ khác.
- Bài tập: xem PDF hai trang, đổi trang/zoom/Việt–Anh; điền nháp lời nhắn xử lý trước khi mở rồi đóng bằng Escape, kiểm nội dung và focus vẫn đúng. Dùng Network chặn PDF hoặc worker để quan sát lỗi, không sửa cấu hình bảo mật để bỏ qua lỗi.
- Tự kiểm chứng: PDF scan vẫn hiển thị nhưng không chọn được chữ; PDF mật khẩu/hỏng có thông báo. Đóng khi request còn chậm rồi mở lại không được nhận trang cũ. Rút đơn ở cửa sổ khác rồi focus lại: HEAD bị từ chối và viewer xóa canvas/text. Giải thích vì sao bytes đã gửi tới trình duyệt không thể thu hồi tuyệt đối, dù các request mới đã bị chặn.
- Đối chiếu [sequence xem CV/rút đơn](architecture.md) và các bài trong [skills-preview.spec.js](../tests/e2e/skills-preview.spec.js); tự dự đoán kết quả trước khi chạy.

## 8. Tìm kiếm, bản đồ, Việt–Anh và accessibility

- URL state, AbortController; tìm bỏ dấu, điều kiện AND, sort/phân trang; tọa độ và Haversine.
- GPS chỉ trong bộ nhớ; điểm thủ công có thể lưu URL. Khoảng cách đường thẳng khác quãng đường đi.
- i18next, khóa dịch, interpolation, `Intl`; label, focus, keyboard, ARIA và responsive.
- Đọc [search.js](../server/src/search.js), [MapView.jsx](../client/src/MapView.jsx), [i18n.js](../client/src/i18n.js).
- Bài tập: đổi locale khi bản đồ đang mở; kiểm nhãn ghim, zoom, bộ lọc và file đã chọn. Đừng dùng `lng` làm tên biến interpolation vì đây là option của i18next.
- Với phần mới: giữ kỹ năng/draft/file, trang và mức zoom PDF khi đổi locale; kỹ năng do người dùng nhập không tự dịch. Kiểm nút thêm/xóa/sắp kỹ năng và điều khiển PDF bằng Tab/Enter/Escape.
- Hiểu tương phản chữ 4,5:1 và ranh giới input 3:1 trên nền kề, vùng chạm 44px cho điều khiển mới, label/error gắn với field, focus return của dialog. Không kết luận toàn bộ ứng dụng đạt WCAG chỉ vì một số tỷ lệ đã qua.
- Nguồn: [react-i18next useTranslation](https://react.i18next.com/latest/usetranslation-hook), [Accessibility — MDN](https://developer.mozilla.org/en-US/docs/Web/Accessibility).

## 9. Kiểm thử, debug và vận hành

- Unit, integration với PostgreSQL riêng và E2E; đọc DevTools Network/Console, trace và log đã tránh dữ liệu riêng tư.
- Build/dev khác nhau; biến môi trường, migration/seed; backup đồng bộ DB + CV, checksum và restore vào đích mới.
- Đọc [test-plan.md](test-plan.md), [runbook.md](runbook.md), [backup-restore-results.md](backup-restore-results.md).
- Bài tập: chạy một test, chủ động làm hỏng điều kiện để thấy test thất bại rồi sửa lại. Restore bản backup vào DB/thư mục mới và tải CV qua API để kiểm tra.
- Kiểm tra mới: chuẩn hóa/giới hạn skills, PATCH không gửi so với [], snapshot bất biến và privacy sau withdraw; PDF phải có pixel canvas/text thật, không chỉ mở được dialog. Phân biệt test nghiệp vụ, ảnh QA và kiểm tra cơ học giao diện.
- Khi đọc kết quả chạy hiện tại, xem [skills-preview-review.md](skills-preview-review.md): biết lượt nào chạy full suite, lượt nào chỉ kiểm nhóm sửa cuối và các mục bị skip. Không cộng những lượt chạy lại thành số ca độc lập.
- Khi dựng máy mới: mang theo thư mục `shared/`, chạy migration cộng thêm rồi build; kiểm worker/font/CMap của PDF nằm trong bản build. Test bằng database riêng có hậu tố `_test`, không dùng database demo để thử dữ liệu lỗi.
- Nguồn: [Playwright introduction](https://playwright.dev/docs/intro).

## Những câu phải tự trả lời trước khi bảo vệ

1. Một request ứng tuyển đi từ React qua Express tới PostgreSQL như thế nào?
2. Vì sao cần cả UNIQUE, transaction và khóa hàng?
3. Hai thao tác ứng tuyển–đóng/ẩn tin chạy đồng thời được quyết định ra sao?
4. `expectedStatus` giải quyết xung đột đổi trạng thái–rút đơn thế nào?
5. Snapshot khác đọc dữ liệu hồ sơ hiện tại ở điểm nào?
6. Session, cookie và CSRF có nhiệm vụ khác nhau thế nào?
7. Vì sao rút đơn chặn được API tải CV nhưng không thu hồi bản đã tải trước đó?
8. Vì sao đổi Việt–Anh không làm mất form và file?
9. Vì sao GPS không ở URL; vì sao bản đồ chỉ lấy tối đa 200 tin?
10. Làm sao chứng minh backup chứa database và CV khớp nhau?
11. Vì sao kỹ năng dùng array có thứ tự, còn kỹ năng trong đơn lại nằm trong JSONB snapshot?
12. Thiếu trường skills trong PATCH khác gửi [] ra sao? Vì sao không lấy kỹ năng hiện tại để bổ sung vào snapshot cũ?
13. Vì sao xem PDF trực tiếp vẫn phải truyền bytes tới trình duyệt và kiểm tra quyền như tải xuống?
14. Worker, loading task, render task và text layer khác nhau thế nào? Đóng viewer phải hủy những gì?
15. Vì sao PDF scan có thể xem mà không chọn được chữ? Vì sao không thể hứa thu hồi mọi bản sao sau rút đơn?
16. Làm sao chứng minh đổi ngôn ngữ, đóng viewer hoặc request cũ không làm mất/sai trạng thái form?

## Gợi ý học cùng kế hoạch 10 tuần

| Tuần | Trọng tâm học | Đầu ra tự làm để kiểm tra hiểu |
|---|---|---|
| 1 | JavaScript/Git, HTTP và SQL cơ bản | Vẽ request–response, viết query có JOIN và đọc cấu trúc repo |
| 2 | React form/state, Express/Zod, session/CSRF và Việt–Anh | Đăng nhập, gửi form có lỗi, đổi locale mà giữ dữ liệu |
| 3 | Company/job, quyền sở hữu, trạng thái tin và chọn vị trí | Giải thích draft/publish/close và từ chối sửa tin công ty khác |
| 4 | Hồ sơ, kỹ năng, upload CV, transaction và snapshot | Sắp/lưu skills, nộp CV rồi sửa profile mà đơn cũ không đổi |
| 5 | Tìm kiếm, URL state, lưu việc, lịch sử/rút hồ sơ | Lọc kết hợp và chứng minh dữ liệu cá nhân bị loại sau rút |
| 6 | Tọa độ/Haversine, map/list và request bất đồng bộ | Giải thích bán kính đường thẳng, response cũ và GPS chỉ ở bộ nhớ |
| 7 | Admin, authVersion, concurrency và lỗi nghiệp vụ | Mô tả khóa–mở tài khoản, chạy test apply–close/hide và status–withdraw |
| 8 | PDF.js/worker, binary HTTP và integration/E2E | Render nhiều trang, thử lỗi/quyền, đóng nhanh và hủy request |
| 9 | Accessibility, responsive, i18n và backup/restore | Kiểm bàn phím/mobile/locale; restore DB+CV vào đích mới và đối chiếu |
| 10 | Sơ đồ, API, trình bày và debug | Tự vẽ luồng, giải thích các câu bảo vệ và demo một lỗi có kiểm soát |

Nếu chưa chắc JavaScript, React hoặc SQL thì học lại phần tương ứng trước khi sang PDF.js. Mỗi buổi chọn một đầu ra nhỏ; không cần học hết mọi nhánh của một thư viện.

## Bài tập thực hành cho luồng hồ sơ

- Sửa hồ sơ, thử rời trang và chọn tiếp tục chỉnh sửa. Hoàn tác đúng giá trị đã lưu rồi thử lại. Đọc cách ứng dụng so sánh dữ liệu và dùng `useBlocker` cho điều hướng nội bộ, `beforeunload` cho tải lại hoặc đóng tab. [UnsavedChanges.jsx](../client/src/UnsavedChanges.jsx)
- Chọn tin ở trang thứ hai của bộ chọn, lọc trạng thái rồi mở một đơn ở trang 2 của danh sách. Giải thích vì sao trang bộ chọn độc lập với trang kết quả và vì sao URL vẫn giữ lựa chọn khi quay lại. [CandidatePages.jsx](../client/src/CandidatePages.jsx)
- Lưu trữ rồi dùng lại một CV. Kiểm tra trạng thái và xác định vì sao ứng dụng dùng cùng endpoint PATCH với `archived: false`. [OpenAPI](openapi.yaml)
- Tìm `thiet ke` với kỹ năng `Thiết kế`, tìm lại sau khi sửa hồ sơ và sau khi rút đơn. Đọc đoạn SQL sử dụng JSONB, `unaccent` và tham số có escape ký tự mẫu. [app.js](../server/src/app.js)

Một buổi học gợi ý: đọc một mục → vẽ lại luồng → xem code tương ứng → tự sửa/thử một tình huống trên dữ liệu test → ghi lại điều đã hiểu. Chỉ chuyển sang mục sau khi giải thích được mục trước bằng lời của mình.
