import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
// Self-hosted fonts (Vietnamese subset included): no request to Google Fonts,
// so the app also works offline, e.g. during the defense demo.
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/600.css";
import "@fontsource/roboto/700.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./styles.css";
import "./styles/dark-theme.css";
import "./styles/product-theme.css";
import "./styles/warm-theme.css";
import "./styles/site.css";
import "./styles/animated-icons.css";
import "./styles/topic-icons.css";
import "./styles/brand-logo.css";
import "./styles/dialogs.css";
import "./utils/themeStore";
import { installRipple } from "./utils/ripple";
installRipple();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
