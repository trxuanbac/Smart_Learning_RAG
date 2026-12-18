import type { ReactNode } from "react";
import { BrandLogo } from "../icons/BrandLogo";
import { Link } from "react-router-dom";
import { SiteHeader } from "../landing/SiteHeader";
import "../../styles/account.css";

export function RecoveryLayout({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader showAuthLinks={false} />
      <main className="recovery-page">
        <div className="recovery-shell">
          <Link to="/login" className="brand">
            <span className="brand-mark brand-mark-logo">
              <BrandLogo size={34} />
            </span>
            <span>
              Smart Learning RAG
              <span className="brand-subtitle">Không gian học tập</span>
            </span>
          </Link>
          <section className="recovery-panel" aria-labelledby="recovery-title">
            <header>
              <h1 id="recovery-title">{title}</h1>
              <p className="muted">{description}</p>
            </header>
            {children}
            <Link to="/login" className="text-link">
              Quay lại đăng nhập
            </Link>
          </section>
        </div>
      </main>
    </>
  );
}
