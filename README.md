# JobRadius 2.0 · Tuyển dụng hai chiều theo vị trí

Xem [hướng dẫn demo 2.0, các tài khoản và kết quả ghép nối](docs/jobradius-2.md). Tài liệu 2.0 thay thế các phần phạm vi, phân quyền, đăng tin và CV của bản đầu. Hệ thống chạy cục bộ với email và giao dịch giả lập. Không sử dụng dữ liệu định danh thật khi demo.

Tên tiếng Anh đầy đủ: **Job Search and Recruitment by Location**. Tên trước đây: ViệcGần. Xem [so sánh với LinkedIn](docs/linkedin-comparison.md) để hiểu phạm vi và điểm tập trung của đồ án.

Website local cho khách, ứng viên, nhà tuyển dụng và quản trị viên. React 19, Express 5, PostgreSQL 18, SQL trực tiếp, session cookie, CV PDF riêng tư và giao diện Việt/Anh.

## Chạy trên Windows

Cần Node.js 24 và Git. PostgreSQL 18 có thể dùng bản cài sẵn hoặc bản portable trong dự án. Bản đồ cần Internet để tải nền OpenStreetMap.

```powershell
npm ci
npm run db:setup
npm run db:migrate
npm run db:seed
npm run model:setup
npm run build
npm start
```

Mở **http://localhost:3000**. `db:setup` tạo database ở cổng **55432**, sinh `.env` với mật khẩu và session secret ngẫu nhiên. Nếu đã có database riêng, sao chép `.env.example` thành `.env` và điền cấu hình; không chạy `db:setup` để quản lý database khác.

Sau lần thiết lập đầu: `npm run db:start`, rồi `npm start`. Dừng ứng dụng trước khi `npm run db:stop`.

Để phát triển: `npm run dev` (giao diện http://localhost:5173, API http://localhost:3000).

## Tài khoản minh họa

| Vai trò        | Email                | Mật khẩu         |
| -------------- | -------------------- | ---------------- |
| Ứng viên       | candidate@demo.local | DemoPassword123! |
| Nhà tuyển dụng | employer@demo.local  | DemoPassword123! |
| Quản trị viên  | admin@demo.local     | DemoPassword123! |

Mọi công ty, hồ sơ, CV và tin seed đều là dữ liệu giả phục vụ demo. Không dùng những tài khoản này để chứa dữ liệu thật.

## Kiểm thử

```powershell
npm test
npx playwright install chromium
npm run build
npm run test:e2e
```

Kiểm thử API và E2E dùng `TEST_DATABASE_URL`, tách biệt database demo. Chi tiết guard, dữ liệu kiểm thử và các lệnh xem trong `docs/test-plan.md` và `docs/runbook.md`.

## Tài liệu

- `docs/plan.md`, `docs/audit.md`: kế hoạch đã chốt và audit Astra.
- `docs/requirements.md`: yêu cầu, use case, quyền và nghiệm thu.
- `docs/architecture.md`: sơ đồ hệ thống, ERD, activity, sequence và trạng thái.
- `docs/openapi.yaml`: hợp đồng API.
- `docs/learning-notes.md`: kiến thức cần tìm hiểu và ví dụ từ code.
- `docs/runbook.md`, `docs/demo.md`: vận hành, backup/restore và kịch bản bảo vệ.
- `PRODUCT.md`, `DESIGN.md`: bối cảnh sản phẩm và hệ thống giao diện.

CV, database local, secret và backup được loại khỏi Git. Backup cần cả database lẫn thư mục CV; xem hướng dẫn trước khi chạy restore.

## Bằng chứng bàn giao

Ngày 12/10/2026: 27 test backend PostgreSQL, 3 test i18n, 3 test contract và 8 E2E desktop/mobile đều đạt. Backup/restore thực tế khớp 14 bảng và 5 CV; tải CV sau restore thành công. Review giao diện chốt `ship`, cả hai sửa accessibility được xác nhận.

- [Kiểm thử và phạm vi còn cần xác minh](docs/test-plan.md)
- [Backup/restore đã thực hiện](docs/backup-restore-results.md)
- [Đo 500 tin thêm trên database riêng](docs/performance.md)
- [Review giao diện cuối](docs/design-review.md)

Chưa kiểm tra trên máy thứ hai. Để mở preview riêng với database demo và không chiếm cổng E2E, dùng `node scripts/preview.js`, rồi truy cập http://localhost:3001/jobs.

## Kỹ năng nổi bật và xem CV trực tiếp

Ứng viên thêm tối đa 10 kỹ năng theo thứ tự; ba kỹ năng đầu xuất hiện trên danh sách nhà tuyển dụng. Kỹ năng được chụp cùng hồ sơ lúc ứng tuyển. Cả hai vai trò có Xem CV bằng PDF.js trong ứng dụng; mọi lần mở vẫn qua API CV private, không tạo URL công khai.

Chạy migration mới rồi build: `npm run db:migrate`, `npm run build`. Demo riêng `node scripts/preview.js` ở cổng3001. Xem [ghi chú học](docs/learning-notes.md), [kiến trúc cập nhật](docs/architecture.md) và [backlog ưu tiên](docs/feature-backlog.md).
