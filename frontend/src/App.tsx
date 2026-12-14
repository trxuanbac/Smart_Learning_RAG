import { BrowserRouter } from "react-router-dom";
import { AnswerLanguageProvider } from "./contexts/AnswerLanguageContext";
import { AuthProvider } from "./contexts/AuthContext";
import { AppRoutes } from "./routes/AppRoutes";
export function App() {
  return (
    <AnswerLanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </AnswerLanguageProvider>
  );
}
