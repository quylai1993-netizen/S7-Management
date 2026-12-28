# Đưa S7 Management lên Cloudflare

Làm một lần. Nên làm trên máy tính. Tên nút có thể khác đôi chút vì Cloudflare hay đổi giao diện.

## 1. Tạo tài khoản

Vào https://dash.cloudflare.com, đăng ký hoặc đăng nhập.

## 2. Tạo nơi lưu dữ liệu

1. Mở trang **D1 SQL database** (gõ "D1" vào ô tìm kiếm của Cloudflare).
2. Bấm **Create Database**, đặt tên `s7-management`, bấm **Create**.

## 3. Nối với GitHub

1. Mở **Workers & Pages**, bấm **Create application**.
2. Ở cuối trang, chọn **Get started** hoặc **Continue to Pages**, rồi **Import an existing Git repository**. Đừng chọn tạo Worker.
3. Chọn **GitHub**, cho phép Cloudflare truy cập repo `s7-management`, chọn repo đó, bấm **Begin setup**.
4. Điền:
   - Production branch: `main`
   - Framework preset: để None
   - Build command: để trống
   - Build output directory: `public`
5. Bấm **Save and Deploy** và đợi xong. Mở trang lúc này sẽ báo chưa nối cơ sở dữ liệu, như vậy là đúng.

## 4. Gắn dữ liệu và đặt mật khẩu

Trong dự án vừa tạo, mở **Settings**:

1. **Bindings**, **Add**, **D1 database**. Variable name: `DB` (viết hoa). Database: `s7-management`. Lưu lại.
2. **Variables and Secrets**, **Add**. Tên: `ADMIN_PASSWORD`. Giá trị: mật khẩu bạn tự nghĩ, từ 12 kí tự, không dùng lại ở nơi khác. Chọn **Encrypt**, rồi **Save**.
3. Mở **Deployments**, ở bản mới nhất chọn triển khai lại (**Retry deployment**). Hai thiết lập trên chỉ có hiệu lực sau bước này.

Đừng gửi mật khẩu cho ai qua chat và đừng ghi vào GitHub.

## 5. Chuyển dữ liệu đang có

1. Mở bản đang dùng, vào **Cài đặt**, bấm **Sao lưu**.
2. Mở trang mới (địa chỉ kết thúc bằng `.pages.dev`), bấm **Đăng nhập**, nhập mật khẩu quản lí.
3. Bấm **Chuyển dữ liệu từ bản cũ**, chọn tệp vừa lưu, xem lại số liệu rồi bấm **Thay bằng tệp này**.
4. Mở link bằng cửa sổ ẩn danh để xem đúng những gì cả đội sẽ thấy, rồi mới gửi link vào nhóm.

Từ đây chỉ nhập trên trang mới. Các bản cũ không tự đồng bộ.

## Khi gặp lỗi

- **"Chưa nối cơ sở dữ liệu":** kiểm tra tên biến là `DB`, rồi triển khai lại.
- **"Chưa đặt mật khẩu quản lí":** kiểm tra tên `ADMIN_PASSWORD`, rồi triển khai lại.
- **"Thử sai quá nhiều lần":** đợi 15 phút.
- **Quên mật khẩu:** đặt giá trị `ADMIN_PASSWORD` mới rồi triển khai lại. Mọi máy đang đăng nhập sẽ phải đăng nhập lại, dữ liệu không mất.
