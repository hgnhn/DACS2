# Wireframe và cấu trúc màn hình

Wireframe mô tả bố cục, nhiệm vụ và trạng thái; hình ảnh sản phẩm cuối cần chụp từ bản build thật. Không có landing page, animation hay biểu đồ thống kê. Chữ hệ thống hỗ trợ tiếng Việt, nền sáng và màu nhấn teal theo brief; badge luôn có chữ, không chỉ có màu.

## Tìm việc

```text
Desktop
┌ Logo ─ Tìm việc ─ menu theo vai trò ─ VI/EN ─ tài khoản ┐
│ Tiêu đề tìm việc và giải thích                         │
│ Từ khóa                Khu vực            [Tìm kiếm]  │
├ Bộ lọc ─────────┬ Danh sách kết quả ─────┬ Bản đồ ────┤
│ Ngành          │ Tổng kết quả / sort   │ Ghim/popup  │
│ Loại việc      │ Job + company + lương │ Tổng/cap200 │
│ Hình thức      │ Địa điểm / trạng thái │ Chọn điểm   │
│ Kinh nghiệm    │ [Xem vị trí]          │ OSM credit  │
│ Lương          │ …                     │ Tile lỗi    │
│ GPS/manual     │                       │ vẫn list    │
│ Bán kính       │ Pagination            │             │
│ [Áp dụng]      │                       │             │
└────────────────┴───────────────────────┴─────────────┘

Mobile
┌ Logo ─ VI/EN ─ tài khoản/menu ┐
│ Tiêu đề / ô tìm / khu vực     │
│ [Tìm kiếm]                   │
│ [Bộ lọc]    [List | Map]      │
│ Kết quả / sort               │
│ Job rows hoặc map            │
│ Pagination                   │
└──────────────────────────────┘
```

Filter modal trên mobile có Apply/Clear; không cập nhật query khi người dùng mới đang soạn. List/map lấy cùng conditions. Manual point có URL; GPS không ghi browser URL. Ghim trùng tọa độ có popup nhiều tin. Di chuyển bản đồ chỉ đổi viewport.

## Chi tiết và đăng nhập

Chi tiết `/jobs/:id`: company/title → salary/experience/deadline → description/requirements/benefits/location. Desktop có cột ứng tuyển/lưu/report bên cạnh; mobile đưa thao tác ứng tuyển gần đầu. Closed/expired hiện badge và nút disabled; hidden không public. `/companies/:id` có thông tin công ty và open jobs. Login/register có labels, role public chỉ candidate/employer, lỗi riêng dưới field và thông báo tổng; data giữ khi lỗi hoặc đổi locale.

## Workspace theo vai trò

```text
Desktop:  Navigation theo role │ Page heading + action
                              │ Form/list/detail
Mobile:   Navigation wrap ngang
          Page heading
          Form/list/detail một cột
```

| Route | Nội dung và thao tác chính |
|---|---|
| `/candidate/profile` | Profile form + CV upload/list, archive/download, giải thích snapshot |
| `/candidate/saved` | Saved jobs, nhãn closed/expired/unavailable, unsave |
| `/candidate/applications` | Status filter, job/status/date, link detail |
| `/candidate/applications/:id` | Own snapshot, CV, cover letter, timeline; withdraw dialog |
| `/employer/company` | Name/description/website/contactEmail/phone; company completeness |
| `/employer/jobs` | Own status/hiddenReason, edit/applicants, publish/close |
| `/employer/jobs/new`, `/:id/edit` | Job content → conditions/salary/deadline → area/address/map+coordinates; save draft/publish |
| `/employer/applications` | Filter job/status; candidate snapshot khi active; withdrawn metadata |
| `/employer/applications/:id` | Snapshot/CV/timeline + next status/note; withdrawn privacy notice |
| `/admin` | Counts và links reports/jobs/users, không chart |
| `/admin/reports` | Pending/handled reports; dismiss/hide_job modal + reason |
| `/admin/jobs` | Jobs status/hidden, moderation dialog |
| `/admin/users` | Role/status list, block/unblock dialog, admin account protected |
| `/account/password` | Current/new password, giải thích login lại |

## Trạng thái dùng chung

Loading có text; empty có lời giải thích và hướng thao tác; request error có Retry, form giữ nội dung; success có status notice; session hết đưa về login cho route bảo vệ. Mutation disabled khi pending để chặn submit kép. Labels gắn với input; modal có tên, Escape, focus và khôi phục focus về trigger. Quyền backend vẫn được kiểm tra dù UI đã giấu nút.

Ngôn ngữ ở shell, không dùng locale làm React key. Field/input file/filter không bị remount khi đổi vi/en. Dữ liệu company/job/profile/cover letter vẫn nguyên văn, tên danh mục và enum dùng bản dịch.
