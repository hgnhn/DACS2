Method: dual-agent (A: /root/ui_opinion_design · B: /root/ui_opinion_evidence)

# Nhận xét giao diện và thứ tự cải tiến

**Cập nhật sau khi người dùng duyệt:** UX-01–UX-04 đã được thực hiện. Xem [bàn giao và kiểm chứng](ux-polish.md). Nhận xét/điểm bên dưới là trạng thái trước sửa, được giữ để truy vết.

Phạm vi: đăng nhập/đăng ký trong `client/src/PublicPages.jsx` và tìm việc trong `client/src/Search.jsx`, đối chiếu trang live cổng3001 và ảnh desktop/mobile. Đây là đánh giá trải nghiệm; chưa sửa giao diện hoặc chạy lại toàn bộ test nghiệp vụ.

## Kết luận

Nên cải tiến có chọn lọc. Giao diện hiện rõ ràng, đúng sản phẩm tuyển dụng theo vị trí và nhất quán với hướng nền sáng/teal. Cơ hội lớn nhất là giữ liên tục mục tiêu ứng tuyển và giúp người dùng nhận biết tiêu chí tìm kiếm đang áp dụng.

## Điểm đánh giá trải nghiệm

Điểm cao hơn tốt hơn; đây là nhận xét chủ quan theo phạm vi đã xem, không phải tỷ lệ kiểm thử đạt.

| Tiêu chí Nielsen       |   Điểm /4 | Bằng chứng chính                                               |
| ---------------------- | --------: | -------------------------------------------------------------- |
| Trạng thái hệ thống    |         3 | Có loading/pending; lọc đã áp dụng chưa rõ ngoài modal         |
| Ngôn ngữ đời thực      |         3 | Lương, khu vực và loại việc dễ hiểu                            |
| Kiểm soát và tự do     |         2 | Có reset/cancel; link đăng ký làm mất đích `next`              |
| Nhất quán và chuẩn     |         3 | Form, nút, màu và controls thống nhất                          |
| Phòng lỗi              |         3 | Validation và khóa submit; chưa kiểm toàn luồng trong lượt này |
| Nhận biết hơn ghi nhớ  |         2 | Thông tin demo dạng đoạn; thiếu tóm tắt lọc trên mobile        |
| Linh hoạt và hiệu suất |         3 | Autofill, từ khóa, bộ lọc, List/Map                            |
| Tối giản và thẩm mỹ    |         3 | Tiết chế; phần tìm kiếm trên mobile còn cao                    |
| Phục hồi lỗi           |         3 | Inline error và giữ dữ liệu form; chưa chủ động gây lỗi server |
| Trợ giúp               |         3 | Có hint/demo; login chưa nhắc mục tiêu tin đang ứng tuyển      |
| **Tổng**               | **28/40** | **Good — tối ưu tập trung**                                    |

## Thiết kế riêng cho sản phẩm

Trang tìm việc thể hiện đúng cơ chế chọn việc theo điều kiện và vị trí qua lương, khu vực và bản đồ. Trang login dùng cấu trúc quen thuộc, phù hợp tác vụ. Tính riêng nên tăng bằng ngữ cảnh ứng tuyển đang tiếp tục.

Detector CLI của lượt đánh giá mới trả `[]`: **0 findings** trên hai file mục tiêu. Điều này không chứng minh trải nghiệm đã hoàn thiện. Không có overlay trực quan được inject; đánh giá dùng CLI, screenshot, AX và source.

## Những điểm nên giữ

1. Login chỉ có hai trường có label rõ, CTA nổi bật, thứ tự bàn phím đúng; ActionForm có trạng thái chờ, validation và focus lỗi.
2. Search có dữ liệu lương/vị trí cụ thể; mobile tách List/Map và không bắt buộc cấp GPS. Màu, chữ và hệ điều khiển nhất quán.

## Ưu tiên cải tiến

| ID    | Mức | Vấn đề và ảnh hưởng                                                                                                           | Đề xuất cụ thể                                                                                                                      |
| ----- | --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| UX-01 | P2  | **Lỗi luồng đã xác minh:** link từ `/login?next=...` sang `/register` mất query. Đăng ký xong không còn đích tin để quay lại. | Giữ `next` hợp lệ qua login/register; khi có đích, nhắc người dùng đang tiếp tục ứng tuyển. Hướng xử lý: impeccable harden/clarify. |
| UX-02 | P2  | **Usability:** mobile đóng modal lọc rồi không có tóm tắt tiêu chí đang áp dụng; phải mở lại để nhớ.                          | Hiện số bộ lọc và nhãn tiêu chí áp dụng gần kết quả; xóa từng tiêu chí hoặc reset. Phân biệt với giá trị đang sửa. Hướng: clarify.  |
| UX-03 | P2  | **Usability cho demo:** ba vai trò/email và mật khẩu nằm trong đoạn văn, khó quét và sao chép.                                | Tách hàng vai trò → email; mật khẩu riêng. Nút sao chép là tùy chọn, vẫn giữ nhãn dữ liệu mẫu. Hướng: layout/clarify.               |
| UX-04 | P3  | **Lựa chọn thiết kế cần thử:** ở ảnh390×844, kết quả đầu bắt đầu khoảngy608; panel tìm kiếm chiếm nhiều chiều cao.            | Giảm đệm/intro trên mobile để thấy thêm nội dung việc, giữ label và vùng chạm. Hướng: adapt/polish.                                 |

UX-01 là lỗi cần ưu tiên; các mục còn lại là cải thiện hiệu suất sử dụng và cách trình bày. Không suy diễn P2 thành lỗi bảo mật hay làm hỏng transaction.

## Tải nhận thức và cảm xúc

Login có tải nhận thức thấp: email → mật khẩu → submit. Đoạn tài khoản demo làm người dùng phải dò thêm. Search desktop có nhiều quyết định tùy chọn nhưng đã chia nhóm; số lượng tùy chọn không tự chứng minh quá tải. Mobile giấu bộ lọc hợp lý, cần phản hồi rõ sau áp dụng.

Tìm việc tạo ngữ cảnh cụ thể nhờ lương và địa điểm. Chuyển qua login là điểm hụt vì lời giới thiệu chưa nhắc lại tin; đăng ký còn làm đứt đích quay lại. Chưa đánh giá bước kết thúc ứng tuyển trong lượt này vì không đăng nhập hoặc gửi CV.

## Người dùng dễ gặp khó

- Ứng viên mới: đổi sang đăng ký và phải tìm lại tin dự định nộp.
- Người dùng mobile: khó nhớ filter đã áp dụng và phải cuộn để thấy thêm việc.
- Người trình diễn đồ án: phải dò/copy email trong một đoạn văn.

## Quan sát nhỏ và giới hạn

- Nút hiện/ẩn mật khẩu là tiện ích có thể thêm; việc chưa có nút không tự làm login lỗi.
- Source cho thấy đổi sort/page có thể nạp lại draft bộ lọc; chưa mô phỏng end-to-end để khẳng định tình huống mất chỉnh sửa. Cần kiểm chứng khi thực hiện UX-02.
- Ảnh QA trước có lỗi nền tile vì chủ ý chặn mạng. Map live tải bình thường trong lượt A; không coi ảnh lỗi đó là bằng chứng sự cố hiện tại.
- Khôi phục mật khẩu/email đã bị loại khỏi phiên bản này; không đề xuất thêm link giả.
- Cả A và B dùng tab phụ mới, không đổi viewport dùng chung, không đăng nhập/đăng ký/sửa dữ liệu; tab phụ đã đóng. Không khởi động thêm server.

## Câu hỏi định hướng khi cải tiến

Ưu tiên giữ liền mạch đường ứng tuyển trước, rồi làm tìm kiếm/demo trên mobile dễ thao tác hơn. Mọi sửa phải giữ Việt–Anh, form/file/filter/session và quyền CV đang có.
