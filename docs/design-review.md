disposition: ship

Đầu vào: không có mẫu thiết kế bên ngoài hoặc thẻ QUALITY BAR đã duyệt; hợp đồng `pinned-plan-v1` đã xác nhận là chuẩn đánh giá. Đã xem 12 ảnh PNG đại diện trong bộ 28 ảnh ban đầu; bộ ảnh không có ảnh toàn trang. Không dùng trình duyệt, chạy lại detector hoặc sửa code.

## persistence

Đạt. `PRODUCT.md` ghi đối tượng sử dụng, bối cảnh chạy local, giới hạn CV riêng tư, yêu cầu giữ trạng thái VI/EN và khả năng tiếp cận. `client/index.html` giữ THESIS, OWN-WORLD, STORY, FIRST VIEWPORT, FORM (`pinned-plan-v1`) và FINISH. `docs/original-plan.md`, `docs/plan.md` và `docs/requirements.md` giữ phạm vi đã chốt. Tại lần review đầu, `DESIGN.md` chưa có và sẽ được viết sau bàn giao review; đây không phải lỗi ở giai đoạn đó. Kết quả detector được cung cấp là `[]`.

## fidelity

| Thành phần / cam kết | Phân loại | Bằng chứng |
|---|---|---|
| Tìm kiếm dẫn đầu màn hình đầu tiên | Khớp | Ảnh desktop VI danh sách việc và desktop EN lỗi bản đồ đặt tiêu đề, ô từ khóa/khu vực và nút tìm kiếm màu teal trước kết quả. Mobile EN giữ thứ tự đọc này. |
| Cột bộ lọc, danh sách và bản đồ trên desktop | Khớp | Desktop VI có ba cột chức năng, bộ lọc gọn và kết quả theo hàng; không có bố cục quảng bá hoặc biểu đồ. |
| Bố cục mobile | Điều chỉnh phù hợp | Mobile EN danh sách/bản đồ và các màn hình vai trò VI xếp dọc cùng nhóm tác vụ; nút Danh sách/Bản đồ và hộp thoại bộ lọc đáp ứng yêu cầu responsive. |
| TYPE | Khớp | Dấu tiếng Việt rõ trong tiêu đề, trường nhập và dữ liệu mẫu. Segoe UI/font hệ thống, cỡ tiêu đề vừa phải và điều khiển có viền đúng OWN-WORLD đã chốt; font trang trí sẽ thay đổi hợp đồng này. |
| MATERIAL | Khớp | Nền sáng trung tính, điều khiển teal, viền nhẹ và bản đồ Leaflet thật. Không cần giả lập chất liệu hoặc ảnh trang trí. Lỗi tải nền bản đồ được chủ động chụp và có thông báo. |
| Không gian theo vai trò và lịch sử CV | Khớp | Hồ sơ ứng viên giải thích việc giữ bản chụp và lưu trữ CV; trình sửa tin và tổng quan admin thể hiện tác vụ theo vai trò. Nội dung hồ sơ mẫu và chân trang ghi rõ dữ liệu minh họa. |
| Khả năng tiếp cận của bản đồ VI/EN | Khớp sau FR-01 | Bộ bằng chứng kết luận ghi tên/title đã dịch cho ghim việc, nhóm ghim và điểm tìm kiếm, vai trò nút, `tabIndex=0` và tên nút thu/phóng VI/EN. Các phần tử thu/phóng và điểm tìm kiếm giữ nguyên khi đổi ngôn ngữ. |
| Trạng thái chế độ xem trên mobile | Khớp sau FR-02 | Bộ bằng chứng kết luận ghi tên nhóm đã dịch và cặp giá trị `aria-pressed` của Danh sách/Bản đồ trong cả hai ngôn ngữ, hai chế độ. Ảnh chụp lại giữ cách thể hiện lựa chọn và bố cục. |

## ceiling

Đạt chuẩn Operate đã chốt trong các ảnh đã review. Nút teal nhất quán, nền trung tính, thứ bậc trường nhập rõ, mật độ hàng và điều hướng vai trò responsive phù hợp sản phẩm. Brief không yêu cầu thêm trang trí, ảnh hoặc chuyển động. Các sửa lỗi khả năng tiếp cận dưới đây không cần thiết kế lại giao diện.

## material_fixes

Các phát hiện tại lần review đầu; kết quả sau sửa được ghi ở bảng kết luận cuối.

| ID | Severity | Bằng chứng / ảnh hưởng | Cách sửa giới hạn |
|---|---|---|---|
| FR-01 | P2 | `client/src/MapView.jsx:60,112,138`: ghim việc, nhóm ghim và điểm tìm kiếm chưa có tên mô tả cho công nghệ hỗ trợ; nút thu/phóng vẫn dùng tiếng Anh khi chọn VI. Điều này ảnh hưởng luồng tìm theo vị trí và cam kết VI/EN. | Đặt tên/title đã dịch cho mỗi ghim: chức danh và công ty cho ghim đơn, số việc/vị trí cho nhóm, nhãn điểm tìm kiếm. Dịch title của ZoomControl và cập nhật khi đổi ngôn ngữ. Kiểm tra tên trong DOM VI/EN, giữ thao tác bàn phím của ghim. |
| FR-02 | P2 | `client/src/Search.jsx:313–328`: nút Danh sách/Bản đồ trên mobile không cung cấp trạng thái lựa chọn cho công nghệ hỗ trợ, trong khi vùng còn lại bị ẩn (`styles.css:1690`). Người dùng trình đọc màn hình không biết chế độ đang chọn. | Thêm `aria-pressed` cho hai nút và tên nhóm đã dịch, lấy giá trị từ `mobileView`. Giữ nút và hành vi hiện có; chỉ dùng thành phần tab nếu triển khai đủ thao tác bàn phím. Kiểm tra việc đổi chế độ cập nhật cả hai giá trị. |

## keep

Giữ các cột desktop ưu tiên tìm kiếm, thứ tự tác vụ mobile, bảng màu teal sáng, font hệ thống hỗ trợ tiếng Việt, nhãn dữ liệu minh họa và giải thích về bản chụp/CV riêng tư.

### Kết luận cuối — 2026-10-12

Phạm vi: chỉ chấm FR-01 và FR-02. Đã xem bốn ảnh chụp lại đại diện của trang việc làm (desktop VI danh sách / EN lỗi bản đồ, mobile VI danh sách / EN lỗi bản đồ), cả sáu bản ghi DOM trong `.local/visual-qa-verdict/manifest.json` và phần source thay đổi về ghim/thu-phóng/trạng thái chế độ xem. Không dùng trình duyệt, detector, build hoặc tìm lỗi mới.

| ID | Kết quả cuối | Bằng chứng xác nhận |
|---|---|---|
| FR-01 | resolved | DOM desktop/mobile VI/EN ghi tên ghim đơn gồm chức danh/công ty, nhóm gồm số việc/tọa độ và điểm tìm kiếm gồm tọa độ; tất cả giữ vai trò nút và `tabIndex=0`. Tên/title thu-phóng là `Phóng to` / `Thu nhỏ` và `Zoom in` / `Zoom out`. `sameMountedNodes` xác nhận các phần tử thu/phóng và điểm tìm kiếm giữ nguyên khi đổi ngôn ngữ. Ảnh chụp lại giữ bố cục ghim và nút thu/phóng. |
| FR-02 | resolved | DOM mobile VI/EN ghi tên `role=group` đã dịch, cặp trạng thái Danh sách/Bản đồ là `true/false` khi xem danh sách và `false/true` khi xem bản đồ. Ảnh chụp lại thể hiện đúng lựa chọn và giữ thứ tự tác vụ. |

Lỗi phát sinh do đợt sửa: không quan sát thấy trong bằng chứng đã review. Phần còn lại: clear. Kết luận cuối: ship.
