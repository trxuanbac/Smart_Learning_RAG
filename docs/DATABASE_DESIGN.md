# Thiết kế cơ sở dữ liệu

Cập nhật: **2026-11-04**. Nguồn chính: [SQLAlchemy models](../backend/app/models/__init__.py), [base/timestamps](../backend/app/db/base.py), [Alembic revisions](../backend/alembic/versions). PostgreSQL có đúng **8 bảng nghiệp vụ**; `alembic_version` thuộc quản lý migration.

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

## Migration và vùng ngoài SQL

Chuỗi source hiện tại nối `a92d7ef403b1` → [b7d23c1f90a4](../backend/alembic/versions/b7d23c1f90a4_account_session_verification.py) (session/verification) → [c9e51b7d2a83](../backend/alembic/versions/c9e51b7d2a83_word_structure.py) → [d3f71a2c9b60](../backend/alembic/versions/d3f71a2c9b60_generation_metadata.py). Các cột mới nullable giữ legacy tương thích; source head không chứng minh DB vận hành đã migrate. Kiểm tra `alembic current`/`heads` trước sử dụng.

Vector nằm ở Chroma; quality/research/UAT trong private files; vị trí đọc opt-in trong localStorage theo user/document/version. Xóa tài liệu phải qua service để phối hợp file/SQL/Chroma; thao tác SQL trực tiếp không tự dọn hai kho còn lại. Xem [DATABASE](DATABASE.md) cho lịch sử thiết kế và [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md) cho backup/migration.
