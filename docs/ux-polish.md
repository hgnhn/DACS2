# Bàn giao cải tiến giao diện

Ngày 12/10/2026. Thực hiện bốn mục người dùng đã duyệt trong [ui-improvements.md](ui-improvements.md), giữ nền sáng, teal, font hệ thống và phạm vi đồ án.

| Mục   | Thay đổi đã thực hiện                                                                                                                                                                                 |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-01 | Giữ `next` nội bộ hợp lệ qua login/register và sau đăng nhập/đăng ký; thêm lời nhắc tiếp tục ứng tuyển khi đến từ chi tiết tin. Từ chối external/protocol-relative/backslash/control/encoded bypass.  |
| UX-02 | Số bộ lọc và nhãn có thể gỡ lấy từ tiêu chí đã áp dụng; khoảng lương và điểm/bán kính được gộp theo nghĩa nghiệp vụ. Draft có thông báo riêng, không bị sort/page ghi đè; GPS không được đưa vào URL. |
| UX-03 | Ba hàng vai trò/email và mật khẩu demo riêng, nút sao chép có nhãn rõ, feedback vi/en. Chỉ báo thành công sau clipboard resolve; lỗi có hướng dẫn chọn/copy thủ công.                                 |
| UX-04 | Giảm đệm và khoảng cách phần tìm kiếm mobile, giữ chữ/label và tăng vùng chạm chính tối thiểu44px; không thêm hiệu ứng hoặc đổi bố cục sản phẩm.                                                      |

## Code và kiến thức liên quan

- [PublicPages.jsx](../client/src/PublicPages.jsx), [authNavigation.js](../client/src/authNavigation.js): đích nội bộ, chuyển mode, copy và feedback.
- [Search.jsx](../client/src/Search.jsx), [searchState.js](../client/src/searchState.js): applied/draft, URL, xóa tiêu chí, GPS và sort.
- [styles.css](../client/src/styles.css), [i18n.js](../client/src/i18n.js): giao diện và bản dịch.
- [learning-notes.md](learning-notes.md): bổ sung ví dụ từ những sửa này; [study-roadmap.md](study-roadmap.md) giữ thứ tự học.

## Bằng chứng kiểm chứng

- `npm test --workspace client`: **38/38 qua**, gồm28 navigation,7 search-state và3 i18n.
- Production build qua: JS `index-tXHcmMAR.js`, CSS `index-y31Lcq6X.css`.
- Spec mới `ux-improvements.spec.js`: **15 qua**,1 skip có chủ ý cho density trên desktop,53.1giây. Bao phủ authreturn, unsafe next, applied/draft/remove/reset, sort/page/locale, GPS radius, clipboard success/error/bàn phím và mật độ mobile.
- Bộ hồi quy cũ `recruitment.spec.js` + `search-race.spec.js`: **8/8 qua**, khoảng1.2phút. Tổng23 E2E hành vi qua trên bản build này.
- Density mobile390×844: việc đầu xuất hiện trước y590 CSS ở vi/en, so với ảnh cũ khoảngy608; controls chính ≥44px, không tràn ngang. Không suy ra tọa độ CSS từ ảnh đã scale.
- Capture-only run:2/2 qua,16 ảnh desktop1440×1000/mobile390×844, vi/en, login/register có ngữ cảnh và tìm việc mặc định/đã lọc. Nguồn `.local/ux-polish-qa/`, chỉ GET demo3001, không đăng ký/sửa dữ liệu demo.
- Detector chạy một lần sau sửa: `.local/ux-polish-detector.json` trả `[]`.
- Fresh finish reviewer: [ux-polish-review.md](ux-polish-review.md), **disposition: ship**, không có material fix bắt buộc.

Kiểm thử browser dùng DB riêng/cổng3000; demo3001 vẫn chạy. Không sửa API, quyền CV hoặc database schema. Kết quả backup/restore/backend của lượt trước vẫn là bằng chứng của những thành phần không đổi; không gọi đây là lần chạy mới của chúng.
