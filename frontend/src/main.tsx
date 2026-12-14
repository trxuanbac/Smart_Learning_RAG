import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
// Self-hosted fonts (Vietnamese subset included): no request to Google Fonts,
// so the app also works offline, e.g. during the defense demo.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./styles.css";
import "./styles/dark-theme.css";
import "./styles/product-theme.css";
import "./utils/themeStore";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
