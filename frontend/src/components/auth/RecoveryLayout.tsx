import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "../landing/SiteHeader";
import { useCardTilt } from "./useCardTilt";
import "../../styles/account.css";
import "../../pages/auth-card.css";

/**
 * Forgot / reset password and verify email: the same 3D paper card as the
 * sign-in page (stack of sheets, tape, tilt toward the pointer), with a small
 * drawing on top that says what the page is for.
 */
export function RecoveryLayout({
  title,
  description,
  art,
  children,
}: {
  title: string;
  description: string;
  art?: ReactNode;
  children: ReactNode;
}) {
  const tilt = useCardTilt<HTMLDivElement>();
  return (
    <div className="auth-shell recovery-shell-page">
      <SiteHeader showAuthLinks={false} />
      <main className="recovery-page">
        <div className="recovery-shell">
          <div
            className="auth-stage"
            ref={tilt.ref}
            onPointerMove={tilt.onPointerMove}
            onPointerLeave={tilt.onPointerLeave}
          >
            <span className="auth-sheet auth-sheet-back" aria-hidden="true" />
            <span className="auth-sheet auth-sheet-mid" aria-hidden="true" />
            <section
              className="recovery-panel auth-card3d"
              aria-labelledby="recovery-title"
            >
              <span className="auth-card-tape" aria-hidden="true" />
              <span className="auth-card-shine" aria-hidden="true" />
              {art && (
                <div className="recovery-art" aria-hidden="true">
                  {art}
                </div>
              )}
              <header>
                <h1 id="recovery-title">{title}</h1>
                <p className="muted">{description}</p>
              </header>
              {children}
              <Link to="/login" className="text-link recovery-back">
                <ArrowLeft size={15} aria-hidden="true" />
                Quay lại đăng nhập
              </Link>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
