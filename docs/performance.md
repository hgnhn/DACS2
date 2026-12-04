# Kết quả đo hiệu năng local

Đo lúc **2026-10-09T06:56:58.010Z** trên database riêng `dacs2_perf_test`; không dùng database đồ án hoặc database E2E. Dữ liệu giả gồm **530 tin** (500 tin kiểm tra bổ sung, 30 tin demo), trong đó **527 tin** đang công khai và còn hạn. CV mẫu nằm riêng tại `.local/performance/cvs`.

## Môi trường và phương pháp

- Node.js v24.17.0; PostgreSQL 18.6 on x86_64-windows, compiled by msvc-19.44.35229, 64-bit.
- win32 10.0.26300, x64; CPU 13th Gen Intel(R) Core(TM) i7-13620H, 16 luồng logic; RAM 15.7 GiB.
- Mỗi truy vấn warmup 5 lần, sau đó đo 40 lần, thực hiện tuần tự. p95 dùng nearest rank; median là trung bình của hai mẫu giữa.
- Supertest gọi `createApp({pool, cvDirectory})` qua HTTP local, PostgreSQL thật. Thời gian gồm middleware, truy vấn đếm và lấy kết quả, serialize JSON, vòng HTTP local; không gồm giao diện, tài nguyên frontend hoặc tile OpenStreetMap.
- Có `ANALYZE` trước đo; đây là trạng thái cache ấm sau warmup. Các tiến trình khác trên máy, gồm E2E trên database khác, có thể ảnh hưởng dao động. Không giữ kết nối phiên đăng nhập cho các truy vấn tìm việc công khai.

## Kết quả

Đơn vị thời gian: **ms**. Cột số tin là số tin trả trong response / tổng tin phù hợp.

| Truy vấn                                | Tin trả / tổng | Median |    p95 |    Max |
| --------------------------------------- | -------------: | -----: | -----: | -----: |
| Danh sách mới nhất                      |       20 / 527 | 13.211 | 17.267 |  18.63 |
| Từ khóa không dấu                       |       20 / 500 | 22.266 | 27.577 | 37.756 |
| Lọc AND, lương giao nhau, sắp xếp lương |       20 / 201 | 25.082 | 30.666 | 37.331 |
| Bán kính 3 km và sắp xếp khoảng cách    |       20 / 500 | 35.644 | 51.869 |  52.07 |
| Từ khóa + AND + bán kính + khoảng cách  |       20 / 201 |  23.81 | 29.076 | 34.163 |
| Bản đồ toàn bộ: giới hạn 200            |      200 / 524 | 31.805 | 45.906 | 46.415 |
| Bản đồ cùng bộ lọc AND + bán kính       |      200 / 201 | 37.366 | 53.323 |  56.35 |
| Trang 20: offset và sắp xếp ổn định     |       20 / 500 | 24.077 | 27.479 | 31.551 |

Tất cả thời gian lớn nhất trong mẫu đều dưới 1 giây. Đây là kết quả thực đo trên máy này với dữ liệu giả khoảng 500 tin, không phải cam kết tải thực tế hoặc hiệu năng trên máy khác.

Truy vấn AND dùng từ khóa không dấu `lap trinh vien`, khu vực/ngành của bộ performance, full-time, onsite, kinh nghiệm tối đa 2 năm, lương 18–21 triệu VND/tháng theo khoảng giao nhau. Truy vấn bán kính dùng điểm demo Hà Nội (21.0285, 105.8542), 3 km, khoảng cách đường thẳng Haversine. Bản đồ toàn bộ trả tối đa 200 tin và báo tổng phù hợp/truncated.

Đối chiếu danh sách qua tất cả các trang với bản đồ cùng bộ lọc AND+bán kính: **đạt**, 201 id trong toàn bộ danh sách; 200 id bản đồ trùng chính xác với 200 kết quả đầu tiên của danh sách, đúng thứ tự. Tổng bản đồ là 201, cờ truncated=true; kết quả còn lại được giữ trong danh sách phân trang.

## Cách chạy lại và giới hạn

Chạy từ gốc repository sau khi PostgreSQL local đã sẵn sàng:

```powershell
node server/scripts/benchmark.js
```

Script đọc thông tin kết nối và secret từ `.env` nhưng không ghi chúng vào báo cáo. Database cố định `dacs2_perf_test` phải khác cả DATABASE_URL và TEST_DATABASE_URL. Script tạo database này nếu chưa có, migrate và seed có thể chạy lại, không xóa dữ liệu. Kết quả chi tiết từng mẫu, tham số và môi trường nằm trong [performance-results.json](./performance-results.json).

Số đo này không kiểm thử nhiều người dùng đồng thời, dữ liệu lớn hơn 530 tin, latency mạng ngoài máy, lưu trữ lạnh, tốc độ tải CV hay thời gian render bản đồ. Các bài kiểm thử nghiệp vụ/đồng thời được báo riêng; không suy rộng kết quả benchmark thành khả năng chịu tải production. Nếu đã thay đổi dữ liệu trong database performance, các số đếm khi chạy lại có thể khác.
