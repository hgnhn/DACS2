# Rà soát hoàn thiện UX sau cải tiến

Ngày 12/10/2026. **Disposition: ship** trong phạm vi UX-01–UX-04 đã được người dùng đồng ý tại `docs/ui-improvements.md`. Không phát hiện lỗi vật chất mới cần sửa trong phạm vi này.

## persistence

Hợp đồng `pinned-plan-v1` trong `client/index.html`, PRODUCT.md và DESIGN.md vẫn là nguồn chuẩn: ứng dụng tuyển dụng theo vị trí, chế độ Operate, nền trung tính sáng, teal cho hành động, font hệ thống hỗ trợ tiếng Việt. Thay đổi bám bốn yêu cầu; không thêm landing page, biểu đồ hay chuyển động trang trí. Bản đánh giá này lưu kết luận của reviewer; không sửa code hoặc token thiết kế.

## fidelity

| ID    | Phân loại ban đầu                                       | Kết quả và bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-01 | Lỗi luồng                                               | Đạt. `AuthPage` dùng `safeAuthNext`, `authSwitchPath`, `authSuccessPath`; cả chuyển form và thành công đều giữ đích nội bộ hợp lệ. `isJobNext` giới hạn lời nhắc ứng tuyển vào đích chi tiết tin. Ảnh `desktop-vi-login-context`, `desktop-en-register-context`, `mobile-vi-register-context`, `mobile-en-login-context` thể hiện lời giải thích quay lại tin, không lấn CTA. Kiểm thử E2E có tình huống đổi form, tạo ứng viên, quay lại tin và từ chối đích không an toàn. |
| UX-02 | Cải thiện khả năng nhận biết trạng thái; bảo toàn draft | Đạt. Summary lấy tiêu chí từ URL/GPS đã áp dụng; draft có thông báo riêng. Ảnh `desktop-vi-jobs-applied` và `mobile-en-jobs-applied` có nhãn tiêu chí, nút xóa từng nhãn và xóa toàn bộ; mobile có số đếm 2. `searchFilterKey` loại sort/page; effect không ghi đè draft khi chỉ thay hai giá trị đó. E2E bao phủ draft, sort, phân trang, VI/EN và bán kính/GPS.                                                                                                            |
| UX-03 | Cải thiện trình bày dữ liệu demo                        | Đạt. Ba hàng vai trò → email và mật khẩu riêng dễ quét ở desktop/mobile. Nhãn dữ liệu mẫu hiện rõ. `DemoCredentials` có trạng thái pending, phản hồi thành công/thất bại qua vùng `role=status`, tên nút chứa vai trò và hướng dẫn copy thủ công khi lỗi. E2E bao phủ bàn phím và phản hồi hai ngôn ngữ.                                                                                                                                                                     |
| UX-04 | Lựa chọn mật độ bố cục, không phải lỗi nghiệp vụ        | Đạt. Ảnh `mobile-vi-jobs-default` cho thấy tiêu đề, label, tìm kiếm, bộ lọc, List/Map và phần đầu việc trong viewport. CSS giảm đệm/khoảng cách nhưng vẫn giữ control chính tối thiểu 44px. E2E đo việc đầu trước y=590 CSS ở VI/EN, so với mốc cũ khoảng608; đồng thời kiểm chiều rộng/cao vùng chạm và tràn ngang.                                                                                                                                                         |

Nguồn ảnh: `.local/ux-polish-qa/` (16 ảnh được bàn giao). Reviewer trực tiếp mở 8 ảnh nêu trong bảng, gồm cả hai ngôn ngữ, hai kích thước, login/register và search mặc định/đã lọc. Desktop 1440×1000; mobile 390×844 CSS, DPR2.625; auth mobile chụp toàn trang. Không suy ra kích thước CSS từ ảnh đã co lại trong trình xem.

## ceiling

Đây là một lượt đánh giá giới hạn bằng source và ảnh có sẵn; không mở browser, không chụp lại và không chạy lại detector. Đã đọc kết quả `.local/ux-polish-detector.json`: `[]`. Kết quả này chỉ là kiểm tra cơ học, không thay thế đánh giá trực quan.

Không có comp bên ngoài được duyệt hoặc QUALITY BAR card để tuyên bố tương đương; chuẩn nghiệm thu là hướng giao diện đã chốt và bốn thay đổi được duyệt. Reviewer kiểm tra source của các test liên quan; kết quả chạy được agent thực hiện bàn giao là 38 unit test client đạt, 15 E2E mới đạt và 1 skip chỉ dành cho desktop. Bộ 8 hồi quy cũ đang chạy tại thời điểm bàn giao; báo cáo này không tự xác nhận kết quả của chúng.

Cập nhật kiểm chứng từ agent thực hiện sau lượt review: bộ 8 hồi quy cũ đã hoàn tất, **8/8 qua**, exit0, khoảng1.2phút. Không có vòng QA hoặc chỉnh giao diện bổ sung sau verdict này.

Ảnh desktop có trạng thái nền bản đồ không tải được, kèm lời hướng dẫn và marker. Đây không chứng minh bản đồ online đã được kiểm thử thành công, cũng không đủ chứng cứ để kết luận thay đổi UX gây hồi quy tải tile. Không mở rộng kết luận sang toàn bộ a11y, zoom, hiệu năng hoặc mọi trình duyệt.

## material_fixes

Không có mục bắt buộc sửa từ lượt review này. UX-01 được xử lý như lỗi luồng; UX-02/03 là cải thiện khả năng thao tác; UX-04 là quyết định mật độ đã có phép đo. Không biến sở thích về font, khoảng trắng, thêm hiện mật khẩu hay thu gọn thêm demo thành lỗi chặn phát hành.

## keep

Giữ hierarchy CTA đăng nhập/đăng ký trước tài khoản demo; nhãn trường rõ; bản dịch VI/EN; hàng việc có lương/vị trí; summary tiêu chí có thể gỡ; lựa chọn List/Map trên mobile; định vị tùy chọn và nhập điểm thủ công. Giữ palette/font/đường viền hiện tại. Phạm vi cải tiến đã đủ cụ thể và nhất quán để kết thúc polish sau khi agent thực hiện hoàn tất hồi quy đang chạy.
