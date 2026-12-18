import { ArrowRight } from "lucide-react";
import { BrandLogo } from "../icons/BrandLogo";
import { Link } from "react-router-dom";
import { AnswerLanguageSwitcher } from "../AnswerLanguageSwitcher";
import { ThemeToggle } from "../ThemeToggle";

/**
 * Public header for the pages before sign-in: brand, section links (landing
 * only), language and theme, then "Đăng nhập" and the yellow "Vào học ngay".
 */
export function SiteHeader({
  sections = false,
  showAuthLinks = true,
}: {
  sections?: boolean;
  showAuthLinks?: boolean;
}) {
  return (
    <header className="site-header">
      <Link to="/" className="brand site-brand">
        <span className="brand-mark brand-mark-logo">
          <BrandLogo size={38} />
        </span>
        <span>Smart Learning RAG</span>
      </Link>
      {sections && (
        <nav className="site-sections" aria-label="Các phần của trang">
          <a href="#tinh-nang">Tính năng</a>
          <a href="#cach-hoat-dong">Cách hoạt động</a>
          <a href="#vi-sao">Vì sao dùng</a>
        </nav>
      )}
      <div className="site-actions">
        <AnswerLanguageSwitcher />
        <ThemeToggle />
        {showAuthLinks && (
          <>
            <Link to="/login" className="site-button site-button-outline">
              Đăng nhập
            </Link>
            <Link to="/register" className="site-button site-button-yellow">
              Vào học ngay
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
