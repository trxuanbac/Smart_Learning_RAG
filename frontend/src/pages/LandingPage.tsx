import {
  ArrowRight,
  ArrowUp,
  Brain,
  FileText,
  Layers,
  ListChecks,
} from "lucide-react";
import {
  BilingualIcon,
  BookFlipIcon,
  CitationIcon,
  HybridSearchIcon,
  PdfIcon,
  VerifyIcon,
} from "../components/icons/TopicIcons";
import { Link } from "react-router-dom";
import { AuthShowcase } from "../components/landing/AuthShowcase";
import { Mascot, type MascotPose } from "../components/landing/Mascot";
import { SiteHeader } from "../components/landing/SiteHeader";
import { Sticker } from "../components/landing/Sticker";
import "./landing.css";

const chips = [
  { icon: PdfIcon, label: "Giáo trình PDF" },
  { icon: FileText, label: "Bài giảng Word" },
  { icon: CitationIcon, label: "Trích dẫn trang 18" },
  { icon: HybridSearchIcon, label: "Vector + BM25" },
  { icon: Layers, label: "Tóm tắt chương" },
  { icon: ListChecks, label: "Trắc nghiệm" },
  { icon: Brain, label: "Thẻ nhớ" },
  { icon: BilingualIcon, label: "Việt · Anh" },
  { icon: BookFlipIcon, label: "Hỏi theo môn học" },
  { icon: VerifyIcon, label: "Kiểm chứng trích dẫn" },
];

const story: {
  bad: string;
  badNote: string;
  badPose: MascotPose;
  good: string;
  goodNote: string;
  goodPose: MascotPose;
  tone: "peach" | "cream" | "yellow";
}[] = [
  {
    bad: "Đừng lật từng trang để tìm. Mất thời gian lắm!",
    badNote: "Thay vì dò hết 200 trang giáo trình…",
    badPose: "sad",
    good: "Hỏi một câu, mở đúng trang nguồn. Nhanh mà!",
    goodNote: "…hỏi thẳng, rồi bấm trích dẫn để tới trang 18.",
    goodPose: "cheer",
    tone: "yellow",
  },
  {
    bad: "Đừng tin AI một cách mù quáng. Rủi ro lắm!",
    badNote: "Thay vì chép câu trả lời không rõ từ đâu…",
    badPose: "think",
    good: "Câu nào cũng có nguồn kiểm chứng được. Yên tâm!",
    goodNote: "…mỗi ý gắn đoạn trích thật trong tài liệu của bạn.",
    goodPose: "read",
    tone: "cream",
  },
  {
    bad: "Đừng ôn thuộc lòng một mình. Chán lắm!",
    badNote: "Thay vì đọc đi đọc lại cả chương…",
    badPose: "sad",
    good: "Ôn bằng trắc nghiệm và thẻ nhớ. Vui hơn hẳn!",
    goodNote: "…tạo câu hỏi ngay từ chính giáo trình đang học.",
    goodPose: "wave",
    tone: "peach",
  },
];

function Marquee({ reverse = false }: { reverse?: boolean }) {
  const row = [...chips, ...chips];
  return (
    <div className={`landing-marquee${reverse ? " reverse" : ""}`}>
      <div className="landing-marquee-track">
        {row.map((chip, index) => (
          <span
            className="landing-chip ti-host"
            key={`${chip.label}-${index}`}
            aria-hidden={index >= chips.length ? "true" : undefined}
          >
            <chip.icon size={16} aria-hidden="true" />
            {chip.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Public landing page at "/" for visitors who have not signed in. */
export function LandingPage() {
  return (
    <div className="landing">
      <SiteHeader sections />
      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <Sticker kind="bulb" className="hero-sticker s1" />
          <Sticker kind="chat" className="hero-sticker s2" />
          <Sticker kind="book" className="hero-sticker s3" />
          <Sticker kind="search" className="hero-sticker s4" />
          <Sticker kind="quiz" className="hero-sticker s5" />
          <h1 id="landing-title">
            Hỏi giáo trình,
            <br />
            <span className="landing-highlight">có nguồn hẳn hoi.</span>
          </h1>
          <p className="landing-lead">
            Tải PDF hoặc Word lên, đặt câu hỏi bằng tiếng Việt. Mỗi câu trả lời
            đều chỉ đúng trang, đúng đoạn để bạn tự kiểm chứng.
          </p>
          <div className="landing-cta">
            <Link to="/login" className="site-button site-button-brown">
              Bắt đầu học
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link to="/register" className="landing-ask">
              <span>Tạo tài khoản sinh viên miễn phí</span>
              <span className="landing-ask-icon">
                <ArrowUp size={16} aria-hidden="true" />
              </span>
            </Link>
          </div>
          <p className="landing-note">
            Có sẵn tài khoản demo cho sinh viên, giảng viên và quản trị.
          </p>
          <div className="landing-demo">
            <AuthShowcase />
          </div>
        </section>

        <section
          id="tinh-nang"
          className="landing-section"
          aria-labelledby="features-title"
        >
          <h2 id="features-title">Học bằng tài liệu của chính bạn</h2>
          <div className="landing-features">
            <article className="landing-card wide">
              <h3>Trích dẫn tận trang</h3>
              <p>
                Câu trả lời gắn số trích dẫn. Bấm vào là mở đúng trang PDF hoặc
                đoạn Word, đoạn được dùng sáng lên.
              </p>
              <div className="feature-answer" aria-hidden="true">
                <p>
                  DHCP cấp địa chỉ qua 4 bước <strong>DORA</strong>
                  <span className="feature-cite">1</span> và có thời hạn thuê
                  <span className="feature-cite">2</span>.
                </p>
                <span className="feature-source">
                  <PdfIcon size={15} /> Chương 2.pdf · Trang 18
                </span>
              </div>
            </article>
            <article className="landing-card">
              <h3>PDF &amp; Word nguyên bản</h3>
              <p>Đọc tài liệu đúng như bản gốc, giữ số trang khi trả lời.</p>
              <div className="feature-files" aria-hidden="true">
                <span className="file-tag pdf">PDF</span>
                <span className="file-tag docx">DOCX</span>
                <span className="file-tag ok">Sẵn sàng</span>
              </div>
            </article>
            <article className="landing-card">
              <h3>Tìm kiếm lai</h3>
              <p>Kết hợp tìm theo nghĩa và theo từ khoá, rồi xếp hạng lại.</p>
              <div className="feature-bars" aria-hidden="true">
                <span>
                  Vector <i style={{ width: "82%" }} />
                </span>
                <span>
                  BM25 <i style={{ width: "64%" }} />
                </span>
                <span className="rrf">
                  RRF <i style={{ width: "92%" }} />
                </span>
              </div>
            </article>
            <article className="landing-card wide">
              <h3>Ôn tập ngay trong hội thoại</h3>
              <p>
                Tạo trắc nghiệm và thẻ nhớ từ đúng phạm vi bạn đang hỏi, có đáp
                án và giải thích.
              </p>
              <div className="feature-quiz" aria-hidden="true">
                <span>A. Discover</span>
                <span className="picked">B. Offer ✓</span>
                <span>C. Release</span>
              </div>
            </article>
          </div>
        </section>

        <section className="landing-band" aria-label="Những gì bạn làm được">
          <Marquee />
          <Marquee reverse />
        </section>

        <section
          id="vi-sao"
          className="landing-section"
          aria-labelledby="why-title"
        >
          <h2 id="why-title">Học thông minh hơn, không phải chăm hơn</h2>
          <div className="landing-story">
            {story.map((item) => (
              <div className="story-row" key={item.bad}>
                <div className="story-panel">
                  <p className="story-line">{item.bad}</p>
                  <figure className="story-art" data-tone="muted">
                    <span className="story-note">{item.badNote}</span>
                    <Mascot pose={item.badPose} />
                  </figure>
                </div>
                <div className="story-panel">
                  <figure className="story-art" data-tone={item.tone}>
                    <span className="story-note">{item.goodNote}</span>
                    <Mascot pose={item.goodPose} />
                  </figure>
                  <p className="story-line">{item.good}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          id="cach-hoat-dong"
          className="landing-section"
          aria-labelledby="how-title"
        >
          <h2 id="how-title">Ba bước là có câu trả lời</h2>
          <ol className="landing-steps">
            <li>
              <span className="step-number">1</span>
              <h3>Chọn tài liệu</h3>
              <p>Một giáo trình, cả môn học hoặc tài liệu riêng của bạn.</p>
            </li>
            <li>
              <span className="step-number">2</span>
              <h3>Đặt câu hỏi</h3>
              <p>Hỏi tự nhiên, hoặc nhờ tóm tắt cả chương.</p>
            </li>
            <li>
              <span className="step-number">3</span>
              <h3>Bấm trích dẫn</h3>
              <p>Mở đúng trang nguồn và tự kiểm chứng.</p>
            </li>
          </ol>
        </section>

        <section className="landing-closing" aria-labelledby="closing-title">
          <div>
            <h2 id="closing-title">
              Giáo trình của bạn,
              <br />
              giờ biết trả lời.
            </h2>
            <p>
              Chào bạn, mình là Sách! Đăng nhập để hỏi thử một câu trên tài liệu
              mẫu nhé.
            </p>
            <Link to="/login" className="site-button site-button-brown">
              Đăng nhập để thử
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
          <div className="closing-art">
            <span className="closing-bubble">Hỏi mình đi!</span>
            <Mascot pose="wave" />
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <div>
          <strong>Smart Learning RAG</strong>
          <p>
            Hệ thống hỏi đáp thông minh trên tài liệu học tập ứng dụng LLM và
            RAG.
          </p>
        </div>
        <nav aria-label="Liên kết cuối trang">
          <Link to="/login">Đăng nhập</Link>
          <Link to="/register">Đăng ký sinh viên</Link>
        </nav>
      </footer>
    </div>
  );
}
