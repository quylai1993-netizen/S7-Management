# S7 Management

Bảng điều khiển quản lí đội bóng sân 7: vòng đấu, điểm danh, đội hình, phong độ, bảng xếp hạng, cầu thủ, quỹ và thống kê, theo từng mùa giải.

- **Ai có link cũng xem được**, không cần đăng nhập. Người xem không thấy số điện thoại, quỹ, ghi chú vòng đấu và ghi chú chấn thương. Máy chủ lược bỏ các mục này trước khi gửi đi.
- **Chỉ người có mật khẩu quản lí mới sửa được các mục khác.** Mật khẩu đặt trong Cloudflare, không nằm trong mã.
- **Cầu thủ đăng nhập bằng tên mình và mật khẩu chung của đội** (quản lí đặt ở Cài đặt, Mật khẩu cầu thủ), hoặc mã riêng. Chỉ ghi được điểm danh, thể trạng, phong độ và điểm tự chấm của chính mình.
- Mã nguồn không chứa dữ liệu của đội.

Cách đưa lên mạng: xem [HUONG-DAN-CLOUDFLARE.md](HUONG-DAN-CLOUDFLARE.md).

## Cấu trúc

- `public/`: trang web (`index.html`, `styles.css`, `app.js`), kho dữ liệu phía trình duyệt (`store.js`), tiêu đề bảo mật (`_headers`)
- `src/worker.js`: máy chủ trên Cloudflare Workers: đăng nhập, mã cầu thủ, đọc, ghi, lược bỏ mục riêng tư. Bảng dữ liệu tự tạo ở lần mở đầu tiên.
- `wrangler.jsonc`: tên Worker và database D1 (tên biến `DB`)

Cần thêm một secret trong Cloudflare: `ADMIN_PASSWORD`, từ 12 kí tự.

## Chạy thử trên máy

    npx wrangler dev --var ADMIN_PASSWORD:mat-khau-chay-thu
