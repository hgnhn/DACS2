# Kịch bản demo và bàn giao

Toàn bộ công ty, việc, người dùng và CV trong seed là dữ liệu minh họa. Không dùng thông tin cá nhân thật khi trình chiếu.

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Admin | admin@demo.local | DemoPassword123! |
| Nhà tuyển dụng | employer@demo.local | DemoPassword123! |
| Ứng viên | candidate@demo.local | DemoPassword123! |

Seed dự kiến: 1admin, 3employer, 5candidate và khoảng30 việc tại Hà Nội, Đà Nẵng, TP.HCM; nhiều ngành, lương, loại việc, trạng thái và tọa độ trùng/gần nhau. Kiểm tra script seed để biết dữ liệu thực tế. Không gọi các số trên là bằng chứng đã seed nếu chưa chạy.

## Demo 10–15 phút

1. Start bản build, tìm việc với từ khóa có/không dấu; kết hợp khu vực, ngành, hình thức, lương. Chuyển vi/en và chỉ ra nội dung tin vẫn giữ ngôn ngữ người viết.
2. Mở bản đồ, popup việc trùng tọa độ; chọn điểm/bán kính, giải thích khoảng cách đường thẳng. Từ chối GPS vẫn dùng điểm thủ công. GPS không nằm trong URL chia sẻ.
3. Employer hoàn thành company, tạo draft, ghim điểm và publish. Giải thích onsite/hybrid cần tọa độ, remote có thể không có ghim.
4. Candidate cập nhật profile, chọn/upload PDF, gửi đơn. Sửa profile hoặc upload CV mới rồi mở đơn cũ: snapshot và CV lúc nộp giữ nguyên. Gửi lần hai bị từ chối.
5. Employer xem own applicant, tải CV, đổi submitted→reviewing→interview_invited với lời nhắn. Candidate xem history. Khi rút hồ sơ, employer chỉ còn metadata và không tải CV.
6. Admin xử lý báo cáo hide_job, job biến mất khỏi public search; restore chỉ gỡ hidden flag. Khóa tài khoản khi người đó đang login: request kế tiếp bị từ chối; unlock vẫn cần login mới.
7. Mở test report và giải thích expectedStatus/409, row lock apply–close/hide, transaction event, quyền ownership, session PostgreSQL, CSRF và CV private.
8. Trình bày backup gồm SQL+file với checksum; chỉ demo restore vào database/thư mục mới đã chuẩn bị, không ghi đè DB đang bảo vệ.

## Câu hỏi bảo vệ

- Một request đi qua React→fetch→session/CSRF→role/owner→Zod→SQL như thế nào?
- Vì sao UUID không thay thế kiểm tra ownership? Vì sao CV không để trong public?
- Vì sao FK/UNIQUE và transaction cùng cần thiết? Hai request apply đồng thời được chặn thế nào?
- Vì sao khóa job giải quyết apply–close/hide; expectedStatus giải quyết status–withdraw?
- Snapshot khác reference ra sao? Archive CV khác xóa file ra sao?
- Lương thỏa thuận, remote no-pin, deadline cuối ngày Việt Nam và Haversine xử lý thế nào?
- Unlock có revive session cũ không? CSRF token khác cookie HttpOnly ở điểm nào?

## Checklist hai máy

Chưa kiểm tra bên ngoài máy hiện tại. A và B cần tự chạy và ghi ngày/máy/kết quả vào [test-plan.md](test-plan.md): clone/npm ci, `.env` riêng, PG18, migrate/seed, dev, build/start, integration/E2E, tải CV sau restart, backup/restore đích mới, mobile và tile Internet. Không copy secret/CV thật qua Git. Bàn giao `.env.example`, lockfile, migration, seed, docs, test và hướng dẫn; mỗi người giải thích được phần mình và đọc phần còn lại.

## Kỹ năng nổi bật và preview CV

Trước khi demo: chạy migration mới, build lại UI rồi mở `http://localhost:3001`. Migration giữ dữ liệu cũ; các hồ sơ và đơn cũ có thể chưa có kỹ năng. Không seed lại để giả lập kỹ năng của các đơn đã nộp.

1. Candidate mở Hồ sơ: thêm React, SQL, Giao tiếp; đổi thứ tự bằng nút, thử thêm trùng, đổi Việt–Anh trong khi có draft/file. Lưu và tải lại để kiểm chứng dữ liệu.
2. Đối chiếu số CV/dung lượng gồm archive. Nhấn Xem CV: đổi trang, zoom, vừa chiều rộng; đổi ngôn ngữ ngay trong viewer và đóng bằng Escape.
3. Nộp một đơn mới. Employer thấy tên ứng viên và ba kỹ năng đầu trên list; detail hiển thị toàn bộ skills từ snapshot và Xem CV ở phần đầu.
4. Điền nháp trạng thái/lời nhắn, mở và đóng viewer: nội dung đang nhập được giữ. Candidate đổi skills của profile; employer vẫn thấy snapshot kỹ năng lúc nộp.
5. Candidate rút đơn. Employer không mở mới được CV; viewer đang mở sẽ xóa nội dung khi kiểm quyền lại (focus hoặc tối đa chu kỳ 30s). Reload list/detail không còn kỹ năng hay dữ liệu cá nhân.
6. Giải thích rõ preview vẫn truyền bytes tới trình duyệt; không có cách thu hồi tuyệt đối dữ liệu đã nhận hoặc file đã tải. PDF scan xem được nhưng không OCR; PDF có mật khẩu/hỏng hiện trạng thái lỗi và đường thử lại.

Câu hỏi học thêm: vì sao skills dùng text[] còn snapshot dùng JSONB; vì sao không điền kỹ năng mới vào đơn cũ; vì sao attachment vẫn xem được qua fetch; worker khác render task thế nào; HEAD kiểm quyền có dùng đúng handler GET không; vì sao canvas bị xóa sau thu hồi quyền mà vẫn không thể hứa thu hồi mọi bản sao.
