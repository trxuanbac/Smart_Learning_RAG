/** Translate known service errors; never present arbitrary technical backend text. */
const messages: Record<string, string> = {
  "Không thể đọc tài liệu Word. Hãy kiểm tra tệp DOC hoặc DOCX.":
    "Không thể đọc tài liệu Word. Hãy kiểm tra tệp DOC hoặc DOCX.",
  "Máy chủ chưa bật tải tài liệu Word.": "Máy chủ chưa bật tải tài liệu Word.",
  "Chỉ tài liệu Word có nội dung theo đoạn.":
    "Chỉ tài liệu Word có nội dung theo đoạn.",
  "Tài liệu chưa sẵn sàng để xem nội dung.":
    "Tài liệu chưa sẵn sàng để xem nội dung.",
  "Không thể đọc nội dung Word. Hãy tải tệp gốc hoặc thử lại sau.":
    "Không thể đọc nội dung Word. Hãy tải tệp gốc hoặc thử lại sau.",
  "Document processing failed. You can retry processing this document.":
    "Không xử lý được tài liệu. Bạn có thể thử xử lý lại hoặc kiểm tra tệp gốc.",
  "The original document is unavailable. Upload the document again.":
    "Tệp tài liệu gốc không còn khả dụng. Hãy tải tài liệu lên lại.",
  "Bạn đã hết lượt hỏi trong ngày. Hãy thử lại sau khi hạn mức được đặt lại.":
    "Bạn đã hết lượt hỏi trong ngày. Hãy thử lại sau khi hạn mức được đặt lại.",
  "Bạn đã hết lượt tóm tắt trong ngày. Hãy thử lại sau khi hạn mức được đặt lại.":
    "Bạn đã hết lượt tóm tắt trong ngày. Hãy thử lại sau khi hạn mức được đặt lại.",
  "Tài khoản đang xử lý một câu hỏi. Hãy chờ hoàn tất hoặc dừng yêu cầu hiện tại.":
    "Tài khoản đang xử lý một câu hỏi. Hãy chờ hoàn tất hoặc dừng yêu cầu hiện tại.",
  "Tài khoản đang tải một tài liệu. Hãy chờ thao tác hiện tại hoàn tất.":
    "Tài khoản đang tải một tài liệu. Hãy chờ thao tác hiện tại hoàn tất.",
  "Bạn đã đạt giới hạn số tài liệu. Hãy xóa tài liệu không còn cần thiết.":
    "Bạn đã đạt giới hạn số tài liệu. Hãy xóa tài liệu không còn cần thiết.",
  "Dung lượng tài liệu của tài khoản đã đạt giới hạn. Hãy xóa bớt tài liệu.":
    "Dung lượng tài liệu của tài khoản đã đạt giới hạn. Hãy xóa bớt tài liệu.",
  "Current password is incorrect or unavailable":
    "Mật khẩu hiện tại chưa đúng. Vui lòng kiểm tra lại.",
  "New password must differ from current password":
    "Mật khẩu mới cần khác mật khẩu hiện tại.",
  "Password reset link is invalid or expired":
    "Liên kết đặt lại mật khẩu đã hết hạn hoặc đã được sử dụng. Hãy yêu cầu liên kết mới.",
  "Password recovery is currently unavailable":
    "Khôi phục qua email hiện chưa khả dụng. Vui lòng thử lại sau.",
  "Tài liệu vượt giới hạn tóm tắt hiện tại. Hãy chọn ít tài liệu hơn.":
    "Tài liệu vượt giới hạn tóm tắt hiện tại. Hãy chọn ít tài liệu hơn.",
  "Email is already registered": "Email này đã được đăng ký.",
  "Google account needs password confirmation":
    "Email này đã có tài khoản. Xác nhận mật khẩu để liên kết Google.",
  "Email is linked to another Google account":
    "Email này đã liên kết với một tài khoản Google khác. Hãy dùng tài khoản đã liên kết hoặc đăng nhập bằng email.",
  "Major code already exists": "Mã ngành học đã tồn tại.",
  "Subject code already exists in this major":
    "Mã môn học đã tồn tại trong ngành này.",
  "Cannot demote the last active administrator":
    "Cần giữ ít nhất một quản trị viên đang hoạt động.",
  "Cannot disable the last active administrator":
    "Không thể khóa quản trị viên hoạt động cuối cùng.",
  "Document is not READY for questions": "Tài liệu chưa sẵn sàng để hỏi đáp.",
  "Operation conflicts with existing or referenced data":
    "Dữ liệu đã tồn tại hoặc đang được sử dụng. Vui lòng kiểm tra trước khi xóa.",
  "Only PDF files with a valid filename are accepted":
    "Chỉ chấp nhận tệp PDF có tên hợp lệ.",
  "Only PDF files are accepted": "Chỉ chấp nhận tệp PDF.",
  "File content is not a PDF": "Nội dung tệp không đúng định dạng PDF.",
  "PDF file is empty": "Tệp PDF không có nội dung.",
  "SUBJECT documents require subject_id": "Vui lòng chọn môn học cho tài liệu.",
  "Personal PRIVATE documents must not have subject_id":
    "Tài liệu cá nhân không gắn với môn học.",
};
/** Only these application-owned messages may pass through on research routes. */
const researchMessages = new Set<string>([
  "Chọn file CSV UTF-8 hoặc XLSX để nhập bộ câu hỏi.",
  ...[
    "không cho phép DTD hoặc entity.",
    "không đọc được cấu trúc XML.",
    "tệp phải có nội dung và không vượt quá 5 MB.",
    "quá nhiều thành phần hoặc trùng đường dẫn trong tệp.",
    "nội dung giải nén vượt giới hạn 12 MB.",
    "đường dẫn thành phần không an toàn.",
    "không hỗ trợ tệp mã hóa hoặc kiểu nén này.",
    "không hỗ trợ macro, external link hoặc đối tượng nhúng.",
    "chọn workbook XLSX không mã hóa.",
    "thiếu cấu trúc workbook tiêu chuẩn.",
    "không hỗ trợ workbook chứa macro.",
    "relationships không hợp lệ.",
    "không cho phép quan hệ ngoài tệp, trùng hoặc không an toàn.",
    "escape Unicode không hợp lệ.",
    "văn bản chứa ký tự điều khiển không được hỗ trợ.",
    "không nhập công thức; hãy dán giá trị hoặc văn bản thuần.",
    "tham chiếu shared string không tồn tại.",
    "giá trị số không được hỗ trợ.",
    "ô phải chứa văn bản hoặc số; không hỗ trợ lỗi/ngày/boolean.",
    "một ô vượt quá 32.767 ký tự.",
    "không tìm thấy workbook gốc.",
    "namespace workbook không được hỗ trợ.",
    "chỉ hỗ trợ một worksheet, không bỏ qua sheet khác.",
    "worksheet không tồn tại.",
    "đường dẫn worksheet không được hỗ trợ.",
    "shared strings không hợp lệ.",
    "quá nhiều shared strings.",
    "worksheet không hợp lệ.",
    "số dòng trùng, sai thứ tự hoặc vượt giới hạn 1.000 câu hỏi.",
    "tham chiếu ô sai dòng hoặc vượt tám cột A–H.",
    "trùng ô trong worksheet.",
    "dòng đầu phải chứa đủ tám tên cột.",
    "phải dùng đúng tám cột chính thức, không trùng hoặc đổi tên.",
    "thiếu dòng tiêu đề.",
    "bộ dữ liệu phải có đúng tám cột và tối đa 1.000 câu hỏi.",
    "ô quá dài hoặc chứa ký tự XML không hợp lệ.",
    "tệp xuất vượt quá 5 MB.",
  ].map((reason) => `XLSX không hợp lệ: ${reason}`),
  "Bộ câu hỏi hoặc PDF nguồn đã thay đổi. Hãy tải lại trước khi duyệt.",
  "Bộ câu hỏi hoặc nguồn chưa hợp lệ. Hãy sửa và kiểm tra trước khi duyệt.",
  "Câu hỏi không thuộc phiên bản bộ dữ liệu đang duyệt.",
  "Ghi rõ lý do câu hỏi nằm ngoài phạm vi tài liệu trước khi xác nhận.",
  "Kết quả duyệt đã thay đổi. Hãy tải lại trước khi lưu.",
  "Chọn file retrieval_comparison_bundle.json được xuất từ công cụ so sánh.",
  "Báo cáo không hợp lệ hoặc số liệu không khớp các quan sát. Hãy xuất lại bundle từ công cụ so sánh.",
  "Báo cáo vượt quá giới hạn 4 MiB.",
  "Bản chụp tài liệu nguồn đã thay đổi.",
  "Bộ câu hỏi chưa hợp lệ. Hãy kiểm tra và sửa dữ liệu trước khi chạy.",
  "Bộ câu hỏi không có loại câu cần dùng cho bước đánh giá này.",
  "Bộ câu hỏi vượt giới hạn 1000 câu hoặc 5 MB.",
  "Bộ câu hỏi đã thay đổi. Hãy tải lại trước khi lưu.",
  "Bộ câu hỏi đã thay đổi. Hãy tải lại trước khi nhập CSV.",
  "Bộ câu hỏi đã tồn tại.",
  "Bộ dữ liệu này đang có lượt chạy. Hãy đợi hoàn thành trước khi tạo lượt mới.",
  "CSV không được vượt quá 1000 câu hỏi.",
  "CSV không được vượt quá 5 MB.",
  "CSV phải có đúng tám cột chính thức, không trùng tên cột.",
  "Chưa cấu hình OPENAI_API_KEY. Retrieval vẫn chạy được; đánh giá câu trả lời cần API key.",
  "Chưa cấu hình GEMINI_API_KEY. Retrieval vẫn chạy được; đánh giá câu trả lời cần API key.",
  "Chỉ chấm điểm cho lượt tạo câu trả lời đã hoàn thành.",
  "Chọn file CSV UTF-8 để nhập bộ câu hỏi.",
  "Chọn từ 1 đến 20 tài liệu khác nhau.",
  "Chọn ít nhất một cấu hình thực nghiệm hợp lệ, không trùng lặp.",
  "Câu hỏi không thuộc kết quả cần chấm.",
  "Cấu hình phải thuộc lượt retrieval đã chọn và có Top-K không vượt quá 20.",
  "File kết quả chưa được tạo.",
  "File tài liệu nguồn không khả dụng hoặc không an toàn.",
  "Hệ thống nghiên cứu đang dừng.",
  "Không thể đọc PDF nguồn.",
  "Không tìm thấy bản chụp PDF.",
  "Không tìm thấy dữ liệu nghiên cứu.",
  "Không tìm thấy file kết quả được phép tải.",
  "Không đọc được CSV UTF-8. Kiểm tra dấu phân cách và dấu nháy.",
  "Kết quả chỉ được tải sau khi lượt chạy hoàn thành.",
  "Lượt nguồn phải hoàn thành và dùng đúng phiên bản bộ câu hỏi hiện tại.",
  "Mã dữ liệu nghiên cứu không hợp lệ.",
  "Mã tài liệu nguồn không hợp lệ.",
  "Mỗi câu hỏi chỉ được dùng tám cột CSV chính thức.",
  "Một dòng CSV không có đủ tám trường dữ liệu.",
  "PDF nguồn không hợp lệ hoặc yêu cầu mật khẩu.",
  "PDF thay đổi trong lúc tạo bản chụp. Hãy chạy lại.",
  "Phải chọn rõ lượt retrieval đã hoàn thành và cấu hình dùng để đánh giá.",
  "Storage nghiên cứu phải tách khỏi upload và index ứng dụng.",
  "Storage nghiên cứu đang được backend khác sử dụng. Chạy một backend worker.",
  "Tài liệu không thuộc lượt thực nghiệm.",
  "Tài liệu đã chọn không tồn tại hoặc chưa sẵn sàng.",
  "Điểm đã thay đổi. Hãy tải lại trước khi lưu.",
  "Đường dẫn nghiên cứu không hợp lệ.",
  "Đường dẫn khóa nghiên cứu không hợp lệ.",
  "Đầu vào của lượt nguồn đã thay đổi. Hãy tạo lượt retrieval mới.",
  "Mô hình embedding đã thay đổi. Hãy chạy retrieval với mô hình hiện tại trước khi đánh giá câu trả lời.",
  "File kết quả đã thay đổi hoặc bị thiếu. Hãy giữ nguyên kết quả đo.",
]);
export function apiErrorDetail(
  status: number,
  payload: unknown,
  path = "",
): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "detail" in payload &&
    typeof payload.detail === "string"
  ) {
    const detail = payload.detail;
    if (messages[detail]) return messages[detail];
    if (
      (path === "/research" || path.startsWith("/research/")) &&
      researchMessages.has(detail)
    )
      return detail;
    const size = /^PDF exceeds (\d+) MB limit$/.exec(detail);
    if (size) return `Tệp PDF vượt quá giới hạn ${size[1]} MB.`;
    const uploadSize = /^Document exceeds (\d+) MB limit$/.exec(detail);
    if (uploadSize) return `Tệp tải lên vượt quá giới hạn ${uploadSize[1]} MB.`;
  }
  if (status === 404)
    return "Không tìm thấy dữ liệu hoặc tài liệu không còn khả dụng.";
  if (status === 409)
    return "Thao tác xung đột với dữ liệu hiện tại. Vui lòng tải lại và thử lại.";
  if (status === 422)
    return "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường bắt buộc.";
  if (status === 429)
    return "Bạn đang gửi quá nhiều yêu cầu. Vui lòng chờ một lát.";
  if (status === 400)
    return "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra thông tin và tệp tải lên.";
  return "Không thể hoàn thành yêu cầu.";
}
