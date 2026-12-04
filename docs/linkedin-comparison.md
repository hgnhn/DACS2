# JobRadius và LinkedIn

Cập nhật ngày 13/10/2026. Các mô tả LinkedIn dựa trên tài liệu chính thức bên dưới; các mô tả JobRadius dựa trên tính năng hiện có của đồ án. Không sử dụng số liệu người dùng hay suy đoán kiến trúc nội bộ LinkedIn.

## Tên và định vị

**JobRadius** — **Job Search and Recruitment by Location**.

Tên tiếng Việt của đề tài: **JobRadius – Website tuyển dụng và tìm việc theo vị trí địa lý**. Tên trước đây là ViệcGần. “Job” là việc làm; “Radius” là bán kính, gắn với cách tìm quanh điểm do người dùng chọn.

JobRadius xây dựng một luồng tuyển dụng có phạm vi rõ: đăng tin gắn địa điểm → tìm và lọc → gửi CV → xử lý hồ sơ → theo dõi/rút đơn. LinkedIn có phạm vi rộng hơn, kết hợp việc làm với mạng lưới nghề nghiệp, nội dung và liên lạc giữa thành viên. [LinkedIn Help: Build your professional network](https://www.linkedin.com/help/linkedin/answer/a545734).

## So sánh chức năng

| Tiêu chí | JobRadius hiện có | LinkedIn theo tài liệu chính thức |
|---|---|---|
| Trọng tâm | Website tuyển dụng/tìm việc theo địa lý, demo local cho học phần | Tìm việc và xây dựng mạng lưới nghề nghiệp; kết nối, theo dõi, bài viết và nhắn tin. [Mạng lưới nghề nghiệp](https://www.linkedin.com/help/linkedin/answer/a545734) |
| Tìm theo địa điểm | Khu vực, điểm chọn thủ công trên bản đồ hoặc GPS theo yêu cầu; bán kính km và khoảng cách đường thẳng Haversine | Có lọc địa điểm theo thành phố, mã bưu chính và các khu vực khác; có Current Location. [Bộ lọc](https://www.linkedin.com/help/linkedin/answer/a507441/filter-and-sort-job-search-results?lang=en), [vị trí hiện tại](https://www.linkedin.com/help/linkedin/answer/a507703/using-current-location-to-search-jobs?lang=en) |
| Trình bày kết quả | Danh sách và bản đồ cùng điều kiện lọc; gom ghim trùng, tối đa 200 tin có tọa độ, vẫn giữ danh sách khi lỗi tile | Tài liệu bộ lọc đã đọc mô tả cách lọc/sắp xếp; chưa đủ bằng chứng để kết luận LinkedIn không có bản đồ hoặc không có lọc khoảng cách ở mọi phiên bản. [Bộ lọc](https://www.linkedin.com/help/linkedin/answer/a507441/filter-and-sort-job-search-results?lang=en) |
| Ứng tuyển | CV PDF riêng tư, lời nhắn, snapshot hồ sơ/tin và lịch sử trạng thái trong database của đồ án | Easy Apply nộp trên LinkedIn; nút Apply có thể dẫn sang website của công ty. [Ứng tuyển](https://www.linkedin.com/help/linkedin/answer/a512388/applying-for-jobs-on-linkedin) |
| Rút đơn | Có thể rút khi đang submitted, reviewing hoặc interview_invited; sau rút API nhà tuyển dụng chỉ trả metadata, chặn CV và dữ liệu cá nhân | Hướng dẫn hiện tại ghi đơn đã nộp qua LinkedIn không thể chỉnh sửa/rút trực tiếp; muốn thay đổi cần liên hệ người đăng tin. Không suy rộng điều này sang hệ thống ứng tuyển bên ngoài. [Ứng tuyển](https://www.linkedin.com/help/linkedin/answer/a512388/applying-for-jobs-on-linkedin) |
| Gợi ý cá nhân hóa | Chưa có thuật toán gợi ý; tìm bằng tiêu chí do người dùng đặt | Có gợi ý dựa trên hồ sơ và tùy chọn nghề nghiệp. [Gợi ý việc làm](https://www.linkedin.com/help/linkedin/answer/a512279/) |
| Công cụ nhà tuyển dụng | Quản lý công ty/tin, xem đơn và đổi trạng thái, phân quyền theo sở hữu | Recruiter cung cấp tìm ứng viên, InMail và tích hợp quy trình tuyển dụng. [Recruiter features](https://business.linkedin.com/hire/recruiter/recruiter-features) |
| Mạng xã hội, chat | Không nằm trong phiên bản hiện tại | Có kết nối, theo dõi nội dung, tương tác và nhắn tin theo quyền/loại tài khoản. [Mạng lưới nghề nghiệp](https://www.linkedin.com/help/linkedin/answer/a545734) |

Đối với cả hai, file CV mà người nhận đã tải về trước đó không thể được thu hồi bằng việc ẩn nút hoặc đổi quyền trong ứng dụng. Quy tắc rút đơn của JobRadius chỉ chặn truy cập tiếp theo qua hệ thống; không phải xóa được bản sao đã tải. Không có kết luận JobRadius bảo mật tốt hơn LinkedIn.

## Những điểm nên nhấn mạnh khi bảo vệ

1. Tương tác địa lý có thể trình diễn cụ thể: chọn một điểm → đặt bán kính → đối chiếu danh sách và bản đồ → thay đổi điểm/bán kính và quan sát kết quả. Khoảng cách hiện tại là đường thẳng, chưa phải quãng đường hay thời gian đi lại.
2. Luồng ứng tuyển và quyền CV có thể kiểm chứng tại API: snapshot giữ nguyên; gửi trùng bị chặn; rút đơn xung đột với cập nhật trạng thái được giải quyết trong transaction; mọi đường nhà tuyển dụng đều chặn dữ liệu cá nhân sau rút.
3. Việt–Anh là yêu cầu của đồ án: đổi ngôn ngữ không mất form, file đang chọn, bộ lọc hay session. Không dùng hỗ trợ nhiều ngôn ngữ để tuyên bố hơn LinkedIn.
4. Có thể giải thích và tái hiện mã nguồn, SQL, kiểm thử và backup/restore trên môi trường local. Đây là giá trị học thuật của đồ án, không phải bằng chứng về khả năng vận hành ở quy mô LinkedIn.

## Đoạn trình bày đề xuất

“JobRadius là website tuyển dụng và tìm việc theo vị trí địa lý. Đề tài học hỏi các chức năng phổ biến như tìm kiếm và ứng tuyển trên LinkedIn, đồng thời tập trung vào chọn điểm trên bản đồ, lọc bán kính và quản lý quyền truy cập CV sau khi rút hồ sơ. Phạm vi triển khai là một hệ thống local có luồng tuyển dụng xuyên suốt, giao diện Việt–Anh và kiểm thử các tình huống quyền truy cập, dữ liệu đồng thời.”

Điểm tập trung trên không phải khẳng định các chức năng địa lý là mới trên thị trường. LinkedIn đã có lọc theo địa điểm và định vị hiện tại; không dùng câu “LinkedIn không có tìm việc theo vị trí”. Những tính năng chưa có như chat, AI hay gợi ý cá nhân hóa chỉ được nêu như giới hạn, không đưa vào mục kết quả đã đạt.
