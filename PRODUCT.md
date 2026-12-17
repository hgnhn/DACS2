# Sản phẩm

## Phiên bản 2.0

Xem [quy trình vận hành và giới hạn](docs/jobradius-2.md). Hỗ trợ hồ sơ chờ việc tự nguyện, lời mời qua tin trả phí, đề xuất bằng từ điển và E5 cục bộ, kiểm duyệt theo địa bàn, tạo CV và nhập PDF có lớp chữ. Email và thanh toán trong bản trình diễn dùng mô phỏng. Các ràng buộc phiên bản cũ về quyền xem hồ sơ, tạo CV và thanh toán bên dưới chỉ áp dụng cho bản 1.0.

## Bản 1.0

Tên dự án: **JobRadius** — **Job Search and Recruitment by Location**. Tên trước đây: ViệcGần. Job là việc làm, Radius là bán kính; tên thể hiện việc tìm/lọc tuyển dụng quanh một vị trí. [So sánh LinkedIn](docs/linkedin-comparison.md) phân biệt chức năng chung và trọng tâm của đồ án.

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Đã chốt trong kế hoạch: Node.js 24, React 19, Vite, JavaScript, Express 5, PostgreSQL 18 và SQL trực tiếp qua `pg`. Session lưu trong PostgreSQL; CV PDF lưu riêng trên máy.

## Users

Ứng viên tìm việc theo nhu cầu và địa điểm, gửi CV và theo dõi hồ sơ. Nhà tuyển dụng đăng việc, xác định nơi làm việc và xử lý ứng viên của công ty mình. Khách tìm kiếm trước khi đăng nhập. Quản trị viên xử lý báo cáo, tin vi phạm và tài khoản.

## Product Purpose

Đồ án xây dựng luồng có dữ liệu thật: đăng tin và ghim địa điểm → tìm/lọc việc → ứng tuyển bằng CV → xử lý hồ sơ → theo dõi kết quả. Hai thành viên phải giải thích được request, session, SQL, phân quyền và vòng đời CV khi bảo vệ.

## Operating Context

Chạy local trên máy Windows; bản build dùng cùng địa chỉ `http://localhost:3000` cho UI và API. Demo cần Internet để tải nền bản đồ OpenStreetMap. Kế hoạch gốc dài 8 tuần, 2 người, mỗi người 10–15 giờ/tuần. Dữ liệu demo là dữ liệu giả, không đại diện tuyển dụng thật.

## Capabilities and Constraints

- Tìm kiếm bỏ dấu, kết hợp bộ lọc, danh sách phân trang, bản đồ và bán kính đường thẳng.
- Ba vai trò; quyền sở hữu được kiểm tra tại backend. Nhà tuyển dụng chỉ thấy hồ sơ nộp vào tin của mình.
- Mỗi ứng viên có một đơn trên mỗi tin; CV và hồ sơ lúc nộp được giữ nguyên. Hồ sơ rút chỉ còn metadata lịch sử ở phía nhà tuyển dụng.
- CV chỉ PDF, tối đa 5 MiB/file, 20 file và tổng 100 MiB/ứng viên; tối đa 10 upload/15 phút. CV không được phục vụ như file công khai. Admin không xem CV.
- Hồ sơ có tối đa 10 kỹ năng tự nhập theo thứ tự ưu tiên; kỹ năng được chụp lúc ứng tuyển. Nhà tuyển dụng xem CV bằng PDF.js trong ứng dụng qua API private; không dùng viewer bên ngoài. Bản xem đã truyền ra trình duyệt không thể thu hồi tuyệt đối.
- UI hỗ trợ tiếng Việt và tiếng Anh, mặc định tiếng Việt; chuyển ngôn ngữ giữ biểu mẫu, file đã chọn, bộ lọc và session. Nội dung người dùng đăng không dịch tự động.
- Không hosting, chat, AI CV, tạo CV trực tuyến, thanh toán, social login, email xác thực/khôi phục, đặt lịch tự động hay geocoding trong phiên bản này.

## Evidence on Hand

Brief gốc: [docs/original-plan.md](docs/original-plan.md). Quyết định sau rà soát: [docs/audit.md](docs/audit.md). Các công ty, tin và CV mẫu phải ghi rõ là minh họa. Chưa có bằng chứng chạy trên máy thứ hai; không tuyên bố đã kiểm tra khi chưa thực hiện.

## Product Principles

1. Luồng tuyển dụng và tính toàn vẹn lịch sử là ưu tiên nghiệm thu.
2. Chỉ cung cấp dữ liệu trong phạm vi vai trò và quyền sở hữu.
3. Người dùng hiểu trạng thái và biết thao tác tiếp theo khi lỗi, rỗng hoặc hết phiên.
4. Tài liệu, API và kiểm thử phải phản ánh code thực tế.

## Accessibility & Inclusion

Biểu mẫu có label, điều hướng bàn phím, trạng thái có chữ kèm màu; hỗ trợ desktop/mobile và chữ tiếng Việt. Không yêu cầu người dùng cấp quyền định vị để tìm việc: luôn có lựa chọn khu vực hoặc điểm thủ công.
