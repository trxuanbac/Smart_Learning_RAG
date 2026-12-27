import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ErrorNotice, Loading } from "../components/ui/Feedback";
import { LoginPage } from "../pages/LoginPage";
import { ProtectedRoute, RoleGuard } from "./guards";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { WorkspaceLayout } from "../layouts/WorkspaceLayout";
import { DashboardPage } from "../pages/DashboardPage";
import { SubjectsPage } from "../pages/SubjectsPage";
import { DocumentsPage } from "../pages/DocumentsPage";
import { ConversationsPage } from "../pages/ConversationsPage";
import { AdminDashboardPage } from "../pages/AdminDashboardPage";
import { MajorsBrowserPage } from "../pages/MajorsBrowserPage";
import { AccountPage } from "../pages/AccountPage";
import { ForgotPasswordPage } from "../pages/ForgotPasswordPage";
import { ResetPasswordPage } from "../pages/ResetPasswordPage";
import { VerifyEmailPage } from "../pages/VerifyEmailPage";

function DeferredPageError() {
  return (
    <ErrorNotice
      message="Không tải được trang. Kiểm tra kết nối và thử lại."
      retry={() => window.location.reload()}
    />
  );
}
const NotebookPage = lazy(() =>
  import("../pages/NotebookPage")
    .then((m) => ({ default: m.NotebookPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const UsersPage = lazy(() =>
  import("../pages/UsersPage")
    .then((module) => ({ default: module.UsersPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const MajorsPage = lazy(() =>
  import("../pages/MajorsPage")
    .then((module) => ({ default: module.MajorsPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const SubjectManagementPage = lazy(() =>
  import("../pages/SubjectManagementPage")
    .then((module) => ({ default: module.SubjectManagementPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const StudyPage = lazy(() =>
  import("../pages/StudyPage")
    .then((module) => ({ default: module.StudyPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const ClassesPage = lazy(() =>
  import("../pages/ClassesPage")
    .then((module) => ({ default: module.ClassesPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const QuestionBankPage = lazy(() =>
  import("../pages/QuestionBankPage").catch(() => ({
    default: DeferredPageError,
  })),
);
const StudySetLibraryPage = lazy(() =>
  import("../pages/StudySetLibraryPage").catch(() => ({
    default: DeferredPageError,
  })),
);
const StudySetEditorPage = lazy(() =>
  import("../pages/StudySetEditorPage")
    .then((module) => ({ default: module.StudySetEditorPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const StudySetResultsPage = lazy(() =>
  import("../pages/StudySetResultsPage")
    .then((module) => ({ default: module.StudySetResultsPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const StudySetPrintPage = lazy(() =>
  import("../pages/StudySetPrintPage")
    .then((module) => ({ default: module.StudySetPrintPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const AuditPage = lazy(() =>
  import("../pages/AuditPage")
    .then((module) => ({ default: module.AuditPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const LandingPage = lazy(() =>
  import("../pages/LandingPage").then((module) => ({
    default: module.LandingPage,
  })),
);
const ChatPage = lazy(() =>
  import("../pages/ChatPage")
    .then((module) => ({ default: module.ChatPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const ResearchPage = lazy(() =>
  import("../pages/ResearchPage")
    .then((module) => ({ default: module.ResearchPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const OperationsPage = lazy(() =>
  import("../pages/OperationsPage")
    .then((module) => ({ default: module.OperationsPage }))
    .catch(() => ({ default: DeferredPageError })),
);
const AdminQualityPage = lazy(() =>
  import("../pages/AdminQualityPage")
    .then((module) => ({ default: module.AdminQualityPage }))
    .catch(() => ({ default: DeferredPageError })),
);
function DeferredRoute({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading label="Đang tải trang…" />}>
      {children}
    </Suspense>
  );
}
/** "/" shows the landing page to visitors; signed-in users go to their home. */
function HomeRoute() {
  const { currentUser, isLoading } = useAuth();
  // Wait for the session check so signed-in users never load the landing page.
  if (isLoading) return <Loading label="Đang kiểm tra phiên đăng nhập…" />;
  if (currentUser) return <Navigate to={roleHome[currentUser.role]} replace />;
  return (
    <DeferredRoute>
      <LandingPage />
    </DeferredRoute>
  );
}
function RedirectHome() {
  const { currentUser } = useAuth();
  return (
    <Navigate
      to={currentUser ? roleHome[currentUser.role] : "/login"}
      replace
    />
  );
}
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<LoginPage register />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<RoleGuard roles={["STUDENT"]} />}>
          <Route path="/student" element={<WorkspaceLayout />}>
            <Route path="account" element={<AccountPage />} />
            <Route index element={<DashboardPage />} />
            <Route path="majors" element={<MajorsBrowserPage />} />
            <Route
              path="study"
              element={
                <DeferredRoute>
                  <StudyPage />
                </DeferredRoute>
              }
            />
            <Route
              path="notebook"
              element={
                <DeferredRoute>
                  <NotebookPage />
                </DeferredRoute>
              }
            />
            <Route path="subjects" element={<SubjectsPage />} />
            <Route path="documents" element={<DocumentsPage key="all" />} />
            <Route
              path="personal-documents"
              element={<DocumentsPage key="personal" personalOnly />}
            />
            <Route
              path="ask"
              element={<ConversationsPage key="new" startNew />}
            />
            <Route
              path="conversations"
              element={<ConversationsPage key="history" />}
            />
            <Route
              path="conversations/:conversationId"
              element={
                <DeferredRoute>
                  <ChatPage />
                </DeferredRoute>
              }
            />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={["LECTURER"]} />}>
          {/* Outside the workspace layout: a bare sheet for printing. */}
          <Route
            path="/lecturer/study-sets/:studySetId/print"
            element={
              <DeferredRoute>
                <StudySetPrintPage />
              </DeferredRoute>
            }
          />
          <Route path="/lecturer" element={<WorkspaceLayout />}>
            <Route path="account" element={<AccountPage />} />
            <Route index element={<DashboardPage />} />
            <Route
              path="classes"
              element={
                <DeferredRoute>
                  <ClassesPage />
                </DeferredRoute>
              }
            />
            <Route
              path="question-bank"
              element={
                <DeferredRoute>
                  <QuestionBankPage />
                </DeferredRoute>
              }
            />
            <Route
              path="study-sets"
              element={
                <DeferredRoute>
                  <StudySetLibraryPage />
                </DeferredRoute>
              }
            />
            <Route
              path="study-sets/new"
              element={
                <DeferredRoute>
                  <StudySetEditorPage />
                </DeferredRoute>
              }
            />
            <Route
              path="study-sets/:studySetId"
              element={
                <DeferredRoute>
                  <StudySetEditorPage />
                </DeferredRoute>
              }
            />
            <Route
              path="study-sets/:studySetId/results"
              element={
                <DeferredRoute>
                  <StudySetResultsPage />
                </DeferredRoute>
              }
            />
            <Route
              path="notebook"
              element={
                <DeferredRoute>
                  <NotebookPage />
                </DeferredRoute>
              }
            />
            <Route path="subjects" element={<SubjectsPage />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route
              path="ask"
              element={<ConversationsPage key="new" startNew />}
            />
            <Route
              path="conversations"
              element={<ConversationsPage key="history" />}
            />
            <Route
              path="conversations/:conversationId"
              element={
                <DeferredRoute>
                  <ChatPage />
                </DeferredRoute>
              }
            />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={["ADMIN"]} />}>
          <Route path="/admin" element={<WorkspaceLayout />}>
            <Route
              path="quality"
              element={
                <DeferredRoute>
                  <AdminQualityPage />
                </DeferredRoute>
              }
            />
            <Route
              path="operations"
              element={
                <DeferredRoute>
                  <OperationsPage />
                </DeferredRoute>
              }
            />
            <Route path="account" element={<AccountPage />} />
            <Route index element={<AdminDashboardPage />} />
            <Route
              path="users"
              element={
                <DeferredRoute>
                  <UsersPage />
                </DeferredRoute>
              }
            />
            <Route
              path="audit"
              element={
                <DeferredRoute>
                  <AuditPage />
                </DeferredRoute>
              }
            />
            <Route
              path="research"
              element={
                <DeferredRoute>
                  <ResearchPage />
                </DeferredRoute>
              }
            />
            <Route
              path="majors"
              element={
                <DeferredRoute>
                  <MajorsPage />
                </DeferredRoute>
              }
            />
            <Route
              path="subjects"
              element={
                <DeferredRoute>
                  <SubjectManagementPage />
                </DeferredRoute>
              }
            />
            <Route path="documents" element={<DocumentsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<RedirectHome />} />
    </Routes>
  );
}
