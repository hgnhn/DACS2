# Kiểm thử 2.0

Các ca trong `server/tests/market.test.js` kiểm tra API với PostgreSQL, gồm khóa theo địa bàn, xác minh một lần, hồ sơ ẩn danh, CV tự tạo, báo cáo, lời mời, thanh toán và hoàn tiền. Chạy `npm test`, sau đó `npm run build` và `npm run test:e2e`. Để kiểm tra mô hình thật, chạy `npm run model:setup`, đặt biến môi trường `TEST_E5=1` và chạy `npm test --workspace server -- tests/market.test.js`. Đánh giá 300 cặp bằng `npm run test:matching`. Xem [giới hạn đánh giá và dữ liệu mẫu](jobradius-2.md).

# Kế hoạch kiểm thử và bằng chứng

Ngày **04/12/2026**, lần kiểm tra luồng hồ sơ đạt **38 frontend, 29 backend, 3 contract** và build production. Playwright qua **31/34**, với 3 ca bỏ qua theo cấu hình. Bốn ca mới trên desktop/mobile kiểm cảnh báo rời biểu mẫu, lưu tin nháp, dùng lại CV, chọn tin thứ 51, giữ trang/bộ lọc và tìm theo dữ liệu lúc nộp. Ca tìm kiếm kiểm cả đơn đã rút, dữ liệu sửa sau khi nộp và ký tự mẫu SQL. Demo local cổng 3001 trả 27 tin minh họa. Chưa có lần nghiệm thu trên máy thứ hai.

Cập nhật mới nhất **18/10/2026**: kỹ năng nổi bật và PDF viewer đã triển khai. Backend 29/29, frontend 38/38, contract 3/3, build qua; E2E hồi quy 27 qua/3 skip. Nhóm sửa UI cuối được xác nhận thêm bằng 4/4 E2E mục tiêu và ảnh desktop/mobile Việt–Anh. Chi tiết thời điểm, phạm vi, skip và giới hạn trong [skills-preview-review.md](skills-preview-review.md); các kết quả ngày 12/10 bên dưới là lịch sử.

Kết quả dưới đây cập nhật ngày 12/10/2026 từ các lần chạy thật trên máy hiện tại; những lần chạy browser và benchmark ngày 09/10 được ghi riêng. “Qua” chỉ áp dụng các case đã triển khai; những nhánh bổ sung ghi riêng để không đánh đồng test có trong kế hoạch với test đã chạy. [runbook](runbook.md) hướng dẫn môi trường PG/test/bản build.

| Nhóm / mã test     | REQ      | Tình huống có ý nghĩa                                                                        | Tầng             | Kết quả                                                                                                                                                                                                          |
| ------------------ | -------- | -------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUTH/CSRF          | 01       | Email chuẩn hóa/trùng, sai password, role admin bị chặn, thiếu/sai token                     | Integration      | CSRF rotation/thiếu token/role escalation và email trùng sau chuẩn hóa qua; sai password còn chờ case riêng                                                                                                      |
| SESSION            | 01,13    | Absolute8h; block/password authVersion; unlock không revive                                  | Integration      | Qua absolute8h, block/unblock/password                                                                                                                                                                           |
| OWNERSHIP          | 05–13    | Candidate gọi employer, employerA xem job/application/CV củaB, admin CV                      | Integration      | Qua các case cross-role/cross-company/private CV                                                                                                                                                                 |
| JOB-STATE/MERGED   | 04,06    | Company incomplete, publish thiếu fields, cận lương PATCH, remote/onsite, no reopen          | Unit+integration | Qua draft/publish, paired data, ngày Việt Nam và SQL CHECK; xem test source cho từng nhánh                                                                                                                       |
| JOB-PUBLIC         | 02,04,06 | Closed/expired còn detail nhưng không apply/search; hidden/blocked không public              | Integration      | Hidden/public và close/apply qua; boundary expired/detail cần kiểm tra bổ sung                                                                                                                                   |
| PDF/QUOTA          | 07       | PDF thật/giả/size/filename, quota20/100MiB kể cả archive, rate10/15phút                      | Integration      | PDF/signature/extension/oversize/cleanup/archived quota qua; 10 upload hợp lệ rồi upload thứ 11 nhận 429, không tạo thêm file; filename adversarial cần bổ sung                                                  |
| CV-ACCESS          | 07,10,11 | CV ngoài owner, private static, attachment, withdraw employer404/candidate own               | Integration      | Qua owner/admin denial/attachment; sau withdraw cả bốn biến thể bộ lọc danh sách, detail và CV employer đều không lộ PII; candidate vẫn tải CV của mình                                                          |
| APPLY/SNAPSHOT     | 09       | CV của người khác/archived, apply kép, đổi profile/job/CV không đổi đơn cũ                   | Integration      | Qua concurrent apply/snapshot retention/foreign và archived CV                                                                                                                                                   |
| RACE-JOB           | 06,09,13 | Apply đồng thời close/hide, một thứ tự hợp lệ, atomic initial event                          | PG integration   | Close/apply, archive/apply và ba lượt hide/apply qua; apply thắng giữ một đơn + một event + snapshot trước ẩn, hide thắng trả 404 và không tạo đơn/event                                                         |
| RACE-STATUS        | 10,11    | Stale expectedStatus409; withdraw/status race; không sửa terminal; event atomic              | PG integration   | Qua ba lượt withdraw/status cùng trạng thái submitted: một request 200, request sau 409 STATUS_CONFLICT; chỉ event của bên thắng được ghi; private metadata được kiểm tra sau withdraw                           |
| SEARCH/SALARY      | 02       | Có/không dấu, AND filters, overlap, negotiable excluded, stable sort/pages                   | Unit+integration | Qua các case bỏ dấu/AND/lương/Haversine tie-break                                                                                                                                                                |
| GEO/MAP            | 03       | Trong/ngoài/biên bán kính, coordinate0, remote, incomplete tuple, max200                     | Integration      | Qua boundary/zero/remote/tuple/map cap200                                                                                                                                                                        |
| SAVED/REPORT/AUDIT | 08,12,13 | Idempotent saved, report hide+handled+audit atomic, admin protected                          | Integration      | Report hide/audit/stats và PUT/DELETE saved lặp lại không tạo trùng qua; admin protected cần bổ sung case riêng                                                                                                  |
| E2E-I18N           | 14,15    | vi/en giữ keyword/filter/job draft/profile/PDF selection/session                             | Browser          | Qua desktop4.9s và mobile4.4s                                                                                                                                                                                    |
| E2E-FLOW           | 05–13,15 | Employer publish→candidate upload/apply→employer reviewing→withdraw privacy→admin hide/block | Browser          | Qua desktop8.4s và mobile7.1s                                                                                                                                                                                    |
| E2E-GPS            | 03,14    | GPS permission allow/deny, không browserURL, manual point shareable                          | Browser          | Qua desktop2.2s và mobile2.4s                                                                                                                                                                                    |
| MOBILE/A11Y        | 15       | Desktop/mobile, keyboard, status chữ, empty/error dài                                        | Browser+manual   | E2E hai viewport và search không tràn qua; keyboard/focus toàn bộ cần kiểm tra thủ công                                                                                                                          |
| BUILD/DB-GUARD     | 16       | npm ci/build; test từ chối DB chính; restart giữ dữ liệu                                     | CLI+integration  | Build qua; npm start dùng production entry, smoke port3002 trả frontend/SPA/API 200 ngay cả khi input NODE_ENV=development; test chạy DB riêng với guard. Máy2/restart và thử guard từ chối cần bằng chứng riêng |
| RESTORE            | 16       | Stop app; backup DB+CV, checksum, restore new target, audit/download                         | Manual/script    | Qua: 14 bảng/5 CV khớp SHA-256, audit sạch, CV download200; xem backup-restore-results.md                                                                                                                        |
| PERF500            | 02,03    | 500 fake jobs, search/map <1giây local, ghi môi trường và distribution                       | Đo local         | Qua ngày09/10 trên dacs2_perf_test: 530 tin, tám truy vấn ×40 mẫu sau warmup; max56.35ms. Chi tiết và giới hạn tại performance.md                                                                                |
| TWO-MACHINES       | 16       | Cài, build/start, tests, downloadCV, backup/restore trên máyA vàB                            | Manual           | Chưa kiểm tra bên ngoài                                                                                                                                                                                          |

Kiểm tra contract tĩnh `node --test tests/contracts.test.mjs`: **3/3 qua** ngày09/10/2026 trên máy hiện tại. Xác minh 44 route method/path tương ứng OpenAPI, `$ref`/path parameters hợp lệ, CSRF và biên privacy/role được ghi trong contract. Đây không thay thế test API với PostgreSQL. Parser PowerShell xác nhận hai script backup/restore không có lỗi cú pháp; chưa xác nhận thực thi dump/restore.

Lần E2E đầu ngày09/10/2026 ghi nhận timeout ở các case i18n và luồng tuyển dụng khi tìm field required bằng exact label. Trace xác nhận label chứa dấu `*` trực quan, còn accessible name đã bỏ dấu đó. Đã sửa selector test dùng role textbox hoặc regex label cho required; đồng thời cập nhật download thành button theo UI thực tế. Lần chạy lại `npm run test:e2e` **6/6 qua, 38.6giây**, exit0. Tile mạng ngoài bị chặn có chủ ý trong E2E để kiểm giao diện lỗi map. Report tại `playwright-report/`; trace/ảnh khi lỗi tại `test-results/`.

Backend **26/26 qua** (7 unit +19 integration trên PostgreSQL thật), lệnh `npm test --workspace server`, exit 0, **10.04 giây**, lúc 11:58 ngày 12/10/2026 trên `dacs2_test`. Bốn integration case bổ sung gồm hide/apply, withdraw/status và privacy qua mọi đường employer, giới hạn upload theo tài khoản, email trùng/saved idempotent. Hai case đồng thời chạy ba lượt với SQL thật và kiểm tra dữ liệu/event sau transaction; không ép lịch scheduler hay khẳng định đã duyệt mọi cách xen kẽ có thể xảy ra. Không dùng database demo, performance hoặc restore cho suite này.

`node server/scripts/smoke-production.js` chạy riêng cổng3002, exit0 ngày12/10/2026: input `NODE_ENV=development` vẫn trả trang gốc, SPA `/jobs` và `/api/v1/catalogs` HTTP200 nhờ entry production của npm start. Script dừng đúng child process đã tạo, không đụng server demo cổng3001.

Frontend i18n **3/3 qua**, contract **3/3 qua**, production build qua và npm audit **0 vulnerability** là bằng chứng đã ghi trước đó; root đang chạy lại browser sau các sửa mới. Không suy diễn kết quả này thành mọi tình huống trong kế hoạch đều đã được tự động hóa.

Ảnh QA `node tests/visual-qa.mjs`: **28 ảnh** trên demo `localhost:3001`, desktop1440×1000/mobile390×844, vi/en, jobs list/map error, login/register, candidate profile, employer job editor và admin overview. Tài khoản seed/dữ liệu giả; chỉ login, không sửa dữ liệu nghiệp vụ. Danh sách ảnh và page-error record: `.local/visual-qa/manifest.json`. Ảnh là bằng chứng render, chưa thay thế review trực quan hoặc kiểm tra bàn phím.

## Cách ghi một lần chạy

### Xác nhận cuối ngày 12/10/2026

- Backend **27/27 qua**: 7 unit, 20 integration PostgreSQL; bổ sung tải CV từ thư mục ẩn sau restore. Kết quả 26 test phía trên là lượt trước sửa này.
- Frontend **3/3 qua** sau sửa nhãn Leaflet Việt–Anh và trạng thái chọn List/Map; production build qua.
- Contract **3/3 qua**: chạy lại `node --test tests/contracts.test.mjs` sau các sửa backend, vẫn khớp 44 operation.
- Browser **8/8 qua**, `npm run test:e2e`, exit 0, **39.4 giây**: bốn case × desktop/mobile. Case mới cố ý vô hiệu hủy fetch để chứng minh response cũ không ghi đè cả list lẫn map; kiểm thêm marker/zoom đổi locale và toggle ARIA. Test GPS kiểm xác nhận lại điểm GPS không biến thành tọa độ URL.
- Backup/restore **qua thực thi thật**: 14/14 bảng và 5/5 CV khớp SHA-256, không missing/orphan, tải CV sau restore HTTP200; [bằng chứng](backup-restore-results.md).
- Performance giữ bằng chứng ngày 09/10: 530 tin, 500 tin thêm, tám kịch bản, 40 mẫu/kịch bản; max56.35ms chỉ mô tả máy local [đã đo](performance.md).
- 28 ảnh xác nhận cùng desktop/mobile vi/en và 6 bản ghi DOM tại `.local/visual-qa-verdict/manifest.json`; ảnh gốc tại `.local/visual-qa/` được giữ lại.

Chưa có máy thứ hai để thực hiện nghiệm thu độc lập. Các nhánh chưa được tự động hóa riêng và kiểm tra bàn phím toàn luồng vẫn được ghi rõ trong bảng; không coi tổng số test đạt là bao phủ mọi trường hợp.

```text
Ngày/giờ:
Máy, CPU/RAM, Node/PostgreSQL/browser:
Database test (không ghi password):
Command:
Exit code / số passed-failed-skipped:
Artifact report / ảnh / log đã che dữ liệu:
Phạm vi chưa kiểm tra:
```

Test PG dùng DB riêng có hậu tố `_test`; guard phải chạy trước truncate/reset. E2E dùng server riêng trên port3000 và CV riêng; không chạy đồng thời seed/integration đang reset cùng DB. Có Internet chỉ để tile; test nên chặn tile khi kiểm lỗi map thay vì phụ thuộc mạng ngoài. Lỗi ảnh hưởng quyền/CV/lịch sử/transaction/session là P1 cần sửa trước nghiệm thu; trang trí là P2.

## Kiểm tra thủ công bổ sung

Sau đợt cải tiến UX-01–UX-04: client38/38 và23 E2E hành vi qua (15 mới +8 hồi quy). Spec mới có1 density skip dành cho desktop; capture-only test được bật riêng bằng `UX_CAPTURE_QA=true` và trả2/2 qua. [Bằng chứng chi tiết](ux-polish.md) tách test hành vi và ảnh QA, không gộp ảnh thành test nghiệp vụ.

Tab từ đầu trang qua navigation và mọi field; label/readable focus; submit lặp bị chặn; khi lỗi form giữ nội dung/file. Modal Escape/focus trở lại. 390px không tràn ngang; desktop list/map phù hợp. Chuyển locale cả đang lỗi và dữ liệu dài. Kết quả map trùng tọa độ/cap200, mạng tile lỗi, deny GPS; không có tọa độ GPS trong URL hay log. Browser đã tải CV trước withdraw không thể thu hồi bản sao ngoài hệ thống; UI phải giải thích giới hạn này.
