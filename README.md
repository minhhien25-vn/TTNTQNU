# Sân Giấy — Đấu Trường Trực Tuyến Tối Giản

Ứng dụng web đấu trường mini-game đối kháng trực tuyến phong cách **Paper Minimal** (hỗ trợ Light / Soft Dark mode), bao gồm 6 trò chơi: **Cờ Caro**, **Connect 4**, **Typing Race (English)**, **Dò Mìn Tốc Độ**, **Snake Battle**, và **Đấu Trí Tốc Độ (Quiz)**.

Hỗ trợ đăng ký/đăng nhập tài khoản, ghép trận nhanh, tạo phòng riêng mời qua mã 4 số hoặc link, và chơi Solo với AI 3 cấp độ.

## Yêu cầu môi trường

* **Node.js 22.18+ / 24+** (hỗ trợ chạy trực tiếp `node server.ts` ở chế độ production)

## Cài đặt & Chạy cục bộ

```bash
# 1. Cài đặt dependencies
npm install

# 2. Chạy chế độ phát triển (Express + WebSocket + Vite middleware)
npm run dev
```

Mở trình duyệt tại `http://localhost:3000` (có thể đổi cổng bằng biến môi trường `PORT`).

## Các lệnh khác

* `npm run build` — Build frontend production ra thư mục `dist/`
* `NODE_ENV=production npm start` — Chạy bản production phục vụ `dist/` (PowerShell: `$env:NODE_ENV="production"; npm start`)
* `npm test` — Chạy unit & integration test cho 6 game engine và server
* `npm run lint` — Kiểm tra kiểu TypeScript (`tsc --noEmit`)
* `npm run clean` — Xóa thư mục `dist/`
