# Tính năng cần xem xét

Rà soát ngày 04/12/2026.

| Ưu tiên | Tính năng / vấn đề | Tiêu chí nghiệm thu | Kiến thức cần học | Trạng thái |
|---|---|---|---|---|
| P1 | Chọn tin khi công ty có hơn 50 tin | Chuyển trang ngay trong bộ chọn, giữ tin đã chọn khi đổi trang danh sách | Phân trang API, trạng thái loading và URL | Đã triển khai |
| P1 | Quay lại danh sách từ chi tiết | Giữ tin, trạng thái, từ khóa và trang đang mở | React Router, URL state | Đã triển khai |
| P2 | Cảnh báo hồ sơ và tin chưa lưu | Rời trang hoặc tải lại có cảnh báo khi còn thay đổi, lưu thành công thì hết cảnh báo | So sánh với bản đã lưu, `useBlocker`, `beforeunload` | Đã triển khai |
| P2 | Dùng lại CV đã lưu trữ | CV dùng lại có thể được chọn khi ứng tuyển, có phản hồi Việt–Anh | Vòng đời CV, ownership, PATCH | Đã triển khai |
| P2 | Tìm ứng viên theo tên hoặc kỹ năng | Tìm bỏ dấu trên dữ liệu lúc nộp, kết hợp bộ lọc của công ty và loại đơn đã rút | JSONB, `unaccent`, tham số SQL | Đã triển khai |

## Phạm vi vừa bổ sung

- Kỹ năng tự nhập: tối đa 10, 40 ký tự mỗi kỹ năng; thứ tự ưu tiên, ba kỹ năng đầu trên danh sách nhà tuyển dụng. Có migration cộng thêm, snapshot lúc ứng tuyển và tương thích snapshot cũ.
- Xem CV bằng PDF.js trong ứng dụng, fetch qua API CV private có sẵn. Viewer có trang/zoom/vừa chiều rộng, text layer, Việt–Anh, lỗi và hủy tác vụ.
- Quota CV, tên ứng viên trên danh sách, tương phản input và lỗi HTTP 409 theo mã nghiệp vụ.

Không suy ra kỹ năng từ PDF, không chấm điểm/xếp hạng ứng viên, không công khai hồ sơ. Những mở rộng này cần đề xuất riêng trước khi đưa vào phạm vi đồ án.
