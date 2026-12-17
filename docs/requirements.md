# Yêu cầu 2.0

[Đặc tả bổ sung 2.0](jobradius-2.md) cập nhật quyền theo địa bàn, trạng thái kiểm duyệt, dữ liệu tối thiểu khi chia sẻ, thanh toán và ghép nối. Các yêu cầu của bản đầu được giữ dưới đây để truy vết.

# Đặc tả yêu cầu và truy vết

Vai trò: khách, `candidate`, `employer`, `admin`. Backend lấy ID người dùng từ session; không nhận owner/role quản trị từ client. `/api/v1` là tiền tố các API bên dưới. 401: chưa xác thực/hết phiên; 403: vai trò/CSRF; 404: tài nguyên thiếu hoặc ngoài phạm vi; 409: trùng/xung đột; 422: đầu vào sai.

| Mã | Use case / tiêu chí nghiệm thu | API chính | Kiểm thử |
|---|---|---|---|
| REQ-01 | UC-AUTH: đăng ký candidate/employer, login/logout, phiên tối đa 8h; block/password invalidates | `/auth/*`, `PATCH /me/password` | AUTH, SESSION, CSRF |
| REQ-02 | UC-SEARCH: q bỏ dấu + AND filters + pagination/sort ổn định | `GET /jobs`, `/jobs/map`, `/catalogs` | SEARCH, SALARY |
| REQ-03 | UC-NEAR: điểm/manual/GPS+bán kính; Haversine; remote no-pin; map max200 | `GET /jobs`, `/jobs/map` | GEO, MAP, E2E-GPS |
| REQ-04 | UC-PUBLIC: xem việc/công ty; hidden không public, closed/expired không apply | `GET /jobs/:id`, `/companies/:id` | JOB-PUBLIC |
| REQ-05 | UC-COMPANY: employer một company, complete trước publish | `/employer/company` | COMPANY, OWNERSHIP |
| REQ-06 | UC-JOB: draft→published→closed; edit merged validation; hidden độc lập | `/employer/jobs`, `/:id`, `/:id/status` | JOB-STATE, MERGED, RACE-JOB |
| REQ-07 | UC-PROFILE: candidate profile; PDF private/versioned/quota/archive/download | `/me/profile`, `/me/cvs/*` | PDF, QUOTA, CV-ACCESS |
| REQ-08 | UC-SAVED: save/remove/list own jobs kể cả closed/expired | `/me/saved-jobs/*` | SAVED, OWNERSHIP |
| REQ-09 | UC-APPLY: one candidate/job; own active CV; immutable snapshots; atomic event | `POST /jobs/:id/applications` | APPLY, SNAPSHOT, RACE-JOB |
| REQ-10 | UC-TRACK: candidate xem own history/CV và withdraw active status | `/me/applications/*` | WITHDRAW, RACE-STATUS |
| REQ-11 | UC-REVIEW: employer own job applicants/CV/status; withdrawn metadata only | `/employer/applications/*` | EMPLOYER, CV-ACCESS, RACE-STATUS |
| REQ-12 | UC-REPORT: candidate báo cáo; admin dismiss/hide atomic và audit | `POST /jobs/:id/reports`, `/admin/reports/*` | REPORT, AUDIT |
| REQ-13 | UC-MODERATION: admin stats/users/jobs; hide/restore, block/unblock | `/admin/stats`, `/admin/jobs/*`, `/admin/users/*` | MODERATION, SESSION |
| REQ-14 | UC-LANGUAGE: UI vi/en mặc địnhvi, localStorage; không dịch UGC; giữ state | UI mọi màn hình | E2E-I18N |
| REQ-15 | UC-ACCESS: desktop/mobile, label, keyboard, tải/rỗng/lỗi, duplicate submit | UI mọi form/list | E2E-FLOW, MANUAL-A11Y |
| REQ-16 | UC-OPERATE: migrations/seed/build/test DB guards/backup DB+CV | npm scripts, scripts/*.ps1 | BUILD, DB-GUARD, RESTORE |

## Quyền truy cập

| Dữ liệu/thao tác | Khách | Candidate | Employer | Admin |
|---|---|---|---|---|
| Việc/công ty công khai và catalogs | Xem | Xem | Xem | Xem |
| Profile/CV cá nhân | — | Own | — | — |
| Saved/applications | — | Own | — | — |
| Company/jobs quản lý | — | — | Own | Moderation riêng |
| Applicants + CV đang hiệu lực | — | Own application | Job own | — |
| Application đã rút | — | Own đầy đủ | Metadata lịch sử | — |
| Reports tạo | — | Có | — | — |
| Reports xử lý/audit/stats | — | — | — | Có |
| User block/unblock | — | — | — | Có |

## Use case tổng quan

```mermaid
flowchart LR
    Guest[Khách] --> Search[Tìm và xem việc/công ty]
    Candidate[Ứng viên] --> Search
    Candidate --> Profile[Hồ sơ và CV riêng]
    Candidate --> Apply[Nộp / theo dõi / rút hồ sơ]
    Candidate --> Saved[Lưu việc và báo cáo]
    Employer[Nhà tuyển dụng] --> Company[Công ty và tin tuyển dụng]
    Employer --> Review[Ứng viên của tin mình]
    Admin[Quản trị viên] --> Moderate[Báo cáo / ẩn tin / khóa tài khoản]
```

## Luồng chính và trường hợp thay thế

**UC-APPLY:** candidate đã login → chọn tin còn published/visible/active/unexpired → chọn own CV chưa archive → gửi lời nhắn → server khóa job, kiểm tra profile/CV/quyền → ghi application+snapshot+event → UI hiện lịch sử. Trùng trả409; tin vừa đóng/ẩn hoặc hết hạn trả lỗi nghiệp vụ; rollback không để event/đơn nửa vời.

**UC-REVIEW:** employer chọn own application → đọc snapshot và tải CV → chọn trạng thái tiếp theo + lời nhắn + expectedStatus → transaction khóa application và ghi event → candidate thấy kết quả. Rút đồng thời hoặc màn hình cũ trả409; withdrawn loại bỏ dữ liệu cá nhân ở mọi response employer. Metadata được giữ gồm id/jobId/status/timestamps và tên tin/công ty hiện tại, không lấy từ snapshot; không candidateId/contact/CV/snapshot/coverLetter/events.

**UC-MODERATION:** admin xem report → dismiss hoặc hide_job → ghi report action, job flag và audit trong transaction. Khóa user làm tăng authVersion, session đang mở hết hiệu lực ở request kế tiếp; mở khóa yêu cầu login mới.

**UC-LANGUAGE:** chọn vi/en ở shell → dictionary thay nhãn/menu/errors/categories/roles → locale lưu localStorage → dữ liệu form/file/filter/session giữ nguyên. Văn bản công ty/tin/lời nhắn/CV giữ nguyên.

## REQ-17 và REQ-18 — bổ sung 18/10/2026

- **REQ-17 / UC-SKILLS:** ứng viên tự nhập tối đa 10 kỹ năng, 40 ký tự/kỹ năng, không rỗng; thêm bằng Enter/button, xóa, đổi thứ tự bằng bàn phím. API chuẩn hóa Unicode/khoảng trắng và bỏ trùng không phân biệt hoa/thường. PATCH thiếu skills giữ nguyên, [] xóa hết. Snapshot mới chụp skills trong transaction ứng tuyển; snapshot cũ thiếu trường không bị sửa ngược. Employer list hiện tối đa ba kỹ năng đầu, detail hiện đầy đủ; sau withdraw không còn skills hay snapshot trong response employer.
- **REQ-18 / UC-PREVIEW:** candidate xem own CV kể cả archive; employer xem đúng CV đã nộp vào tin của mình và chưa withdrawn. Admin/khách/employer khác bị từ chối. Viewer dùng PDF.js, worker và fonts/CMap cùng origin; dùng API private hiện có, không static/public URL. Có trang/zoom/fit/download/VI–EN, cancel/dispose và text layer; scan không OCR, PDF mật khẩu/hỏng có thông báo. Mỗi lần mở kiểm quyền; đang mở kiểm lại khi focus và mỗi 30 giây bằng HEAD cùng handler GET. Hết quyền phát hiện được thì xóa canvas/text/worker. Bytes đã ra trình duyệt không được coi là có thể thu hồi tuyệt đối.
- **A11Y bổ sung:** viền input >=3:1 trên trắng, focus visible, nút kỹ năng/PDF >=44px, error theo field/code, modal Escape/focus return, giữ draft/file/filter/session khi đổi Việt–Anh. Quota hiển thị cả archive; HTTP409 quota không hiển thị thêm STATUS_CONFLICT.
