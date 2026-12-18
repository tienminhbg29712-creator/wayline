# Bàn giao Wayline cho agent tiếp theo

## 1. Dự án và cách chạy

Wayline là trình duyệt desktop Windows dùng Electron, HTML, CSS và JavaScript thuần. Làm việc trong thư mục `Wayline`, nơi có `package.json`. Hướng phát triển hiện tại dùng Chromium đi kèm Electron. Checkout Chromium từng dùng để thử build đã được dọn khỏi dự án.

- Phiên bản ứng dụng trong `package.json` là **0.1.0**. Electron được ghim **45.8.1** và electron-builder **26.18.0**.
- Máy bàn giao đã kiểm tra với Node **26.13.1** và npm **11.20.0**. Dùng lockfile để cài đúng bộ phụ thuộc.
- `node_modules/` và `dist/` là đầu ra có thể tạo lại. Bản phát hành Windows hiện dùng NSIS x64, với app ID `com.wayline.browser`.

```powershell
npm ci        # Cài phụ thuộc khi chuyển máy hoặc chưa có node_modules
npm start     # Chạy phát triển
npm run dist  # Tạo dist/Wayline-Setup-0.1.0-x64.exe và dist/win-unpacked
```

## 2. Bản đồ mã nguồn

| Tệp | Trách nhiệm |
|---|---|
| `main.js` | Vòng đời cửa sổ, tab, WebContentsView, điều hướng, phím tắt, bounds và thứ tự lớp, IPC, session website, cache, lịch sử, dấu trang và dữ liệu giao diện |
| `index.html`, `renderer.js`, `preload.js` | Thanh tab, thanh địa chỉ, nút điều hướng, avatar, điều khiển cửa sổ, đồng bộ ảnh chụp trạng thái từ main |
| `newtab.html`, `newtab.js`, `home-preload.js` | Trang Tab mới, lời chào, đồng hồ, tìm kiếm, lối tắt, ảnh nền và thanh trượt giao diện |
| `appearance.js`, `browser.css`, `icons.js`, `styles/glass.css`, `scripts/glass.js` | Biến CSS sáng/tối, Liquid Glass, reduced motion, khung web và biểu tượng |
| `overlay.html`, `scripts/overlay.js`, `styles/overlay.css` | View trong suốt cho menu chuột phải, Ctrl+K, gợi ý địa chỉ và Ctrl+F |
| `scripts/downloads.js`, `scripts/page-media.js` | Tiến độ tải, favicon, chụp ảnh phần trang đang hiển thị |
| `account.html`, `account.js`, `account-preload.js`, `account.css`, `account-toast.js` | Hồ sơ Google mẫu cục bộ, chọn/chuyển hồ sơ, xác nhận đăng xuất hoặc xóa, toast và cầu nối giao diện riêng theo hồ sơ |
| `library.html`, `library.js`, `library.css`, `library-preload.js` | Cửa sổ Thư viện gồm lịch sử, dấu trang, dữ liệu/cache và tùy chọn giao diện |
| `assets/blue-hour.jpg` | Ảnh nền mặc định của Sawyer Bergeron, lấy từ [Unsplash](https://unsplash.com/photos/misty-mountains-over-a-calm-lake-at-dusk-_jxol17cVcQ) |

## 3. Kiến trúc và các điểm cần giữ khi mở rộng

- Cửa sổ chính không viền, với shell HTML cố định phía trên. Website hiển thị trong WebContentsView riêng cho từng tab. Tab mới và menu tài khoản cũng dùng view riêng. Menu tài khoản cần nằm trên view website vì lớp HTML của shell không tự phủ lên view native.
- `launch()` giữ trạng thái và IPC theo cửa sổ. `layout()` đặt view web ở y=110 (144 nếu bật thanh dấu trang), cách toolbar 8 px, bo 18–20 px, lề ngang/dưới 8–10 px. Sidebar chiếm thêm 54 px. Viền CSS bao ngoài view 1 px. Khi sửa bounds kiểm tra cả `styles/glass.css` và `appearance.js`.
- Các renderer nội bộ dùng `contextIsolation: true`, `nodeIntegration: false` và sandbox. Giữ bridge theo chức năng, kiểm tra sender/main frame và URL tệp ở IPC. Kênh Thư viện có query chọn mục nên xác thực đường dẫn tệp trước query. Website trong tab dùng session riêng và không nhận bridge đặc quyền của shell.
- `webAddress()` và `destination()` xử lý URL HTTP/HTTPS và tìm kiếm Google, DuckDuckGo hoặc Bing. Thanh địa chỉ nhận `wayline://history`, `wayline://bookmarks`, `wayline://downloads`, `wayline://settings` để mở cửa sổ Thư viện.
- Google Account là **mô phỏng cục bộ**. Nút đăng nhập không khởi chạy OAuth thật. Hồ sơ có tên, Gmail mẫu, màu đại diện và lịch sử đăng nhập. Giữ thông tin này tách khỏi dữ liệu website. Các phần tử Lucian **401, 408, 435, 436** đã được chuyển vào UI Wayline. Giữ dòng ghi công MIT nếu chỉnh các tệp đã chuyển.

## 4. Lưu trữ và phạm vi xóa dữ liệu

Hồ sơ Electron mặc định ở `%APPDATA%\Wayline`. Dùng `--user-data-dir` trỏ tới thư mục thử riêng khi kiểm thử nhập ảnh, chuyển/xóa hồ sơ, xóa lịch sử, cookie hoặc cache.

| Nơi lưu | Nội dung và phạm vi |
|---|---|
| Electron partition `persist:wayline-web` | Cookie, storage website và HTTP cache. Các hồ sơ Google mẫu dùng chung partition duyệt web này. |
| `browser-library.json` | Lịch sử lần ghé gần nhất theo URL mỗi ngày (5.000 mục), dấu trang khách, cài đặt, tab ghim, danh sách tải đã kết thúc. |
| `wayline.bookmarks:<id>` | Dấu trang hồ sơ mẫu trong localStorage của view tài khoản, xóa cùng hồ sơ. |
| Cửa sổ ẩn danh | Hai partition RAM riêng cho web và UI mỗi cửa sổ. Không ghi lịch sử hoặc JSON hồ sơ. Tệp người dùng chủ động tải/chụp vẫn lưu tại nơi đã chọn. |
| `appearance.json` và `wallpaper.jpg` | Cài đặt giao diện và ảnh nền của chế độ khách. |
| LocalStorage nội bộ của Tab mới, khóa `wayline.shortcuts` | Danh sách lối tắt người dùng thêm/xóa. |
| LocalStorage nội bộ của view tài khoản | `wayline.mock-accounts.v1` lưu hồ sơ, tài khoản đang hoạt động và lịch sử đăng nhập. `wayline.mock-theme:<id>` và `wayline.mock-wallpaper:<id>` lưu tùy chỉnh theo hồ sơ. |

- Thư viện lấy dung lượng qua `session.getCacheSize()`. Dọn cache gọi `clearCache()` cho HTTP cache. Xóa dữ liệu website gọi `clearStorageData()` trên partition duyệt web và có thể làm người dùng phải đăng nhập lại.
- Xóa lịch sử trong Thư viện tác động tới lịch sử do ứng dụng lưu. Xóa hồ sơ mẫu tác động tới hồ sơ, ảnh nền và lịch sử đăng nhập mẫu tương ứng. Đăng xuất mẫu trở về giao diện khách và vẫn cho phép chọn lại hồ sơ đã lưu.
- Không đổi tên khóa hoặc định dạng lưu trữ mà thiếu đường đọc dữ liệu cũ. Nếu thêm hồ sơ duyệt web độc lập, cần thiết kế partition và việc chuyển tiếp dữ liệu riêng. Hồ sơ Google mẫu hiện tại không đại diện cho partition.

## 5. Kiểm thử và trạng thái bàn giao

- Lần rà bàn giao đã chạy thành công `node --check` cho toàn bộ tệp JavaScript ở gốc dự án.
- Các lượt trước đã kiểm thử bằng Electron thật với hồ sơ tạm và website HTTP trên loopback. Các luồng đạt gồm đăng nhập mẫu, chuyển/xóa hồ sơ, giữ ảnh nền sau khởi động lại, điều hướng và mở tab, bounds khi resize/phóng to/khôi phục, ghi lịch sử, dấu trang, tùy biến giao diện, đọc/dọn cache và xóa dữ liệu website.
- Hai lần chạy kiểm tra khung và Thư viện có dòng log GPU lúc đóng Electron. Chưa có phép đo FPS riêng. Các kịch bản kiểm thử tạm trước đây không được đóng gói thành bộ test tự động của dự án.
- Đã kiểm tra `dist/win-unpacked/resources/app.asar` lúc bàn giao. Gói có các tệp Thư viện và `main.js` khớp mã nguồn. Chưa đối chiếu từng tệp hoặc chạy cài đặt lại bộ NSIS trong lượt bàn giao này. Khi phát hành thay đổi, chạy lại `npm run dist` rồi kiểm tra `dist/win-unpacked/Wayline.exe` bằng hồ sơ tạm. Các bản đóng gói trước dùng cấu hình chưa ký số.

### Kiểm tra hồi quy khi thêm tính năng

1. Chạy `node --check` cho JS đã sửa, sau đó chạy Electron thật với hồ sơ tạm. Kiểm tra HTML/CSS, console và hành vi qua hai lần mở ứng dụng nếu tính năng có lưu dữ liệu.
2. Mở website loopback, điều hướng liên trang, chuyển/đóng tab, dùng link mở tab mới, phóng to/khôi phục và kiểm tra khoảng hở khung. Xác nhận tài khoản mẫu và Thư viện không bị view web che khuất.
3. Kiểm tra **Ctrl+T**, **Ctrl+W**, **Ctrl+L**, **Ctrl+R/F5**, **Ctrl+H** mở lịch sử và **Ctrl+D** mở dấu trang. Trong Thư viện, Ctrl+D mở mục Dấu trang và người dùng bấm **Lưu trang hiện tại**.
4. Thử tài khoản mẫu A và B với ảnh nền khác nhau, quay về khách, khởi động lại và xác nhận dữ liệu website vẫn thuộc partition duyệt của Wayline. Chỉ thực hiện thao tác xóa trên hồ sơ thử.
5. Kiểm tra thao tác bàn phím, độ tương phản trên ảnh sáng/tối, chiều rộng nhỏ và chế độ giảm chuyển động khi chỉnh UI.

### Phạm vi để mở rộng

Phím tắt mới: Ctrl+Shift+T khôi phục tab vừa đóng trong phiên, Ctrl+Tab và Ctrl+1…9 chuyển tab, Ctrl+Shift+B bật thanh dấu trang, Ctrl+J xem tải xuống, Ctrl+F tìm trong trang, Ctrl+K mở bảng lệnh, Ctrl+Shift+N mở cửa sổ ẩn danh, Ctrl+Shift+I hoặc F12 mở DevTools của website. Chỉ tab ghim tự trở lại khi mở ứng dụng. Hồ sơ mẫu không đồng bộ Google và vẫn dùng chung cookie website trong cửa sổ thường.
