import type { UserRole as Role } from "../../types/domain";

/** One string per interface language. */
export type Bilingual = { vi: string; en: string };

export type HelpSectionId =
  | "quickstart"
  | "ask"
  | "documents"
  | "study"
  | "shortcuts"
  | "privacy"
  | "faq";

export type HelpItem = {
  id: string;
  title: Bilingual;
  body: Bilingual;
  /** Key combos, each one rendered as a group of <kbd>. */
  keys?: string[][];
  /** Workspace path (appended to the role's home) the item can open. */
  to?: string;
  roles?: Role[];
};

export type HelpSection = {
  id: HelpSectionId;
  tab: Bilingual;
  heading: Bilingual;
  lead: Bilingual;
  /** Sticker colour of the index tab. */
  tone: "yellow" | "peach" | "mint" | "sky" | "lilac" | "rose";
  layout: "steps" | "cards" | "keys" | "faq";
  roles?: Role[];
  items: HelpItem[];
};

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const mod = isMac ? "⌘" : "Ctrl";

const STUDENT: Role[] = ["STUDENT"];
const LECTURER: Role[] = ["LECTURER"];
const ADMIN: Role[] = ["ADMIN"];
const LEARNERS: Role[] = ["STUDENT", "LECTURER"];

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: "quickstart",
    tab: { vi: "Hướng dẫn sử dụng", en: "Quick Start" },
    heading: { vi: "Hướng dẫn sử dụng", en: "Quick Start" },
    lead: {
      vi: "Vài bước để bắt đầu, đúng với vai trò của bạn. Mỗi bước có nút mở thẳng trang liên quan.",
      en: "A few steps to get going, tailored to your role. Each step opens the page it talks about.",
    },
    tone: "yellow",
    layout: "steps",
    items: [
      {
        id: "qs-student-subjects",
        roles: STUDENT,
        to: "/subjects",
        title: { vi: "Xem các môn bạn học", en: "See your subjects" },
        body: {
          vi: "Môn học liệt kê những môn bạn đã được ghi danh. Tài liệu của môn nằm ở mục Tài liệu.",
          en: "Subjects lists the courses you are enrolled in. Their files live under Documents.",
        },
      },
      {
        id: "qs-student-ask",
        roles: STUDENT,
        to: "/ask",
        title: { vi: "Hỏi đáp trên tài liệu", en: "Ask about a document" },
        body: {
          vi: "Chọn phạm vi (một tài liệu hoặc cả môn) rồi đặt câu hỏi. Câu trả lời chỉ dựa trên tài liệu trong phạm vi đó.",
          en: "Pick a scope (one document or a whole subject) and ask. Answers only use the documents in that scope.",
        },
      },
      {
        id: "qs-student-verify",
        roles: STUDENT,
        to: "/notebook",
        title: { vi: "Đối chiếu và lưu nguồn", en: "Check and keep sources" },
        body: {
          vi: "Bấm thẻ trích dẫn để mở đúng trang gốc. Đoạn quan trọng thì bấm dấu trang để lưu vào Sổ tay trích dẫn.",
          en: "Click a citation to open the exact source page. Bookmark important passages into your Citation Notebook.",
        },
      },
      {
        id: "qs-student-study",
        roles: STUDENT,
        to: "/study",
        title: { vi: "Ôn tập bộ được giao", en: "Practise assigned sets" },
        body: {
          vi: "Ôn tập chứa các bộ giảng viên phát hành. Làm trắc nghiệm hoặc lật thẻ nhớ, rồi xem lại câu sai kèm trang nguồn.",
          en: "Study holds the sets your lecturers publish. Take the quiz or flip flashcards, then review mistakes with their source page.",
        },
      },
      {
        id: "qs-lecturer-classes",
        roles: LECTURER,
        to: "/classes",
        title: { vi: "Xem lớp của bạn", en: "Check your classes" },
        body: {
          vi: "Lớp của tôi cho thấy lớp đang hỏi gì, trang nào được trích nhiều và câu trả lời nào chưa ổn. Số liệu ẩn danh.",
          en: "My classes shows what students ask, the most cited pages and weak answers. Figures are anonymous.",
        },
      },
      {
        id: "qs-lecturer-docs",
        roles: LECTURER,
        to: "/documents",
        title: {
          vi: "Chia sẻ tài liệu cho môn",
          en: "Share files with a subject",
        },
        body: {
          vi: "Tải PDF hoặc Word lên Tài liệu và chọn môn. Khi tài liệu ở trạng thái Sẵn sàng, sinh viên của môn hỏi đáp được ngay.",
          en: "Upload a PDF or Word file in Documents and pick the subject. Once it is Ready, that subject's students can ask about it.",
        },
      },
      {
        id: "qs-lecturer-compose",
        roles: LECTURER,
        to: "/study-sets/new",
        title: { vi: "Soạn bộ ôn tập", en: "Compose a study set" },
        body: {
          vi: "Chọn tài liệu và khoảng trang để sinh câu hỏi, sửa tay từng câu, đặt hạn rồi phát hành cho lớp.",
          en: "Choose a document and page range to draft questions, edit each one, set a due date and publish to the class.",
        },
      },
      {
        id: "qs-lecturer-results",
        roles: LECTURER,
        to: "",
        title: { vi: "Đọc kết quả", en: "Read the results" },
        body: {
          vi: "Từ Tổng quan, mở kết quả một bộ ôn tập để xem tỉ lệ đúng từng câu và phương án sai được chọn nhiều.",
          en: "From Overview, open a set's results to see each question's success rate and the most picked wrong options.",
        },
      },
      {
        id: "qs-admin-users",
        roles: ADMIN,
        to: "/users",
        title: { vi: "Quản lý người dùng", en: "Manage people" },
        body: {
          vi: "Đổi vai trò, khoá hoặc mở khoá tài khoản và xem tài liệu riêng của từng người khi cần hỗ trợ.",
          en: "Change roles, lock or unlock accounts, and look at someone's private files when supporting them.",
        },
      },
      {
        id: "qs-admin-catalog",
        roles: ADMIN,
        to: "/subjects",
        title: {
          vi: "Ngành, môn và phân công",
          en: "Majors, subjects, staffing",
        },
        body: {
          vi: "Khai báo ngành và môn, ghi danh sinh viên và phân công giảng viên. Quyền xem tài liệu môn đi theo các phân công này.",
          en: "Set up majors and subjects, enrol students and assign lecturers. Access to subject files follows these links.",
        },
      },
      {
        id: "qs-admin-docs",
        roles: ADMIN,
        to: "/documents",
        title: {
          vi: "Theo dõi xử lý tài liệu",
          en: "Watch document processing",
        },
        body: {
          vi: "Tài liệu cho biết tệp nào đang xử lý, đã sẵn sàng hay lỗi. Tệp lỗi có nút Thử xử lý lại.",
          en: "Documents shows which files are processing, ready or failed. Failed files have a Retry button.",
        },
      },
      {
        id: "qs-admin-quality",
        roles: ADMIN,
        to: "/quality",
        title: { vi: "Giữ chất lượng câu trả lời", en: "Keep answers healthy" },
        body: {
          vi: "Chất lượng AI, Vận hành và Nhật ký thao tác giúp phát hiện câu trả lời kém, lỗi hệ thống và thay đổi quan trọng.",
          en: "AI Quality, Operations and the Audit log surface weak answers, system errors and important changes.",
        },
      },
    ],
  },
  {
    id: "ask",
    tab: { vi: "Hỏi đáp & Trích dẫn", en: "Q&A & Citations" },
    heading: { vi: "Hỏi đáp & Trích dẫn", en: "Q&A & Citations" },
    lead: {
      vi: "Trợ lý trả lời từ tài liệu bạn chọn và luôn chỉ ra trang nguồn để bạn tự kiểm tra.",
      en: "The assistant answers from the documents you choose and always points to the source page.",
    },
    tone: "peach",
    layout: "cards",
    roles: LEARNERS,
    items: [
      {
        id: "ask-scope",
        to: "/ask",
        title: { vi: "Chọn phạm vi trước khi hỏi", en: "Pick a scope first" },
        body: {
          vi: "Phạm vi là một tài liệu hoặc cả một môn. Phạm vi càng hẹp, câu trả lời càng sát.",
          en: "A scope is one document or a whole subject. The narrower it is, the closer the answer.",
        },
      },
      {
        id: "ask-cite",
        title: {
          vi: "Bấm trích dẫn để mở trang",
          en: "Click a citation to open the page",
        },
        body: {
          vi: "Mỗi ý có thẻ nguồn. Bấm vào để mở trang gốc ở khung bên cạnh, đoạn liên quan được tô sáng.",
          en: "Each point carries a source chip. Click it to open the original page beside the chat with the passage highlighted.",
        },
      },
      {
        id: "ask-refuse",
        title: {
          vi: "Khi tài liệu không có câu trả lời",
          en: "When the files don't cover it",
        },
        body: {
          vi: "Trợ lý nói rõ là không đủ thông tin thay vì đoán. Hãy đổi phạm vi hoặc hỏi cụ thể hơn.",
          en: "The assistant says it lacks information instead of guessing. Widen the scope or ask more precisely.",
        },
      },
      {
        id: "ask-summary",
        title: { vi: "Tóm tắt tài liệu dài", en: "Summarise long files" },
        body: {
          vi: "Nhập yêu cầu tóm tắt trực tiếp vào ô chat (cả tệp, một chương hoặc khoảng trang cụ thể).",
          en: "Type a summary request directly into the chat box (the whole file, one chapter or a page range).",
        },
      },
      {
        id: "ask-notebook",
        to: "/notebook",
        title: { vi: "Lưu vào sổ tay", en: "Save to your notebook" },
        body: {
          vi: "Bấm dấu trang trên thẻ nguồn để lưu đoạn đó kèm câu hỏi gốc. Sổ tay chỉ mình bạn xem được.",
          en: "Bookmark a source chip to keep the passage with its question. Only you can see your notebook.",
        },
      },
      {
        id: "ask-language",
        title: { vi: "Ngôn ngữ trả lời", en: "Answer language" },
        body: {
          vi: "Nút đổi ngôn ngữ trên thanh trên cùng đổi cả giao diện và ngôn ngữ trợ lý trả lời.",
          en: "The language button in the top bar switches both the interface and the assistant's answers.",
        },
      },
    ],
  },
  {
    id: "documents",
    tab: { vi: "Tài liệu & Môn học", en: "Documents & Subjects" },
    heading: { vi: "Tài liệu & Môn học", en: "Documents & Subjects" },
    lead: {
      vi: "Ai xem được tệp nào, và tệp cần ở trạng thái nào để hỏi đáp.",
      en: "Who can see which file, and what state a file needs to be in for Q&A.",
    },
    tone: "mint",
    layout: "cards",
    items: [
      {
        id: "doc-formats",
        title: { vi: "Định dạng hỗ trợ", en: "Supported formats" },
        body: {
          vi: "PDF, DOC và DOCX. Hệ thống tách đoạn theo chương mục để trích dẫn trỏ đúng chỗ.",
          en: "PDF, DOC and DOCX. Files are split along their headings so citations land in the right place.",
        },
      },
      {
        id: "doc-personal",
        roles: STUDENT,
        to: "/personal-documents",
        title: { vi: "Tài liệu cá nhân", en: "Personal documents" },
        body: {
          vi: "Tệp bạn tự tải lên chỉ mình bạn thấy và hỏi đáp được.",
          en: "Files you upload yourself are visible to, and searchable by, you alone.",
        },
      },
      {
        id: "doc-subject",
        roles: LEARNERS,
        to: "/documents",
        title: { vi: "Tài liệu môn học", en: "Subject documents" },
        body: {
          vi: "Tài liệu môn được chia sẻ cho sinh viên đã ghi danh và giảng viên được phân công môn đó.",
          en: "Subject files are shared with enrolled students and the lecturers assigned to that subject.",
        },
      },
      {
        id: "doc-admin-scope",
        roles: ADMIN,
        to: "/subjects",
        title: {
          vi: "Quyền đi theo phân công",
          en: "Access follows assignments",
        },
        body: {
          vi: "Ghi danh và phân công ở trang Môn học quyết định ai xem được tài liệu của môn.",
          en: "Enrolments and assignments on Subjects decide who can open a subject's files.",
        },
      },
      {
        id: "doc-status",
        title: { vi: "Trạng thái xử lý", en: "Processing status" },
        body: {
          vi: "Tệp cần ở trạng thái Sẵn sàng mới hỏi đáp được. Nếu báo lỗi, bấm Thử xử lý lại.",
          en: "A file must be Ready before you can ask about it. If it failed, press Retry.",
        },
      },
    ],
  },
  {
    id: "study",
    tab: { vi: "Ôn tập", en: "Study" },
    heading: { vi: "Ôn tập", en: "Study" },
    lead: {
      vi: "Bộ ôn tập do giảng viên soạn từ tài liệu môn, mỗi câu đều gắn trang nguồn.",
      en: "Study sets are written by lecturers from subject files, every question tied to a source page.",
    },
    tone: "sky",
    layout: "cards",
    roles: LEARNERS,
    items: [
      {
        id: "study-assigned",
        roles: STUDENT,
        to: "/study",
        title: { vi: "Bộ được giao", en: "Assigned sets" },
        body: {
          vi: "Bộ có hạn hiện trước. Bạn làm lại được nhiều lần; giảng viên chỉ tính lượt đầu tiên.",
          en: "Sets with a due date come first. You can retake them; lecturers only count your first attempt.",
        },
      },
      {
        id: "study-cards",
        roles: STUDENT,
        title: { vi: "Thẻ nhớ", en: "Flashcards" },
        body: {
          vi: "Bấm vào thẻ để lật. Dùng phím mũi tên để sang thẻ trước hoặc sau.",
          en: "Click a card to flip it. Use the arrow keys to move between cards.",
        },
        keys: [["←"], ["→"]],
      },
      {
        id: "study-review",
        roles: STUDENT,
        title: { vi: "Xem lại câu sai", en: "Review mistakes" },
        body: {
          vi: "Sau khi nộp, mỗi câu có lời giải và nút mở trang tài liệu chứng minh đáp án.",
          en: "After submitting, each question shows an explanation and a link to the page that proves it.",
        },
      },
      {
        id: "study-compose",
        roles: LECTURER,
        to: "/study-sets/new",
        title: {
          vi: "Sinh câu hỏi từ trang tài liệu",
          en: "Draft from document pages",
        },
        body: {
          vi: "Chọn một tài liệu và khoảng trang, hệ thống gợi ý câu hỏi; bạn sửa, thêm hoặc xoá trước khi phát hành.",
          en: "Choose a document and page range for suggested questions; edit, add or remove them before publishing.",
        },
      },
      {
        id: "study-export",
        roles: LECTURER,
        title: { vi: "Xuất Word hoặc in", en: "Export to Word or print" },
        body: {
          vi: "Bộ ôn tập xuất được ra Word hoặc bản in để dùng trên lớp.",
          en: "A study set can be exported to Word or printed for class.",
        },
      },
      {
        id: "study-results",
        roles: LECTURER,
        title: { vi: "Kết quả ẩn danh", en: "Anonymous results" },
        body: {
          vi: "Kết quả tính trên lượt đầu của mỗi sinh viên và không hiện tên, để thấy lớp đang hiểu nhầm ở đâu.",
          en: "Results use each student's first attempt without names, showing where the class is confused.",
        },
      },
    ],
  },
  {
    id: "shortcuts",
    tab: { vi: "Phím tắt", en: "Shortcuts" },
    heading: { vi: "Phím tắt bàn phím", en: "Keyboard Shortcuts" },
    lead: {
      vi: "Các phím hoạt động ở mọi trang, trừ khi bạn đang gõ trong ô nhập.",
      en: "These work on every page unless you are typing in a field.",
    },
    tone: "lilac",
    layout: "keys",
    items: [
      {
        id: "key-focus",
        title: { vi: "Đưa con trỏ vào ô chính", en: "Jump to the main field" },
        body: {
          vi: "Ô hỏi đáp hoặc ô tìm kiếm của trang hiện tại.",
          en: "The question box or the page's search field.",
        },
        keys: [["/"]],
      },
      {
        id: "key-send",
        title: { vi: "Gửi câu hỏi", en: "Send a question" },
        body: { vi: "Khi đang soạn câu hỏi.", en: "While writing a question." },
        keys: [["Enter"]],
      },
      {
        id: "key-newline",
        title: { vi: "Xuống dòng", en: "New line" },
        body: {
          vi: "Viết câu hỏi nhiều ý mà chưa gửi.",
          en: "Write a multi-part question without sending.",
        },
        keys: [["Shift", "Enter"]],
      },
      {
        id: "key-find",
        title: { vi: "Tìm trong tài liệu", en: "Find in document" },
        body: {
          vi: "Khi đang mở trang nguồn ở khung bên cạnh.",
          en: "While a source page is open beside the chat.",
        },
        keys: [[mod, "F"]],
      },
      {
        id: "key-cards",
        roles: STUDENT,
        title: { vi: "Sang thẻ nhớ khác", en: "Next or previous card" },
        body: { vi: "Trong chế độ thẻ nhớ.", en: "In flashcard mode." },
        keys: [["←"], ["→"]],
      },
      {
        id: "key-close",
        title: { vi: "Đóng", en: "Close" },
        body: {
          vi: "Hộp thoại, menu hoặc khung nguồn đang mở.",
          en: "The open dialog, menu or source panel.",
        },
        keys: [["Esc"]],
      },
      {
        id: "key-sheet",
        title: { vi: "Mở bảng phím tắt", en: "Open the shortcut sheet" },
        body: {
          vi: "Bảng tóm tắt nhanh ở bất kỳ trang nào.",
          en: "A quick reference from any page.",
        },
        keys: [["?"]],
      },
    ],
  },
  {
    id: "privacy",
    tab: { vi: "Quyền riêng tư", en: "Privacy" },
    heading: { vi: "Ai thấy được gì", en: "Who sees what" },
    lead: {
      vi: "Những gì của bạn được giữ riêng, và những gì người khác có thể thấy.",
      en: "What stays yours, and what others can see.",
    },
    tone: "rose",
    layout: "cards",
    items: [
      {
        id: "pv-notebook",
        roles: LEARNERS,
        title: { vi: "Hội thoại và sổ tay", en: "Chats and notebook" },
        body: {
          vi: "Lịch sử hội thoại và sổ tay trích dẫn chỉ mình bạn xem.",
          en: "Your chat history and citation notebook are visible only to you.",
        },
      },
      {
        id: "pv-class",
        roles: LEARNERS,
        title: { vi: "Số liệu lớp ẩn danh", en: "Class figures are anonymous" },
        body: {
          vi: "Giảng viên thấy câu hỏi phổ biến và kết quả ôn tập của lớp nhưng không thấy ai đã hỏi hay ai làm sai.",
          en: "Lecturers see common questions and class results but not who asked or who got what wrong.",
        },
      },
      {
        id: "pv-avatar",
        title: { vi: "Ảnh đại diện", en: "Profile photo" },
        body: {
          vi: "Ảnh được thu nhỏ và xoá thông tin vị trí ngay trên máy trước khi tải lên.",
          en: "Your photo is resized and stripped of location data on your device before upload.",
        },
        to: "/account",
      },
      {
        id: "pv-admin",
        roles: ADMIN,
        title: {
          vi: "Thay đổi quan trọng được ghi lại",
          en: "Important changes are logged",
        },
        body: {
          vi: "Đổi vai trò, khoá tài khoản, tải lên hay xoá tài liệu và sửa môn học đều được ghi vào Nhật ký thao tác.",
          en: "Role changes, account locks, document uploads or deletions and subject edits are recorded in the Audit log.",
        },
        to: "/audit",
      },
    ],
  },
  {
    id: "faq",
    tab: { vi: "Câu hỏi thường gặp", en: "FAQ" },
    heading: { vi: "Câu hỏi thường gặp", en: "Frequently Asked Questions" },
    lead: {
      vi: "Những thắc mắc hay gặp khi mới dùng.",
      en: "Things people often ask when they start.",
    },
    tone: "yellow",
    layout: "faq",
    items: [
      {
        id: "faq-refuse",
        roles: LEARNERS,
        title: {
          vi: "Vì sao trợ lý nói không đủ thông tin?",
          en: "Why does the assistant say it lacks information?",
        },
        body: {
          vi: "Câu trả lời chỉ được lấy từ tài liệu trong phạm vi bạn chọn. Nếu nội dung không có ở đó, trợ lý từ chối thay vì bịa. Hãy kiểm tra lại phạm vi hội thoại.",
          en: "Answers only come from the documents in your scope. If the content isn't there, the assistant declines rather than invent. Check the conversation's scope.",
        },
      },
      {
        id: "faq-missing-doc",
        roles: STUDENT,
        title: {
          vi: "Tôi không thấy tài liệu của môn?",
          en: "I can't see a subject's files?",
        },
        body: {
          vi: "Bạn cần được ghi danh vào môn, và tài liệu phải ở trạng thái Sẵn sàng. Hỏi giảng viên hoặc quản trị viên nếu còn thiếu.",
          en: "You must be enrolled in the subject and the file must be Ready. Ask your lecturer or an admin if it is still missing.",
        },
      },
      {
        id: "faq-no-class",
        roles: LECTURER,
        title: {
          vi: "Vì sao tôi chưa soạn được bộ ôn tập?",
          en: "Why can't I compose a study set yet?",
        },
        body: {
          vi: "Bạn cần được phân công dạy môn, hoặc đã chia sẻ tài liệu cho môn đó. Liên hệ quản trị viên để được phân công.",
          en: "You need to be assigned to the subject, or have shared a file with it. Ask an admin to assign you.",
        },
      },
      {
        id: "faq-failed",
        title: {
          vi: "Tài liệu báo lỗi xử lý thì làm gì?",
          en: "A document failed to process?",
        },
        body: {
          vi: "Bấm Thử xử lý lại. Nếu vẫn lỗi, tệp có thể bị khoá mật khẩu hoặc chỉ chứa ảnh quét; hãy xuất lại bản có chữ.",
          en: "Press Retry. If it fails again the file may be password-protected or image-only; export a version with real text.",
        },
      },
      {
        id: "faq-google",
        title: {
          vi: "Đăng nhập Google báo lỗi khi mở bằng 127.0.0.1?",
          en: "Google sign-in fails on 127.0.0.1?",
        },
        body: {
          vi: "Google không chấp nhận địa chỉ IP trực tiếp. Hãy mở hệ thống qua localhost.",
          en: "Google does not accept raw IP addresses. Open the app through localhost instead.",
        },
      },
      {
        id: "faq-password",
        title: { vi: "Quên mật khẩu?", en: "Forgot your password?" },
        body: {
          vi: "Dùng liên kết Quên mật khẩu ở trang đăng nhập, hoặc nhờ quản trị viên đặt lại. Trong Tài khoản › Bảo mật bạn đổi được mật khẩu và đăng xuất mọi thiết bị.",
          en: "Use Forgot password on the sign-in page or ask an admin. Under Account › Security you can change it and sign out everywhere.",
        },
        to: "/account",
      },
    ],
  },
];

/** Lower-case and strip Vietnamese diacritics so "tai lieu" finds "Tài liệu". */
export function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function sectionsFor(role: Role) {
  const allowed = (roles?: Role[]) => !roles || roles.includes(role);
  return HELP_SECTIONS.filter((section) => allowed(section.roles))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => allowed(item.roles)),
    }))
    .filter((section) => section.items.length > 0);
}
