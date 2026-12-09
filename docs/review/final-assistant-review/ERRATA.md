# Đính chính nhãn sau rà soát PDF gốc

Đây là rà soát kỹ thuật bằng trợ lý AI, không phải phê duyệt của giảng viên hoặc người chấm độc lập. Không gọi Gemini, không tạo điểm đánh giá và không sửa bản đã dùng thực nghiệm.

## TEST027 — thông tin nằm trong ảnh của trang có text

Trong bản V1, câu hỏi yêu cầu VLAN ID, subnet IP và default gateway của Kế toán, Nhân sự và mạng khách. Hình nhúng ở Chương 1, trang PDF 4 có VLAN 30 cho Kế toán, VLAN 20 cho Nhân sự và VLAN 100 cho Wi-Fi khách. Các số này không xuất hiện trong text PyMuPDF trích xuất, dù trang vẫn có một khối text khác. Vì vậy, mô tả rằng tài liệu không có VLAN ID cụ thể là không chính xác.

Câu V1 có phần trả lời được từ ảnh và phần thiếu kế hoạch subnet/gateway. Không coi đây là câu hoàn toàn không có thông tin nguồn để dùng đánh giá từ chối thuần túy. Các ví dụ địa chỉ WAN và kiểm tra IP ở Chương 2, trang 35–36 không phải bảng gán subnet/gateway cho các phòng ban.

V2 chỉ hỏi subnet IPv4 và default gateway IPv4 cụ thể cho ba nhóm; không hỏi VLAN ID đã có. Đáp án chuẩn vẫn là câu báo chưa đủ thông tin. V2 giữ loại OUT_OF_SCOPE, với phạm vi chính xác là hai PDF đã kiểm tra.

## TEST010 — làm rõ cách hỏi Local Loop

Cụm “hai đầu nào của hạ tầng nhà cung cấp” trong V1 dễ khiến người đọc hiểu CPE nằm ở phía nhà cung cấp. Trang 10 Chương 2 mô tả CPE ở cơ sở khách hàng và Local Loop nối CPE với Central Office. V2 hỏi “nối từ đâu đến đâu?”, giữ nguyên đáp án và trang nguồn.

## TEST030 — có nhắc DSCP không đồng nghĩa có cấu hình QoS yêu cầu

Ảnh debug ICMP ở trang 65 Chương 2 có chuỗi `dscp 0`. Không dùng tuyên bố “DSCP không hề xuất hiện” để chứng minh ngoài phạm vi. Câu hỏi yêu cầu chính sách DSCP EF cho VoIP và chuỗi class-map/policy-map/service-policy; nội dung debug này không cung cấp cấu hình đó. Giữ câu hỏi, bổ sung ranh giới bằng chứng.

## Ảnh hưởng tới kết quả

CSV V1, giao thức đóng băng, các lượt chạy và số liệu gốc được giữ nguyên. Các giá trị retrieval trong luận văn vẫn thuộc V1. TEST027 không nằm trong mẫu số Hit/MRR vì là OOS, nên đính chính này không thay phép tính 22/24 của lần đo cũ; việc thay cách hỏi TEST010 vẫn khiến V2 cần đo riêng.

V2 là bản hiệu chỉnh nhãn sau thực nghiệm, **không phải bộ test độc lập mới được đóng băng trước lần đo V1**. Chưa có kết quả retrieval/generation/OOS của V2. Khi sử dụng V2, cần snapshot/revision/lượt chạy và bảng kết quả riêng; không gắn lại các điểm V1 cho CSV mới. Mọi cột người duyệt hoặc điểm nội dung vẫn để trống đến khi có người đánh giá thật.
