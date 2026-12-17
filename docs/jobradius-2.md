# JobRadius 2.0 · Hướng dẫn demo và vận hành

**Dùng dữ liệu giả khi bảo vệ.** Máy chủ mặc định chỉ nghe trên 127.0.0.1. Mặc định trên localhost, trang đăng ký dùng CAPTCHA ảnh và hộp thư thử nghiệm. Giao dịch thanh toán được mô phỏng. Mô hình chạy trên CPU. Không có hoạt động chuyển tiền thật.

## Ứng tuyển miễn phí và xác minh điện thoại

Doanh nghiệp trả phí khi đăng tin. Tạo tin nháp không mất phí. Ứng viên không mua gói khi tạo hồ sơ, đăng hồ sơ chờ việc, ứng tuyển hay đồng ý lời mời. Bản demo chỉ mô phỏng thanh toán. Chưa mở bán thật.

1. Chạy `npm run db:migrate` khi cập nhật từ bản trước. Các đơn đã gửi vẫn giữ nguyên. Tài khoản cũ chưa xác minh số sẽ được yêu cầu OTP ở lần nộp tiếp theo.
2. Chọn **Ứng tuyển → Tiếp tục**. Kiểm tra số di động Việt Nam bắt đầu bằng 03, 05, 07, 08 hoặc 09. Có thể thay số 0 đầu bằng +84. Số trên tệp cần khớp số hồ sơ nếu cả hai đều có. Nếu CV thiếu số, bổ sung ngay trong đơn.
3. Chọn **Gửi mã OTP**, nhập sáu chữ số và bấm **Xác minh mã**. Localhost ở chế độ demo không cấu hình SMS hiển thị mã thử ngay tại đây. Mã có hiệu lực 5 phút, tối đa 5 lần thử. Mã mới vô hiệu hóa mã cũ. Chờ 60 giây để gửi lại. Trong mỗi 15 phút, tối đa 3 lần gửi cho mỗi tài khoản, 5 lần cho mỗi số.
4. Chọn **Xem lại**. Xác minh không tự gửi hồ sơ. Ứng viên quyết định ở bước cuối. Đơn tiếp theo dùng cùng số không cần OTP mới. Xác minh số mới thay thế số cũ. Xác minh điện thoại chỉ cho biết người dùng nhận được mã tại thời điểm kiểm tra.

**Cấu hình SMS thật.** Đặt `JOBRADIUS_MODE=live`, `SMS_GATEWAY_URL` và `SMS_GATEWAY_TOKEN` trên máy chủ. Cần một cổng tương thích hoặc bộ chuyển đổi của nhà cung cấp. Máy chủ gửi POST HTTPS với `Authorization: Bearer <token>`, `Idempotency-Key` là UUID yêu cầu và JSON `{"to":"+84900000000","message":"..."}`. Cổng trả 2xx khi nhận gửi, không chuyển hướng. Hết thời gian sau 8 giây hoặc lỗi gửi sẽ làm mã mất hiệu lực. Thiếu cấu hình trong môi trường thật sẽ chặn cấp mã. Không có cơ chế quay về mã demo. Dữ liệu xác minh demo tách biệt với xác minh qua cổng. Không ghi log nội dung SMS hoặc token. Trước vận hành cần thử phát tin với nhà cung cấp và đặt ngân sách gửi.

## Mở thông báo

Bấm nội dung thông báo trong bảng chuông hoặc trang thông báo để mở mục liên quan. Hệ thống đồng thời ghi nhận đã đọc. Nút **Bỏ qua** vẫn chỉ ẩn gợi ý việc làm.

Ứng viên thấy tên công ty và vị trí theo bản đơn đã nộp. Mỗi thông báo ghi trạng thái tại thời điểm xem đơn, tải CV hoặc cập nhật tuyển dụng. Ví dụ, sau khi được mời phỏng vấn, thông báo trước đó vẫn ghi **Đang xem xét**. Mở đơn để xem trạng thái hiện tại và lời nhắn. Với dữ liệu cũ thiếu lịch sử, thông báo sẽ ẩn nhãn trạng thái.

- Nộp trực tiếp hoặc nhận lời mời và nộp thành công sẽ tạo một thông báo cho chủ tin. Liên kết mở bản hồ sơ đã nộp cho đúng vị trí. Đơn đã rút vẫn tuân theo giới hạn xem dữ liệu. Thông báo đồng ý lời mời của bản cũ chỉ lưu mã tin nên mở danh sách đơn của tin đó.
- Gợi ý ứng viên mở danh sách theo tin và ưu tiên đúng hồ sơ ẩn danh nếu còn công khai. Thông báo lời mời mở vị trí có thể phản hồi trong Hồ sơ chờ việc.
- Quản trị viên mở vụ việc theo quyền đang có. Thông báo lịch trực và khôi phục tài khoản mở phần tương ứng trong trang điều hành.

## Hoàn thiện hồ sơ để ứng tuyển

- Xác minh email sau khi đăng ký. Ở **Hồ sơ ứng tuyển**, chọn một nguồn cho mỗi đơn. Nếu tự nhập, điền số di động, thêm ít nhất một kỹ năng rồi lưu. Có thể bấm **Gửi mã OTP** tại hồ sơ hoặc khi nộp đơn. Xác minh số có hiệu lực ngay cả khi chưa lưu nội dung biểu mẫu.
- Nếu dùng CV có sẵn, xem phần đọc dữ liệu để kiểm tra họ tên, email và số điện thoại trước khi nộp. Có thể xác minh số ngay ở đây nếu đã nhận diện được số hợp lệ và thông tin khớp. Không phải điền lại kinh nghiệm hay kỹ năng trên biểu mẫu. Việc đối chiếu liên hệ và OTP không xác nhận danh tính pháp lý, kinh nghiệm hoặc bằng cấp. Không yêu cầu CCCD.
- **Mục tiêu nghề nghiệp** và **Hoạt động và tình nguyện** là hai mục tùy chọn. Để trống nếu không cần. Các mục đã điền xuất hiện trong bản xuất PDF, Word, TXT và bản lưu theo đơn khi dùng hồ sơ tự tạo. Khi dùng tệp, tiêu đề tiếng Việt hoặc Anh giúp hệ thống nhận diện hai mục này.

## Hình ảnh công ty và người tuyển dụng

1. Đăng nhập tài khoản nhà tuyển dụng và lưu công ty trước lần tải ảnh đầu tiên. Mở **Công ty → Hình ảnh tuyển dụng**. Chọn ảnh JPG hoặc PNG tối đa 5 MiB và 20 megapixel. Xem trước rồi bấm **Đăng ảnh** cho từng mục.
2. Logo hiển thị trong khung vuông nền trắng trên danh sách việc, chi tiết tin và trang công ty. Ảnh bìa cắt giữa theo tỉ lệ 4:1 trên trang công ty. Ảnh nhà tuyển dụng hiển thị cùng tên tài khoản trên trang công ty và chi tiết tin. Chỉ đăng khi đồng ý công khai hai thông tin này.
3. Dùng **Đổi ảnh** hoặc **Xóa ảnh** riêng từng mục. Khi thay hay xóa ảnh, máy chủ ngừng phục vụ phiên bản cũ. Các bản sao đã tải xuống vẫn có thể tồn tại. Gỡ ảnh người tuyển dụng cũng ẩn tên trên trang công ty và chi tiết việc sau khi tải lại. Việc đăng ảnh không làm thay đổi trạng thái xác minh doanh nghiệp.

## Quản trị và xác thực hai lớp

Sau khi chạy migration 013, các phiên quản trị cũ hết hiệu lực. Các tài khoản đã có giữ nguyên địa bàn và quyền điều phối chung. Trước khi đưa vào sử dụng thật, kiểm tra từng người giữ tài khoản và thu hẹp quyền theo nhiệm vụ. Tài khoản mẫu chỉ dùng ở máy cá nhân.

### Thử đăng nhập

1. Mở [đăng nhập](http://localhost:3001/login). Dùng `admin@demo.local` và `DemoPassword123!` trong bản demo. Nhập CAPTCHA.
2. Trong vòng 5 phút, thêm tài khoản vào ứng dụng Authenticator bằng QR hoặc khóa thủ công, rồi nhập mã 6 chữ số. Lưu 8 mã khôi phục ngoại tuyến. Chỉ sau khi xác minh thành công mới có phiên quản trị. Mật khẩu, CAPTCHA và 2FA là ba bước riêng.
3. Khi đăng nhập lại, dùng mã mới. Hệ thống chặn dùng lại cùng bước thời gian. Sau 5 lần nhập sai trong 10 phút, phải đợi để thử tiếp. Khi mất thiết bị, đăng nhập bằng mật khẩu, chọn **Dùng mã khôi phục**, nhập một mã dự phòng và liên kết thiết bị mới. Mã cũ và phiên cũ bị vô hiệu khi thiết lập lại thành công. Khi mất cả thiết bị và mã, làm theo quy trình bên dưới.
4. Dùng hồ sơ trình duyệt khác cho `founder@demo.local` với cùng mật khẩu demo để thử phê duyệt độc lập. Mỗi tài khoản liên kết riêng. Không chụp, gửi hay đưa QR, khóa hoặc mã dự phòng vào báo cáo.

### Cấp quyền

Mở [Điều hành](http://localhost:3001/admin/operations) → **Nhân sự và phân quyền**. Có hai trục phân quyền. Địa bàn giới hạn nơi xử lý, nghiệp vụ giới hạn loại vụ và thao tác. Vai trò chuyên trách toàn quốc không nằm trên quản trị viên miền và không có quyền tối cao.

| Phân công | Có quyền |
|---|---|
| Quản trị tối cao | Toàn quốc, quản lý nhân sự, trang quản trị chung, nhật ký, duyệt tài chính và xử lý đề nghị khóa |
| Điều phối miền | Hàng chờ trong miền chưa chuyển lên toàn quốc, theo dõi và quản lý nhân sự cấp tỉnh cùng miền |
| Điều phối tỉnh | Hàng chờ chung của địa phương chưa chuyển cấp |
| Kiểm duyệt nội dung | Tin, hồ sơ chờ việc và lời mời trong phạm vi được giao |
| Xác minh | Doanh nghiệp, chứng chỉ trong phạm vi được giao. Phải nhận vụ trước khi tải minh chứng. Hệ thống ghi nhật ký lượt tải. |
| Khiếu nại | Chuyên trách toàn quốc, xem các vụ khiếu nại. Người đã ra quyết định không xét lại vụ đó. |
| Tài chính | Xem doanh thu, đề xuất giá và hoàn tiền. Không xem hàng chờ kiểm duyệt, tài khoản hay nhật ký toàn hệ thống. |

- Thử **Mời quản trị viên**. Người nhận tự đặt mật khẩu qua liên kết một lần có hạn 24 giờ. Gửi lại sẽ vô hiệu hóa liên kết trước. Local không có SMTP hiển thị liên kết mô phỏng, mở trong cửa sổ riêng. Môi trường thật yêu cầu SMTP và `APP_ORIGIN` HTTPS trỏ đúng máy chủ. Người chưa kích hoạt chưa được tính vào nhân sự hoạt động.
- Đổi nghiệp vụ kết thúc phiên hiện tại, trả vụ chưa đóng về hàng chờ và hủy đề xuất tài chính đang chờ của người đó. Thu hồi quyền sẽ khóa tài khoản. Không thể cấp hoặc thu hồi quyền tối cao qua biểu mẫu này.
- Xếp **Dự phòng** cho người thay thế khi người trực chính cùng cấp đã đầy tải hoặc chưa vào ca. Xem số vụ mới, quá hạn, chuyển cấp và thời gian xử lý trung vị theo miền trong mục hiệu suất.
- **Khóa hoặc mở khóa** tạo đề xuất trong hàng chờ của người duyệt độc lập. **Đổi giá hoặc hoàn tiền** tạo đề xuất ở mục **Tài chính**. Quản trị viên tối cao khác người gửi chọn duyệt hoặc bác. Chỉ khi duyệt mới thay đổi trạng thái. Hoàn tiền đang mô phỏng.
- Sao lưu riêng `ADMIN_MFA_KEY` và `SESSION_SECRET`. Khi chưa cấu hình khóa riêng, khóa mã hóa TOTP được dẫn xuất từ bí mật phiên. Cần kế hoạch chuyển khóa trước khi thay đổi. Tài liệu tham khảo gồm [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) và [OWASP MFA](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).

### Lịch trực và bàn giao

1. Chạy `npm run db:migrate` cho cơ sở dữ liệu cũ. Mở **Điều hành → Lịch trực → Phân ca trực**. Người quản trị tối cao xếp lịch toàn hệ thống. Điều phối miền xếp lịch cho mình và nhân sự cấp tỉnh trong miền. Người khác chỉ xem ca của mình. Bộ phận tài chính có hàng chờ duyệt riêng.
2. Nhập thời gian Việt Nam (UTC+7), giới hạn số vụ đang mở và số tuần lặp. Mỗi ca tối đa 24 giờ. Ca đêm cần chọn ngày kết thúc hôm sau. Có thể tạo lịch 1–8 tuần. Một ca trùng giờ làm cả lần tạo bị từ chối. Hủy một ca không hủy các tuần khác. Để thay đổi lịch, hủy ca liên quan rồi tạo lại.
3. Hệ thống kiểm tra khoảng mỗi phút cùng tiến trình nền. Mỗi lượt tự giao tối đa 200 vụ, theo thứ tự cũ trước. Phải có ca đang hoạt động, tài khoản đã kích hoạt, đã liên kết 2FA, đủ quyền tại địa bàn, đúng nghiệp vụ và đủ độc lập. Xét cấp tỉnh trước, đến miền rồi cấp toàn quốc. Trong cùng cấp ưu tiên nhân sự chính còn chỗ, sau đó người dự phòng. Trong cùng nhóm ưu tiên người có ít vụ mở hơn. Vắng lịch hoặc đầy tải thì giữ ở hàng chờ nếu không tìm được người khác. Quy tắc chuyển cấp 24/48 giờ vẫn áp dụng.
4. Thử tạo hai ca cùng giờ và gửi báo cáo từ tài khoản ứng viên. Chọn **Việc của tôi** trong hàng chờ và kiểm tra chuông thông báo. Khi hủy ca, vụ chưa xong quay lại hàng chờ. Ca hết giờ được bàn giao vào lượt kiểm tra tiếp theo. Có thể nhận thủ công ngoài ca. Các vụ nhận ngoài ca không có mốc bàn giao theo ca. Giới hạn tải dùng cho tự động phân công. Thay đổi nghiệp vụ hoặc thu hồi quyền hủy cả lịch tương lai của người đó.

### Mất cả thiết bị và mã dự phòng

1. Chủ tài khoản cần biết mật khẩu và còn truy cập được email đã xác minh. Đăng nhập, chọn **Mất cả thiết bị và mã dự phòng?**, gửi và xác nhận mã email 8 chữ số. Mỗi mã có hạn 5 phút, 5 lần thử. Chờ 60 giây để gửi lại. Chỉ bản local không cấu hình SMTP hiển thị mã mô phỏng.
2. Người khác có quyền tối cao mở **Điều hành → Khôi phục 2FA** trong 24 giờ. Đối chiếu trực tiếp hoặc gọi lại qua số tổ chức lưu trước sự cố. Không sử dụng số do người yêu cầu mới gửi. Không thu ảnh căn cước, mã xác thực hay khóa QR. Không xác nhận được thì từ chối. Người duyệt chọn phương thức, quyết định và nhập mã Authenticator mới của chính mình. Chờ mã kế tiếp nếu vừa đăng nhập.
3. Hệ thống gửi kết quả xét duyệt qua email nếu đã cấu hình SMTP. Khi duyệt, hệ thống hủy phiên cũ, đình chỉ thiết bị, xóa mã dự phòng và trả việc đang xử lý về hàng chờ. Chủ tài khoản đăng nhập lại trong 30 phút, nhận một mã email mới, liên kết lại Authenticator, nhập TOTP và cất 8 mã dự phòng mới. Chỉ lúc này tài khoản mới có quyền truy cập trở lại. Hết hạn thì gửi yêu cầu mới. Thiết bị cũ vẫn bị đình chỉ.
4. Nếu mất cả email hoặc không còn quản trị viên tối cao khác có thể xác thực, quy trình trực tuyến dừng tại đây. Chuyển cho người có trách nhiệm của tổ chức xác minh ngoại tuyến và khôi phục kênh truy cập bằng quy trình nội bộ. Không tạo đường đăng nhập bỏ qua 2FA. Cần thử quy trình này và SMTP thực trước khi triển khai.

Tài liệu tham khảo về khôi phục gồm [hướng dẫn MFA của OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html) và [quản lý mã dùng một lần](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Chạy bản demo

Trên máy đã chuẩn bị dữ liệu, chạy `npm run db:start` rồi `npm start` và mở [JobRadius](http://localhost:3000). Muốn dùng cổng 3001 trong khi chạy Playwright thì dùng `node scripts/preview.js` thay cho `npm start`.

Trên máy Windows mới có Node.js 24, cài theo thứ tự bên dưới. Cần mạng khi tải thư viện, PostgreSQL, mô hình và nền bản đồ.

```powershell
npm ci
npm run db:setup
npm run db:migrate
npm run db:seed
npm run model:setup
npm run build
npm start
```

Chỉ chạy seed trên database minh họa. Mô hình được lưu ở `.local/models` ngoài Git. Khi thiếu mô hình, worker dùng từ điển. Sau khi tải mô hình, khởi động lại máy chủ và lưu lại hồ sơ hoặc tin để cập nhật điểm. Chọn font Unicode qua `CV_FONT` nếu máy thiếu Arial hoặc DejaVu Sans.

| Tài khoản minh họa | Vai trò |
|---|---|
| matching@demo.local | Hồ sơ mẫu riêng để thử quét toàn sàn, gửi gợi ý và bỏ qua tin |
| candidate5@demo.local | Ứng viên có kỹ năng làm vườn, muốn làm ở Đà Nẵng |
| candidate@demo.local | Nhập PDF, tạo CV, đính kèm chứng chỉ |
| employer@demo.local | Công ty đã xác minh và có bản nháp tưới cây |
| admin@demo.local, founder@demo.local | Quản trị tối cao |
| north@demo.local, central@demo.local, south@demo.local | Quản trị ba miền |
| hanoi@demo.local, danang@demo.local, hcm@demo.local | Quản trị địa phương |

Đăng nhập ở mọi vai trò đều cần CAPTCHA. Trên máy cục bộ, nhập 6 ký tự trong ảnh, không phân biệt chữ hoa và chữ thường. Bấm **Đổi mã** để lấy ảnh khác. Khi đăng nhập thất bại, trang tự tải mã mới và giữ các trường đã điền. Mã đăng ký và mã đăng nhập được kiểm tra riêng.

Mật khẩu chung của tài khoản mẫu là `DemoPassword123!`. Dùng các hồ sơ trình duyệt tách biệt để trình diễn đồng thời. Không công khai database seed trên Internet.

## Kịch bản bảo vệ

1. Chọn ứng viên hoặc nhà tuyển dụng và nhập 6 ký tự trên ảnh CAPTCHA. Mỗi ảnh dùng một lần, hết hạn sau 5 phút. Bấm **Đổi mã** nếu khó đọc. Sau đăng ký, mở **Hộp thư thử nghiệm** để xem mã 6 chữ số khi chạy cục bộ. Khi có SMTP, kiểm tra email. Mã có hiệu lực 10 phút, tối đa 5 lần thử. Gửi lại sau 60 giây, tối đa 3 mã trong 15 phút kể cả mã đầu tiên. Mã mới thay thế mã cũ. Chỉ tài khoản đã xác minh mới sử dụng được các chức năng. Sau khi xác minh, ứng viên quay về tin đã chọn nếu có.
2. Tại **Hồ sơ ứng tuyển**, chọn **Tự tạo hồ sơ** hoặc **Dùng CV có sẵn**. Với biểu mẫu, nhập số điện thoại và kỹ năng, chọn mẫu rồi lưu. Ảnh chân dung là tùy chọn và cập nhật ngay. Với CV có sẵn, tải PDF, DOCX hoặc ảnh JPG/PNG tối đa 5 MiB. Ảnh được chuyển thành PDF một trang. DOCX chuyển thành PDF theo phần chữ, không giữ hình và bố cục Word. Kiểm tra bản xem trước. **Đọc thông tin** trích xuất dữ liệu để xem lại, **Nhập vào bản nháp hồ sơ** tạo bản nháp sạch, giữ tên tài khoản, lấy các mục đọc được và để trống các mục còn thiếu. Các dòng lịch sử cũ và kỹ năng cũ không được ghép vào. Chỉ khi lưu thì biểu mẫu mới thay thế bản cũ. Kiểm tra ảnh chân dung dùng chung và mẫu trình bày trước khi lưu. Bấm **Dùng CV này** để đổi bản mặc định.
3. Có thể tải PDF đã lưu hoặc xuất PDF theo mẫu, Word và TXT từ văn bản đọc được. Bản chuyển đổi sắp xếp lại chữ. Hệ thống đọc tối đa 12 trang PDF văn bản, giới hạn 60.000 ký tự. Với ảnh hoặc PDF thiếu lớp chữ, OCR chạy cục bộ bằng tiếng Việt và tiếng Anh trên tối đa 3 trang cần OCR trong 12 trang đầu. Mỗi trang dưới 10 ký tự được thử đọc bằng OCR, kể cả trong tệp có các trang khác đủ chữ. Nếu vượt giới hạn, tệp bị khóa hoặc còn trang chưa đọc được thì cần tải lại bản rõ hơn hay tạo hồ sơ trước khi nộp. Việc đọc đủ số trang không bảo đảm nhận diện đúng hết nội dung, nhất là bảng, ảnh, cột và tiêu đề lạ.
   - Bấm **Ứng tuyển** trên tin hoặc **Đồng ý nộp CV** trong lời mời. Chọn đúng một bản gồm hồ sơ trực tuyến, tệp trong thư viện hoặc tệp mới. Tệp tải ngay tại đây được lưu trong thư viện riêng và giữ nguyên lựa chọn mặc định.
   - Với tệp đã chọn, so sánh tên và email trên tệp với tài khoản, số điện thoại với biểu mẫu. Sai khác được hiển thị riêng cho ứng viên. Đơn luôn dùng tên, email tài khoản và số đọc từ tệp. Chỉ bổ sung số điện thoại khi chưa đọc được số từ tài liệu. Kỹ năng trên đơn lấy từ mục nhận diện được trong tệp, có thể rỗng. Người nhận có thể xem PDF gốc được lưu khi tải lên.
   - Bấm **Tiếp tục** để kiểm tra liên hệ, thêm lời nhắn, chọn minh chứng và trả lời câu hỏi của doanh nghiệp. Mỗi tin có tối đa 5 câu hỏi, mỗi câu dài tối đa 240 ký tự.
   - Bấm **Xem lại** để kiểm tra tài liệu, câu trả lời và nội dung chia sẻ. Nếu dùng tệp, đánh dấu xác nhận đã kiểm tra. Khi đổi tệp hoặc quay lại, phải xác nhận lại. Máy chủ kiểm tra quyền, trạng thái tệp, ID đã xác nhận, kết quả đọc và đối chiếu liên hệ. Bấm **Gửi hồ sơ** mới tạo đơn. Thay đổi hồ sơ sau đó không sửa đơn cũ.
   - Tại **Bằng cấp và minh chứng**, chỉ chọn địa bàn nếu đồng ý gửi yêu cầu xác minh. Quản trị viên phụ trách cần nhận vụ việc mới tải được tệp và quyền này kết thúc khi quyết định. Doanh nghiệp có thể lọc theo chứng chỉ đã xác minh còn hạn, chỉ xem tệp được chọn khi nộp.
   - Mở chuông để xem tối đa 5 mục, ưu tiên lời mời chưa đọc còn hiệu lực, bấm một mục để mở nội dung liên quan và đánh dấu đã đọc, bấm **Xem chi tiết** để mở trang thông báo.
4. Dùng candidate5, mở **Hồ sơ chờ việc**, kiểm tra Đà Nẵng, trạng thái đang tìm việc, đề xuất đã bật. Lưu để gia hạn 30 ngày. Có thể tạm dừng bất kỳ lúc nào.
5. Dùng employer, mở **Tin tuyển dụng**. Chọn bản nháp **Nhân viên tưới nước cho cây**. Nếu đã dùng bản mẫu trước đây, tạo bản nháp mới với hạn tương lai. Chọn gói 89.000 đồng, thử giao dịch thất bại rồi tạo đơn mới và mô phỏng thành công.
6. Trong **Tìm ứng viên**, chọn tin vừa đăng và bấm **Lọc ứng viên**. Worker chạy bất đồng bộ nên có thể cần lọc lại. Xem lý do phù hợp, kỹ năng và khoảng lương. Không có họ tên, địa chỉ nhà, điện thoại, tệp CV hay tọa độ cá nhân. Có thể mời trực tiếp từ danh sách tất cả hồ sơ bằng cách chọn tin đã trả phí.
7. Mời ứng viên. Candidate5 xem lời mời, chọn **Đồng ý nộp CV**. Nhà tuyển dụng mở đơn để xem PDF. Lịch sử và thông báo ghi lần đầu xem đơn và lần đầu tải CV. Xem trước PDF không tính là tải. Sau khi doanh nghiệp chấp nhận, ứng viên có thể **Xác nhận nhận việc**. Xác nhận này không tạo hợp đồng lao động. Ứng viên rút đơn, doanh nghiệp mất quyền xem trên hệ thống. Tệp đã tải về nằm ngoài khả năng thu hồi.
8. Tạo công ty mới, xác minh email, lưu thông tin liên hệ, gửi mã đăng ký và chọn Đà Nẵng. So sánh hàng chờ **Điều hành** của danang, hanoi và central. Người xử lý nhận vụ việc rồi chọn quyết định và nhập lý do. Với bản nháp có cụm “nộp tiền giữ chỗ”, thử kiểm tra trước khi thanh toán.
9. Dùng admin xem nhật ký, tổng tiền sau hoàn tiền, phân quyền và số tác vụ lỗi. Sao chép mã đơn trong lịch sử thanh toán phía doanh nghiệp để đề xuất hoàn tiền. Dùng founder duyệt rồi kiểm tra tin đã đóng. Tài khoản quản trị không có đường dẫn xem CV.

## Hệ thống và dữ liệu

```mermaid
flowchart LR
  Browser[React 19] --> API[Express 5 và session]
  API --> DB[(PostgreSQL)]
  API --> Files[PDF gốc ngoài static]
  API --> PDF[Worker đọc PDF giới hạn tài nguyên]
  API --> Mail[Email giả lập hoặc SMTP]
  DB --> Q[background_tasks]
  Q --> W[Worker Node]
  W --> M[Từ điển và E5 cục bộ]
  W --> DB
```

```mermaid
erDiagram
  regions ||--o{ cities : contains
  users ||--o| admin_assignments : holds
  cities ||--o{ moderation_cases : routes
  moderation_cases ||--o{ job_reports : groups
  moderation_cases ||--o{ moderation_events : records
  moderation_cases ||--o| appeals : reviews
  users ||--o{ verification_requests : verifies
  users ||--o| candidate_profiles : owns
  users ||--o{ certificates : submits
  users ||--o| talent_listings : publishes
  users ||--o{ notifications : receives
  talent_listings ||--o{ invitations : receives
  jobs ||--o{ invitations : references
  invitations o|--o| applications : creates
  cvs o|--o{ applications : attaches
  users ||--o{ match_results : ranks
  jobs ||--o{ match_results : ranks
  companies ||--o{ jobs : owns
  jobs ||--o{ payment_orders : bills
  pricing_plans ||--o{ payment_orders : quotes
  payment_orders ||--o{ payment_transactions : records
```

Các migration 003–005 mở rộng dữ liệu và giữ nguyên mã HN, DN, HCM.

- Hồ sơ được lưu ở `candidate_profiles`. Các dòng kinh nghiệm và học vấn nằm trong `history` dạng JSONB. Nhu cầu nằm trong `preferences`. Đơn lưu bản chụp thông tin tại thời điểm nộp. Từ điển kỹ năng hiện được quản lý bằng mã nguồn.
- CV do hệ thống tạo và tệp bằng cấp được lưu riêng trong PostgreSQL. PDF gốc tiếp tục ở `CV_DIRECTORY`. Sao lưu cả hai. CV tạo lại với nội dung và mẫu giống nhau dùng lại tệp cũ. Hạn mức 20 CV, 100 MiB, tối đa 5 MiB mỗi tệp. Bằng cấp có hạn mức riêng 20 tệp.
- Tin đang công khai trước migration giữ hạn hiện tại. Mỗi tin mới cần một đơn thanh toán thành công. Số tiền lấy từ bảng giá tại server. Khóa bản nháp, kiểm tra phiên bản, xác thực chủ sở hữu và ghi giao dịch, thời hạn, thông báo trong cùng transaction. Gói quảng bá được gắn nhãn và ưu tiên trong sắp xếp mặc định, điểm kỹ năng giữ nguyên.
- Phạm vi xử lý dựa trên nơi làm việc, nơi tìm việc chính hoặc địa chỉ công ty cho việc từ xa. Khi không có nhân sự cùng cấp, worker chuyển cấp trong lần kiểm tra kế tiếp. Mốc chuyển cấp 24 và 48 giờ tính từ thời điểm nhận vụ. Khiếu nại mở lại vụ để cấp cao hơn xử lý. Các API quản trị toàn quốc cũ chỉ dành cho tài khoản root.
- Thông báo trong ứng dụng, chuông kiểm tra mỗi 30 giây. Worker chạy cùng máy chủ, lấy tác vụ bằng `FOR UPDATE SKIP LOCKED`, thử lại sau 30 giây, dừng sau năm lần lỗi. Kiểm tra số lỗi tại quản trị toàn quốc và log worker. Sau khi sửa nguyên nhân, lưu lại đối tượng để đưa tác vụ vào hàng chờ.
- Khi rút hoặc từ chối đơn, chặn nhà tuyển dụng xem ngay. Worker xóa nội dung bản chụp cá nhân, thư, liên kết CV và minh chứng của đơn mới sau 24 giờ. Tài liệu trong tài khoản của ứng viên, liên kết định danh trong lịch sử, nhật ký và bản sao lưu có vòng đời riêng. Dữ liệu lịch sử trước migration 005 cần rà soát riêng.
- [OpenAPI](openapi.yaml) liệt kê các đường dẫn dưới `/api/v1`. Mọi thao tác ghi có CSRF. Môi trường mô phỏng dùng `POST /payment-orders/{id}/simulate`. Không cung cấp webhook nhận tiền thật.

## Thử gợi ý định kỳ

1. Sau khi chạy các migration đến 011, dùng `node server/scripts/seed-matching.js` nếu đã có dữ liệu demo từ trước. Lệnh này chỉ bổ sung tài khoản và năm tin mẫu còn thiếu. Cài mới bằng `npm run db:seed` đã bao gồm dữ liệu này trên localhost.
2. Đăng nhập bằng `matching@demo.local` với mật khẩu `DemoPassword123!`. Vào **Hồ sơ chờ việc** và chọn **Xem việc phù hợp**. Hồ sơ có kỹ năng làm vườn, cắt tỉa cây và muốn làm tại Đà Nẵng. Năm tin mẫu được đặt ngày đăng trước thời điểm tạo từ 2 đến 6 ngày.
3. Bấm **Quét ngay**. Kiểm tra số tin đã xét, thời gian quét và lịch tiếp theo. Ví dụ có tin tưới nước cho cây tại vườn ươm. Bấm **Thử thông báo** để mô phỏng một lượt nhắc ngay với tài khoản mẫu. Tính năng thử chỉ có trong demo cục bộ và chỉ chọn tin mẫu phù hợp còn hiệu lực. Lượt thử cho phép nhắc lại ngay.
4. Mở chuông hoặc trang **Thông báo**. Bấm **Bỏ qua**, sau đó quét lại. Tin đó biến mất khỏi cả thông báo và gợi ý của ứng viên này. Có thể **Hoàn tác** trong 15 giây. Bỏ qua không chặn công ty hoặc xóa tin trong tìm kiếm.
5. Chọn **Lịch quét toàn sàn** và lưu lựa chọn. Mỗi ngày có một lượt lúc 08h hoặc bốn lượt lúc 08h, 12h, 16h, 20h theo giờ Việt Nam. Có thể bật gợi ý trong khi giữ hồ sơ riêng tư. Khi tắt đề xuất, hệ thống ẩn gợi ý và ngừng gửi thông báo ghép việc.

Tiến trình nền kiểm tra lịch mỗi phút, xếp tối đa 500 hồ sơ đến hạn mỗi lượt và xử lý các lượt trễ khi máy chủ chạy lại. Yêu cầu quét thủ công được ưu tiên khi tiến trình chọn tác vụ kế tiếp. Cần duy trì máy chủ và tiến trình nền để có cập nhật tự động. Dữ liệu lấy từ tin đang mở trên JobRadius. Hệ thống bỏ qua việc đã nộp, đã ẩn, hết hạn hoặc của công ty bị chặn. Lượt quét chọn tối đa một tin từ 70 điểm, ưu tiên tin chưa báo rồi tới tin lâu nhất chưa được nhắc. Tin mới từ 85 điểm có thể được báo ngay. Mỗi ứng viên nhận tối đa năm gợi ý tự động mỗi ngày và không nhắc lại cùng tin trong 24 giờ.

## Đối chiếu CV trước khi gửi

Xem [báo cáo rà soát ngày 17/12/2026](audit-2026-12-17.md) và các tệp thử trong thư mục [cv-audit](cv-audit/). Cả ứng tuyển trực tiếp và nhận lời mời đều kiểm tra CV phía máy chủ. Tên và email phải đọc được, khớp với tài khoản đã xác minh email. Số điện thoại phải khớp khi có ở cả hai nguồn. Có nhiều thông tin liên hệ khác nhau trong phần thông tin ứng viên cũng bị chặn. Bấm xác nhận không bỏ qua kiểm tra. Nếu có lỗi, sửa tệp gốc hoặc thông tin tài khoản sai, tải lại rồi kiểm tra lại. Khi OCR nhận sai, dùng PDF có lớp chữ. Đối chiếu này không chứng minh danh tính pháp lý, tác quyền nội dung hay tính xác thực của quá trình làm việc.

## Kiểm tra trước khi ứng tuyển

Với hồ sơ tự tạo, bổ sung vị trí ứng tuyển, nơi ở, portfolio, dự án, ngoại ngữ, chứng chỉ và thành tích nếu có. Từng mốc công việc hoặc học tập cần chức danh hoặc chuyên ngành. Xem lại phần tóm tắt để tránh lặp nội dung với từng mốc. Các phần trống được bỏ qua khi xuất PDF, Word và TXT. Chứng chỉ tự khai không có giá trị xác minh. Tài liệu chứng minh được đính kèm riêng.

Để thử hai nguồn, dùng tài khoản thử nghiệm của bạn. Tải lên CV có họ tên và email khớp, rồi mở **Đọc thông tin**. Kiểm tra cột và số trang, chuyển sang bản nháp rồi đối chiếu các mục trống. Thử lại với CV có email khác, kiểm tra nút **Tiếp tục** bị khóa khi ứng tuyển và thao tác tạo bản nháp không xuất hiện. Dữ liệu cũ không bị ghi đè khi chỉ đọc tệp.

## Gợi ý từ hồ sơ và CV

- Thử [CV mẫu làm vườn](CV-mau-lam-vuon.pdf) bằng một tài khoản ứng viên thử nghiệm. Tệp không có mục kỹ năng riêng. Tệp dùng để thử gợi ý riêng, sẽ bị chặn nộp nếu thông tin không khớp. Kiểm tra cả ba mục giới thiệu, kinh nghiệm làm việc và học vấn trong kết quả.
- Trong **Hồ sơ ứng tuyển**, sau khi lưu biểu mẫu, chọn **Dùng hồ sơ để gợi ý việc**. Với tệp, chọn bản mặc định và bấm **Dùng CV này để gợi ý việc**. Hai nút bật gợi ý riêng. Trong **Hồ sơ chờ việc**, có thể bật hoặc tắt **Dùng thêm** và lưu lựa chọn. Trạng thái công khai hồ sơ độc lập với tùy chọn này.
- Khi bật đối chiếu nội dung, hồ sơ tự tạo dùng kỹ năng, giới thiệu, kinh nghiệm, học vấn, chức danh, mục tiêu nghề nghiệp, hoạt động, dự án, ngoại ngữ, thành tích và chứng chỉ tự khai. Với CV, gợi ý riêng chỉ dùng các mục đọc từ tệp mặc định, kể cả OCR nếu cần. Kỹ năng công khai trong hồ sơ chờ việc được chấm riêng cho doanh nghiệp. Khi không nhận diện được tiêu đề nào, thử dùng phần chữ đọc được sau khi lọc các mẫu liên hệ phổ biến. Tệp dùng riêng cho một đơn không thay đổi nguồn này.
- Kiểm tra dòng **Đã đối chiếu** trong **Việc làm phù hợp** và **Khớp từ** trong từng kết quả. Nếu OCR thiếu chữ, nên dùng PDF có lớp văn bản hoặc sửa bản nháp rồi chọn hồ sơ trực tuyến. Có thể nhận gợi ý bằng CV mà không cần thêm kỹ năng thủ công. Đăng hồ sơ chờ việc cho nhà tuyển dụng tìm vẫn yêu cầu chọn kỹ năng chia sẻ.
- Điểm của nhà tuyển dụng dùng kỹ năng công khai và tiêu chí đã chia sẻ. Điểm riêng tính độc lập cho từng nguồn và chọn điểm cao nhất. Hệ số của kỹ năng là 1, kinh nghiệm 0,95, giới thiệu, học vấn và hoạt động 0,8, mục tiêu nghề nghiệp 0,65. Hệ số này chỉ tác động tới phần năng lực trong thang điểm. Thông tin học vấn không thay thế minh chứng đã xác minh. Hệ thống không suy số năm làm việc từ văn bản.
- Mô hình E5 chạy cục bộ. Mỗi mục riêng được so theo cụm từ trên tối đa 6.500 ký tự và tính vector cho tối đa 800 ký tự đầu. Không gửi tệp hoặc nội dung các mục riêng cho đối tác. Bản trích xuất dùng lại tối đa 15 phút trong bộ nhớ tiến trình theo ID ứng viên và CV.

## Nguồn tin ngoài JobRadius

[TopCV mô tả dịch vụ đồng bộ CV](https://tuyendung.topcv.vn/help/cac-cau-hoi-thuong-gap/dich-vu-api/) và [LinkedIn mô tả API đăng tin của đối tác](https://learn.microsoft.com/en-us/linkedin/talent/job-postings/api/overview). Hai chức năng này chưa cung cấp quyền truy xuất toàn bộ tin để phân phối lại. Cần có thỏa thuận về việc nhận tin, lưu trữ, đối chiếu và hiển thị trước khi lấy dữ liệu từ các nền tảng. Xem [điều khoản TopCV](https://www.topcv.vn/terms-of-service) và [điều kiện thu thập dữ liệu LinkedIn](https://www.linkedin.com/legal/crawling-terms).

Phương án tích hợp tiếp theo là nhận tin từ nhà tuyển dụng có quyền cung cấp dữ liệu. Ví dụ, [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html) có danh sách tin theo từng doanh nghiệp. Giữ mã nguồn tin, ID tin tại nguồn, URL ứng tuyển gốc, hạn nhận hồ sơ và thời điểm đồng bộ. Khử trùng theo công ty, vị trí và địa điểm khi tin đã có trên sàn. Ngừng gợi ý ngay khi tin bị thu hồi hoặc hết hạn, dẫn ứng viên tới nơi nhận đơn và không tự chuyển CV ra ngoài.

## Ghép nối và đánh giá

```mermaid
sequenceDiagram
  participant E as Công ty
  participant A as API
  participant W as Worker
  participant C as Ứng viên
  E->>A: Thanh toán tin nháp
  A->>A: Kiểm tra chủ sở hữu, giá và hiệu lực
  A-->>E: Đã xuất bản
  A->>W: Tác vụ theo tin
  W->>W: Lọc địa bàn và ngành, tính điểm
  W->>A: Lưu điểm, tạo thông báo
  C->>A: Xem việc phù hợp
  E->>A: Mời qua tin còn hiệu lực
  C->>A: Đồng ý chia sẻ và ứng tuyển
  A-->>E: Đơn có CV riêng tư
```

Trọng số 50 cho năng lực, 20 vị trí, 10 kinh nghiệm, 10 lương, 10 loại việc. Chỉ tính các tiêu chí có thông tin. Khi từ điển nhận diện được quan hệ, dùng 60% điểm từ điển và 40% tương đồng E5 đã chuẩn hóa. Với mô tả ngoài từ điển, có thể dùng E5 khi độ tương đồng thô đạt 0,85. Nếu hai bên đều thuộc các nhóm đã biết nhưng không có quan hệ, bỏ qua. Thiếu kỹ năng bắt buộc hoặc cần đối chiếu chứng chỉ giới hạn ở 69 điểm. Chứng chỉ đã xác minh, còn hạn và có tên khớp sau chuẩn hóa được tính vào đối chiếu. Nhà tuyển dụng chỉ nhận tệp nếu ứng viên chọn gửi. Từ 50 điểm có thể được liệt kê, từ 70 có thể được gợi ý khi quét và từ 85 có thể được báo ngay. Điểm không phải xác suất trúng tuyển.

Chạy `npm run test:matching` sau khi chuẩn bị mô hình. Có 30 hồ sơ giả, mỗi hồ sơ đối chiếu 10 tiêu đề, 5 cặp cùng nhóm và 5 đối chứng. Chia 21 hồ sơ phát triển và 9 hồ sơ giữ lại. Bộ đo này chỉ đánh giá kỹ năng trên sáu nhóm nghề, chưa đo chất lượng trích xuất CV hay hồ sơ đầy đủ. Nhãn do kịch bản tạo, nhiều tiêu đề lặp lại giữa các hồ sơ. Chưa có hai người gán nhãn độc lập.

| Trên 90 cặp giữ lại | Precision@5 | Recall@10 | Thông báo sai / tổng |
|---|---:|---:|---:|
| Khớp chuỗi | 0,0% | 0,0% | 0/0 |
| Từ điển | 28,9% | 28,9% | 0/12 |
| Từ điển kết hợp E5 | 84,4% | 88,9% | 2/31 |

Kết quả trên chỉ dùng kiểm tra thuật toán với cách diễn đạt khác nhau. Cần bộ dữ liệu độc lập có cả hồ sơ thiếu năng lực, không cùng địa bàn và yêu cầu chứng chỉ trước khi suy rộng.

## Điều kiện trước khi thí điểm

- Tạo database sạch, cấp hai tài khoản quản trị đã xác thực qua quy trình nội bộ. Không tái sử dụng tài khoản seed. Chạy bản sao kiểm thử khôi phục DB và tệp sau các migration mới.
- Để thử gửi thư thật trên máy cá nhân, đặt `SMTP_URL` và `MAIL_FROM` trong `.env` rồi khởi động lại máy chủ. Dùng địa chỉ gửi được nhà cung cấp cho phép và SMTP có TLS. Không đưa thông tin đăng nhập vào Git. Nếu SMTP lỗi, tài khoản vẫn chờ xác minh. Sau khi sửa cấu hình, đăng nhập và chọn **Gửi lại mã**.
- Để bật Cloudflare Turnstile, cấu hình `TURNSTILE_SITE_KEY` và `TURNSTILE_SECRET` cho tên miền trong `APP_ORIGIN`. Máy chủ kiểm tra kết quả, tên miền và hành động `register` hoặc `login` tương ứng với từng biểu mẫu. Khóa bí mật chỉ nằm trên máy chủ. Bản chạy cục bộ không có khóa dùng CAPTCHA ảnh lưu trong bộ nhớ một tiến trình. Khi chạy thật, đặt `JOBRADIUS_MODE=live` và `APP_ORIGIN` đúng địa chỉ HTTPS công khai.
- Cấu hình biến trong `.env.example`. Chế độ `JOBRADIUS_MODE=live` yêu cầu Turnstile, SMTP và trình quét tệp. Thiếu dịch vụ thì chặn nghiệp vụ liên quan. Chưa kiểm tra các dịch vụ thật. Cổng mô phỏng bị vô hiệu khi chạy live.
- Câu hỏi phép tính và hộp thư giả lập chỉ dùng để trình diễn. Trước khi ra Internet cần đánh giá chặn nhầm, WAF, giới hạn dùng chung giữa nhiều máy, giám sát, HTTPS, cookie Secure, lưu trữ và quy trình xử lý sự cố. Chưa có xác minh CCCD. OCR chỉ hỗ trợ nhập CV.
- Trước thu tiền cần cổng thật, kiểm tra chữ ký callback, đối soát, hóa đơn, quy trình hoàn tiền và chính sách dữ liệu. Xác nhận yêu cầu pháp lý hiện hành và phê duyệt thời hạn lưu dữ liệu, kể cả dữ liệu cũ, thay vì mặc nhiên áp dụng mốc demo.
- Chưa kiểm thử một triệu ứng viên. Worker hiện xử lý các cặp đã lọc bằng Node và PostgreSQL. Đo tải riêng, tối ưu chỉ mục vector và phân lô trước khi tăng quy mô. Mục tiêu thí điểm 20 doanh nghiệp, 200 ứng viên tự nguyện, 100 tin tại Đà Nẵng trong 30 ngày. Ghi nhận tỷ lệ nhận lời, số báo cáo, thời gian xử lý, tỷ lệ gợi ý sai và chi phí mỗi tin.
- Ba mức 49.000/89.000/149.000 đồng là giá minh họa. Với 12 triệu chi phí cố định và 9.000 đồng chi phí biến đổi mỗi tin, bán 150 tin giá 89.000 đồng vừa bù chi phí trước thuế. Cần kiểm chứng bằng dữ liệu thu chi thật.
