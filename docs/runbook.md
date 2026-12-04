# Hướng dẫn cài đặt, chạy và phục hồi trên Windows

Chạy các lệnh tại thư mục gốc dự án trong PowerShell. Cần Node.js24, npm, Git, PostgreSQL18. Dùng database riêng cho đồ án và test. Các đường dẫn chứa dấu cách phải đặt trong dấu nháy. Secret, CV và `.local` không commit.

## Lần đầu

```powershell
npm ci
npm run db:setup
npm run db:migrate
npm run db:seed
npm run dev
```

`db:setup` tạo `.env` nếu chưa có, với password/secret ngẫu nhiên. Đọc `.env.example` và chỉnh `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `CV_DIRECTORY` trước migration nếu dùng PostgreSQL đã có. `DATABASE_URL` trỏ database `dacs2`; test trỏ `dacs2_test`, PG portable dùng port55432. Không đặt hai URL bằng nhau. `SESSION_SECRET` là giá trị ngẫu nhiên riêng máy; không dùng secret demo cho triển khai khác. `CV_DIRECTORY` là đường dẫn riêng, mặc định `server/storage/cvs`, không trỏ `client/public` hoặc `client/dist`.

`db:setup` tải PostgreSQL18.6 portable vào `.local/pgsql`, tạo cluster `.local/pgdata` và hai database, chạy PG ở127.0.0.1:55432. Dùng `npm run db:start`, `db:stop`, `db:status` để quản lý cluster local, không cài Windows service. Nếu dùng binary đã cài, `PG_BIN` chỉ đến thư mục có `psql.exe`, `pg_dump.exe`, `pg_restore.exe`, `pg_ctl.exe`. Không chạy seed vào database chứa dữ liệu thật.

## Bản build dùng khi bảo vệ

```powershell
npm run build
npm start
```

Mở `http://localhost:3000`. Dừng bằng Ctrl+C trong terminal đang chạy app. PostgreSQL cần tiếp tục chạy. Dev và start là hai chế độ khác nhau; tránh chiếm cùng cổng3000. Nền bản đồ cần Internet; dữ liệu việc và tìm kiếm chạy với DB local. Kiểm tra mọi màn hình với dữ liệu dài/rỗng và mobile trước buổi bảo vệ.

## Kiểm thử

```powershell
npm test
npm run build
npm run test:e2e
```

`npm test` gọi unit/integration của workspace; integration dùng PostgreSQL thật và TEST_DATABASE_URL. Guard tên database test phải qua trước khi dọn dữ liệu. E2E cần browser Playwright đã cài (`npx playwright install chromium`). Playwright tự chạy `npm start` theo config và dùng account tạo riêng trên TEST_DATABASE_URL; không dùng database đồ án có dữ liệu cá nhân. Kết quả, giới hạn và lệnh cụ thể ghi tại [test-plan.md](test-plan.md).

E2E tự migrate/seed test DB và dùng `server/storage/e2e-cvs` riêng. Chạy E2E sau integration, không đồng thời với test reset cùng DB. Mặc định Playwright từ chối server đang có trên port3000; dừng app demo trước. Chỉ dùng `E2E_REUSE_SERVER=true` khi chính server đó đã được khởi chạy với TEST_DATABASE_URL và CV_DIRECTORY dành cho E2E. Có thể xem trace/ảnh/report tại `test-results/` và `playwright-report/` sau lỗi.

Contract tĩnh của tài liệu: `node --test tests/contracts.test.mjs`. Sinh lại OpenAPI sau sửa API: `node docs/generate-openapi.mjs`, rồi chạy contract test; không sửa endpoint chỉ trong YAML.

## Bộ 500 tin và kiểm tra CV

```powershell
npm run db:seed:performance
npm run db:audit-cv
```

Seed performance chỉ chạy với dữ liệu giả/database riêng để đo nội bộ. Ghi CPU/RAM/Node/PG, số tin, bộ lọc, số lần đo, trung vị và lớn nhất; chưa đo thì ghi “chưa kiểm tra”, không suy diễn từ số tin. Audit CV so sánh metadata DB với file; missing CV phải phục hồi từ backup đúng thời điểm, orphan phải xác minh trước khi dọn. Không tự xóa CV gắn đơn.

## Backup nhất quán DB + CV

1. Dừng toàn bộ dev/start và các tiến trình khác có thể ghi DB/CV. Không upload/seed/test trong lúc backup.
2. Giữ PostgreSQL chạy để `pg_dump` đọc snapshot. Thư mục backup phải là thư mục mới.
3. Chạy:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/backup.ps1 -OutputDirectory backups/demo-2026-10-09 -AppStopped
```

Script đọc `.env` nếu biến môi trường chưa đặt, tạo `database.dump`, `cvs/`, `manifest.json` với SHA256. Manifest chỉ được ghi hoàn chỉnh sau dump và copy thành công. Script không ghi password/URL vào manifest, không xóa dữ liệu nguồn. Nếu lỗi, thư mục chưa hoàn chỉnh không dùng restore. Sao chép backup sang nơi khác có đủ quyền bảo vệ dữ liệu; file dump gồm session và hash mật khẩu.

## Restore thử vào đích mới

Tạo một database rỗng có tên khác source, ví dụ `dacs2_restore`; chuẩn bị đường dẫn CV mới chưa tồn tại. Dừng app. Không chạy migration/seed vào target trước restore.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/restore.ps1 -BackupDirectory backups/demo-2026-10-09 -TargetDatabaseUrl 'postgresql://USER:PASSWORD@127.0.0.1:55432/dacs2_restore' -TargetCvDirectory server/storage/cvs-restore -AppStopped
```

Script kiểm manifest/checksum, từ chối source database/hệ thống/database không rỗng/CV đích đã tồn tại. Restore SQL trong một transaction; sau thành công mới copy CV. Không có `DROP`, `TRUNCATE`, `--clean` hoặc recursive delete. Nếu copy file thất bại sau DB restore, giữ app dừng; dùng CV từ cùng backup rồi chạy audit, không mở app với DB/file lệch thời điểm.

Đổi `DATABASE_URL` và `CV_DIRECTORY` của bản chạy thử sang đích mới, giữ bản `.env` cũ để trở lại. Chạy `npm run db:audit-cv`, start, login, xem đơn cũ và tải CV, xác minh snapshot/trạng thái. Session từ backup vẫn tuân thủ expiry/authVersion; có thể yêu cầu login mới bằng secret mới ở bản thử. Sau khi kiểm tra, dừng app và trả `.env` về cấu hình gốc. Đây là quy trình cần chạy thật, không phải bằng chứng restore đã qua.

## Chẩn đoán

| Hiện tượng | Kiểm tra |
|---|---|
| ECONNREFUSED PG | PG chạy chưa, port55432 với portable, DATABASE_URL đúng database/user |
| Lỗi relation/extension | Đã migrate đúng DB; user có quyền tạo extension pgcrypto/unaccent |
| Cổng3000 bận | Dừng terminal app cũ; không kill PID chưa xác minh |
| 403 CSRF | GET auth/csrf lại sau login/logout và gửi X-CSRF-Token; cookie cùng origin |
| 401 sau khóa/mật khẩu | Session cũ bị invalid; login mới, unlock không revive |
| Upload 422/413/429 | PDF thật, ≤5MiB, quota20/100MiB, rate10/15phút |
| CV không tồn tại | Kiểm CV_DIRECTORY và audit; restore đúng cặp DB/CV |
| Tile lỗi | Internet/OSM; danh sách vẫn dùng được |

Không đưa secret, password, CV, GPS hoặc nội dung hồ sơ vào log/chụp màn hình báo cáo.

## Cập nhật 18/10/2026: kỹ năng và PDF.js

- Giữ database/file demo hiện có, chạy `npm run db:migrate` để áp dụng `002_profile_skills.sql`, rồi `npm run build`. Không cần seed lại hoặc reset dữ liệu.
- Demo riêng cổng 3001: `node scripts/preview.js`; production thường dùng `npm start` trên cổng cấu hình. Đảm bảo PostgreSQL local đã chạy. Đừng nhầm demo3001 với E2E3000/database có hậu tố `_test`.
- `npm ci` ở root cài cả workspaces và PDF.js từ lockfile. Mã chung `shared/skills.js` phải đi cùng client/server khi copy sang máy khác.
- Bản build bao gồm worker `.mjs`, CSS viewer, `pdf-assets/standard_fonts` và `pdf-assets/cmaps`. Không chỉ copy index.html/JS chính. Vite plugin cung cấp cùng đường dẫn khi dev; Express static phục vụ chúng trong build.
- CV vẫn ở `CV_DIRECTORY`, ngoài static; chỉ API tải có xác thực cung cấp bytes. Giữ `worker-src 'self'`, `object-src 'none'` và quyền endpoint hiện có. Không mở CV bằng Google/Office viewer hoặc gắn public URL để chữa lỗi render.
- Viewer mặc định vừa chiều rộng, render trang hiện tại, text layer và canvas giới hạn 8 triệu pixel. PDF scan không có OCR; PDF có mật khẩu không được mở khóa trong ứng dụng. Hỗ trợ font phổ biến/CMap local; vẫn có thể gặp PDF đặc thù không đọc được và cần tải file để kiểm tra.
- Khi khắc phục lỗi: kiểm Network (PDF/worker/font), status401/403/404, CSP console, file thực sự tồn tại; sau đó kiểm dữ liệu snapshot. Không sửa snapshot cũ để làm đẹp demo.
