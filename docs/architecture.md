# Kiến trúc và dữ liệu

[Kiến trúc 2.0](jobradius-2.md) bổ sung sơ đồ nghiệp vụ và ERD của các migration 003–005. Các sơ đồ dưới đây mô tả lớp nghiệp vụ ban đầu.

Danh sách ứng viên của nhà tuyển dụng dùng `jobId`, `status`, `q` và `page` trong URL. Liên kết chi tiết giữ query để nút quay lại mở đúng danh sách. Bộ chọn tin duyệt phân trang qua API tin của chính nhà tuyển dụng, đồng thời tải nhãn riêng cho tin đã chọn nếu tin nằm ngoài trang hiện tại.

API danh sách nhà tuyển dụng tìm bỏ dấu theo tên và từng kỹ năng trong `candidate_snapshot`. Điều kiện sở hữu công ty áp dụng trước khi trả kết quả. Khi có từ khóa, cả truy vấn đếm lẫn truy vấn trả dữ liệu đều loại đơn đã rút để tránh lộ thông tin qua kết quả tìm kiếm.

Code dữ liệu: [001_initial.sql](../server/migrations/001_initial.sql), [domain.js](../server/src/domain.js), [search.js](../server/src/search.js). SQL có tham số; UI không có quyền quyết định owner/role. CV nằm ngoài static. Vite proxy `/api` khi dev; Express phục vụ `client/dist` khi chạy bản build.

```mermaid
flowchart LR
    Browser[React 19 / Router / fetch / i18n] -->|Cookie session + CSRF| API[Express 5 API]
    API -->|pg và SQL tham số| DB[(PostgreSQL 18)]
    API --> Private[CV_DIRECTORY riêng]
    Browser --> Leaflet[Leaflet / OSM tiles]
    Browser --> GPS[Geolocation tạm trong state]
    DB --> Session[Session và auth_version]
```

## ERD và từ điển trường

UUID dùng cho khóa nghiệp vụ. Thời gian nghiệp vụ là `timestamptz`; `deadline` là ngày lịch, `due_at` là ranh giới hết ngày Việt Nam. `sessions.expire` dùng timestamp theo contract connect-pg-simple. JSONB snapshot giữ dữ liệu lúc nộp, không phải liên kết đọc profile hiện tại.

```mermaid
erDiagram
    users ||--o| candidate_profiles : co
    users ||--o| companies : so_huu
    users ||--o{ cvs : tai_len
    companies ||--o{ jobs : dang
    cities ||--o{ jobs : khu_vuc
    job_categories ||--o{ jobs : nganh
    users ||--o{ applications : ung_tuyen
    jobs ||--o{ applications : nhan
    cvs ||--o{ applications : ban_da_nop
    applications ||--o{ application_events : lich_su
    users ||--o{ application_events : thuc_hien
    users ||--o{ saved_jobs : luu
    jobs ||--o{ saved_jobs : duoc_luu
    users ||--o{ job_reports : bao_cao
    jobs ||--o{ job_reports : bi_bao_cao
    users ||--o{ audit_logs : quan_tri
    users {
        uuid id PK
        text email UK
        text password_hash
        text name
        text role
        text status
        integer auth_version
        timestamptz created_at
        timestamptz updated_at
    }
    candidate_profiles {
        uuid user_id PK,FK
        text phone
        text bio
        text education
        text experience
        text_array skills
        timestamptz updated_at
    }
    companies {
        uuid id PK
        uuid owner_id FK,UK
        text name
        text description
        text website
        text contact_email
        text phone
        timestamptz created_at
        timestamptz updated_at
    }
    cities {
        uuid id PK
        text code UK
        text name_vi
        text name_en
    }
    job_categories {
        uuid id PK
        text code UK
        text name_vi
        text name_en
    }
    jobs {
        uuid id PK
        uuid company_id FK
        text title
        text description
        text requirements
        text benefits
        uuid category_id FK
        uuid city_id FK
        text employment_type
        text work_mode
        integer required_experience
        bigint salary_min
        bigint salary_max
        text address
        double lat
        double lng
        date deadline
        timestamptz due_at
        text status
        boolean hidden
        text hidden_reason
        timestamptz published_at
        timestamptz created_at
        timestamptz updated_at
    }
    cvs {
        uuid id PK
        uuid user_id FK
        text original_name
        text stored_name UK
        bigint size
        text mime_type
        boolean archived
        timestamptz created_at
    }
    applications {
        uuid id PK
        uuid job_id FK
        uuid candidate_id FK
        uuid cv_id FK
        text cover_letter
        text status
        jsonb candidate_snapshot
        jsonb job_snapshot
        timestamptz created_at
        timestamptz updated_at
    }
    application_events {
        uuid id PK
        uuid application_id FK
        uuid actor_id FK
        text from_status
        text to_status
        text note
        timestamptz created_at
    }
    saved_jobs {
        uuid user_id PK,FK
        uuid job_id PK,FK
        timestamptz created_at
    }
    job_reports {
        uuid id PK
        uuid reporter_id FK
        uuid job_id FK
        text reason
        text description
        text status
        uuid handled_by FK
        text resolution_note
        timestamptz handled_at
        timestamptz created_at
    }
    audit_logs {
        uuid id PK
        uuid actor_id FK
        text action
        text target_type
        uuid target_id
        jsonb details
        timestamptz created_at
    }
    sessions {
        varchar sid PK
        json sess
        timestamp expire
    }
    schema_migrations {
        text version PK
        timestamptz applied_at
    }
```

`applications` có UNIQUE `(candidate_id,job_id)`; `saved_jobs` khóa kép. FK ngăn xóa CV/job đang được tham chiếu. Check bảo vệ role/status, email lowercase/trim, lương đầy đủ cả hai cận hoặc cả hai NULL, min≤max, tọa độ đầy đủ và đúng miền, required_experience 0–50, PDF size 1–5242880. Job không draft phải đủ trường bắt buộc; onsite/hybrid cần address/city/lat/lng. Index nằm cuối migration: company/city/category/status/deadline/public order, CV owner, applications job/status/candidate/CV, events, saved, reports, audit actor và session expiry. Query bỏ dấu hiện dùng `unaccent` + LIKE; không tuyên bố có full-text index. `schema_migrations` là ledger do script migrate tạo, advisory lock ngăn migration chạy đồng thời.

## Trạng thái

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> published: đủ company và job
    published --> closed: employer đóng
    closed --> [*]
```

Ẩn/khôi phục là cờ `hidden`, không tạo transition hoặc mở lại closed. Job expired/owner blocked không xuất hiện trong tìm kiếm. Chi tiết closed/expired còn xem được nếu public; `canApply=false`.

```mermaid
stateDiagram-v2
    [*] --> submitted
    submitted --> reviewing
    submitted --> rejected
    submitted --> withdrawn
    reviewing --> interview_invited
    reviewing --> accepted
    reviewing --> rejected
    reviewing --> withdrawn
    interview_invited --> accepted
    interview_invited --> rejected
    interview_invited --> withdrawn
    accepted --> [*]
    rejected --> [*]
    withdrawn --> [*]
```

## Activity: tuyển dụng và quản trị

```mermaid
flowchart TD
    Start[Employer hoàn thành company] --> Draft[Tạo draft]
    Draft --> Validate{Job và company đủ?}
    Validate -->|Không| Fix[Giữ form và sửa lỗi]
    Fix --> Draft
    Validate -->|Có| Publish[Published]
    Publish --> Search[Candidate tìm / lọc / xem]
    Search --> CV[Chọn own CV hoạt động]
    CV --> Apply{Job còn hoạt động trong transaction?}
    Apply -->|Không| Refuse[Lỗi nghiệp vụ và tải lại]
    Apply -->|Có| Snapshot[Lưu đơn + snapshot + event]
    Snapshot --> Review[Employer xử lý và ghi event]
    Review --> Track[Candidate theo dõi hoặc rút]
    Search --> Report[Báo cáo tin]
    Report --> Admin{Admin quyết định}
    Admin -->|dismiss| Dismiss[Ghi xử lý và audit]
    Admin -->|hide_job| Hide[Khóa job / ẩn / xử lý / audit atomic]
```

## Sequence: xác thực

```mermaid
sequenceDiagram
    actor User
    participant UI as React
    participant API as Express
    participant DB as PostgreSQL
    User->>UI: Email và mật khẩu
    UI->>API: GET auth/csrf
    API->>DB: Lưu token trong session
    API-->>UI: Cookie HttpOnly + token
    UI->>API: POST auth/login + CSRF
    API->>DB: Tìm user; kiểm tra active
    API->>API: Argon2id verify và regenerate session
    API->>DB: Lưu userId/authVersion/loginAt
    API-->>UI: User công khai
    UI->>API: Request có đăng nhập
    API->>DB: Đọc status/auth_version hiện tại
    API->>API: Kiểm tra tuổi tuyệt đối <8 giờ
    API-->>UI: Dữ liệu hoặc 401
```

## Sequence: upload và apply cạnh tranh đóng/ẩn tin

```mermaid
sequenceDiagram
    participant C as Candidate
    participant API
    participant F as CV riêng
    participant DB
    participant E as Employer/Admin
    C->>API: POST me/cvs multipart + CSRF
    API->>API: Role, rate, size, extension/MIME/signature
    API->>DB: Khóa owner để kiểm tra quota
    API->>F: Ghi tên ngẫu nhiên
    API->>DB: Insert CV metadata và commit
    API-->>C: CV id
    C->>API: POST jobs/id/applications
    API->>DB: BEGIN và khóa user liên quan theo UUID rồi job FOR UPDATE
    E->>DB: Close/hide cũng cần khóa job
    Note over API,DB: Thao tác giữ khóa trước quyết định thứ tự
    API->>DB: Kiểm tra active, own CV; ghi snapshots, đơn, event
    API->>DB: COMMIT
    DB-->>E: Tiếp tục close/hide sau khi apply commit
    API-->>C: 201 đơn mới
    Note over C,E: Nếu close/hide giữ khóa trước, apply kiểm tra lại và từ chối
```

Nếu file write hoặc DB insert lỗi, rollback và dọn file chưa được ghi nhận. Audit CV phát hiện orphan/missing để không xóa nhầm file của đơn cũ.

## Sequence: status cạnh tranh withdraw

```mermaid
sequenceDiagram
    participant E as Employer
    participant C as Candidate
    participant API
    participant DB
    E->>API: PATCH status expectedStatus=submitted
    C->>API: PATCH withdraw expectedStatus=submitted
    API->>DB: BEGIN; khóa hàng application
    API->>DB: Kiểm tra ownership + status==expected
    API->>DB: UPDATE và INSERT event trong cùng transaction
    API->>DB: COMMIT
    API-->>E: 200 nếu thắng khóa
    API->>DB: Request còn lại đọc status mới
    API-->>C: 409 STATUS_CONFLICT; tải lại
```

Sau withdrawn, response employer chỉ id/jobId/status/timestamps và tên tin/công ty hiện tại để định vị lịch sử; loại candidateId/CV/contact/snapshot/cover letter/events; endpoint CV bị từ chối. Event và đơn không xóa; candidate vẫn đọc own history.

## Sequence: tìm gần một điểm

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant Geo as Trình duyệt
    participant API
    participant DB
    User->>UI: Chọn điểm hoặc dùng GPS
    opt GPS được phép
        UI->>Geo: getCurrentPosition
        Geo-->>UI: lat/lng trong state tạm
    end
    UI->>API: jobs và jobs/map cùng filters/point/radius
    API->>API: Validate bộ lat/lng/radius, sort
    API->>DB: AND filters + Haversine + sort cố định
    DB-->>API: List phân trang; map tối đa200
    API-->>UI: data + meta tổng/giới hạn
    UI-->>User: Kết quả và khoảng cách đường thẳng
    Note over UI,API: GPS không ghi URL client/log; manual point có thể lưu URL
```

## Tìm việc và tìm ứng viên theo kỹ năng

Hai ca sử dụng dùng chung [từ điển kỹ năng](../server/src/skillConcepts.js). Quan hệ đi từ kỹ năng ứng viên đến yêu cầu công việc. Khi nhà tuyển dụng nhập vị trí, hệ thống tra ngược quan hệ này. Mỗi truy vấn chỉ mở rộng một bước với cụm từ đã biết. Các cụm khác vẫn được tìm theo chuỗi con, không phân biệt chữ hoa, chữ thường hay dấu tiếng Việt.

| Ca sử dụng | Từ khóa | Kết quả |
| --- | --- | --- |
| Tìm việc | HTML | Tin nêu HTML hoặc HTML5 được ưu tiên trước tin liên quan đến Frontend. Danh sách và bản đồ dùng cùng bộ lọc. |
| Tìm ứng viên | Frontend | Hồ sơ có Frontend hoặc Front-end đứng trước hồ sơ có HTML, CSS, React, Vue hay JavaScript. Chỉ cần một kỹ năng liên quan. |
| Tìm ứng viên | HTML | Hồ sơ chỉ ghi Frontend chưa đủ căn cứ để kết luận ứng viên biết HTML. |

### Luồng tìm ứng viên ẩn danh

1. Nhà tuyển dụng đã xác minh và có công ty nhập kỹ năng hoặc vị trí. Họ có thể chọn thêm một tin tuyển dụng đang hoạt động của công ty.
2. API kiểm tra quyền truy cập. Chỉ hồ sơ chờ việc còn hạn, đang công khai, thuộc tài khoản hoạt động đã xác minh và không chặn công ty mới đủ điều kiện. Nếu đã chọn tin, hồ sơ còn phải đạt điểm công khai từ 50/100 cho tin đó.
3. API đối chiếu từng kỹ năng được phép hiển thị, loại mục chứa thông tin liên hệ trước khi tìm. Bộ lọc từ khóa không đọc CV riêng tư, họ tên hay thông tin liên hệ. Các điều kiện khác như địa bàn và kinh nghiệm vẫn áp dụng đồng thời.
4. Hệ thống ưu tiên hồ sơ được mở từ thông báo nếu còn hợp lệ, rồi đến hồ sơ khớp trực tiếp, điểm ghép tin và thời gian cập nhật trước khi phân trang. Nếu chỉ khớp gián tiếp, giao diện giải thích bằng các kỹ năng trong `relatedSkills`. Khi không còn hồ sơ phù hợp, giao diện hiển thị danh sách trống.

```mermaid
sequenceDiagram
    actor E as Nhà tuyển dụng
    participant UI as Tìm ứng viên
    participant API as API tuyển dụng
    participant D as Từ điển kỹ năng
    participant DB as PostgreSQL
    E->>UI: Nhập Frontend và chọn bộ lọc
    UI->>API: Gửi từ khóa và mã tin nếu có
    API->>API: Kiểm tra quyền và phạm vi tin
    API->>D: Tra kỹ năng cho vị trí Frontend
    D-->>API: Tên tương đương và nhóm kỹ năng liên quan
    API->>DB: Lọc hồ sơ công khai, xếp hạng và phân trang
    DB-->>API: Thẻ ẩn danh và kỹ năng khớp
    API-->>UI: Trả kết quả kèm lý do
    UI-->>E: Hiển thị kỹ năng liên quan như HTML, CSS và React
```

Truy vấn sử dụng `candidate_profiles.skills`, `talent_listings` và `blocked_companies` hiện có. Khi lọc theo tin, API đọc thêm `match_results.public_details`. Danh sách kỹ năng liên quan chỉ được tính lúc tìm kiếm. Thay đổi này giữ nguyên lược đồ dữ liệu, ERD và điểm ghép tin đã lưu.

## Hồ sơ kỹ năng và xem CV trong ứng dụng

Migration `002_profile_skills.sql` bổ sung `candidate_profiles.skills text[] NOT NULL DEFAULT '{}'`. Đây là danh sách có thứ tự, tối đa 10 phần tử; từng kỹ năng tối đa 40 ký tự, không rỗng. API dùng Zod và module chung `shared/skills.js` để chuẩn hóa NFC, khoảng trắng và bỏ trùng không phân biệt hoa/thường. Dấu và ký hiệu trong C++, C#, .NET được giữ nguyên. Không thêm bảng danh mục hoặc suy ra kỹ năng từ PDF.

`GET/PATCH /me/profile` trả/nhận `skills: string[]`. PATCH không có trường này giữ nguyên; `[]` xóa danh sách. Ba kỹ năng đầu xuất hiện trong list nhà tuyển dụng; detail đọc đầy đủ từ snapshot. Snapshot cũ thiếu skills hiển thị chưa cung cấp, không nối với hồ sơ hiện tại để sửa lịch sử.

```mermaid
sequenceDiagram
    actor C as Ứng viên
    participant UI as React
    participant API as Express
    participant DB as PostgreSQL
    C->>UI: Nhập và sắp thứ tự kỹ năng
    UI->>API: PATCH me/profile + CSRF + skills[]
    API->>API: Role, Zod, NFC, bỏ trùng
    API->>DB: Khóa user và UPDATE skills text[]
    API-->>UI: Hồ sơ đã lưu
    C->>UI: Ứng tuyển bằng CV
    UI->>API: POST jobs/id/applications
    API->>DB: Khóa user/job/CV theo thứ tự hiện có
    API->>DB: Đọc profile + skills; INSERT candidate_snapshot JSONB
    API->>DB: INSERT event, COMMIT
    Note over API,DB: Sửa skills sau đó không đổi snapshot cũ
```

```mermaid
flowchart LR
    Review[Ứng viên / Nhà tuyển dụng] --> Dialog[Khung đọc PDF trong React]
    Dialog -->|fetch có cookie; không cache| PrivateAPI[API CV hiện có]
    PrivateAPI --> Rights[Role / ownership / trạng thái rút]
    Rights -->|employer: khóa application khi gửi| Files[File CV riêng]
    Files --> Bytes[PDF bytes trong bộ nhớ trình duyệt]
    Bytes --> PDFJS[PDF.js lazy load]
    PDFJS --> Worker[Worker cùng origin]
    PDFJS --> Page[Canvas trang hiện tại + text layer]
```

Không đổi `Content-Disposition: attachment`: fetch nhị phân không tự lưu file xuống máy, sau đó PDF.js đọc mảng byte. CV không nằm trong static và không gửi tới dịch vụ viewer bên ngoài. Worker, font chuẩn và CMap phục vụ cùng origin; CSP chỉ bổ sung `worker-src 'self'`, giữ `object-src 'none'` và `frame-ancestors 'none'`. PDF.js tắt eval, XFA và WASM; không dựng annotation/form/script PDF. Điều khiển và text layer hỗ trợ đọc/chọn văn bản; PDF dạng ảnh không có lớp chữ và không được OCR.

```mermaid
sequenceDiagram
    participant E as Nhà tuyển dụng
    participant V as Viewer
    participant API as API CV
    participant DB as PostgreSQL
    actor C as Ứng viên
    E->>V: Mở Xem CV
    V->>API: GET employer/applications/id/cv + cookie
    API->>DB: Kiểm sở hữu và status != withdrawn, FOR UPDATE
    API-->>V: PDF private,no-store
    API->>DB: Kết thúc gửi file, nhả khóa
    V->>V: PDF.js worker render trang hiện tại
    C->>API: Rút đơn theo API ứng tuyển
    API->>DB: Khóa application, đổi withdrawn và ghi event
    V->>API: HEAD cùng URL khi focus / mỗi 30s đang mở
    API->>DB: Kiểm quyền và trạng thái hiện tại
    API-->>V: 404 sau rút
    V->>V: Hủy loading task/worker, xóa canvas/text và hiện lỗi quyền
    Note over E,V: Bytes đã gửi ra trình duyệt không thể thu hồi tuyệt đối
```

HEAD do Express ánh xạ vào GET handler, vẫn có cùng kiểm tra quyền và khóa; không thêm API công khai. Mỗi lần mở fetch lại có xác thực. Đóng/chuyển hồ sơ hủy fetch, render task, text layer và loading task; không giữ bản xem trong localStorage/cache ứng dụng. Kiểm quyền định kỳ/focus chỉ xóa bản đang mở khi phát hiện quyền hết hiệu lực, không phải thu hồi tức thời mọi bản sao.
