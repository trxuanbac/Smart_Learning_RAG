# Báo cáo kiểm thử chấp nhận người dùng

Cập nhật: **2026-11-04**. Trạng thái: **BLOCKED — CHƯA CÓ DỮ LIỆU**. Chưa có người tham gia thực, quan sát task, thời gian hoặc satisfaction được cung cấp cho đợt nâng cấp này. Playwright với tài khoản fixture không phải UAT và không được điền vào bảng kết quả người dùng.

## Protocol đã chuẩn bị

[Yêu cầu Phase 7](MASTER_UPGRADE_REQUEST.md) và [UAT tooling](../backend/app/evaluation/uat.py) dùng 17 task ID `UAT01`–`UAT17`. Facilitator cần giao task đăng ký/đăng nhập, upload PDF/Word, hỏi đáp VI/EN, mở citation, search, đọc tiếp, phản hồi và tác vụ quản trị phù hợp vai trò; chuẩn bị tài liệu thật và tài khoản riêng. Ghi rõ phiên bản phần mềm, thiết bị, ngày, hỗ trợ đã cung cấp và điều kiện mạng/provider/SMTP. Không giao task admin cho người dùng thường.

Mỗi observation phải do facilitator ghi nhận: session UUID, participant user UUID, task ID, trạng thái COMPLETED/FAILED/SKIPPED, actual timestamps có timezone, error codes, assistance, feedback tùy chọn và satisfaction 1–5 tùy chọn. SKIPPED không có thời gian/điểm/lỗi giả. Không tự suy đúng ngữ nghĩa của answer từ việc hoàn thành thao tác.

## Thu thập và export

[CLI offline](../backend/scripts/uat.py) không chạy task, không đọc DB và không sinh participant/results:

```bash
python scripts/uat.py init --directory /private/uat/new-study
python scripts/uat.py record --directory /private/uat/new-study --input /private/uat/observed-task.json
python scripts/uat.py export --directory /private/uat/new-study --output-directory /private/uat/new-export
```

Đây là hướng dẫn thao tác, chưa ghi nhận study thực. File private dùng quyền hạn chế, duplicate session/task bị từ chối, export cần thư mục mới. Participant/session codes dùng HMAC với key riêng cho study; CSV export không chứa raw account UUID hoặc feedback tự do. Feedback gốc ở kho private chỉ đưa vào báo cáo sau khi facilitator rà soát/ẩn danh thủ công. Pseudonymization không đồng nghĩa anonymous tuyệt đối.

## Chỉ số và kết quả hiện tại

| Chỉ số                  | Công thức / mẫu số                                  | Kết quả         |
| ----------------------- | --------------------------------------------------- | --------------- |
| Task completion rate    | COMPLETED / (COMPLETED + FAILED)                    | CHƯA CÓ DỮ LIỆU |
| Task failure rate       | FAILED / (COMPLETED + FAILED)                       | CHƯA CÓ DỮ LIỆU |
| Average completion time | Thời gian thực của các task COMPLETED / số task đó  | CHƯA CÓ DỮ LIỆU |
| Error frequency         | Đếm error codes đã ghi nhận                         | CHƯA CÓ DỮ LIỆU |
| Satisfaction            | Tổng điểm đã nhập / số điểm đã nhập; thiếu giữ null | CHƯA CÓ DỮ LIỆU |

Không dùng số 0 hoặc 100% thay dữ liệu thiếu. Báo cáo sau thu thập phải kèm số participant/session/task attempted/skipped, sample size, assisted attempts, kết quả theo task và hạn chế tuyển mẫu. Dữ liệu facilitator ghi vẫn mang nhãn `FACILITATOR_RECORDED_NOT_INDEPENDENTLY_VERIFIED`; không tự tuyên bố đại diện cho mọi người dùng.
