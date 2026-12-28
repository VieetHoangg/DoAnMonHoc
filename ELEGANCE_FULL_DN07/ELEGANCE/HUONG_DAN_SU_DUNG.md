# ÉLÉGANCE | Chạy thử và kiểm tra DN07

1. Dừng máy chủ cũ bằng Ctrl+C. Giải nén ZIP vào thư mục mới. Gói đã có bản sao dữ liệu từ dự án đã gửi. Không ghi đè dữ liệu đang sử dụng.
2. Trên Windows có Python 3.8 trở lên, nhấp đúp run.bat. Nếu máy dùng lệnh py, mở Terminal tại thư mục chứa server.py và chạy `py server.py`. Giữ cửa sổ máy chủ mở.
3. Truy cập http://localhost:8080 và nhấn Ctrl+F5. Web cần Internet để tải Tailwind, biểu đồ, biểu tượng, mã vạch và QR. Không mở index.html trực tiếp.
4. Đăng nhập bằng tài khoản thử bên dưới. Muốn đổi vai trò, chọn Đăng xuất hệ thống rồi đăng nhập lại. Token hết hạn sau 8 giờ hoặc khi dừng máy chủ. Đăng xuất thu hồi token hiện tại. Khóa, cập nhật tài khoản hoặc đặt lại mật khẩu sẽ thu hồi các phiên của tài khoản đó.

## Postman Desktop

1. Chọn Import và mở ELEGANCE.postman_collection.json trong thư mục giải nén.
2. Trong Collections, mở ÉLÉGANCE | DN07 và phân quyền. Chọn yêu cầu đầu tiên DN07. Để GET, Authorization → No Auth, Body → none. Bấm Send.
3. Xem Status ở vùng phản hồi. Đúng là 401 và Body chỉ có trường error. Mở Test Results để xem 2 phép kiểm tra phải cùng PASS. Nếu thấy 200 kèm danh sách, dừng máy chủ cũ, kiểm tra địa chỉ và chạy đúng run.bat vừa giải nén. Không đổi script thành chấp nhận 200.
4. Để chạy cả bộ, chọn Run collection từ menu của bộ yêu cầu, giữ nguyên thứ tự, 1 vòng, sau đó chọn Run. Bộ có 40 yêu cầu kiểm tra đăng nhập, quyền đọc dữ liệu và đăng xuất. Không ghi giao dịch bán hàng hay thay đổi kho. Mã 400, 401, 403 là kết quả dự kiến ở các ca từ chối. Xem Failed để tìm kiểm tra sai.
5. Khi chạy thủ công, gửi yêu cầu đăng nhập của vai trò cần thử trước. Script lưu token vào biến của collection. Các yêu cầu có quyền dùng header Authorization với giá trị Bearer {{token}}. Sau khi đăng xuất, cần đăng nhập lại. Với GET /api/users, Admin nhận 200, nhân viên bán hàng và kho nhận 403.
6. Bộ này dùng tài khoản mẫu trên localhost. Không chia sẻ token hoặc dùng các mật khẩu demo cho hệ thống thật.

## Dữ liệu

Nếu máy có dữ liệu mới hơn, sao lưu riêng cả thư mục cũ trước. Khi cả hai máy chủ đã dừng, có thể chép **bản sao** fashion_store.db mới nhất vào thư mục mới trước khi chạy. Máy chủ chuyển mật khẩu cũ sang dạng băm khi khởi động. Bản cũ không đọc được mật khẩu đã chuyển. Nếu thông tin đăng nhập khác mẫu, sửa Body trong các yêu cầu đăng nhập tương ứng.

## Tài khoản kiểm thử

| Vai Trò | Tên Đăng Nhập | Mật Khẩu | Quyền Hạn Chi Tiết |
| :--- | :--- | :--- | :--- |
| **Quản trị viên (Admin)** | `admin` | `admin123` | **Toàn quyền hệ thống**: Quản lý người dùng, Dashboard, Báo cáo thống kê, Mẫu áo, Biến thể, Danh mục, Nhà cung cấp, Nhập hàng, Bán hàng (POS), Khách hàng, Đổi trả. |
| **Nhân viên Bán hàng (Sales)** | `sales1` | `sales123` | Quản lý khách hàng, Đăng ký & in thẻ thành viên VIP, Lập hóa đơn tại quầy (POS), Xem hóa đơn & in bill, Lập phiếu đổi trả hàng (7 ngày). |
| **Nhân viên Kho (Warehouse)** | `kho1` | `kho123` | Quản lý mẫu áo & các biến thể (size, màu sắc, tồn kho), Quản lý danh mục, Quản lý nhà cung cấp, Lập phiếu nhập hàng & in phiếu nhập kho. |

---

## 📋 ĐÁP ỨNG ĐẦY ĐỦ 9 YÊU CẦU NGHIỆP VỤ

### 1. Quản lý Khách Hàng & Thẻ Thành Viên:
- **Thông tin thẻ thành viên**: Mã KH, Họ tên, Ngày sinh, Giới tính, Số điện thoại, Địa chỉ, Ngày đăng ký, Điểm tích lũy.
- **In thẻ thành viên**: Giao diện Thẻ VIP (Black Gold VIP Card) sang trọng chuẩn ngân hàng, tích hợp chip mô phỏng, mã vạch **Barcode Code128** và mã **QR Code**. Có nút **"In Thẻ"** mở hộp thoại in thẻ.
- **Sửa thông tin**: Cho phép nhân viên sửa khi có sai sót.
- **Xóa thẻ an toàn**: Khách hàng đã phát sinh hóa đơn sẽ **chỉ chuyển sang trạng thái "Ngừng hoạt động"** để không làm mất dữ liệu lịch sử bán hàng. Nếu khách hàng chưa có hóa đơn mới cho phép xóa hẳn.
- **Khách vãng lai**: Hỗ trợ xuất hóa đơn cho khách mua lẻ không có thẻ với mã `KH000` (Khách vãng lai).

### 2. Quản lý Mẫu Áo & Biến Thể:
- **Mẫu áo**: Mã mẫu áo, Tên mẫu áo, Thương hiệu, Chất liệu, Kiểu dáng, Giá nhập, Giá bán, Mô tả, Hình ảnh, Tổng số lượng tồn.
- **Biến thể**: Quản lý chi tiết theo Mã SKU (VD: `SP-MA001-W-M`), Kích cỡ (S, M, L, XL, XXL), Màu sắc (Trắng, Đen, Xanh, Be, Đỏ...), Số lượng tồn, Tình trạng (Còn hàng, Hết hàng, Ngừng kinh doanh), Ngày nhập.
- **Nhập mẫu áo mới**: Cho phép tạo mẫu áo kèm ngay danh sách các biến thể kích cỡ & màu sắc linh hoạt.
- **Bảo toàn dữ liệu**: Mẫu áo đã phát sinh giao dịch nhập hoặc bán **không xóa hẳn mà tự động chuyển sang "Ngừng kinh doanh"**.

### 3. Quản lý Danh Mục Sản Phẩm:
- Danh mục gồm: Mã danh mục, Tên danh mục, Mô tả (Áo thun, Áo sơ mi, Áo khoác, Áo len, Áo polo, Áo vest...).
- Thêm, sửa, xóa danh mục.
- **Ràng buộc toàn vẹn**: **Chỉ xóa được danh mục khi không còn mẫu áo nào thuộc danh mục đó** (hệ thống tự động kiểm tra và cảnh báo).

### 4. Quản lý Nhà Cung Cấp & Nhập Hàng:
- Thông tin nhà cung cấp: Mã NCC, Tên NCC, Số điện thoại, Email, Địa chỉ.
- **Phiếu nhập kho**: Mã phiếu nhập (PNxxxxxx), Nhà cung cấp, Nhân viên nhập, Ngày nhập, Tổng tiền.
- **Chi tiết phiếu nhập**: Nhiều dòng sản phẩm (Mã biến thể, Số lượng nhập, Giá nhập).
- **Tự động hóa**: Sau khi ghi nhận phiếu nhập, hệ thống tự động **cộng số lượng tồn kho** của biến thể tương ứng, cập nhật trạng thái nếu từ hết hàng thành còn hàng, tự động tính `Tổng tiền = sum(SL nhập × Giá nhập)`. Có chức năng **In phiếu nhập kho**.

### 5. Quản lý Bán Hàng (POS Quầy Thu Ngân):
- Chọn áo trực quan theo mẫu, kích cỡ, màu sắc trên màn hình POS.
- Cho phép mua nhiều sản phẩm trên 1 hóa đơn.
- **Kiểm soát kho chặt chẽ**: Kiểm tra số lượng tồn kho theo thời gian thực; **chặn không cho bán nếu tồn kho không đủ**.
- **Hóa đơn**: Mã hóa đơn (HDxxxxxx), Mã khách hàng (hoặc Khách vãng lai), Nhân viên thu ngân, Ngày lập, Hình thức thanh toán (Tiền mặt, Chuyển khoản, Thẻ), Tổng tiền, Trạng thái.
- **Chi tiết hóa đơn**: Mã sản phẩm, Số lượng, Đơn giá, Giảm giá, Thành tiền.
- **Tự động trừ kho & tích điểm**: Tự động trừ tồn kho và tự động cộng điểm tích lũy cho khách có thẻ thành viên (tỷ lệ 10.000 VNĐ = 1 điểm).
- **In hóa đơn bán lẻ**: Hiển thị hóa đơn chuẩn siêu thị/cửa hàng thời trang có mã vạch và nút **In Hóa Đơn**.

### 6. Quản lý Đổi - Trả Hàng (Quy định 7 ngày):
- **Quy tắc 7 ngày**: Khách hàng được đổi hoặc trả trong vòng 7 ngày kể từ ngày mua, nguyên tem mác và có hóa đơn. Hệ thống tự động tính số ngày; nếu quá 7 ngày sẽ cảnh báo và chặn đổi trả.
- **Phiếu đổi trả**: Mã phiếu đổi trả (DTxxxxxx), Mã hóa đơn, Mã sản phẩm, Số lượng, Lý do, Hình thức (Đổi sản phẩm hoặc Trả hoàn tiền), Ngày đổi trả, Nhân viên xử lý.
- **Cập nhật dữ liệu tự động**: Tự động cộng lại số lượng tồn kho. Khi trả hàng hoàn tiền: điều chỉnh giảm tổng tiền hóa đơn, trừ lại điểm tích lũy của khách hàng và chuyển trạng thái hóa đơn sang **"Có đổi trả"**. Có chức năng **In phiếu đổi trả**.

### 7. Thống Kê & Báo Cáo Định Kỳ:
- Lọc theo chu kỳ: **Hôm nay, Tuần này (7 ngày), Tháng này, Quý này, Toàn bộ**.
- Đầy đủ 6 báo cáo theo đặc tả:
  1. Danh sách các mẫu áo **bán chạy nhất** (Top Bestsellers).
  2. Biểu đồ **doanh thu theo thời gian** (Biểu đồ tương tác Chart.js).
  3. Danh sách sản phẩm **sắp hết hàng** (tồn kho < 5 đơn vị).
  4. Danh sách sản phẩm **tồn kho lâu không bán được** (nhập lâu > 30 ngày).
  5. Thống kê **khách hàng mua nhiều nhất** (Top VIP Customers theo tổng chi tiêu & điểm tích lũy).
  6. Thống kê **nhập hàng theo nhà cung cấp** (số phiếu nhập, tổng tiền nhập).
- Hỗ trợ nút **In Báo Cáo**.

### 8. Quản Trị Người Dùng & Phân Quyền (Dành cho Quản trị viên):
- Quản lý danh sách nhân viên: Mã NV, Họ tên, Ngày sinh, Giới tính, Số điện thoại, Chức vụ.
- Tạo tài khoản, cấp quyền theo vai trò (Admin, Sales, Warehouse).
- Sửa thông tin, Khóa / Mở khóa tài khoản nhân viên.
- Bảo toàn dữ liệu: Nhân viên đã phát sinh giao dịch bán hàng hoặc nhập hàng sẽ **được khóa tài khoản** thay vì xóa để tránh mất dấu vết lịch sử.
- Đặt lại mật khẩu (Reset password) cho nhân viên.

### 9. Đăng Nhập & Phân Quyền Hệ Thống:
- Đăng nhập bảo mật bằng Tên đăng nhập và Mật khẩu.
- Ẩn/hiện menu và chặn truy cập chức năng vượt quyền.
