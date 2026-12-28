# Đưa S7 Management lên Cloudflare

Dùng Worker tên `s7-management` và database D1 tên `s7-management` đã tạo. Database được nối sẵn trong tệp `wrangler.jsonc`, không cần gắn tay. Tên nút có thể khác đôi chút vì Cloudflare hay đổi giao diện.

## 1. Đưa mã lên GitHub

1. Giải nén tệp zip.
2. Mở repo `s7-management` trên GitHub, bấm **Add file**, **Upload files**.
3. Mở thư mục vừa giải nén, chọn hết những gì bên trong rồi kéo vào trang. Kéo các mục bên trong, không kéo cả thư mục ngoài.
4. Bấm **Commit changes**. Trang đầu của repo phải thấy ngay `wrangler.jsonc`, thư mục `public` và thư mục `src`.

## 2. Nối Worker với repo

1. Cloudflare, **Workers & Pages**, `s7-management`, **Settings**, **Builds**.
2. Nếu đã thấy tên repo thì sang bước 3. Nếu chưa, bấm **Connect**, chọn GitHub, chọn repo `s7-management`.
3. Branch: `main`. Build command: để trống. Deploy command: `npx wrangler deploy`. Lưu lại.
4. Mở **Deployments** xem có bản đang chạy không. Nếu không có, lên GitHub sửa một chữ trong `README.md` rồi **Commit changes**, Cloudflare sẽ tự chạy.

## 3. Đặt mật khẩu

1. **Settings**, **Variables and Secrets**, **Add**.
2. Type: **Secret**. Name: `ADMIN_PASSWORD`. Value: mật khẩu tự nghĩ, từ 12 kí tự, không dùng lại ở nơi khác.
3. Bấm **Deploy** hoặc **Save**.

Đừng gửi mật khẩu qua chat, đừng ghi vào GitHub. Lần sau cập nhật mã, mật khẩu vẫn giữ nguyên.

## 4. Mở trang và chuyển dữ liệu

1. Trong Worker, mở **Domains**, bấm địa chỉ kết thúc bằng `.workers.dev` ở dòng Production. Công tắc ở đó tự bật sau khi triển khai; nếu chưa thì bật tay.
2. Ở bản đang dùng, vào **Cài đặt**, bấm **Sao lưu**.
3. Ở trang mới, bấm **Đăng nhập**, rồi **Chuyển dữ liệu từ bản cũ**, chọn tệp vừa lưu, bấm **Thay bằng tệp này**.
4. Mở link bằng cửa sổ ẩn danh để xem đúng những gì cả đội sẽ thấy, rồi mới gửi link vào nhóm.

Từ đây chỉ nhập trên trang mới. Các bản cũ không tự đồng bộ.

## Khi gặp lỗi

- **Trang hiện "Hello World":** mã chưa được triển khai, xem lại bước 2.
- **Build báo lỗi:** kiểm tra `wrangler.jsonc` nằm ngay ở trang đầu của repo và Worker vẫn tên `s7-management`.
- **"Chưa đặt mật khẩu quản lí":** kiểm tra tên `ADMIN_PASSWORD`.
- **"Thử sai quá nhiều lần":** đợi 15 phút.
- **Quên mật khẩu:** đặt giá trị `ADMIN_PASSWORD` mới. Mọi máy phải đăng nhập lại, dữ liệu không mất.
