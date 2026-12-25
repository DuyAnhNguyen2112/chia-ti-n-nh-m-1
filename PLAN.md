# Kế hoạch: web chia tiền nhóm

## Mục tiêu
Sau một chuyến đi chơi, nhập các khoản chi và biết ngay ai chuyển cho ai bao
nhiêu.

## Bản đầu KHÔNG làm
Đăng nhập, nhiều người cùng sửa một lúc, đa tiền tệ, chụp hóa đơn, mã QR, thông tin
ngân hàng.

Lưu ý: dữ liệu nằm trên trình duyệt của từng người. Bạn bè mở link sẽ thấy app
trống, không thấy chuyến đi của bạn. Muốn chia sẻ kết quả thì dùng nút sao chép
tin nhắn (giai đoạn 4).

## Trạng thái
- [ ] 0. Chuẩn bị
- [x] 1. Phần tính toán
- [x] 2. Giao diện chính
- [x] 3. Lưu và sửa dữ liệu
- [x] 4. Tin nhắn kết quả
- [ ] 5. Hoàn thiện và đưa lên mạng

---

## 0. Chuẩn bị
1. Tạo thư mục `chia-tien`, chép `CLAUDE.md` và `PLAN.md` vào đó.
2. Cài Git for Windows nếu máy chạy Windows và chưa có.
3. Trong app Claude, mở tab Code, chọn chạy trên máy (Local) và chọn thư mục
   `chia-tien`.
4. Chọn chế độ hỏi trước khi sửa.

Câu lệnh:
> Đọc CLAUDE.md và PLAN.md. Tóm tắt lại dự án và nêu chỗ nào chưa rõ. Chưa viết code.

Xong khi: Claude tóm tắt đúng ý bạn.

## 1. Phần tính toán
Làm `js/calc.js` và `tests.html`. Chưa làm giao diện.

Câu lệnh:
> Làm giai đoạn 1 trong PLAN.md. Trình bày kế hoạch trước, chờ tôi đồng ý.

Ca kiểm thử 1 (4 người):
| Khoản | Người trả | Chia cho |
|---|---|---|
| Phòng 1.200.000 | An | An, Bình, Chi, Dũng |
| Ăn tối 600.000 | Bình | An, Bình, Chi, Dũng |
| Nước 200.000 | Chi | An, Chi |

Kết quả đúng:
- Phải chịu: An 550.000, Bình 450.000, Chi 550.000, Dũng 450.000
- Số dư: An +650.000, Bình +150.000, Chi -350.000, Dũng -450.000
- Chuyển: Dũng → An 450.000; Chi → An 200.000; Chi → Bình 150.000

Ca kiểm thử 2: 100.000 chia 3 người = 33.334, 33.333, 33.333.

Ca kiểm thử khác cần có: người trả không tham gia khoản đó; chia số tiền tùy
chỉnh sai tổng thì báo lỗi; số tiền bằng 0 hoặc âm bị từ chối; không ai nợ ai
thì không gợi ý chuyển.

Xong khi: mở `tests.html` thấy tất cả đều đạt.

## 2. Giao diện chính
Thêm thành viên, thêm khoản chi (tên, số tiền, người trả, người cùng chia,
chia đều hoặc tùy chỉnh), xem số dư và danh sách chuyển khoản.

Câu lệnh:
> Làm giai đoạn 2. Ô nhập tiền hiển thị dấu chấm ngăn cách hàng nghìn.

Tự kiểm tra: nhập lại ca kiểm thử 1 bằng tay, kết quả phải khớp.

## 3. Lưu và sửa dữ liệu
Lưu tự động, sửa và xóa khoản chi (xóa phải hỏi lại), nhiều chuyến đi, xuất và
nhập file JSON. Không cho xóa thành viên còn nằm trong khoản chi nào.

Tự kiểm tra: tải lại trang, dữ liệu còn nguyên. Xuất file, xóa chuyến, nhập
lại, dữ liệu trở về đúng.

## 4. Tin nhắn kết quả
Thêm nút "Sao chép kết quả" để dán vào Zalo: tên chuyến, tổng chi, và từng
dòng ai chuyển cho ai bao nhiêu. Chỉ là chữ thường.

Tự kiểm tra: dán vào một cuộc trò chuyện với chính mình, số tiền phải khớp với
trên màn hình.

## 5. Hoàn thiện và đưa lên mạng
Chỉnh giao diện điện thoại, trạng thái trống và lỗi, rồi đưa lên GitHub Pages.
Kho mã công khai thì ai cũng đọc được, kiểm tra không có dữ liệu thật trước khi
đẩy lên.

Câu lệnh:
> Làm giai đoạn 5. Trước khi commit hay đẩy code, liệt kê các file sẽ công khai.

Xong khi: mở link trên điện thoại dùng được, không cuộn ngang.

## Sau này (quyết định khi bạn bè đã dùng thử)
- Nhiều người cùng nhập một chuyến: cần cơ sở dữ liệu (ví dụ Supabase) và phân
  quyền.
