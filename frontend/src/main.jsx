import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "katex/dist/katex.min.css";
import "./styles/voice.css";
import "./styles/variables.css";
import "./styles/global.css";
import "./styles/orb.css";
import "./styles/auth.css";
import "./styles/sidebar.css";
import "./styles/chat.css";
import "./styles/components.css";
import "./styles/onboarding.css";
import "./styles/memory.css";
import "./styles/constellation.css";
import "./styles/profile.css";
import "./styles/voice.css";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext";
import { ProfileProvider } from "./context/ProfileContext";
import { MemoryProvider } from "./context/MemoryContext";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ProfileProvider>
          <MemoryProvider>
            <App />
          </MemoryProvider>
        </ProfileProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);