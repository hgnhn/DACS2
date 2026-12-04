# Kế hoạch triển khai đã rà soát

Ngày 13/10/2026, tác giả chọn lịch **10 tuần như mẫu cơ sở 2** cho đề cương đăng ký học phần. Bản hiện tại là `reports/De_cuong_DACS2_JobRadius_theo_mau_KHMT.docx`, đã đối chiếu định dạng và phân trang với mẫu KHMT. Bảng 8 tuần bên dưới ghi kế hoạch triển khai ban đầu đã audit; xem `docs/project-proposal.md` để phân biệt lịch đề cương mới với lịch ban đầu.

Nguồn đã xác nhận: [kế hoạch gốc](original-plan.md), [quyết định rà soát](audit.md). Tài liệu này dùng để kiểm tra phạm vi; hợp đồng triển khai cuối được ghi trong [OpenAPI](openapi.yaml) và [kiến trúc](architecture.md).

## Mục tiêu và giới hạn

Hoàn thành luồng nhà tuyển dụng đăng tin → ứng viên tìm/lọc theo khu vực hoặc điểm/bán kính → gửi CV → nhà tuyển dụng xử lý → ứng viên theo dõi/rút hồ sơ. Khách xem việc/công ty; admin xử lý báo cáo, tin và tài khoản. Chạy local, không hosting. Giữ stack Node 24 / React 19 / Express 5 / PostgreSQL 18, JavaScript ES Modules, SQL tham số hóa. Không thêm các tính năng ngoài phạm vi trong kế hoạch gốc.

## Các bất biến phải có ngay từ nền tảng

1. Vai trò chỉ do backend quyết định; đăng ký công khai không tạo admin. Session PostgreSQL hết hạn tuyệt đối sau 8 giờ; `authVersion` tăng khi khóa hoặc đổi mật khẩu. Mở khóa không làm session cũ hợp lệ lại.
2. CV lưu ngoài static; PDF ≤5 MiB, quota 20 file/100 MiB và rate 10 upload/15 phút. CV của đơn cũ không bị thay thế; lưu trữ ngừng dùng cho đơn mới nhưng không phá lịch sử.
3. Một ứng viên/một tin chỉ có một đơn, kể cả sau khi rút. Transaction tạo đơn + snapshot hồ sơ/tin/CV + event ban đầu. CV và snapshot không được sửa về sau.
4. Apply và close/hide cùng khóa hàng tin để giải quyết cuộc đua. Status/withdraw khóa đơn và kiểm tra `expectedStatus`; phía đến sau nhận 409.
5. Tin `draft → published → closed`, không mở lại. Ẩn là cờ độc lập. Hạn nộp tính đến cuối ngày Việt Nam. PATCH kiểm tra dữ liệu sau khi gộp với hàng hiện tại.
6. Nhà tuyển dụng chỉ nhận metadata lịch sử khi hồ sơ đã rút: không contact, profile/job/CV snapshot, cover letter hay tải CV. Ứng viên vẫn xem đơn của mình; admin không có endpoint CV.
7. Tìm danh sách/bản đồ dùng chung điều kiện AND; lương theo khoảng giao, loại thỏa thuận không khớp bộ lọc lương. Điểm+bán kính đủ bộ; remote không tọa độ loại khỏi tìm bán kính. Giới hạn bản đồ 200 kết quả.
8. Vị trí GPS chỉ ở state tạm, không lưu query URL, hồ sơ hay log. Điểm chọn thủ công có thể được chia sẻ bằng URL. Chuyển vi/en không remount form, không mất file/filter/session; không dịch nội dung người dùng.

## Mốc 8 tuần

| Tuần | A: ứng viên/tìm kiếm | B: tuyển dụng/xác thực/admin | Cổng kiểm tra |
|---|---|---|---|
| 1 | Use case, wireframe, test case | ERD, API, trạng thái/quyền | Bộ thiết kế thống nhất |
| 2 | Shell UI, form, lớp fetch, i18n | PG, migration, session, RBAC/CSRF | Đăng ký/đăng nhập/test quyền chạy thật |
| 3 | Danh sách, chi tiết, công ty | Company, draft/edit/publish/close | Tin từ DB được tìm thấy |
| 4 | Profile, CV, apply, lịch sử | Applicant list, tải CV, status | Luồng xuyên suốt và snapshot giữ nguyên |
| 5 | Filter, URL, pagination | Saved, withdraw, expectedStatus | Trùng và xung đột bị chặn |
| 6 | Map, vị trí, mobile | SQL Haversine, pin editor | List/map nhất quán, GPS tạm |
| 7 | Responsive, a11y, lỗi | Reports, hide, lock, audit | Integration/E2E cho quyền và race |
| 8 | Demo, ảnh, phần UI báo cáo | Build, backup/restore, backend báo cáo | Kiểm tra hai máy, tập bảo vệ |

Mỗi tuần có 20–30 giờ cả nhóm; tổng 160–240 giờ. Học 2–3 giờ/người/tuần nằm trong quỹ này (32–48 giờ), không cộng thêm. Bảo mật và kiểm thử làm cùng chức năng. Nếu cuối tuần 4 chưa xong luồng chính, giảm trang trí và thống kê trước; không cắt kiểm tra quyền, CV, transaction hay xung đột.

## Trình tự triển khai và bàn giao

Migration/seed → API kiểm tra quyền → UI → kiểm thử luồng → cập nhật tài liệu trong cùng thay đổi. API `/api/v1` gồm toàn bộ endpoint gốc. React dùng `fetch` chung, AbortController chống kết quả tìm cũ ghi đè; UI có tải/rỗng/lỗi/thành công/hết phiên. Bản build Express phục vụ UI/API cùng origin. Bàn giao code, lockfile, migration, seed, OpenAPI, Mermaid, test report, runbook và kịch bản bảo vệ.

Không ghi “đã qua” khi chỉ có test case. [test-plan.md](test-plan.md) lưu trạng thái và lệnh tái hiện; kiểm tra máy thứ hai cần người thực hiện ghi bằng chứng.
