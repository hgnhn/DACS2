# Backend

Express 5 / Node.js 24, SQL trực tiếp bằng `pg`, PostgreSQL 18. `src/app.js` xuất `createApp({ pool, cvDirectory })` để kiểm thử; chỉ `src/index.js` mở cổng HTTP. Cấu hình đọc `.env` tại gốc repository dù chạy lệnh từ thư mục `server`.

`npm start` dùng `src/start.js` đặt `NODE_ENV=production` trước khi nạp entry HTTP, để phục vụ `client/dist` đã build kể cả khi `.env` đang dùng cho phát triển. `npm run dev` tiếp tục dùng watch/development. Kiểm tra entry production riêng bằng `node server/scripts/smoke-production.js` (cổng3002): frontend, SPA route và API đều phải trả200.

- `npm run migrate --workspace server`: migration SQL và ledger `schema_migrations`, một transaction, khóa advisory để tránh chạy đồng thời.
- `npm run seed --workspace server`: dữ liệu minh họa 1 admin, 3 nhà tuyển dụng, 5 ứng viên, 30 tin và CV PDF. Chạy lại chỉ bổ sung bản ghi còn thiếu, không xóa hay ghi đè dữ liệu đã có.
- `npm run seed:performance --workspace server`: bổ sung 500 tin giả có thể chạy lại.
- `npm run test --workspace server`: unit test và integration test. Integration yêu cầu `TEST_DATABASE_URL` đặt tên database có `test`, khác database chính; không truncate hay xóa dữ liệu chính.
- `npm run audit:cv --workspace server`: chỉ báo cáo CV thiếu file và file không được database tham chiếu.

API nằm tại `/api/v1`. Thành công `{ data, meta? }`; lỗi `{ error: { code, message, fields? } }`. `code` và các giá trị `fields` là mã tiếng Anh viết hoa; giao diện dịch theo mã. Mọi request thay đổi dữ liệu dùng token từ `GET /auth/csrf` trong header `X-CSRF-Token`. Sau đăng nhập hoặc đăng ký, lấy lại token do session được tạo lại. Đổi mật khẩu hủy cả phiên hiện tại; frontend đưa người dùng về đăng nhập.

CV nằm ngoài static tại `CV_DIRECTORY` (mặc định `server/storage/cvs`). File mới có UUID riêng; không ghi đè hoặc xóa file CV đã lưu. API tải file kiểm tra chủ sở hữu hoặc quyền qua đơn ứng tuyển, trả attachment và `private, no-store`. CV lưu trữ vẫn tính vào hạn mức 20 file / 100 MiB. Kiểm tra PDF theo đuôi, MIME và chữ ký file, không phân tích nội dung PDF.

Thứ tự khóa transaction: khóa các user liên quan theo thứ tự UUID, rồi jobs, rồi CV, rồi applications/reports khi cần. Ứng tuyển khóa cả chủ công ty và ứng viên trước jobs/CV; đóng tin và ẩn tin khóa chủ công ty trước jobs; lưu trữ CV khóa ứng viên trước CV. Đổi trạng thái khóa application và ghi event cùng transaction, đối chiếu `expectedStatus`. Điều này tạo thứ tự xác định cho các thao tác ứng tuyển/đóng tin/ẩn tin/lưu trữ CV và xử lý xung đột trạng thái.

Snapshot ứng viên/tin/CV liên kết được giữ từ lúc gửi đơn. Nếu ứng viên rút hồ sơ, API nhà tuyển dụng chỉ trả metadata gồm id đơn, id tin, tên tin/tên công ty hiện tại, trạng thái và thời gian; mọi snapshot, thông tin ứng viên, CV, lời nhắn và event đều bị loại. API CV nhà tuyển dụng trả 404. Ứng viên vẫn xem được lịch sử của mình.

Hạn nộp là ngày Việt Nam; `due_at` là đầu ngày tiếp theo tại `Asia/Ho_Chi_Minh`. Danh sách và bản đồ dùng chung `buildSearch`, tìm không dấu với `unaccent`, lọc AND, lương theo khoảng giao nhau, Haversine có giới hạn sai số. Bản đồ tối đa 200 tin kèm `totalMappable` và `truncated`.

Trước khi dọn file orphan: dừng server, sao lưu cả database và thư mục CV, chạy audit, kiểm tra từng file rồi chủ động xóa đúng file được xác nhận orphan. Công cụ audit không thực hiện xóa. Không xóa CV còn được tham chiếu, kể cả CV đã lưu trữ.
