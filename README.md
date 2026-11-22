# Điền thông tin BHTN từ Excel

Khi bạn mở extension trên hồ sơ, extension đọc **Số CCCD** đang hiển thị, tìm trong `file.xlsx` và tự điền nếu có đúng một dòng khớp. Bạn kiểm tra các ô trên trang rồi tự bấm **Lưu thông tin mức đóng**.

## Cài và sử dụng

1. Mở `chrome://extensions` trong Chrome và bật **Developer mode**.
2. Bấm **Load unpacked** và chọn thư mục `tool-auto-fill` chứa `manifest.json`. Nếu đã có thẻ **Điền thông tin BHTN từ Excel**, bấm **Reload** trên thẻ đó và kiểm tra phiên bản `0.4.0`.
3. Nhập dữ liệu vào `file.xlsx` và lưu tệp. Extension đọc tệp này khi mở popup. Bạn cũng có thể bấm **Chọn tệp khác** để dùng tệp Excel cùng cấu trúc trong phiên Chrome.
4. Mở tab **Thông tin đóng BHTN** của hồ sơ. Bấm biểu tượng biểu mẫu màu xanh trên thanh công cụ hoặc mở menu hình mảnh ghép **Tiện ích**, rồi chọn **Điền thông tin BHTN từ Excel**.
5. Popup tự đối chiếu CCCD và điền các ô khi dữ liệu khớp. Nếu hồ sơ vừa đổi hoặc biểu mẫu vừa mở, bấm **Quét và điền lại**.

Nếu popup báo đã khớp CCCD nhưng chưa nhận diện được các ô, mở **Chi tiết nhận diện ô** để xem cấu trúc và số ô extension tìm thấy.

## Cấu trúc Excel

| Cột trong Excel | Ô trên trang |
| --- | --- |
| `SỐ CCCD` | Dùng để tìm đúng hồ sơ |
| `THÁNG HƯỞNG LIỀN KỀ 01` đến `06` | Sáu ô **Tháng**, từ trái sang phải |
| `SỐ TIỀN TƯƠNG ỨNG 01` đến `06` | Sáu ô **Mức lương đóng BHTN**, từ trái sang phải |
| `TỪ THÁNG` và `ĐẾN THÁNG` | Hai ô **Thời gian tham gia BHTN**, khi có đủ hai giá trị |

Lưu CCCD dạng văn bản 12 chữ số để giữ số 0 đầu. Với ô CCCD dạng số, extension khôi phục số 0 đầu trước khi so khớp. Các tháng có thể là ô ngày Excel hoặc văn bản như `05/2024`. Số tiền dùng đơn vị đồng.

`file.xlsx` có các dòng **DỮ LIỆU GIẢ LẬP** để thử luồng tự điền, cùng hai cột `TỪ THÁNG` và `ĐẾN THÁNG`. Khi chuyển sang dữ liệu thật, thay các dòng thử bằng các dòng hồ sơ thực tế. Nếu CCCD vắng mặt, xuất hiện nhiều lần hoặc thiếu giá trị trong sáu cặp bắt buộc, nút điền sẽ bị khóa.

Excel được đọc trên máy. Khi mở popup, extension chỉ đưa các giá trị cần điền của hồ sơ khớp vào trang đang mở.

## Trong tỉnh và ngoài tỉnh

Extension đọc giá trị **Tỉnh/thành phố** trong phần **Chi tiết mức hưởng trợ cấp thất nghiệp** của hồ sơ đang mở để chọn **Nơi làm việc (Trong tỉnh/ngoài tỉnh)**. Giá trị Đà Nẵng chọn **Trong tỉnh**. Tỉnh hoặc thành phố khác chọn **Ngoài tỉnh**. Sau khi trang hiển thị tỉnh/thành phố, bạn có thể bấm **Quét và điền lại** để áp dụng.

## Thử với dữ liệu giả lập

Bấm **Thử dữ liệu mẫu** để nạp các dòng thử từ `demo/sample.xlsx`. Dòng đuôi **4912** dùng sáu tháng từ `01/2024` đến `06/2024` và mức lương từ 6.500.000 đến 7.000.000 đồng. Dòng đuôi **6940** dùng sáu tháng từ `01/2025` đến `06/2025` và mức lương từ 7.200.000 đến 7.700.000 đồng.
