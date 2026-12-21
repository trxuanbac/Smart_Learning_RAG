import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import {
  BilingualIcon,
  HybridSearchIcon,
  PdfIcon,
} from "../components/icons/TopicIcons";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { Button } from "../components/ui/Button";
import { ErrorNotice } from "../components/ui/Feedback";
import { authApi } from "../api/authApi";
import { ApiError } from "../api/http";
import { DemoRoleBar } from "../components/auth/DemoRoleBar";
import { GoogleSignIn } from "../components/auth/GoogleSignIn";
import { SiteHeader } from "../components/landing/SiteHeader";
import { Mascot } from "../components/landing/Mascot";
import { Sticker } from "../components/landing/Sticker";
import { useCardTilt } from "../components/auth/useCardTilt";
import "./auth-card.css";

export function LoginPage({ register = false }: { register?: boolean }) {
  const auth = useAuth();
  const navigate = useNavigate();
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
  const tilt = useCardTilt<HTMLDivElement>();
  const cardRef = useRef<HTMLDivElement>(null);
  const firstMode = useRef(register);

  // Switching Đăng nhập ↔ Đăng ký turns the card like a page, without
  // remounting it (the Google button keeps its frame).
  useEffect(() => {
    const card = cardRef.current;
    if (firstMode.current === register) return;
    firstMode.current = register;
    if (
      !card ||
      typeof card.animate !== "function" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    card.animate(
      [
        { rotate: `y ${register ? -16 : 16}deg`, translate: "0 6px" },
        { rotate: "y 0deg", translate: "0 0" },
      ],
      { duration: 520, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.25)" },
    );
  }, [register]);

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
    <div className="auth-shell">
      <SiteHeader showAuthLinks={false} />
      <DemoRoleBar
        disabled={pending || googleBusy}
        onBusyChange={setDemoBusy}
        onAuthenticated={(user) =>
          navigate(roleHome[user.role], { replace: true })
        }
      />
      <main className="auth-page">
        <section className="auth-intro">
          <Sticker kind="chat" className="auth-sticker a1" />
          <Sticker kind="search" className="auth-sticker a2" />
          <div className="auth-intro-main">
            <p className="eyebrow">HỎI ĐÁP HỌC LIỆU CÓ KIỂM CHỨNG</p>
            <h1>
              Hiểu sâu kiến thức.
              <br />
              <span className="auth-highlight">Đối chiếu tận trang nguồn.</span>
            </h1>
            <p className="auth-intro-lead">
              Đặt câu hỏi tự nhiên hoặc tóm tắt giáo trình PDF, Word. Mọi câu
              trả lời đều gắn định danh đoạn trích thực tế để bạn mở đúng vị trí
              gốc và tự kiểm chứng.
            </p>
            <div className="auth-welcome">
              <div className="auth-welcome-art">
                <Mascot pose={register ? "cheer" : "wave"} />
              </div>
              <p className="auth-welcome-bubble">
                {register
                  ? "Chào bạn mới! Tạo tài khoản là hỏi được giáo trình ngay."
                  : "Chào bạn! Đăng nhập để hỏi tiếp giáo trình nhé."}
              </p>
            </div>
            <ul className="auth-pillars">
              <li className="auth-pillar ti-host">
                <HybridSearchIcon size={17} />
                Tìm kiếm lai Vector + BM25
              </li>
              <li className="auth-pillar ti-host">
                <PdfIcon size={17} />
                Đọc PDF &amp; Word nguyên bản
              </li>
              <li className="auth-pillar ti-host">
                <BilingualIcon size={17} />
                Song ngữ Việt · Anh
              </li>
            </ul>
          </div>
        </section>

        <section className="auth-form-panel">
          <div
            className="auth-stage"
            ref={tilt.ref}
            onPointerMove={tilt.onPointerMove}
            onPointerLeave={tilt.onPointerLeave}
          >
            <span className="auth-sheet auth-sheet-back" aria-hidden="true" />
            <span className="auth-sheet auth-sheet-mid" aria-hidden="true" />
            <div
              className="auth-form auth-card3d"
              ref={cardRef}
              data-mode={register ? "register" : "login"}
            >
              <span className="auth-card-tape" aria-hidden="true" />
              <span className="auth-card-shine" aria-hidden="true" />
              <nav
                className="auth-mode-switch"
                data-mode={register ? "register" : "login"}
                aria-label="Chuyển chế độ đăng nhập hoặc đăng ký"
              >
                <span className="auth-mode-thumb" aria-hidden="true" />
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
              {auth.sessionNotice === "signed-out-everywhere" && (
                <p role="status" className="account-success">
                  Đã đăng xuất khỏi mọi thiết bị. Vui lòng đăng nhập lại.
                </p>
              )}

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
                        <Link
                          className="text-link text-xs"
                          to="/forgot-password"
                        >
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
                          register
                            ? "Tối thiểu 10 ký tự"
                            : "Nhập mật khẩu của bạn"
                        }
                        onChange={(event) =>
                          setPasswordDraft(event.target.value)
                        }
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        aria-label={
                          showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                        }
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
                        <div
                          className="password-strength-bars"
                          aria-hidden="true"
                        >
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
                            Tối thiểu 10 ký tự. Tài khoản mới có vai trò sinh
                            viên.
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
                <Link
                  className="text-link"
                  to={register ? "/login" : "/register"}
                >
                  {register ? "Đăng nhập" : "Đăng ký sinh viên"}
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
