# Thiết kế cơ sở dữ liệu

Cập nhật: **2026-12-18**. Nguồn chính: [SQLAlchemy models](../backend/app/models/__init__.py), [base/timestamps](../backend/app/db/base.py), [Alembic revisions](../backend/alembic/versions). PostgreSQL có **15 bảng**: **8 bảng nghiệp vụ lõi** (sơ đồ dưới) và **7 bảng học tập theo vai trò** (mục [Bảng học tập theo vai trò](#bảng-học-tập-theo-vai-trò)); `alembic_version` thuộc quản lý migration.

```mermaid
erDiagram
  users ||--o{ documents : uploads
  users ||--o{ conversations : owns
  majors ||--o{ subjects : contains
  subjects o|--o{ documents : categorizes
  subjects o|--o{ conversations : scopes
  documents ||--o{ document_chunks : contains
  documents o|--o{ conversations : scopes
  conversations ||--o{ messages : contains
  messages ||--o{ message_sources : cites
  documents ||--o{ message_sources : supplies
  document_chunks o|--o{ message_sources : anchors
  users {
    UUID id PK
    string email UK
    string google_subject UK
    int token_version
    JSON revoked_access_tokens
    datetime email_verified_at
  }
  majors {
    UUID id PK
    string code UK
  }
  subjects {
    UUID id PK
    UUID major_id FK
    string code
  }
  documents {
    UUID id PK
    UUID uploader_id FK
    UUID subject_id FK
    string stored_file_name UK
    string content_sha256
    JSON word_source_segments
    JSON word_structure
  }
  document_chunks {
    UUID id PK
    UUID document_id FK
    string chunk_id UK
    int page_number
    int chunk_index
  }
  conversations {
    UUID id PK
    UUID user_id FK
    UUID document_id FK
    UUID subject_id FK
    enum scope
  }
  messages {
    UUID id PK
    UUID conversation_id FK
    enum role
    text content
    JSON generation_metadata
  }
  message_sources {
    UUID id PK
    UUID message_id FK
    UUID document_id FK
    UUID document_chunk_id FK
    int page_number
    float score
  }
```

## Ràng buộc và dữ liệu mở rộng

| Bảng              | Điểm thiết kế cần bảo toàn                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| users             | Email/Google subject unique; phải có password hash hoặc Google subject. Argon2 hash không trả ra response. Token version và revocation JSON phục vụ logout; reset/verification chỉ lưu hash và thời hạn |
| majors / subjects | Major code unique; subject unique theo `(major_id, code)`; FK danh mục RESTRICT                                                                                                                         |
| documents         | File size dương; SUBJECT cần subject; original SHA-256 nullable cho legacy; snapshot đoạn Word và structure riêng, không đổi domain RAG                                                                 |
| document_chunks   | Chunk ID unique, `(document_id, chunk_index)` unique; locator >= 1; chunk index >= 0; FK document CASCADE                                                                                               |
| conversations     | Chủ sở hữu bắt buộc; SUBJECT cần subject và không document; DOCUMENT/PRIVATE_DOCUMENT cần document                                                                                                      |
| messages          | Feedback hiện hành của chủ hội thoại nằm trên message; metadata generation cũ để NULL, không backfill số đo                                                                                             |
| message_sources   | Locator >= 1; FK message/document CASCADE; chunk nullable SET NULL để biểu diễn chunk không còn                                                                                                         |

Các FK thường xuyên lọc có index; documents có index dò upload digest theo uploader/visibility/subject/hash. UUID và created_at thuộc mọi bảng; users/majors/subjects/documents/conversations có updated_at. Trường `page_number` của Word là SEGMENT, không phải trang vật lý.

## Bảng học tập theo vai trò

Migration [1c7e4b92d5a0](../backend/alembic/versions/1c7e4b92d5a0_learning_roles.py) chỉ tạo năm bảng và index của chúng; không đổi cột hoặc ràng buộc nào của tám bảng lõi. Migration [7d2e9a41c3b8](../backend/alembic/versions/7d2e9a41c3b8_class_groups_timed_sets.py) thêm hai bảng nhóm lớp `class_groups`, `class_group_members` và các cột nullable cho bộ ôn tập có giờ và hạn (`study_sets.class_group_id`, `time_limit_minutes`, `due_at`) cùng đáp án từng câu của lượt làm (`study_attempts.answers`, `duration_seconds`, `late`); cũng không đổi bảng lõi. Model ở [study_set.py](../backend/app/models/study_set.py), [class_group.py](../backend/app/models/class_group.py), [saved_citation.py](../backend/app/models/saved_citation.py), [pinned_question.py](../backend/app/models/pinned_question.py), [audit_event.py](../backend/app/models/audit_event.py).

```mermaid
erDiagram
  subjects ||--o{ study_sets : has
  subjects ||--o{ class_groups : splits
  class_groups ||--o{ class_group_members : holds
  users ||--o{ class_group_members : joins
  class_groups o|--o{ study_sets : "assigned to"
  users o|--o{ study_sets : creates
  users ||--o{ study_attempts : practises
  study_sets o|--o{ study_attempts : "graded on"
  conversations o|--o{ study_attempts : "generated in"
  subjects o|--o{ study_attempts : groups
  users ||--o{ saved_citations : keeps
  message_sources ||--o{ saved_citations : saves
  subjects ||--o{ pinned_questions : pins
  users o|--o{ audit_events : performs
```

| Bảng             | Điểm thiết kế cần bảo toàn                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| study_sets       | Subject CASCADE, người tạo SET NULL; `items` JSON giữ câu hỏi, 4 phương án, đáp án, mức độ (ghi nhớ/hiểu/vận dụng) và nguồn trang; service từ chối nguồn PRIVATE; `published` mặc định false; `class_group_id` SET NULL (trống = cả môn), `time_limit_minutes` 1–180, `due_at` có múi giờ |
| study_attempts   | User CASCADE; study set/conversation/subject SET NULL để giữ lịch sử khi bộ bị xóa; check `total_count > 0`, `0 <= correct_count <= total_count`, `duration_seconds >= 0`; `review_items` là các câu sai; `answers` JSON là lựa chọn từng câu (server chấm lại từ bộ); `late` khi nộp sau `due_at` |
| class_groups     | Subject CASCADE, người tạo SET NULL; unique `(subject_id, name)` (service so tên không phân biệt hoa thường); xóa nhóm đưa bộ ôn tập về cả môn |
| class_group_members | Group/user CASCADE; unique `(group_id, user_id)`; chỉ nhận tài khoản STUDENT đang hoạt động được học môn |
| saved_citations  | User/message/source/conversation/document CASCADE; unique `(user_id, message_source_id)`; chụp tên tài liệu, trang, câu hỏi, đoạn trích tại lúc lưu; page >= 1                    |
| pinned_questions | Subject CASCADE; `position` theo thứ tự; cả danh sách được thay trong một transaction (tối đa 8, mỗi câu <= 300 ký tự)                                                            |
| audit_events     | Actor SET NULL nhưng chụp `actor_name`, `actor_role`; index `action` và `created_at`; chỉ ghi sau khi thao tác đã commit, không ghi tài liệu PRIVATE                               |

Lịch ôn lại ngắt quãng (ngay, sau 1, 3, 7 ngày; đúng 4 lần liên tiếp là đã nhớ) và kết quả từng câu cho giảng viên (lượt làm đầu tiên của mỗi học viên, ẩn danh) đều tính khi đọc từ `study_attempts.answers`; không có bảng lịch riêng. Thống kê lớp và mức sử dụng theo môn được tính khi đọc từ `conversations`, `messages`, `message_sources`, `documents` (chỉ hội thoại của tài khoản STUDENT); không có bảng tổng hợp. Nội dung câu hỏi chỉ trả khi ít nhất 3 người học đã hỏi trong khoảng được chọn.

## Migration và vùng ngoài SQL

Chuỗi source hiện tại nối `a92d7ef403b1` → [b7d23c1f90a4](../backend/alembic/versions/b7d23c1f90a4_account_session_verification.py) (session/verification) → [c9e51b7d2a83](../backend/alembic/versions/c9e51b7d2a83_word_structure.py) → [d3f71a2c9b60](../backend/alembic/versions/d3f71a2c9b60_generation_metadata.py) → [1c7e4b92d5a0](../backend/alembic/versions/1c7e4b92d5a0_learning_roles.py) (bảng học tập theo vai trò) → [7d2e9a41c3b8](../backend/alembic/versions/7d2e9a41c3b8_class_groups_timed_sets.py) (nhóm lớp, bộ có giờ và hạn). Các cột mới nullable giữ legacy tương thích; source head không chứng minh DB vận hành đã migrate. Kiểm tra `alembic current`/`heads` trước sử dụng.

Vector nằm ở Chroma; quality/research/UAT trong private files; vị trí đọc opt-in trong localStorage theo user/document/version. Xóa tài liệu phải qua service để phối hợp file/SQL/Chroma; thao tác SQL trực tiếp không tự dọn hai kho còn lại. Xem DATABASE cho lịch sử thiết kế và [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md) cho backup/migration.
