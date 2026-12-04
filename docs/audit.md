# Rà soát trước triển khai

Brief gốc lưu nguyên văn tại [original-plan.md](original-plan.md). Đây là các quyết định đã được chấp nhận sau rà soát; không phải yêu cầu thêm tính năng.

| Mức | Khoảng trống | Quyết định sửa | Bằng chứng cần có |
|---|---|---|---|
| P1 | Rút hồ sơ nhưng employer vẫn tải CV/đọc snapshot | Employer chỉ metadata lịch sử sau rút; candidate giữ quyền own; admin không CV | API detail/list/CV sau withdraw |
| P1 | Apply đồng thời close/hide | Cùng khóa hàng job, kiểm tra điều kiện trong transaction | Test hai connection PG, chỉ một kết quả hợp lệ |
| P1 | Snapshot/CV có thể đổi sau apply | Snapshot và CV reference bất biến; event ghi atomic | Sửa profile/job/CV rồi xem đơn cũ |
| P1 | Status và withdraw đua nhau | Khóa hàng application + expectedStatus + 409 | Hai thao tác dùng trạng thái cũ |
| P1 | Session bị revive sau unlock | Absolute 8 giờ + tăng authVersion khi block/password | Session cũ bị từ chối sau unlock |
| P1 | PATCH kiểm tra từng field, bỏ qua salary/coordinate quan hệ | Merge current+patch rồi validate toàn bộ | PATCH một cận lương hoặc workMode |
| P1 | Mơ hồ ngày hết hạn | Hết ngày theo Asia/Ho_Chi_Minh | Boundary thời gian và UI |
| P1 | GPS lộ qua URL/log | GPS tạm trong state, không route query/log; manual point được share | E2E URL, kiểm tra lớp fetch/log |
| P1 | Upload không giới hạn tài nguyên tổng | 20 file, 100 MiB, 10 upload/15 phút; 5 MiB/file | Quota/rate tests và audit file |
| P1 | Dọn test nhầm DB đồ án | Database test riêng, tên được kiểm tra trước reset | Từ chối DATABASE_URL dacs2 |
| P1 | Backup chỉ SQL, thiếu CV | Dừng app; pg_dump + sao chép CV cùng manifest; restore target mới | Restore riêng và audit tham chiếu |
| P2 | i18n có nguy cơ reset form/file/filter | Dictionary vi/en toàn UI, roles/categories/errors; state không phụ thuộc locale | E2E đổi ngôn ngữ khi đang soạn |
| P2 | Scope/time quá rộng nếu trang trí thêm | UI thực dụng nền sáng/teal/system font; không landing/animation/charts | Desktop/mobile và luồng chính |

## Ngân sách và phạm vi

8 tuần ×2 người ×10–15 giờ =160–240 giờ, gồm 32–48 giờ học. Luồng chính hoàn tất cuối tuần 4 là cổng quyết định. SQL trực tiếp, không ORM/PostGIS trong bản này; Haversine cho khoảng cách đường thẳng, không tính quãng đường giao thông. Giữ tất cả endpoint gốc. Ngoài phạm vi: hosting, chat, AI, CV builder, payment, social login, email recovery/verification, scheduling/geocoding.

## Giới hạn bằng chứng

Dữ liệu mẫu là giả. Cấu hình local không phải bằng chứng chịu tải production. Mục tiêu tìm 500 tin <1 giây chỉ có ý nghĩa cùng môi trường đo và số liệu thực tế. Tile bản đồ cần Internet; khi lỗi vẫn có danh sách. File-type validation không phải quét virus. Kiểm tra hai máy và backup/restore chỉ được đánh dấu hoàn thành sau khi chạy thật và lưu kết quả.
