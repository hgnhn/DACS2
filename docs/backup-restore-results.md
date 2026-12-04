# Kết quả kiểm tra backup/restore

Thực hiện lúc **2026-10-12T05:04:08.233Z**, trên PostgreSQL thật tại máy Windows. **PASS** cho dump/restore database, file CV và tải CV sau restore. Demo cổng 3001 được giữ nguyên; không dừng PostgreSQL và không ghi vào database demo.

## Phạm vi và cách thực hiện

- Database nguồn QA mới: `dacs2_backup_source_test_20261012050404`; đích mới, rỗng: `dacs2_restore_qa_20261012050404`. Cả hai tách biệt database demo/test thông thường.
- Migration và seed hoàn tất trên nguồn riêng trước backup; không chạy HTTP server nguồn. Vì vậy dùng `-AppStopped` là xác nhận đúng trạng thái không còn request ghi.
- Chạy thực tế `scripts/backup.ps1` rồi `scripts/restore.ps1`; không thay thế bằng chép dữ liệu SQL trong bộ nhớ.
- Backup: `.local/backup-restore-qa-20261012050404/backup`; CV nguồn: `.local/backup-restore-qa-20261012050404/source-cvs`; CV đích: `.local/backup-restore-qa-20261012050404/restored-cvs`.
- SHA-256 dump: `dd983cec2a9a09942634c78685b8116881f3137197e86adf3aaf9a25cd53a8c0`. Restore kiểm tra manifest và checksum trước khi thực hiện.
- So sánh mọi bảng public trước đăng nhập, bằng count và SHA-256 của các hàng `to_jsonb` đã sắp xếp. Đăng nhập sau đó chỉ tạo/cập nhật session trong database restore.

## Database

**14/14 bảng khớp số hàng và SHA-256.** Mỗi SHA dưới đây giống nhau ở nguồn và đích.

| Bảng                 | Số hàng nguồn = đích | SHA-256 nguồn = đích                                               |
| -------------------- | -------------------: | ------------------------------------------------------------------ |
| `application_events` |                   11 | `9b299d641bf30ebd84efd802ffa75de98ed0ab235247d1fd332b44b6430c802d` |
| `applications`       |                    5 | `da47c1b9169e2b97bf1508f98a78234cb7d1efb26ccbcb99bdfa4ce1752d98dd` |
| `audit_logs`         |                    0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `candidate_profiles` |                    5 | `12241774a4380bcfb3cf15455277dd05c44fe47cf66701e52f5f7339ac5c41a9` |
| `cities`             |                    3 | `d6e53abc78ceb6ed1903bf6603a1c8331852583ec8af70550918275d68d68854` |
| `companies`          |                    3 | `c6d8d70bfbcf459a7040ca371e8dc97ffd4c719191ee5913cc2ce76ccbbe80d1` |
| `cvs`                |                    5 | `cd223a7cdd10ab3eb30d97917f1fbda8955b8729e31f8995db689e19876fcdf0` |
| `job_categories`     |                    7 | `86a95a3784a055ed464f40831e391a2ee644123500a7788d7e2923bacf9aa990` |
| `job_reports`        |                    1 | `2cdd2228a0311569aa4d52c4197f0a342a9e2a0bf02a524dd56e2e6be94815a9` |
| `jobs`               |                   30 | `c0b87c71c6980d6b0a9ea4b7742cecc13f4fbcc60e68ecae3af0177dedb55302` |
| `saved_jobs`         |                    5 | `47dc5b4d54c74b24758a1db4e084e7de258b6da1db74cbb68b1fb7c4ee9cb428` |
| `schema_migrations`  |                    1 | `9f4dfe0fc6df18a14dc9486fc669c006b415c4ba3afbec34400cc32292904d39` |
| `sessions`           |                    0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `users`              |                    9 | `d22b29e978f96af92e66c9ca5dc339a6bb37cc6a0c0aef0836205f41930fb9d2` |

## CV trên ổ đĩa

**5/5 file khớp tên, dung lượng và SHA-256.** Audit read-only: 5 bản ghi CV, 5 file; **0 missing, 0 orphan**.

Chạy thêm script chính thức `server/scripts/audit-cv.js` với `DATABASE_URL` và `CV_DIRECTORY` của đích QA cũng trả `databaseFiles: 5`, `diskFiles: 5`, `missingFiles: []`, `orphanFiles: []`. Output được lưu tại `.local/backup-restore-qa-20261012050404/audit-cv-output.txt`.

| File                                       | Byte nguồn = đích | SHA-256 nguồn = đích                                               |
| ------------------------------------------ | ----------------: | ------------------------------------------------------------------ |
| `10000002-1111-4111-8111-000000000001.pdf` |               779 | `1baadc6fcecd0ccb4f7e3463afa88e611a282199f34f0fd8c012101b38fd403f` |
| `10000002-1111-4111-8111-000000000002.pdf` |               779 | `357e24002644b221ec0f527664861976340ca5de1018f253da42e875860185c1` |
| `10000002-1111-4111-8111-000000000003.pdf` |               779 | `b0d9a41fc3d48c8c1ce9965e953bd89dd2a94aac73b787ae5c3cbb96928dea4b` |
| `10000002-1111-4111-8111-000000000004.pdf` |               779 | `555d096203cc611f4eb0596cf2596dc01785151e7ff720dcec707e461cab3a91` |
| `10000002-1111-4111-8111-000000000005.pdf` |               779 | `7bdcb84e247c8800d3d24795d7bdc86c230b61aa756e1b0211897142fc03e627` |

## Tải CV qua API đã restore

Đăng nhập thật bằng tài khoản seed `candidate@demo.local`, lấy CSRF token, gọi `GET /api/v1/me/cvs` và tải CV thuộc tài khoản qua `GET /api/v1/me/cvs/:id/download` bằng `createApp`/Supertest dùng pool database restore và thư mục CV đích.

- HTTP: **200**; body PDF **779 byte**.
- SHA-256 body tải xuống: `1baadc6fcecd0ccb4f7e3463afa88e611a282199f34f0fd8c012101b38fd403f`, khớp file đã restore.
- Content-Type: `application/pdf`; Content-Disposition: `attachment; filename="CV-demo-1.pdf"`; Cache-Control: `private, no-store`.

## Lỗi phát hiện và sửa

Lần 09/10 đã tạo backup/restore nhưng chưa hoàn tất kiểm chứng vì tải CV từ thư mục `.local` trả HTTP 500. Ngày 12/10 tái hiện được cùng lỗi: Express bỏ qua thư mục bắt đầu bằng dấu chấm theo mặc định. Sau khi sửa hẹp `res.download` với `dotfiles: 'allow'`, cùng yêu cầu trả HTTP 200. Route vẫn kiểm đăng nhập/quyền sở hữu và tên file UUID từ database; không công khai thư mục CV, vẫn tải attachment và dùng cache riêng tư. Đã bổ sung regression test cho cấu hình thư mục CV ẩn trong `server/tests/api.test.js`.

Chạy backup bằng Windows PowerShell 5.1 thực tế còn phát hiện hai vấn đề tương thích: file script chứa tiếng Việt cần UTF-8 BOM để parser đọc đúng; `Get-FileHash` không có trong môi trường module của tiến trình con. Hai script backup/restore đã được lưu UTF-8 BOM và dùng hàm SHA-256 tương đương bằng .NET, giữ nguyên định dạng manifest và các kiểm tra checksum. Lượt PASS ở trên chạy bằng `C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe` sau hai sửa này, không chuyển qua PowerShell 7 để bỏ qua lỗi.

Sau sửa tải CV, toàn bộ backend suite chạy thành công: **2 test files, 27 tests passed**, có kiểm tra thư mục CV ẩn, body PDF đúng byte, attachment/cache riêng tư và từ chối người chưa đăng nhập. Kiểm tra read-only cuối cùng với demo đang chạy: `GET http://localhost:3001/api/v1/jobs?pageSize=1` trả **HTTP 200**, `meta.total: 27`; không dừng hoặc khởi động lại demo trong lượt QA ngày 12/10.

## Bằng chứng và giới hạn

JSON đầy đủ nằm tại `.local/backup-restore-qa-20261012050404/verification.json`; helper QA tại `.local/backup-restore-isolated.mjs`. Không ghi mật khẩu hoặc connection string vào kết quả. Database/file QA được giữ lại để đối chiếu; chưa chạy dọn xóa. Đây là kiểm tra trên một máy local, không phải bằng chứng restore trên máy thứ hai hoặc phục hồi sau hỏng ổ đĩa.
