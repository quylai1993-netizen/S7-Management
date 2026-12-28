# S7 Management

Bảng điều khiển quản lí đội bóng sân 7: vòng đấu, điểm danh, đội hình, phong độ, bảng xếp hạng, cầu thủ, quỹ và thống kê, theo từng mùa giải.

- **Ai có link cũng xem được**, không cần đăng nhập. Người xem không thấy số điện thoại, quỹ, ghi chú vòng đấu và ghi chú chấn thương. Máy chủ lược bỏ các mục này trước khi gửi đi.
- **Chỉ người có mật khẩu quản lí mới sửa được.** Mật khẩu đặt trong Cloudflare, không nằm trong mã.
- Mã nguồn không chứa dữ liệu của đội.

Cách đưa lên mạng: xem [HUONG-DAN-CLOUDFLARE.md](HUONG-DAN-CLOUDFLARE.md).

## Cấu trúc

- `public/`: trang web (`index.html`, `styles.css`, `app.js`), kho dữ liệu phía trình duyệt (`store.js`), tiêu đề bảo mật (`_headers`)
- `functions/api/[[route]].js`: máy chủ trên Cloudflare Pages Functions: đăng nhập, đọc, ghi, lược bỏ mục riêng tư. Bảng dữ liệu tự tạo ở lần mở đầu tiên.

Cần hai thiết lập trong Cloudflare: D1 với tên biến `DB`, và secret `ADMIN_PASSWORD` từ 12 kí tự.

## Chạy thử trên máy

    npx wrangler pages dev public --d1 DB=s7 --binding ADMIN_PASSWORD=mat-khau-chay-thu
