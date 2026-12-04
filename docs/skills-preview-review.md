# Nghiệm thu kỹ năng nổi bật và xem CV

Ngày thực hiện: **18/10/2026**, máy Windows local. Áp dụng Impeccable và TypeUI Fundamentals, mode Operate, giữ nền sáng/teal/font hỗ trợ tiếng Việt. Tài liệu kỹ thuật trong docs được cập nhật; đề cương Word không thay đổi.

## Kết quả

- Migration cộng thêm `002_profile_skills.sql`; không reset/seed lại database demo đang có 9 tài khoản. Kỹ năng là array có thứ tự, tối đa 10 mục/40 ký tự, NFC/whitespace/dedup. PATCH thiếu trường giữ nguyên, [] xóa hết. Snapshot chụp kỹ năng lúc nộp, không sửa lịch sử.
- Employer list ưu tiên tên ứng viên và ba kỹ năng đầu; detail đọc đầy đủ từ snapshot. Withdraw loại bỏ cả kỹ năng khỏi response như các dữ liệu cá nhân khác.
- PDF.js 6.4.299 tải khi mở, có recovery nếu tải chunk lỗi; worker/font/CMap cùng origin. Viewer dùng API CV private sẵn có. HEAD cùng GET handler kiểm quyền khi focus và mỗi 30s đang mở; phát hiện hết quyền thì xóa canvas/text và hủy loading task/worker.
- Có trang/zoom/fit/download/VI–EN, Escape/focus return và giữ draft xử lý ứng viên. Canvas chỉ vẽ trang hiện tại, tối đa 8 triệu pixel. Có trạng thái scan, mật khẩu, hỏng/thiếu file, mất mạng và hết phiên.
- Quota gồm archive, file nhỏ hiển thị <0,1 MiB. Lỗi CV quota không kèm STATUS_CONFLICT; form liên kết lỗi từng trường.
- Viền input #7d9592 trên trắng **3,19:1**, hover #657f7b **4,31:1**. Text skill #294c48 trên #edf3f2 **8,42:1**; muted/trắng **5,50:1**; teal/trắng **4,92:1**. Điều khiển PDF mới kiểm kích thước ít nhất 44×44px.

## Kiểm thử

| Lượt chạy | Kết quả | Phạm vi |
|---|---|---|
| `npm test` | **38 frontend + 29 backend + 3 contract qua**, không skip | Backend: 8 logic + 21 integration PostgreSQL; chuẩn hóa/giới hạn kỹ năng, PATCH semantics, snapshot và CV/HEAD. OpenAPI 44 operation. |
| `npm run build` | **Qua** | Production chunks, worker, font và CMap local; PDF.js trong lockfile. |
| `npx playwright test` | **27 qua, 3 skip, 57,0s** | Desktop/mobile: auth, search/map race, Việt–Anh, CV và tuyển dụng/quản trị. Skip: hai visual opt-in và một case mobile trên desktop. |
| Client sau nhóm sửa cuối | **38/38 qua** | Dictionary và logic UI. |
| `PDF_FEATURE_CAPTURE=true npx playwright test tests/e2e/skills-preview.spec.js` | **4/4 qua, 26,0s** | Bản cuối: kỹ năng, PDF, lỗi tải chunk, nút 44px và quota nhỏ; desktop/mobile, có capture ảnh. |
| Detector Impeccable | **[]**, exit 0 | Một lần trên UI thay đổi; không coi là thay thế review ảnh. |

Full suite chạy trước nhóm sửa cuối ở loader/vùng chạm/quota; nhóm sửa này được kiểm lại bằng client suite và 4 E2E nhắm đúng tính năng. Không cộng 4 E2E lần nữa vào tổng 27 hay tính ảnh thành test nghiệp vụ mới. Integration và E2E chạy tuần tự, database `_test` riêng, server3000/CV riêng; không ghi dữ liệu test vào demo.

E2E xác nhận: thêm bằng Enter, phát hiện trùng, đổi thứ tự bàn phím, lưu/reload, đổi locale giữ draft; kỹ năng snapshot không đổi sau sửa profile; CV bị chặn với employer khác/admin. PDF thật được kiểm pixel canvas/text layer, một/hai trang, trang/zoom, locale, giữ draft và focus. File scan/mật khẩu/hỏng, 404/401/network/chunk lỗi có recovery. Response chậm sau đóng không vẽ sang viewer mới. Sau withdraw, HEAD404 làm canvas ẩn/kích thước0/text rỗng; GET mới404 và response không còn snapshot.

PDF thường/scan là nội dung giả do helper tạo; fixture mật khẩu do pypdf tạo từ PDF giả, không phải CV thật.

## Giao diện và demo

Một lượt gộp desktop/mobile × vi/en × profile/applicants/detail/pdf, sửa theo nhóm, rồi một lượt xác nhận. Bộ cuối có 16 PNG tại `.local/skills-preview-qa/`; đã xem cả hai ngôn ngữ và kiểm lại profile/PDF chịu ảnh hưởng nhóm sửa cuối. Không cắt chữ/file, tag vừa nội dung; PDF có vùng cuộn riêng. Ảnh fullPage có thể bao gồm nền trang ngoài viewport gốc phía dưới dialog. Dừng polish sau hai lượt theo skill; không tuyên bố bao phủ mọi WCAG hoặc mọi loại PDF.

Demo `http://localhost:3001` chạy lại, GET jobs HTTP200/tổng27; CSP production có worker-src self, object-src none và frame-ancestors none. Tab hiện có đã làm mới, hiển thị JobRadius và không còn lỗi mất kết nối tại login.

Bytes đã gửi tới trình duyệt/tải trước đó không thể thu hồi tuyệt đối; kiểm quyền chu kỳ30s/focus không thu hồi tức thì mọi bản sao. Không OCR hoặc mở khóa PDF mật khẩu; file đặc thù có thể cần tải để xem bằng phần mềm khác. Chưa kiểm máy thứ hai. Các tính năng tiếp theo ghi rõ chưa triển khai trong `feature-backlog.md`.
