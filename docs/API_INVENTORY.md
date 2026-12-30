# API — smart-learning-rag

Business endpoints use /api/v1 and Bearer JWT. Password register/login and Google config/login are public authentication endpoints; Google login verifies a browser challenge and signed Google ID token. /health is public.

| Method | Path | Operation |
| --- | --- | --- |
| POST | `/api/v1/auth/register` | Register |
| POST | `/api/v1/auth/login` | Login |
| GET | `/api/v1/auth/me` | Me |
| PATCH | `/api/v1/auth/me` | Update Me |
| POST | `/api/v1/auth/logout` | Logout |
| POST | `/api/v1/auth/logout-all` | Logout All |
| GET | `/api/v1/auth/account` | Account |
| GET | `/api/v1/auth/me/avatar` | Get Avatar |
| PUT | `/api/v1/auth/me/avatar` | Upload Avatar |
| DELETE | `/api/v1/auth/me/avatar` | Delete Avatar |
| POST | `/api/v1/auth/change-password` | Change Password |
| GET | `/api/v1/auth/recovery/config` | Recovery Config |
| POST | `/api/v1/auth/forgot-password` | Forgot Password |
| POST | `/api/v1/auth/reset-password` | Reset Password |
| POST | `/api/v1/auth/verification/request` | Request Verification |
| POST | `/api/v1/auth/verification/confirm` | Confirm Verification |
| GET | `/api/v1/auth/google/config` | Google Config |
| POST | `/api/v1/auth/google/login` | Google Login |
| GET | `/api/v1/auth/demo/config` | Demo Config |
| POST | `/api/v1/auth/demo/login` | Demo Login |
| GET | `/api/v1/users` | List Users |
| GET | `/api/v1/users/{user_id}` | Get User |
| PATCH | `/api/v1/users/{user_id}/role` | Update Role |
| PATCH | `/api/v1/users/{user_id}/status` | Update Status |
| GET | `/api/v1/majors` | List Majors |
| POST | `/api/v1/majors` | Create Major |
| GET | `/api/v1/majors/{major_id}` | Get Major |
| PUT | `/api/v1/majors/{major_id}` | Update Major |
| DELETE | `/api/v1/majors/{major_id}` | Delete Major |
| GET | `/api/v1/study-sets` | List Study Sets |
| POST | `/api/v1/study-sets` | Create Study Set |
| POST | `/api/v1/study-sets/draft` | Draft Study Set |
| GET | `/api/v1/study-sets/bank/{subject_id}` | Bank Entries |
| POST | `/api/v1/study-sets/bank/{subject_id}` | Save Bank |
| PUT | `/api/v1/study-sets/bank/items/{identifier}` | Edit Bank |
| DELETE | `/api/v1/study-sets/bank/items/{identifier}` | Trash Question |
| GET | `/api/v1/study-sets/trash` | Study Trash |
| POST | `/api/v1/study-sets/trash/{identifier}/restore` | Restore Deleted |
| GET | `/api/v1/study-sets/{study_set_id}/versions` | Study Versions |
| POST | `/api/v1/study-sets/{study_set_id}/versions/{revision}/restore` | Recover Version |
| GET | `/api/v1/study-sets/excel/template` | Excel Template |
| POST | `/api/v1/study-sets/excel/import` | Study Excel |
| POST | `/api/v1/study-sets/rewrite` | Rewrite Question |
| GET | `/api/v1/study-sets/{study_set_id}` | Get Study Set |
| PATCH | `/api/v1/study-sets/{study_set_id}` | Update Study Set |
| DELETE | `/api/v1/study-sets/{study_set_id}` | Delete Study Set |
| GET | `/api/v1/study-sets/{study_set_id}/analysis` | Study Set Analysis |
| GET | `/api/v1/study-sets/{study_set_id}/analysis.xlsx` | Export Study Set Analysis |
| GET | `/api/v1/study-sets/{study_set_id}/export` | Export Study Set |
| POST | `/api/v1/study-sets/{study_set_id}/assign` | Assign Study Set |
| POST | `/api/v1/study-attempts` | Record Attempt |
| GET | `/api/v1/study-attempts/progress` | My Progress |
| GET | `/api/v1/notebook` | List Notebook |
| POST | `/api/v1/notebook` | Save Citation |
| GET | `/api/v1/notebook/saved` | Saved Sources |
| PATCH | `/api/v1/notebook/{entry_id}` | Update Citation |
| DELETE | `/api/v1/notebook/{entry_id}` | Delete Citation |
| GET | `/api/v1/subjects/teaching` | My Teaching |
| GET | `/api/v1/subjects/{subject_id}/insights` | Subject Insights |
| GET | `/api/v1/subjects/{subject_id}/pinned-questions` | List Pinned |
| PUT | `/api/v1/subjects/{subject_id}/pinned-questions` | Replace Pinned |
| GET | `/api/v1/subjects/{subject_id}/class-groups` | List Class Groups |
| POST | `/api/v1/subjects/{subject_id}/class-groups` | Create Class Group |
| GET | `/api/v1/subjects/{subject_id}/class-group-candidates` | Class Group Candidates |
| PATCH | `/api/v1/class-groups/{group_id}` | Rename Class Group |
| DELETE | `/api/v1/class-groups/{group_id}` | Delete Class Group |
| PUT | `/api/v1/class-groups/{group_id}/members` | Set Class Group Members |
| GET | `/api/v1/admin/subject-usage` | Subject Usage |
| GET | `/api/v1/audit-events` | List Audit Events |
| GET | `/api/v1/subjects` | List Subjects |
| POST | `/api/v1/subjects` | Create Subject |
| GET | `/api/v1/subjects/memberships` | List Subject Memberships |
| GET | `/api/v1/subjects/{subject_id}` | Get Subject |
| PUT | `/api/v1/subjects/{subject_id}` | Update Subject |
| DELETE | `/api/v1/subjects/{subject_id}` | Delete Subject |
| POST | `/api/v1/subjects/{subject_id}/enroll` | Enroll Subject |
| DELETE | `/api/v1/subjects/{subject_id}/enroll` | Unenroll Subject |
| PUT | `/api/v1/subjects/{subject_id}/policy` | Update Subject Policy |
| POST | `/api/v1/documents` | Upload Document |
| GET | `/api/v1/documents` | List Documents |
| GET | `/api/v1/documents/status-counts` | Document Status Counts |
| GET | `/api/v1/documents/private-owners` | List Private Document Owners |
| GET | `/api/v1/documents/private-owners/{uploader_id}` | Get Private Document Owner |
| GET | `/api/v1/documents/{document_id}` | Get Document |
| PATCH | `/api/v1/documents/{document_id}` | Update Document Metadata |
| DELETE | `/api/v1/documents/{document_id}` | Delete Document |
| GET | `/api/v1/documents/{document_id}/file` | Get Document File |
| GET | `/api/v1/documents/{document_id}/content` | Get Document Content |
| GET | `/api/v1/documents/{document_id}/preview` | Get Word Preview |
| GET | `/api/v1/documents/{document_id}/preview/pages/{page_number}` | Get Word Preview Page |
| POST | `/api/v1/documents/{document_id}/retry` | Retry Document |
| POST | `/api/v1/conversations` | Create Conversation |
| GET | `/api/v1/conversations` | List Conversations |
| PATCH | `/api/v1/conversations/{conversation_id}` | Update Conversation |
| GET | `/api/v1/conversations/{conversation_id}` | Get Conversation |
| DELETE | `/api/v1/conversations/{conversation_id}` | Delete Conversation |
| PUT | `/api/v1/conversations/{conversation_id}/messages/{message_id}/feedback` | Update Answer Feedback |
| DELETE | `/api/v1/conversations/{conversation_id}/messages/{message_id}/feedback` | Delete Answer Feedback |
| POST | `/api/v1/conversations/{conversation_id}/quiz` | Generate Study Quiz |
| POST | `/api/v1/conversations/{conversation_id}/messages` | Send Message |
| GET | `/api/v1/research/documents` | Documents |
| GET | `/api/v1/research/configs` | Configs |
| GET | `/api/v1/research/datasets` | Datasets |
| POST | `/api/v1/research/datasets` | Create Dataset |
| GET | `/api/v1/research/datasets/{identifier}` | Dataset |
| PUT | `/api/v1/research/datasets/{identifier}/questions` | Update Questions |
| POST | `/api/v1/research/datasets/{identifier}/questions/import` | Import Questions |
| POST | `/api/v1/research/datasets/{identifier}/validate` | Validate Dataset |
| GET | `/api/v1/research/datasets/{identifier}/questions.csv` | Export Questions |
| GET | `/api/v1/research/datasets/{identifier}/questions.xlsx` | Export Questions Xlsx |
| GET | `/api/v1/research/runs` | Runs |
| POST | `/api/v1/research/runs` | Start Run |
| GET | `/api/v1/research/runs/{identifier}` | Run |
| GET | `/api/v1/research/runs/{identifier}/results` | Results |
| PUT | `/api/v1/research/runs/{identifier}/scores/{question_id}` | Score |
| GET | `/api/v1/research/runs/{identifier}/artifacts/{name}` | Artifact |
| GET | `/api/v1/research/runs/{identifier}/documents/{document_id}/file` | Frozen Document |
| GET | `/api/v1/research/datasets/{dataset_id}/review` | Review |
| PUT | `/api/v1/research/datasets/{dataset_id}/review` | Update Review |
| GET | `/api/v1/auth/usage` | Own Usage |
| GET | `/api/v1/operations/metrics` | Request Metrics |
| POST | `/api/v1/research/retrieval-comparisons/inspect` | Inspect Report |
| GET | `/api/v1/research/runs/{identifier}/quality` | Quality |
| PUT | `/api/v1/research/runs/{identifier}/quality/reviews/{question_id}` | Review |
| POST | `/api/v1/research/runs/{identifier}/quality/judge/{question_id}` | Judge |
| GET | `/api/v1/research/runs/{identifier}/quality/export.csv` | Export Csv |
| GET | `/api/v1/research/runs/{identifier}/quality/export.json` | Export Json |
| GET | `/api/v1/admin/quality` | Quality Dashboard |
| GET | `/health` | Health |

Swagger: /docs and /api/v1/docs. OpenAPI: /api/v1/openapi.json; ReDoc: /api/v1/redoc.

PUBLIC/SUBJECT document reads require login; PRIVATE reads require uploader/ADMIN. Delete requires uploader/ADMIN. Major/Subject writes and user administration require ADMIN. Conversations, messages and their history are owner-only, including against other admins.
