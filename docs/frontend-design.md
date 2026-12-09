# Frontend design

Goal: students ask questions over authorized material; lecturers upload subject PDFs; administrators manage accounts, majors and subjects.

Architecture and component tree:

```text
AuthProvider → AppRoutes
  LoginPage / RegisterPage
  ProtectedRoute → RoleGuard → WorkspaceLayout
    Sidebar / mobile navigation, PageHeader
    DashboardPage: visible resource counts and next actions
    SubjectsPage: major filter and subject list
    DocumentsPage: filters, UploadForm, DocumentTable, DeleteConfirmation
    ConversationsPage: NewConversationForm and ConversationList
    ChatPage: ConversationSidebar, MessageList, SourceCard, MessageComposer
    UsersPage: UserTable, RoleEditor, StatusAction
    MajorsPage / SubjectManagementPage: catalog forms and tables
```

Information priority: current context, primary action, filters, live content, then metadata. Central typed API services handle Bearer tokens and HTTP errors; the server enforces authorization.

Visual direction: neutral white/stone surfaces, dark text, restrained teal accent, 1px separators, compact controls and limited radius. Vietnamese system fonts, no fake dashboards, charts or sample production records. Shared accessible UI primitives follow shadcn conventions.

States: loading regions, clear empty states with next actions, recoverable errors, pending/disabled submit controls, read-only permissions, long-text wrapping, hover and visible keyboard focus. Destructive actions require confirmation.

Responsive: below 640px navigation becomes a compact header, forms stack, tables scroll within their container and chat uses a conversation selector. At 640–1024px toolbars wrap. Desktop has a narrow navigation rail and readable message width.

Self-review corrections:

| Risk | Correction |
| --- | --- |
| Fake dashboard statistics | Count only resources returned by real APIs and identify their scope. |
| Too many cards | Prefer compact rows, tables and section borders. |
| Stale data after logout | Clear token/auth state and route away on 401. |
| Long document names overflow | Wrap names and constrain message text width. |
| Citations invented in the browser | Render backend source objects only; download PDFs through authenticated API. |

Verification: meaningful Vitest auth/API/interaction tests; TypeScript check and Vite build each phase; browser desktop/mobile smoke tests when local runtime is available.

## Polish audit 2026-10-17

Mục tiêu: sinh viên kiểm chứng câu trả lời bằng PDF và đoạn nguồn backend; admin xem ngày tạo tài khoản. Giữ WorkspaceLayout, route và hệ thống màu neutral/teal hiện tại.

Cây component: ChatPage → MessageList → SourceCard → SourcePreview (Radix Dialog → iframe PDF); UsersPage → table → created_at dùng formatDate. SourceCard giữ metadata trước, action xem/tải sau; excerpt chỉ hiển thị khi API cung cấp. Login ghi Smart Learning RAG.

Desktop: dialog rộng theo viewport, PDF cao tối đa 70vh. Mobile: chiều rộng tối đa viewport trừ khoảng đệm, action có nhãn, bảng tiếp tục horizontal scroll. Pending vô hiệu action; lỗi có thông báo; dialog có title/close/keyboard focus và revoke blob URL khi đóng/unmount.

Rủi ro và xử lý: (1) bịa excerpt → chỉ dùng text backend; (2) lộ PRIVATE → fetch với Bearer trước tạo blob; (3) popup bị chặn → dialog nội trang; (4) score gây hiểu nhầm → cosine 2 chữ số, không ghi phần trăm xác suất; (5) tràn tên/ngày → break-words, table-scroll và formatDate có fallback. Không thêm dữ liệu dashboard mẫu hoặc đổi layout.

Bổ sung navigation theo phase24–25: Student → Ngành học (danh sách readonly từ majorApi) → Môn học với major_id query → Tài liệu. Tài liệu cá nhân tái dùng DocumentsPage với personalOnly, luôn gửi uploader_id + visibility=PRIVATE, không có filter môn. Hỏi đáp mở form chọn scope tại /ask, Lịch sử dùng /conversations hiện có. Lecturer có /ask và lịch sử. Không đổi route cũ hoặc thêm API. Component tree: WorkspaceLayout → MajorsBrowserPage → Link → SubjectsPage; DocumentsPage(personalOnly) → UploadDocumentForm/table; ConversationsPage(startNew) → NewConversationForm. Loading/empty/error tái dùng Feedback, danh sách ngành dùng subject-row responsive đã có; không fake counts.
