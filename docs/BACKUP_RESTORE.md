# Offline backup and isolated restoration

These operator tools back up PostgreSQL business data, uploaded PDFs, the application Chroma index and research runtime together. Stop every API process, document/research worker, experiment CLI and other writer before either command, and keep them stopped until verification finishes. Keep PostgreSQL running. The tools never stop or restart a service.

`--services-stopped` is an explicit operator acknowledgement. The commands also hold the document worker's `uploads/.processing-locks/worker.lock` and the research coordinator's `.coordinator.lock` using nonblocking `flock`, and check visible application/research process IDs. Process inspection is best effort: an OS sandbox may deny `ps`/`lsof`, and containers, other hosts and arbitrary external file/database writers cannot be fenced by these local checks. The archive records **operator-confirmed offline** status; it does not claim distributed or live-writer consistency. Use the supported single local coordinator with shared local storage.

## Requirements and private handling

Run with `backend/.venv/bin/python` and the installed backend dependencies. `pg_dump` and `pg_restore` must be on `PATH`; no machine-specific executable path is built into the tools. Use tools compatible with the PostgreSQL server and restore into the same PostgreSQL major version or a supported newer version. Ensure enough private disk space for the archive, an extracted staging copy and restored storage. Only restore archives from a trusted source: SHA-256 detects accidental changes and provides file integrity, not the identity of an archive author or the safety of arbitrary SQL in a dump.

The default output directory is `backend/data/backups`, mode `0700`. Archives are created exclusively with mode `0600`; an existing output is never overwritten. The source package excludes this private data directory and archives. Keep backups and the URL file out of source deliverables, shared folders, logs and version control. The archive contains private user data, including account password hashes, document text and conversations; it is not encrypted. Protect and retain it according to the application's data policy.

Only a fixed public configuration allowlist and SHA-256 hashes of `backend/app/core/config.py` and `backend/app/models/document.py` enter manifest provenance. Service `.env` files, connection URLs, API keys, JWT secrets, service passwords, private keys, model weights and caches are not included. Sensitive paths and recognizable provider/private-key material in raw storage files cause backup to fail. User-provided content and compressed database records are retained as private application data; the tool does not rewrite or anonymize that data.

## Create a backup

From the repository root, after stopping all application writers:

```bash
backend/.venv/bin/python backend/scripts/backup_data.py --services-stopped
```

The command reads the existing backend settings without loading an embedding model or invoking an LLM. It reads the configured PostgreSQL database and the three configured storage roots. To choose a new filename:

```bash
backend/.venv/bin/python backend/scripts/backup_data.py \
  --services-stopped \
  --output backend/data/backups/before-migration.tar.gz
```

The explicit output must be directly inside `backend/data/backups`. Copy the completed archive to another protected backup location only after the command succeeds. A failed backup removes its incomplete archive. An active coordinator lock or detected service PID refuses the operation; do not remove a lock file to bypass its owner.

The gzip tar archive contains only:

| Path | Content |
| --- | --- |
| `manifest.json` | Format version, UTC creation time, offline acknowledgement, public provenance and exact file inventory |
| `database.dump` | `pg_dump --format=custom --no-owner --no-privileges` output |
| `uploads/**` | Persisted PDFs; processing locks excluded |
| `chroma/**` | Application Chroma storage |
| `research_runtime/**` | Datasets, immutable run inputs, indexes and results; coordinator lock excluded |

Each payload file has a size and SHA-256 in the manifest. Empty storage roots are represented in the manifest and recreated on restore. PostgreSQL authentication uses a temporary mode `0600` `PGPASSFILE`; credentials never appear in subprocess arguments or error output. Provider environment variables and inherited PostgreSQL overrides are not forwarded to PostgreSQL tools. Temporary dump/passfiles are removed when their context exits.

## Restore into isolated targets

Create a new, dedicated empty PostgreSQL database owned by the connecting role. Its name must contain the explicit suffix `_restore` or `_test`, optionally followed by an underscore and an identifier, for example `smart_learning_rag_restore` or `smart_learning_rag_restore_20261022`. The configured live database name is refused even through a different hostname spelling. The destination must have no other database sessions, user schemas, tables, views, functions, custom types, extensions beyond default `plpgsql`, event triggers or publications. The command does not create/drop databases, clean schemas or overwrite tables.

Create an **existing empty** directory outside all configured live storage roots and their ancestors. Resolve any symlinks in the chosen path first; symlinked destinations/parents are refused. For example, use `/private/tmp/rag-isolated-restore` on macOS instead of its `/tmp` symlink. Put the dedicated database URL into an owner-owned regular file with mode `0600`, using a private editor or secret-management mechanism. Its content is one PostgreSQL URL, optionally ending in a newline. Do not put credentials in the command line or shell history. The URL file may use the existing `postgresql+psycopg` scheme. Only `host`, `port`, `sslmode` and `connect_timeout` query options are accepted.

```bash
backend/.venv/bin/python backend/scripts/restore_data.py \
  backend/data/backups/before-migration.tar.gz \
  --services-stopped \
  --target-directory /private/tmp/rag-isolated-restore \
  --database-url-file /private/tmp/rag-private/restore-url
```

Restore first reads the entire archive without extracting files. It rejects unsafe/absolute/traversing paths, unexpected top-level paths, sensitive/transient paths, symlinks/hardlinks/devices/directories, duplicate names or JSON keys, case/Unicode collisions, file/directory conflicts, missing/extra manifest entries, size/hash mismatches, malformed dump magic and unsupported manifest fields. It permits safe Unicode path headers for original Vietnamese PDF names. Defaults limit the archive to 100,000 files, 16 GiB per payload file, 64 GiB of compressed archive/member data and an 8 MiB manifest. Hidden PAX metadata headers are bounded to 8 KiB before parsing; sparse/GNU/global extension types are refused.

After complete validation, it makes and revalidates a private staging copy, extracts into private temporary storage, and checks the custom dump with `pg_restore --list`. Only then does it validate the dedicated empty database and recheck the still-empty destination. It runs `pg_restore --single-transaction --exit-on-error --no-owner --no-privileges`, validates all restored `documents.stored_file_name` values as safe basenames with matching archived PDFs, and updates only the isolated database's `documents.file_path` to the new `target/uploads/<stored_file_name>` paths using parameterized SQL. Finally it publishes the three storage directories. Existing database ownership/roles, service secrets and cached models are not restored.

A database restore failure rolls back that `pg_restore` transaction. Document-path remapping and filesystem publication are not one cross-store transaction: a later error can leave the dedicated isolated database or target partially restored. Keep that target offline, inspect the failure and select another fresh empty database/directory for a new attempt. The tool never deletes data to force a retry.

## Verify before cutover

1. Point a separate isolated backend configuration at the restored database, `target/uploads`, `target/chroma` and `target/research_runtime`. Keep the original configuration intact. Use local fixture/embedding behavior for verification and avoid external provider calls.
2. Verify expected table/document counts, open restored PDFs and confirm document `file_path` values point into the isolated upload directory. Confirm Chroma collection/document chunk counts and stored research datasets/run artifacts. Compare representative file hashes to the manifest.
3. Research `run.json` uses relative `documents[].relative_file_path`, so its corpus and immutable results remain portable. Historical absolute paths in `results/experiment_audit.json` are preserved as original provenance; they are not active inputs and must not be rewritten as though a historical run occurred on the restore machine. No experiments or generation are rerun by restoration.
4. Use a separate, deliberate cutover procedure after verification. These commands do not change live settings, start the restored application, merge data or switch traffic.

## Verification record

The automated operations suite uses real filesystem/tar round-trips and hostile archive fixtures. Only the external PostgreSQL operation boundary is substituted. It checks private permissions, payload hashes, malformed archives, path collisions, held locks, live/nonempty targets, credential-safe process arguments/passfiles, URL-file restrictions and document-path remapping. A real visible-process test runs when OS process inspection is permitted and is skipped when the OS sandbox denies it.

```bash
backend/.venv/bin/python -m pytest backend/tests/operations -q
backend/.venv/bin/ruff check backend/app/operations backend/scripts/backup_data.py backend/scripts/restore_data.py backend/tests/operations
```

On 2026-10-22, the operations suite passed **26 tests** with process visibility enabled (2.01 s); the restricted-sandbox run passed 25 and skipped the PID test because the OS denied `ps`. Focused Ruff checks passed. `pg_dump` and `pg_restore` 18.4 were discovered on `PATH`. Docker CLI 29.1.3 was present; the actual isolated PostgreSQL restoration is recorded below, while the dated container runtime record is maintained in DEPLOYMENT. A passing mocked PostgreSQL boundary test alone is not evidence of a real database restore, container runtime, application load performance or research quality.

On 2026-10-22, the operator ran the actual backup CLI with application writers stopped and PostgreSQL running. The private mode `0600` archive `backend/data/backups/pre-processing-migration-20261022.tar.gz` contains 39,463,240 bytes; SHA-256 is `0939d0a74d3ec5fdaaa7d824150d56a17131d386ee9a3c8ea036a4e93b2df043`. The actual restore CLI populated a fresh dedicated local PostgreSQL `*_restore` database and an initially empty `backend/data/recovery_validation` directory. All eight business-table row counts matched the source, both original PDF hashes matched, and both document paths were remapped into isolated uploads. Both the live and restored databases were subsequently migrated to `67ad48c12ef0`. On 2026-10-23 a fresh isolated restore verified all 97 filesystem payload hashes before opening Chroma; the restored collection then returned all 115 chunks with dimension 384. Opening a Chroma client can update SQLite, so byte hashes were compared before that first service access. These checks made no LLM calls, reran no research generation and establish recovery behavior for the checks listed; they do not establish full-load performance, production cutover readiness or independent human approval.

## Sao lưu mã hóa khi cập nhật

Sao lưu tự động trước khi nâng cấp Compose dùng [age](https://github.com/FiloSottile/age). Các lệnh tạo khóa dưới đây dành cho máy tin cậy giữ khóa giải mã, trong thư mục riêng bên ngoài kho mã. Giữ một bản dự phòng khóa riêng ở nơi an toàn.

```bash
umask 077
age-keygen -o recovery.agekey
age-keygen -y -o backup-recipient.txt recovery.agekey
```

Chỉ chuyển `backup-recipient.txt` sang máy chủ. Cài phiên bản age hỗ trợ loại khóa vừa tạo. Tại gốc dự án trên máy chủ, lưu khóa công khai tại `.deploy/backup-recipient.txt`, do tài khoản triển khai sở hữu. Thư mục cần quyền 0700, tệp cần quyền 0600. Lệnh sau chỉ kiểm tra cấu hình, khóa và trạng thái dịch vụ.

```bash
python3 backend/scripts/backup_compose.py --check --age-recipient-file .deploy/backup-recipient.txt
```

Khi đã có container backend, CD mặc định dừng các dịch vụ ghi trong thời gian chụp dữ liệu và khởi động lại các dịch vụ đang chạy trước đó. Lệnh kiểm tra khóa chạy trước thời gian gián đoạn. Nếu sao lưu hoặc mã hóa thất bại, quá trình nâng cấp dừng trước migration. Lần cài mới chưa có container backend sẽ bỏ qua bước này. Kiểm tra riêng nếu đang phục hồi từ volume cũ.

Tệp công bố trong `backups/` có đuôi `.tar.gz.age`. Vùng tạm riêng tư vẫn chứa dữ liệu chưa mã hóa trong lúc xử lý. Dùng ổ đĩa được bảo vệ và kiểm tra thư mục `.private-*` còn sót sau sự cố. Lệnh sao lưu thủ công thiếu `--age-recipient-file` vẫn tạo bản rõ. Sao chép tệp mã hóa sang nơi lưu trữ độc lập.

Trên máy phục hồi biệt lập, trong thư mục riêng, giải mã rồi áp dụng quy trình kiểm tra và khôi phục ở trên. Thay tên tệp bằng bản sao lưu thực tế.

```bash
umask 077
age -d -i recovery.agekey -o restore.tar.gz production-SNAPSHOT.tar.gz.age
```

Giữ khóa giải mã tách khỏi máy chủ ứng dụng. Chỉ dùng bản sao lưu có xuất xứ tin cậy. Luôn diễn tập trên database và thư mục phục hồi riêng.
