# Database — smart-learning-rag

PostgreSQL qua SQLAlchemy 2 + psycopg 3. Có đúng tám bảng nghiệp vụ; alembic_version là bảng quản lý migration của Alembic, không phải bảng thứ chín nghiệp vụ. PK id UUID sinh bằng uuid4. Mọi bảng có created_at UTC; users, majors, subjects, documents, conversations có updated_at. Schema hiện được biểu diễn bằng FK/constraints và explicit repository queries; không dựa vào lazy ORM relationships.

Ngày26/10 bổ sung nullable `documents.content_sha256`, `documents.word_source_segments` (JSON đoạn gốc tại lúc index), index dò trùng theo chủ/phạm vi; nullable `messages.feedback_rating`, `feedback_reason`, `feedback_note`, `feedback_updated_at`. Head mới `a92d7ef403b1`; cột cũ và tám bảng giữ nguyên. Xem [trình tự migration và hành vi](GRADUATION_COMPLETION.md).

| Bảng | Dữ liệu và ràng buộc chính |
| --- | --- |
| users | full_name, email unique, password_hash Argon2id, role UserRole, is_active |
| majors | code unique, name, description nullable |
| subjects | major_id bắt buộc FK RESTRICT, code/name, description nullable; unique(major_id, code) |
| documents | uploader_id FK RESTRICT; subject_id nullable FK RESTRICT; file_name, stored_file_name unique, file_path nội bộ, mime_type, file_size > 0, visibility/status enum; SUBJECT cần subject_id |
| document_chunks | document_id FK CASCADE, chunk_id unique, page_number >= 1, chunk_index >= 0, text, vector_id nullable; unique(document_id, chunk_index) |
| conversations | user_id FK CASCADE, title/scope; subject_id nullable FK RESTRICT, document_id nullable FK CASCADE; SUBJECT cần subject_id và không document_id; DOCUMENT/PRIVATE_DOCUMENT cần document_id |
| messages | conversation_id FK CASCADE, role MessageRole, content |
| message_sources | message_id FK CASCADE, document_id FK CASCADE, document_chunk_id nullable FK SET NULL, page_number >= 1, score |

Các enum giữ nguyên giá trị contract: UserRole ADMIN/LECTURER/STUDENT; DocumentVisibility PRIVATE/SUBJECT/PUBLIC; DocumentProcessingStatus UPLOADED/PROCESSING/READY/FAILED; ConversationScope DOCUMENT/SUBJECT/PRIVATE_DOCUMENT; MessageRole USER/ASSISTANT. PostgreSQL enum types được tạo/xóa bởi initial migration; không đổi enum thành chuỗi tùy ý.

Xóa document qua DocumentService để xóa Chroma/file/chunks trước. Database cascade xóa cuộc hội thoại trực tiếp của document cùng messages/sources; hội thoại SUBJECT vẫn tồn tại nhưng source của document bị xóa không còn. Xóa riêng chunk đặt message_sources.document_chunk_id thành null. Không xóa trực tiếp SQL document bằng công cụ ngoài vì không tự gọi compensation file/vector.

Migration hiện tại: 4e24e92a8f36. Đã kiểm tra upgrade head → check → downgrade base → upgrade head → check trên database *_test trống tên ngẫu nhiên rồi xóa database tạm đó; không downgrade DB ứng dụng. Business suite cũng chạy PostgreSQL trong schema riêng. ERD đầy đủ: report_assets/database_erd.mmd. Xem RUNBOOK.md cho lệnh migration, DEPLOYMENT.md cho backup/khôi phục đồng bộ SQL/file/Chroma.
