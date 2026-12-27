/** Contract values match backend enums exactly. */
export type UserRole = "ADMIN" | "LECTURER" | "STUDENT";
export type DocumentVisibility = "PRIVATE" | "SUBJECT" | "PUBLIC";
export type DocumentProcessingStatus =
  "UPLOADED" | "PROCESSING" | "READY" | "FAILED";
export type ConversationScope = "DOCUMENT" | "SUBJECT" | "PRIVATE_DOCUMENT";
export type MessageRole = "USER" | "ASSISTANT";
export type AnswerFeedbackRating = "HELPFUL" | "UNHELPFUL";
export type AnswerFeedbackReason =
  "INCORRECT" | "MISSING_CONTEXT" | "WRONG_SOURCES" | "UNCLEAR" | "OTHER";
export interface AnswerFeedbackInput {
  rating: AnswerFeedbackRating;
  reason?: AnswerFeedbackReason;
  note?: string;
}
export interface User {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /** Set while the account has its own profile photo; changes on each upload. */
  avatar_updated_at?: string | null;
}
export interface AccessToken {
  access_token: string;
  token_type: string;
}
export interface Major {
  id: string;
  code: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}
export interface Subject {
  id: string;
  major_id: string;
  code: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}
export interface SubjectMemberSummary {
  id: string;
  full_name: string;
  email: string;
}
export interface SubjectMembership {
  subject_id: string;
  restricted: boolean;
  allow_self_enroll: boolean;
  enrolled: boolean;
  is_assigned_lecturer: boolean;
  can_access_content: boolean;
  can_upload_subject_docs: boolean;
  lecturer_count: number;
  student_count: number;
  lecturers: SubjectMemberSummary[];
  student_ids: string[];
}
export interface SubjectPolicyUpdate {
  restricted?: boolean;
  allow_self_enroll?: boolean;
  lecturer_ids?: string[];
  student_ids?: string[];
}
export interface DocumentUploader {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
}
/** Admin-only aggregate of original PRIVATE files, across processing states. */
export interface PrivateDocumentOwner {
  uploader_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  document_count: number;
  storage_bytes: number;
}
export interface Document {
  id: string;
  uploader_id: string;
  uploader?: DocumentUploader | null;
  subject_id: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  visibility: DocumentVisibility;
  processing_status: DocumentProcessingStatus;
  processing_stage?: string | null;
  processing_error?: string | null;
  processing_attempts?: number;
  created_at: string;
  updated_at: string;
}
/** Native Word layout dimensions are CSS pixels at 96 DPI, not points. */
export interface NativeWordPage {
  page_number: number;
  width: number;
  height: number;
  pixel_width: number;
  pixel_height: number;
}
/** A LibreOffice rendering is not a Microsoft Word layout verification. */
export interface NativeWordPreview {
  document_id: string;
  document_name: string;
  preview_id: string;
  renderer: "LIBREOFFICE";
  page_count: number;
  pages: NativeWordPage[];
  original_layout_verified: false;
}
export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  scope: ConversationScope;
  subject_id: string | null;
  document_id: string | null;
  selected_document_ids?: string[] | null;
  created_at: string;
  updated_at: string;
}
export interface MessageSource {
  id: string;
  document_id: string;
  document_chunk_id: string | null;
  document_name: string;
  chunk_id: string | null;
  page_number: number;
  score: number;
  rank: number;
  text?: string | null;
}
export interface Message {
  id: string;
  conversation_id: string;
  role: MessageRole;
  content: string;
  created_at: string;
  sources: MessageSource[];
  evidence_status?: "CITED" | "RETRIEVED_ONLY" | "NO_SOURCES";
  feedback_rating?: AnswerFeedbackRating | null;
  feedback_reason?: AnswerFeedbackReason | null;
  feedback_note?: string | null;
  feedback_updated_at?: string | null;
}
export interface ConversationDetail extends Conversation {
  messages: Message[];
}
export interface ConversationCreate {
  title?: string;
  scope: ConversationScope;
  subject_id?: string;
  document_id?: string;
  selected_document_ids?: string[] | null;
}
export interface ChatResponse {
  user_message: Message;
  assistant_message: Message;
}
export type MajorInput = Pick<Major, "code" | "name" | "description">;
export type SubjectInput = Pick<
  Subject,
  "major_id" | "code" | "name" | "description"
>;
/** Requested output language; document and question languages remain independent. */
export type AnswerLanguage = "vi" | "en";

/** Read-only text extracted from the original DOC/DOCX, with stable segment locations. */
export interface WordDocumentContent {
  document_id: string;
  document_name: string;
  location_type: "SEGMENT";
  fidelity?: "EXTRACTED_TEXT";
  physical_page_numbers_available?: false;
  segments: { segment_number: number; text: string }[];
}
