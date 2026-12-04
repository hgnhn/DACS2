# Kế hoạch đồ án: Website tuyển dụng và tìm việc theo vị trí địa lý

## 1. Mục tiêu, phạm vi và công nghệ

### Mục tiêu

Xây dựng website phục vụ **người tìm việc, nhà tuyển dụng và quản trị viên**, hoàn thành trong **8 tuần**, với nhóm **2 người**, mỗi người dành khoảng **10–15 giờ/tuần**.

Sản phẩm phải thực hiện được luồng xuyên suốt:

**Nhà tuyển dụng đăng việc và ghim địa điểm → ứng viên tìm kiếm, lọc việc → gửi CV → nhà tuyển dụng xử lý hồ sơ → ứng viên theo dõi kết quả.**

Tuần đầu hoàn thành bộ phân tích và thiết kế. Các tuần tiếp theo triển khai từng luồng chạy được, đồng thời học và cập nhật tài liệu.

### Phạm vi phiên bản đầu

| Người sử dụng | Chức năng |
|---|---|
| Khách | Tìm kiếm, lọc việc, xem bản đồ, xem chi tiết công việc và công ty |
| Ứng viên | Đăng nhập, cập nhật hồ sơ, quản lý CV PDF, lưu việc, ứng tuyển, theo dõi trạng thái, rút hồ sơ, báo cáo tin |
| Nhà tuyển dụng | Quản lý công ty, tạo/sửa/đóng tin, ghim địa điểm, xem hồ sơ ứng tuyển, tải CV và cập nhật trạng thái |
| Admin | Xem thống kê cơ bản, xử lý báo cáo, ẩn/khôi phục tin, khóa/mở khóa tài khoản |

Các quyết định đã chốt:

- Phục vụ việc làm tổng quát, bao gồm full-time, part-time và thực tập.
- CV chỉ nhận **PDF**.
- Nhà tuyển dụng chỉ xem ứng viên đã ứng tuyển vào tin của mình.
- Tin được đăng ngay; admin xử lý vi phạm sau khi kiểm tra hoặc nhận báo cáo.
- Tìm vị trí bằng khu vực, điểm chọn trên bản đồ hoặc vị trí hiện tại, kết hợp bán kính.
- Sản phẩm chạy và được bảo vệ **trên máy**, chưa triển khai hosting.

**Ngoài phạm vi 8 tuần:** chat trực tiếp, AI phân tích CV, tạo CV bằng trình chỉnh sửa, thanh toán, đăng nhập mạng xã hội, email xác thực/khôi phục mật khẩu, đặt lịch phỏng vấn tự động và chuyển địa chỉ thành tọa độ.

### Công nghệ

| Thành phần | Lựa chọn |
|---|---|
| Frontend | React 19, Vite, JavaScript, React Router, CSS |
| Gọi API | `fetch`, một lớp xử lý request dùng chung |
| Backend | Node.js 24, Express 5, JavaScript dạng ES Modules |
| Database | PostgreSQL 18, thư viện `pg`, truy vấn SQL có tham số |
| Đăng nhập | `express-session`, session lưu PostgreSQL qua `connect-pg-simple` |
| Mật khẩu | Argon2id |
| Kiểm tra dữ liệu | Zod tại backend |
| Upload | Multer, kiểm tra định dạng bằng `file-type` |
| Bản đồ | Leaflet và React Leaflet |
| Kiểm thử | Vitest, Supertest, Playwright |
| Phối hợp | Git, GitHub, npm và lockfile |

Máy hiện có Node.js 24 và Git. Cần kiểm tra/cài PostgreSQL ở giai đoạn triển khai. Node.js 24 thuộc nhánh LTS. [Lịch phát hành Node.js](https://nodejs.org/en/about/previous-releases)

Giữ cấu trúc dự án gồm **client, server và tài liệu**. Dùng SQL trực tiếp để hai thành viên có thể học, đọc và giải thích quan hệ dữ liệu.

---

## 2. Phân tích và thiết kế hệ thống trước khi lập trình

### 2.1. Bộ tài liệu cần hoàn thành trong tuần đầu

| Tài liệu | Nội dung cần có |
|---|---|
| Đặc tả yêu cầu | Bài toán, đối tượng, chức năng, giới hạn, tiêu chí nghiệm thu |
| Use case | Sơ đồ tổng quan và đặc tả các luồng chính |
| Activity diagram | Đăng tin, tìm việc, ứng tuyển, xử lý hồ sơ, xử lý báo cáo |
| Sequence diagram | Đăng nhập, upload CV, ứng tuyển, đổi trạng thái, tìm việc gần một điểm |
| Mô hình miền | Người dùng, công ty, công việc, CV, đơn ứng tuyển và báo cáo |
| Thiết kế kiến trúc | Frontend, API, database, lưu trữ file và dịch vụ bản đồ |
| Thiết kế dữ liệu | ERD, khóa chính/ngoại, ràng buộc và từ điển dữ liệu |
| Đặc tả API | Endpoint, quyền truy cập, dữ liệu đầu vào/đầu ra, lỗi |
| Wireframe | Các màn hình chính ở desktop và mobile |
| Kế hoạch kiểm thử | Tình huống nghiệp vụ, phân quyền, upload, tìm kiếm và bản đồ |

Tài liệu viết bằng tiếng Việt, sử dụng Markdown, Mermaid và OpenAPI. Mỗi yêu cầu có mã để liên kết với use case, API và test case.

**Điều kiện chuyển sang lập trình:** thống nhất các luồng, mô hình dữ liệu, trạng thái nghiệp vụ, quyền truy cập và wireframe. Những thay đổi sau đó phải cập nhật vào tài liệu trong cùng đợt sửa code.

### 2.2. Kiến trúc

```mermaid
flowchart LR
    UI["React: giao diện"] --> API["Express: REST API"]
    API --> DB[("PostgreSQL")]
    API --> FILES["Vùng lưu CV riêng"]
    UI --> MAP["Leaflet và tile OpenStreetMap"]
    UI --> GEO["Vị trí từ trình duyệt"]
```

Backend tổ chức theo luồng:

**Route → kiểm tra đăng nhập/quyền/dữ liệu → service xử lý nghiệp vụ → repository chạy SQL.**

- Frontend quản lý giao diện, biểu mẫu và trạng thái hiển thị.
- Backend quyết định người dùng được làm gì và dữ liệu có hợp lệ không.
- PostgreSQL lưu dữ liệu nghiệp vụ, session và lịch sử.
- CV lưu trên ổ đĩa trong vùng riêng, không được phục vụ như file công khai.
- Database lưu thông tin CV và khóa liên kết đến file.

Khi phát triển, Vite chuyển tiếp `/api` sang Express. Khi demo bản build, Express phục vụ cả frontend và API trên cùng địa chỉ, giảm cấu hình cookie và CORS.

### 2.3. Quy tắc nghiệp vụ

**Tài khoản và công ty**

- Mỗi tài khoản có một vai trò: `candidate`, `employer` hoặc `admin`.
- Đăng ký công khai chỉ tạo ứng viên hoặc nhà tuyển dụng.
- Admin được tạo bằng bước thiết lập dữ liệu.
- Mỗi nhà tuyển dụng quản lý một công ty; một công ty có một tài khoản chủ trong phiên bản đầu.
- Nhà tuyển dụng phải hoàn thành thông tin công ty trước khi đăng tin.
- Tài khoản bị khóa không được tiếp tục sử dụng API có đăng nhập.

**Tin tuyển dụng**

- Trạng thái tin: `draft`, `published`, `closed`.
- Việc admin ẩn tin được lưu riêng, không làm thay đổi trạng thái do nhà tuyển dụng quản lý.
- Tin xuất hiện trong tìm kiếm khi đã đăng, chưa bị ẩn, chưa hết hạn và chủ tài khoản đang hoạt động.
- Tin đóng hoặc hết hạn vẫn có thể xem chi tiết nếu không bị ẩn, nhưng nút ứng tuyển bị vô hiệu hóa.
- Tin bị ẩn không xuất hiện công khai; nhà tuyển dụng vẫn thấy lý do trong trang quản lý.
- Đóng tin không xóa các hồ sơ đã nhận.
- Tin đã có ứng tuyển được giữ lại để bảo toàn lịch sử.

**Địa điểm**

- Mỗi tin có tối đa một địa điểm làm việc.
- Việc tại chỗ và hybrid phải có địa chỉ, khu vực và tọa độ.
- Việc remote được phép không có tọa độ; vẫn xuất hiện trong danh sách nhưng không có ghim trên bản đồ.
- Tìm theo bán kính chỉ trả về các tin có tọa độ phù hợp.

**Ứng tuyển và CV**

- Mỗi ứng viên chỉ có một đơn cho mỗi tin, kể cả sau khi rút.
- Chỉ nhận ứng tuyển khi tin còn hoạt động.
- CV phải thuộc chính ứng viên đang gửi đơn.
- Mỗi lần upload tạo một bản CV mới; file đã lưu không bị ghi đè.
- Đơn ứng tuyển giữ đúng CV và thông tin hồ sơ tại thời điểm gửi.
- Việc thay CV hoặc sửa hồ sơ sau này không sửa đơn cũ.
- Nhà tuyển dụng chỉ tải CV thông qua đơn ứng tuyển thuộc công ty của mình.
- Admin không có chức năng xem CV trong phiên bản đầu.

**Trạng thái hồ sơ**

```mermaid
stateDiagram-v2
    [*] --> submitted
    submitted --> reviewing
    submitted --> rejected
    reviewing --> interview_invited
    reviewing --> accepted
    reviewing --> rejected
    interview_invited --> accepted
    interview_invited --> rejected
    submitted --> withdrawn
    reviewing --> withdrawn
    interview_invited --> withdrawn
```

- `accepted`, `rejected`, `withdrawn` là trạng thái kết thúc.
- Mời phỏng vấn có lời nhắn để ứng viên đọc; chưa có chức năng xác nhận lịch.
- Mọi lần đổi trạng thái đều lưu người thực hiện, thời điểm và ghi chú.
- Nếu hai người thao tác trên cùng trạng thái cũ, request đến sau nhận lỗi xung đột và tải lại dữ liệu.

### 2.4. Thiết kế database

Dùng UUID cho định danh nghiệp vụ, `timestamptz` cho thời gian, hiển thị theo múi giờ Việt Nam.

| Bảng | Dữ liệu chính |
|---|---|
| `users` | Email, mật khẩu băm, tên, vai trò, trạng thái tài khoản, phiên bản xác thực |
| `candidate_profiles` | Người dùng, điện thoại, giới thiệu, học vấn, kinh nghiệm |
| `companies` | Chủ tài khoản, tên công ty, giới thiệu, website, liên hệ |
| `cities` | Danh mục khu vực để lọc |
| `job_categories` | Danh mục ngành nghề |
| `jobs` | Công ty, tiêu đề, mô tả, yêu cầu, quyền lợi, ngành, loại việc, kinh nghiệm, lương, địa điểm, hạn nộp, trạng thái và thông tin ẩn tin |
| `cvs` | Chủ CV, tên file ban đầu, tên lưu nội bộ, dung lượng, định dạng, ngày tạo, trạng thái lưu trữ |
| `applications` | Công việc, ứng viên, CV, lời nhắn, trạng thái, bản chụp hồ sơ và thông tin tin lúc nộp |
| `application_events` | Lịch sử đổi trạng thái và ghi chú |
| `saved_jobs` | Người dùng và tin đã lưu |
| `job_reports` | Người báo cáo, tin, lý do, trạng thái xử lý |
| `audit_logs` | Các thao tác quản trị và người thực hiện |
| `sessions` | Dữ liệu session và thời hạn |

Các quan hệ chính:

- Người dùng — hồ sơ ứng viên: **1–1**.
- Nhà tuyển dụng — công ty: **1–1**.
- Công ty — công việc: **1–n**.
- Ứng viên — CV và đơn ứng tuyển: **1–n**.
- Công việc — đơn ứng tuyển: **1–n**.
- CV — đơn ứng tuyển: **1–n**.
- Đơn ứng tuyển — lịch sử trạng thái: **1–n**.
- Ứng viên — tin đã lưu: **n–n** qua `saved_jobs`.

Ràng buộc bắt buộc:

- Email được chuẩn hóa và duy nhất.
- Cặp ứng viên/công việc trong đơn ứng tuyển phải duy nhất.
- Cặp người dùng/công việc đã lưu phải duy nhất.
- Lương tối thiểu không vượt lương tối đa.
- Lương dùng VND/tháng; “thỏa thuận” lưu hai mức lương là `NULL`.
- Tọa độ nằm trong giới hạn hợp lệ, không dùng `0` để biểu diễn thiếu dữ liệu.
- CV đã gắn với đơn không bị xóa vật lý; ứng viên có thể lưu trữ CV để ngừng dùng cho đơn mới.
- Tạo đơn và lịch sử ban đầu trong cùng transaction.
- Đổi trạng thái và ghi lịch sử trong cùng transaction.
- Có index cho khóa ngoại, trạng thái, thời gian đăng và các truy vấn danh sách thường dùng.

Migration dùng SQL có phiên bản, chạy bằng lệnh riêng. Có dữ liệu mẫu và database kiểm thử riêng.

---

## 3. Thiết kế giao diện, API, tìm kiếm và bảo mật

### 3.1. Giao diện và trải nghiệm

Giao diện tiếng Việt, ưu tiên đọc và thao tác: nền sáng, chữ hệ thống hỗ trợ tiếng Việt, màu nhấn xanh teal, trạng thái có cả chữ và màu.

| Nhóm màn hình | Nội dung |
|---|---|
| Tìm việc | Từ khóa, khu vực, bộ lọc, danh sách, bản đồ, phân trang |
| Chi tiết việc | Công ty, mô tả, yêu cầu, quyền lợi, lương, vị trí, hạn nộp, lưu việc và ứng tuyển |
| Công ty | Thông tin công ty và các tin đang tuyển |
| Đăng ký/đăng nhập | Chọn vai trò, nhập thông tin, lỗi biểu mẫu |
| Hồ sơ ứng viên | Thông tin cá nhân và danh sách CV |
| Việc đã lưu | Tin đã lưu, bao gồm nhãn tin đã đóng/hết hạn |
| Hồ sơ đã nộp | Danh sách đơn, CV đã gửi và lịch sử trạng thái |
| Công ty và tin của nhà tuyển dụng | Thông tin công ty, biểu mẫu đăng tin, bộ chọn vị trí |
| Quản lý ứng viên | Lọc theo tin/trạng thái, xem hồ sơ, tải CV, đổi trạng thái |
| Quản trị | Thống kê, báo cáo tin, quản lý tin và tài khoản |

**Trang tìm việc**

- Desktop: ô tìm kiếm phía trên, bộ lọc bên trái; vùng kết quả gồm danh sách và bản đồ cạnh nhau.
- Mobile: danh sách mặc định, nút mở bộ lọc và chuyển sang bản đồ.
- Bấm ghim mở thông tin ngắn và liên kết đến chi tiết việc.
- Bấm “Xem vị trí” trên một kết quả làm nổi bật ghim tương ứng.
- Đổi bộ lọc cập nhật cả danh sách và bản đồ.
- Bộ lọc lưu trong URL để tải lại hoặc chia sẻ vẫn giữ tìm kiếm.
- Bộ lọc nâng cao áp dụng bằng nút; đổi trang giữ nguyên điều kiện.

Mọi màn hình cần có trạng thái đang tải, rỗng, lỗi, thành công và hết phiên đăng nhập. Biểu mẫu giữ dữ liệu khi request lỗi, chặn gửi lặp, có label và thao tác bàn phím.

### 3.2. API

Dùng tiền tố `/api/v1`, JSON cho dữ liệu thường và multipart cho upload.

- Thành công: `{ data, meta? }`.
- Lỗi: `{ error: { code, message, fields? } }`.
- Backend chỉ nhận các trường được cho phép; không nhận quyền sở hữu hoặc vai trò quản trị do frontend tự gửi.

| Nhóm | Endpoint chính |
|---|---|
| Xác thực | `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Tài khoản | `PATCH /me/password` |
| Danh mục | `GET /catalogs` |
| Tìm việc | `GET /jobs`, `GET /jobs/map`, `GET /jobs/:id` |
| Công ty | `GET /companies/:id`, `GET /employer/company`, `POST /employer/company`, `PATCH /employer/company` |
| Quản lý tin | `GET /employer/jobs`, `POST /employer/jobs`, `PATCH /employer/jobs/:id`, `PATCH /employer/jobs/:id/status` |
| Hồ sơ/CV | `GET /me/profile`, `PATCH /me/profile`, `GET /me/cvs`, `POST /me/cvs`, `PATCH /me/cvs/:id/archive`, `GET /me/cvs/:id/download` |
| Lưu việc | `GET /me/saved-jobs`, `PUT /me/saved-jobs/:jobId`, `DELETE /me/saved-jobs/:jobId` |
| Ứng tuyển | `POST /jobs/:id/applications`, `GET /me/applications`, `GET /me/applications/:id`, `PATCH /me/applications/:id/withdraw` |
| Xử lý ứng viên | `GET /employer/applications`, `GET /employer/applications/:id`, `GET /employer/applications/:id/cv`, `PATCH /employer/applications/:id/status` |
| Báo cáo | `POST /jobs/:id/reports` |
| Quản trị | `GET /admin/stats`, `GET /admin/reports`, `PATCH /admin/reports/:id`, `GET /admin/jobs`, `PATCH /admin/jobs/:id/moderation`, `GET /admin/users`, `PATCH /admin/users/:id/status` |

Hợp đồng quan trọng:

- Ứng tuyển nhận `{ cvId, coverLetter }`; backend lấy ứng viên từ session.
- Đổi trạng thái nhận `{ status, note, expectedStatus }`.
- Rút hồ sơ nhận `{ expectedStatus }`.
- Ẩn/khôi phục tin nhận `{ hidden, reason }`.
- Xử lý báo cáo nhận hành động `dismiss` hoặc `hide_job`; ẩn tin và ghi nhận xử lý trong cùng transaction.
- Danh sách mặc định 20 mục/trang, tối đa 50.
- Dùng `401` cho chưa đăng nhập, `403` cho sai quyền, `404` cho tài nguyên không tồn tại/không thuộc phạm vi xem, `409` cho trùng hoặc xung đột, `422` cho dữ liệu sai.

### 3.3. Tìm kiếm, bộ lọc và bản đồ

Các tham số tìm việc:

`q`, `cityId`, `categoryId`, `employmentType`, `workMode`, `maxRequiredExperience`, `salaryMin`, `salaryMax`, `lat`, `lng`, `radiusKm`, `sort`, `page`, `pageSize`.

Quy tắc:

- Tìm từ khóa trong tiêu đề, công ty và mô tả, không phân biệt hoa thường và dấu tiếng Việt.
- Dùng `unaccent` của PostgreSQL cho tìm kiếm bỏ dấu. [Tài liệu PostgreSQL](https://www.postgresql.org/docs/current/unaccent.html)
- Các bộ lọc kết hợp bằng **AND**.
- Lọc lương theo khoảng giao nhau; khi bật lọc lương, tin “thỏa thuận” không được tính là phù hợp.
- Sắp xếp theo mới nhất, lương hoặc khoảng cách; mặc định mới nhất.
- Sắp xếp khoảng cách yêu cầu có điểm tìm kiếm.
- Điểm tìm kiếm và bán kính phải được gửi đủ cùng nhau.
- UI cung cấp bán kính 3, 5, 10, 20 và 50 km.
- Khoảng cách là đường thẳng, tính bằng Haversine trong SQL; giao diện ghi rõ ý nghĩa.

Danh sách và bản đồ dùng chung một hàm dựng điều kiện lọc ở backend.

- Danh sách có phân trang.
- API bản đồ trả tối đa 200 tin có tọa độ phù hợp, kèm tổng số và cờ báo bị giới hạn.
- Khi vượt giới hạn, giao diện yêu cầu thu hẹp bộ lọc.
- Các tin trùng tọa độ được gom trong một ghim, popup liệt kê các tin.
- Di chuyển bản đồ chỉ đổi vùng nhìn, không tự thay đổi điều kiện tìm kiếm.
- Vị trí cá nhân dùng cho truy vấn hiện tại, không lưu vào hồ sơ và không ghi vào log.
- Khi quyền vị trí bị từ chối, người dùng vẫn chọn điểm thủ công được.

Bản đồ sử dụng tile OpenStreetMap, có attribution và tuân thủ chính sách sử dụng. **Demo local vẫn cần Internet để tải nền bản đồ**; không tải sẵn bản đồ để dùng offline. Khi mạng lỗi, danh sách và bộ lọc vẫn hoạt động, vùng bản đồ hiện thông báo. [Chính sách tile OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)

### 3.4. Bảo mật

**Đăng nhập**

- Argon2id với cấu hình tối thiểu 19 MiB bộ nhớ, 2 lượt và parallelism 1. [Hướng dẫn OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- Mật khẩu dài 12–128 ký tự; không lưu hoặc ghi log mật khẩu.
- Session lưu PostgreSQL; cookie chỉ chứa định danh session.
- Cookie `HttpOnly`, `SameSite=Lax`; thời hạn tối đa 8 giờ kể từ đăng nhập.
- Tạo lại session khi đăng nhập, hủy khi đăng xuất.
- Đổi mật khẩu làm mất hiệu lực các phiên cũ.
- HTTP được dùng trên localhost; cấu hình chạy HTTPS phải bật `Secure`. [Tài liệu Express Session](https://expressjs.com/en/resources/middleware/session/)
- Giới hạn đăng nhập theo IP và tài khoản; không trả thông báo phân biệt “email không tồn tại” với “mật khẩu sai”.

**Phân quyền và dữ liệu**

- Mỗi API kiểm tra vai trò và quyền sở hữu.
- Kiểm tra trạng thái tài khoản từ database, không tin vai trò do frontend gửi.
- Truy vấn SQL có tham số; các trường sắp xếp dùng danh sách cho phép.
- Zod kiểm tra dữ liệu tại backend.
- Nội dung tin dùng văn bản thuần, không nhận HTML tùy ý.
- Dùng CSRF token gắn với session cho request thay đổi dữ liệu.
- Dùng Helmet, giới hạn kích thước request và trả lỗi tập trung.
- Log không chứa session, mật khẩu, CV hoặc nội dung hồ sơ cá nhân.

**Upload CV**

- Một file/request, tối đa **5 MiB**.
- Kiểm tra phần mở rộng, MIME và dấu hiệu định dạng PDF.
- Tên lưu nội bộ do server tạo, không dùng tên upload làm đường dẫn.
- Lưu ngoài vùng static, tải qua API kiểm tra quyền.
- Trả file dưới dạng attachment.
- Nếu lưu file hoặc ghi database thất bại, dọn phần file chưa được ghi nhận.
- Không phân tích nội dung PDF trong phiên bản đầu.
- Kiểm tra định dạng không được mô tả là đã quét virus.

---

## 4. Kế hoạch 8 tuần và cách phối hợp

### 4.1. Phân công

Gọi bạn là **A**, thành viên còn lại là **B**.

- **A** phụ trách chính trải nghiệm ứng viên, tìm kiếm và bản đồ.
- **B** phụ trách chính nhà tuyển dụng, xác thực và quản trị.
- Mỗi người làm cả giao diện lẫn API trong phạm vi mình phụ trách.
- Cùng rà soát database, session, upload CV và phân quyền.
- Người còn lại đọc thay đổi trước khi hợp nhất vào nhánh chính.

### 4.2. Các mốc triển khai

| Tuần | Công việc A | Công việc B | Kết quả cần đạt |
|---|---|---|---|
| **1 — Phân tích và thiết kế** | Use case ứng viên, tìm kiếm, wireframe, test case | Use case nhà tuyển dụng/admin, kiến trúc, ERD, API | Bộ thiết kế thống nhất, backlog có thứ tự và tiêu chí nghiệm thu |
| **2 — Nền tảng** | Khung frontend, điều hướng, form xác thực, gọi API | Thiết lập PostgreSQL, migration, đăng ký/đăng nhập/session/phân quyền | Hai vai trò đăng nhập được, dữ liệu lưu thật, có test xác thực |
| **3 — Công ty và tin** | Danh sách, chi tiết việc và công ty | Hồ sơ công ty, tạo/sửa/đóng tin, giao diện quản lý | Nhà tuyển dụng đăng tin; khách xem được tin từ database |
| **4 — CV và ứng tuyển** | Hồ sơ ứng viên, upload CV, gửi đơn, xem đơn đã nộp | Danh sách ứng viên, tải CV, đổi trạng thái | Luồng tuyển dụng xuyên suốt chạy được; bản CV cũ được giữ nguyên |
| **5 — Tìm kiếm và lọc** | Tìm kiếm, SQL lọc, phân trang, URL tìm kiếm | Lưu việc, lọc hồ sơ theo tin/trạng thái, rút hồ sơ | Các bộ lọc kết hợp đúng, chặn ứng tuyển trùng và xử lý xung đột |
| **6 — Bản đồ và khoảng cách** | Ghim, popup, vị trí hiện tại, bố cục mobile | Haversine, API bản đồ, chọn vị trí khi đăng tin | Tìm theo bán kính đúng; danh sách và bản đồ dùng chung điều kiện |
| **7 — Quản trị và kiểm tra tổng thể** | Kiểm thử luồng ứng viên, responsive, lỗi giao diện | Báo cáo tin, ẩn/khôi phục, khóa tài khoản, test quyền | Các luồng quản trị chạy được; xử lý các lỗi ảnh hưởng nghiệp vụ |
| **8 — Hoàn thiện và bảo vệ** | Ảnh màn hình, phần báo cáo giao diện, kịch bản demo | Hướng dẫn cài đặt, backup/restore, báo cáo backend | Chạy bản build trên hai máy, tài liệu khớp sản phẩm, tập bảo vệ |

Bảo mật và kiểm thử được làm cùng từng chức năng. Tuần 7 là kiểm tra tổng thể.

**Mốc quan trọng:** cuối tuần 4 phải có luồng đăng tin → nộp CV → xem CV → đổi trạng thái. Nếu chậm, giảm trang trí và biểu đồ thống kê trước; giữ nguyên phân quyền, upload an toàn và luồng chính.

### 4.3. Quy trình dùng AI và học dần

Mỗi nhiệm vụ đi qua một vòng:

**Yêu cầu nhỏ → AI hỗ trợ triển khai → chạy thử → đọc luồng dữ liệu → tự sửa một thay đổi nhỏ → kiểm thử → commit.**

Mỗi nhiệm vụ cần có:

- Mô tả hành vi người dùng.
- API và dữ liệu liên quan.
- Điều kiện hoàn thành.
- Các trường hợp sai cần chặn.
- Ghi chú ngắn về điều vừa học.

Dành khoảng **2–3 giờ/tuần/người** trong quỹ thời gian để học trên code đang làm:

| Giai đoạn | Kiến thức trọng tâm |
|---|---|
| Tuần 1–2 | JavaScript, Git, React cơ bản, HTTP, SQL, session |
| Tuần 3–4 | Form, REST API, khóa ngoại, transaction, multipart và phân quyền |
| Tuần 5–6 | Truy vấn lọc, phân trang, URL, tọa độ và Haversine |
| Tuần 7–8 | Kiểm thử, đọc log, debug, build, backup và trình bày hệ thống |

Không yêu cầu AI dựng toàn bộ website trong một lần. Mỗi thay đổi giữ phạm vi đủ nhỏ để hai người hiểu và khôi phục được.

---

## 5. Kiểm thử, nghiệm thu và bàn giao

### 5.1. Các tình huống bắt buộc

| Nhóm | Tình huống cần kiểm tra |
|---|---|
| Xác thực | Email trùng, sai mật khẩu, hết phiên, đăng xuất, giới hạn thử đăng nhập |
| Phân quyền | Ứng viên gọi API nhà tuyển dụng; nhà tuyển dụng A truy cập tin/đơn/CV của B; tự gửi trường admin |
| Tin tuyển dụng | Thiếu công ty, thiếu vị trí, lương sai, đóng tin, hết hạn, bị admin ẩn |
| CV | PDF hợp lệ, file giả, file quá lớn, tên file bất thường, tải CV trái quyền |
| Ứng tuyển | CV không thuộc người gửi, gửi hai lần, tin đóng khi đang gửi, đổi CV sau khi nộp |
| Trạng thái | Chuyển sai bước, sửa trạng thái kết thúc, rút đơn đồng thời với nhà tuyển dụng xử lý |
| Tìm kiếm | Có dấu/không dấu, kết hợp nhiều bộ lọc, trang rỗng, sắp xếp ổn định |
| Lương | Khoảng giao nhau, lương thỏa thuận, cận dưới lớn hơn cận trên |
| Vị trí | Tin trong/ngoài bán kính, nằm sát biên, tọa độ bằng 0 hợp lệ, tin remote |
| Bản đồ | Trùng ghim, giới hạn 200 kết quả, từ chối định vị, lỗi mạng |
| Quản trị | Ẩn/khôi phục tin, khóa tài khoản làm mất quyền phiên đang mở, lịch sử quản trị |
| Dữ liệu | Khởi động lại server, migration mới, backup và restore cả database lẫn CV |

### 5.2. Phương pháp kiểm thử

- **Unit test:** tính khoảng cách, điều kiện chuyển trạng thái và logic lọc.
- **Integration test:** API chạy với PostgreSQL thật, tập trung quyền truy cập, transaction và ràng buộc.
- **E2E:** ba luồng ứng viên, nhà tuyển dụng và admin.
- Database test riêng; bộ test từ chối chạy thao tác dọn dữ liệu trên database đồ án.
- Kiểm tra giao diện desktop và mobile, bàn phím, trạng thái rỗng/lỗi và nội dung dài.
- Kiểm tra một lượt tổng thể, sửa theo nhóm lỗi rồi xác nhận lại.

### 5.3. Dữ liệu và chạy demo

Chuẩn bị dữ liệu giả, ghi rõ là dữ liệu minh họa:

- 1 admin, 3 nhà tuyển dụng và 5 ứng viên.
- Khoảng 30 tin trải trên nhiều ngành, mức lương, trạng thái và loại việc.
- Địa điểm demo tại Hà Nội, Đà Nẵng và TP.HCM.
- Một số tin nằm gần nhau để thử bán kính và ghim trùng.
- CV PDF mẫu, hồ sơ ở các trạng thái và báo cáo tin mẫu.
- Bộ dữ liệu kiểm tra riêng khoảng 500 tin cho tìm kiếm.

Dùng mục tiêu nội bộ: API tìm kiếm trả kết quả dưới 1 giây trong điều kiện chạy local với bộ 500 tin; đo và ghi môi trường thử, không coi là cam kết tải thực tế.

Bản demo:

- Frontend build được Express phục vụ tại `http://localhost:3000`.
- PostgreSQL và CV được lưu trên máy.
- Có lệnh cài dependency, migration, seed, chạy dev, build và chạy demo.
- Có cấu hình mẫu; secret và CV thật không đưa lên Git.
- Backup gồm database và vùng lưu CV.
- Kiểm tra cài đặt/chạy trên cả hai máy trước ngày bảo vệ.

### 5.4. Tiêu chí hoàn thành

Đồ án đạt khi:

1. Hai vai trò thực hiện được toàn bộ luồng tuyển dụng trên dữ liệu thật.
2. Tìm kiếm, bộ lọc, bản đồ và bán kính hoạt động nhất quán.
3. CV lưu bền vững, giữ đúng bản đã nộp và không bị truy cập trái quyền.
4. Tin đóng, hết hạn hoặc bị ẩn được xử lý đúng.
5. Trạng thái hồ sơ và lịch sử được cập nhật nhất quán.
6. Các test về quyền sở hữu, ứng tuyển trùng, upload và transaction đều qua.
7. Bản build chạy được trên hai máy, có khả năng backup/restore.
8. Tài liệu phân tích và thiết kế phản ánh đúng sản phẩm cuối.
9. Cả hai thành viên giải thích được luồng request, session, SQL, CV và phân quyền của phần mình làm.

**Bàn giao cuối:** mã nguồn, migration, dữ liệu mẫu, bộ phân tích và thiết kế, đặc tả API, báo cáo kiểm thử, hướng dẫn chạy, hướng dẫn backup/restore và kịch bản demo bảo vệ.
