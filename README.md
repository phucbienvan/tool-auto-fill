# Điền thông tin BHTN từ Excel

Khi bạn mở extension trên hồ sơ, extension đọc **Số CCCD** đang hiển thị, tìm trong `file.xlsx` và tự điền nếu có đúng một dòng khớp. Sau khi điền đủ các trường, extension lần lượt nhấn **Lưu thông tin mức đóng** và **Lưu thông tin**, rồi báo để bạn kiểm tra phản hồi trên trang.

## Cài và sử dụng

1. Mở `chrome://extensions` trong Chrome và bật **Developer mode**.
2. Bấm **Load unpacked** và chọn thư mục `tool-auto-fill` chứa `manifest.json`. Nếu đã có thẻ **Điền thông tin BHTN từ Excel**, bấm **Reload** trên thẻ đó và chấp nhận quyền debugger để extension gửi cú nhấp thật vào tab BHTN và các nút trên trang. Thanh Chrome báo extension đang debug là thông báo của quyền này; không bấm **Cancel** khi batch còn chạy vì thao tác tự động sẽ bị ngắt.
3. Nhập dữ liệu vào `file.xlsx` và lưu tệp. Extension đọc tệp này khi mở popup. Bạn cũng có thể bấm **Chọn tệp khác** để dùng tệp Excel cùng cấu trúc trong phiên Chrome.
4. Trên Chrome 116 trở lên, mở màn hình **Xử lý hồ sơ** tại `https://bhtn.vieclam.gov.vn` rồi bấm biểu tượng extension. Nếu Chrome hỏi quyền đọc và thay đổi dữ liệu trên tên miền này, chọn **Cho phép**. Bạn cũng có thể cấp quyền trong **Chi tiết** của tiện ích tại `chrome://extensions`.
5. Popup tự đối chiếu CCCD và điền các ô khi dữ liệu khớp. Nếu hồ sơ vừa đổi hoặc biểu mẫu vừa mở, bấm **Quét và điền lại**.

## Tra cứu, tạo phiếu và điền

Ngay tại màn hình **Xử lý hồ sơ**, mở extension, nạp Excel rồi nhập một hoặc nhiều **Mã hồ sơ/CCCD** vào phần **Tra cứu và tạo phiếu**, mỗi mã trên một dòng. Bấm **Tra cứu và tạo phiếu** để extension xử lý lần lượt:

1. Nhập điều kiện vào ô tìm kiếm của cổng dịch vụ và bấm **Tìm kiếm**.
2. Chỉ mở dòng có mã hồ sơ hoặc CCCD khớp chính xác.
3. Mở tab **Thông tin đóng BHTN** trong hồ sơ.
4. Bấm **Tạo bảng tính hưởng TCTN**.
5. Điền các trường BHTN nhận diện được từ dòng Excel khớp CCCD.
6. Khi điền đủ các trường, nhấn **Lưu thông tin mức đóng** rồi **Lưu thông tin**; popup nhắc bạn kiểm tra thông báo kết quả trên trang.
7. Sau mỗi hồ sơ, kể cả hồ sơ gặp lỗi, extension quay về **Xử lý hồ sơ**, chờ danh sách hiện rồi mới tra cứu mã kế tiếp. Sau mã cuối cùng, extension cũng quay về danh sách.

Khi mọi hồ sơ trong danh sách đều lưu đủ hai bước, trang hiện nút xanh **Thành công tất cả các hồ sơ** ở giữa màn hình. Nhấn nút để đóng thông báo.

Extension chỉ nhấn **Lưu thông tin mức đóng** rồi **Lưu thông tin** sau khi điền đủ các trường; extension không nhấn **Trình ký**, từ chối hay gửi hồ sơ. Nếu có trường chưa điền được, extension sẽ dừng trước bước lưu.

Nếu thiếu nút **Tạo bảng tính hưởng TCTN** hoặc gặp lỗi tra cứu, đối chiếu, điền hay lưu, extension ghi lại mã và lý do ở mục **Hồ sơ cần kiểm tra**, rồi chuyển sang hồ sơ kế tiếp. Mục này cũng liệt kê mã thiếu dữ liệu Excel và mã mới nhấn được **Lưu thông tin mức đóng**. Khi chạy xong, bạn có thể xem danh sách này cùng tổng số hồ sơ theo từng kết quả. Nếu mất quyền truy cập hoặc không thể trở về danh sách, extension báo số hồ sơ còn chưa chạy.

Quyền debugger được dùng để gửi cú nhấp thật vào nút **Tìm kiếm**, tab BHTN, mục **Xử lý hồ sơ** và các nút lưu/tạo phiếu. Extension chỉ gắn debugger vào tab hồ sơ trong lúc nhấp rồi tháo ngay. Nếu DevTools đang giữ debugger, extension điền mã qua biểu mẫu và kích hoạt nút **Tìm kiếm** của trang. Extension kiểm tra toàn bộ mã trong ô trước khi bấm nút. Chrome có thể hiển thị cảnh báo quyền debugger; không bấm **Cancel** khi batch còn chạy.

Nếu popup báo đã khớp CCCD nhưng chưa nhận diện được các ô, mở **Chi tiết nhận diện ô** để xem cấu trúc và số ô extension tìm thấy.

## Cấu trúc Excel

| Cột trong Excel | Ô trên trang |
| --- | --- |
| `SỐ CCCD` | Dùng để tìm đúng hồ sơ |
| `THÁNG HƯỞNG LIỀN KỀ 01` đến `06` | Sáu ô **Tháng**, từ trái sang phải |
| `SỐ TIỀN TƯƠNG ỨNG 01` đến `06` | Sáu ô **Mức lương đóng BHTN**, từ trái sang phải |
| `TỪ THÁNG` và `ĐẾN THÁNG` | Hai ô **Thời gian tham gia BHTN**, khi có đủ hai giá trị |
| `TRONG KCN/KCX` | Chọn **Có** hoặc **Không** tại ô **NLĐ làm việc trong KCN/KCX** |

Lưu CCCD dạng văn bản 12 chữ số để giữ số 0 đầu. Với ô CCCD dạng số, extension khôi phục số 0 đầu trước khi so khớp. Các tháng có thể là ô ngày Excel hoặc văn bản như `05/2024`. Số tiền dùng đơn vị đồng.

`file.xlsx` và `demo/sample.xlsx` có các dòng **DỮ LIỆU GIẢ LẬP** để thử luồng tự điền, cùng hai cột thời gian và cột `TRONG KCN/KCX`. Với dữ liệu thực tế, điền giá trị `Có` hoặc `Không` cho cột KCN/KCX. Extension chỉ chọn một giá trị khi khớp chính xác với một trong hai lựa chọn của trang. Nếu CCCD vắng mặt, xuất hiện nhiều lần hoặc thiếu giá trị trong sáu cặp tháng/lương, nút điền sẽ bị khóa.

Excel được đọc trên máy. Khi mở popup, extension chỉ đưa các giá trị cần điền của hồ sơ khớp vào trang đang mở.

## Trong tỉnh và ngoài tỉnh

Extension đọc giá trị **Tỉnh/thành phố** trong phần **Chi tiết mức hưởng trợ cấp thất nghiệp** của hồ sơ đang mở để chọn **Nơi làm việc (Trong tỉnh/ngoài tỉnh)**. Giá trị Đà Nẵng chọn **Trong tỉnh**. Tỉnh hoặc thành phố khác chọn **Ngoài tỉnh**. Sau khi trang hiển thị tỉnh/thành phố, bạn có thể bấm **Quét và điền lại** để áp dụng.

## Thử với dữ liệu giả lập

Bấm **Thử dữ liệu mẫu** để nạp các dòng thử từ `demo/sample.xlsx`. Dòng đuôi **4912** dùng sáu tháng từ `01/2024` đến `06/2024`, mức lương từ 6.500.000 đến 7.000.000 đồng và KCN/KCX **Không**. Dòng đuôi **6940** dùng sáu tháng từ `01/2025` đến `06/2025`, mức lương từ 7.200.000 đến 7.700.000 đồng và KCN/KCX **Có**. Dòng đuôi **3828** dùng sáu tháng từ `07/2025` đến `12/2025`, mức lương từ 8.800.000 đến 9.300.000 đồng, thời gian tham gia `01/2022`–`12/2025` và KCN/KCX **Có**. Dòng đuôi **9484** dùng sáu tháng từ `01/2026` đến `06/2026`, mức lương từ 7.500.000 đến 8.000.000 đồng, thời gian tham gia `01/2020`–`06/2026` và KCN/KCX **Không**.
