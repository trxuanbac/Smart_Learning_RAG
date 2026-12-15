import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Lock,
  Mail,
  SearchCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { Button } from "../components/ui/Button";
import { ErrorNotice } from "../components/ui/Feedback";
import { authApi } from "../api/authApi";
import { ApiError } from "../api/http";
import { DemoRoleBar } from "../components/auth/DemoRoleBar";
import { GoogleSignIn } from "../components/auth/GoogleSignIn";
import { ThemeToggle } from "../components/ThemeToggle";
import { AnswerLanguageSwitcher } from "../components/AnswerLanguageSwitcher";
import { usePlayWhenVisible } from "../hooks/usePlayWhenVisible";

export function LoginPage({ register = false }: { register?: boolean }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const showcase = useRef<HTMLDivElement>(null);
  usePlayWhenVisible(showcase);
  const [pending, setPending] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState("");
  const fullNameId = useId();
  const emailId = useId();
  const passwordId = useId();

  if (auth.currentUser)
    return <Navigate to={roleHome[auth.currentUser.role]} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNeedsVerification(false);
    const data = new FormData(event.currentTarget);
    try {
      if (register)
        await authApi.register(
          String(data.get("full_name")),
          String(data.get("email")),
          String(data.get("password")),
        );
      const user = await auth.login(
        String(data.get("email")),
        String(data.get("password")),
      );
      navigate(roleHome[user.role], { replace: true });
    } catch (failure) {
      setNeedsVerification(
        failure instanceof ApiError && failure.status === 403,
      );
      setError(
        failure instanceof Error ? failure.message : "Không đăng nhập được.",
      );
    } finally {
      setPending(false);
    }
  }

  const strengthLevel =
    passwordDraft.length === 0
      ? 0
      : passwordDraft.length < 6
        ? 1
        : passwordDraft.length < 10
          ? 2
          : passwordDraft.length < 14
            ? 3
            : 4;
  const strengthReady = passwordDraft.length >= 10;

  return (
    <main className="auth-page">
      <div className="auth-floating-toolbar">
        <AnswerLanguageSwitcher />
        <ThemeToggle />
      </div>
      <section className="auth-intro">
        <Link to="/login" className="brand">
          <span className="brand-mark">
            <BookOpen size={21} />
          </span>
          <span>
            Smart Learning RAG
            <span className="brand-subtitle">
              Không gian học tập có dẫn chứng
            </span>
          </span>
        </Link>

        <div className="auth-intro-main">
          <p className="eyebrow">HỎI ĐÁP HỌC LIỆU CÓ KIỂM CHỨNG</p>
          <h1>
            Hiểu sâu kiến thức.
            <br />
            <span className="auth-highlight">Đối chiếu tận trang nguồn.</span>
          </h1>
          <p className="auth-intro-lead">
            Đặt câu hỏi tự nhiên hoặc tóm tắt giáo trình PDF, Word. Mọi câu trả
            lời đều gắn định danh đoạn trích thực tế để bạn mở đúng vị trí gốc
            và tự kiểm chứng.
          </p>

          <div
            ref={showcase}
            className="auth-showcase-card auth-showcase-live"
            aria-label="Minh họa luồng đối chiếu nguồn RAG"
          >
            <div className="auth-showcase-header">
              <span className="flex items-center gap-1.5">
                <Sparkles
                  size={13}
                  className="text-primary"
                  aria-hidden="true"
                />
                Minh họa trả lời bám nguồn
              </span>
              <span className="auth-showcase-badge">
                <CheckCircle2 size={12} aria-hidden="true" />
                Đã xác thực chunk_id
              </span>
            </div>
            <div className="auth-showcase-question">
              Cơ chế cấp phát IP động của DHCP hoạt động qua mấy bước?
            </div>
            <ol className="auth-showcase-progress" aria-hidden="true">
              <li>Tìm nguồn</li>
              <li>Viết câu trả lời</li>
              <li>Kiểm chứng trích dẫn</li>
            </ol>
            <p className="auth-showcase-answer">
              Tiến trình cấp phát gồm 4 bản tin tuần tự <strong>DORA</strong>:
              Discover, Offer, Request và Acknowledge giữa máy trạm với máy chủ
              DHCP
              <span className="auth-showcase-cite">
                <FileText size={11} aria-hidden="true" />
                Trang 18
              </span>
              .
            </p>
            <div className="auth-showcase-source">
              <span className="flex items-center gap-2 min-w-0">
                <FileText
                  size={14}
                  className="text-primary shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate font-medium">
                  Chương 2 — Cấu hình dịch vụ mạng.pdf · Trang 18
                </span>
              </span>
              <span className="auth-showcase-score">
                <span>0.89</span>
                <span className="auth-showcase-meter" aria-hidden="true">
                  <span />
                </span>
              </span>
            </div>
          </div>

          <div className="auth-pillars">
            <span className="auth-pillar">
              <SearchCheck size={14} aria-hidden="true" />
              Hybrid Vector + BM25
            </span>
            <span className="auth-pillar">
              <FileCheck2 size={14} aria-hidden="true" />
              PDF &amp; Word nguyên bản
            </span>
            <span className="auth-pillar">
              <BookOpen size={14} aria-hidden="true" />
              Song ngữ Việt · Anh
            </span>
          </div>
        </div>

        <p className="muted text-xs">
          Hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và RAG
        </p>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form">
          <nav
            className="auth-mode-switch"
            aria-label="Chuyển chế độ đăng nhập hoặc đăng ký"
          >
            <Link
              to="/login"
              className={`auth-mode-link${!register ? " active" : ""}`}
              aria-current={!register ? "page" : undefined}
            >
              Đăng nhập
            </Link>
            <Link
              to="/register"
              className={`auth-mode-link${register ? " active" : ""}`}
              aria-current={register ? "page" : undefined}
            >
              Đăng ký mới
            </Link>
          </nav>

          <div className="auth-heading-group">
            <p className="eyebrow">SMART LEARNING RAG</p>
            <h2>
              {register ? "Tạo tài khoản sinh viên" : "Chào mừng trở lại"}
            </h2>
            <p className="muted">
              {register
                ? "Bắt đầu quản lý tài liệu và hỏi đáp có nguồn đối chiếu."
                : "Đăng nhập để tiếp tục không gian học tập của bạn."}
            </p>
          </div>

          {auth.sessionNotice === "password-changed" && (
            <p role="status" className="account-success">
              Đã đổi mật khẩu. Vui lòng đăng nhập lại.
            </p>
          )}

          <DemoRoleBar
            disabled={pending || googleBusy}
            onBusyChange={setDemoBusy}
            onAuthenticated={(user) =>
              navigate(roleHome[user.role], { replace: true })
            }
          />

          <GoogleSignIn
            disabled={pending || demoBusy}
            onBusyChange={setGoogleBusy}
            onAuthenticated={(user) =>
              navigate(roleHome[user.role], { replace: true })
            }
          />

          <div className="auth-divider">
            <span>hoặc dùng email</span>
          </div>

          <form
            onSubmit={submit}
            className="grid gap-4"
            aria-label={register ? "Đăng ký" : "Đăng nhập"}
          >
            {error && <ErrorNotice message={error} />}
            {needsVerification && (
              <Link className="text-link text-sm" to="/verify-email">
                Yêu cầu email xác minh
              </Link>
            )}

            <fieldset disabled={pending || googleBusy || demoBusy}>
              {register && (
                <div className="auth-field">
                  <label htmlFor={fullNameId}>Họ và tên</label>
                  <div className="auth-input-wrap">
                    <User
                      size={16}
                      className="auth-input-icon"
                      aria-hidden="true"
                    />
                    <input
                      id={fullNameId}
                      name="full_name"
                      autoComplete="name"
                      placeholder="Nguyễn Văn A"
                      required
                      maxLength={200}
                    />
                  </div>
                </div>
              )}

              <div className="auth-field">
                <label htmlFor={emailId}>Email</label>
                <div className="auth-input-wrap">
                  <Mail
                    size={16}
                    className="auth-input-icon"
                    aria-hidden="true"
                  />
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="ban@truong.edu.vn"
                  />
                </div>
              </div>

              <div className="auth-field">
                <div className="auth-field-header">
                  <label htmlFor={passwordId}>Mật khẩu</label>
                  {!register && (
                    <Link className="text-link text-xs" to="/forgot-password">
                      Quên mật khẩu?
                    </Link>
                  )}
                </div>
                <div className="auth-input-wrap has-trailing">
                  <Lock
                    size={16}
                    className="auth-input-icon"
                    aria-hidden="true"
                  />
                  <input
                    id={passwordId}
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    required
                    minLength={register ? 10 : 1}
                    maxLength={128}
                    placeholder={
                      register ? "Tối thiểu 10 ký tự" : "Nhập mật khẩu của bạn"
                    }
                    onChange={(event) => setPasswordDraft(event.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? (
                      <EyeOff size={16} aria-hidden="true" />
                    ) : (
                      <Eye size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {register && (
                  <div className="password-strength">
                    <div className="password-strength-bars" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`password-strength-bar${
                            strengthLevel >= step
                              ? ` filled ${strengthReady ? "ready" : "weak"}`
                              : ""
                          }`}
                        />
                      ))}
                    </div>
                    <div className="password-strength-meta">
                      <span>
                        Tối thiểu 10 ký tự. Tài khoản mới có vai trò sinh viên.
                      </span>
                      <span>{passwordDraft.length}/10+</span>
                    </div>
                  </div>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={pending || googleBusy || demoBusy}
              >
                {pending
                  ? "Đang xử lý…"
                  : register
                    ? "Tạo tài khoản"
                    : "Đăng nhập"}
                <ArrowRight size={16} />
              </Button>
            </fieldset>
          </form>

          <p className="text-sm muted text-center">
            {register ? "Đã có tài khoản?" : "Chưa có tài khoản?"}{" "}
            <Link className="text-link" to={register ? "/login" : "/register"}>
              {register ? "Đăng nhập" : "Đăng ký sinh viên"}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
