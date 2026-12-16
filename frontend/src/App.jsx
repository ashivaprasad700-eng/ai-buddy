import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useProfile } from "./context/ProfileContext";
import AuthPage from "./pages/AuthPage";
import ChatPage from "./pages/ChatPage";
import OnboardingPage from "./pages/OnboardingPage";
import MemoryPage from "./pages/MemoryPage";
import ConstellationPage from "./pages/ConstellationPage";
import ProfilePage from "./pages/ProfilePage";
import StudyPage from "./pages/StudyPage";
import ReflectionPage from "./pages/ReflectionPage";

function Splash() {
  return <div className="splash">Waking Nova up…</div>;
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  const { profile, loaded } = useProfile();
  const location = useLocation();

  if (loading) return <Splash />;
  if (!user) return <Navigate to="/auth" replace />;
  if (!loaded) return <Splash />;

  if (profile && !profile.onboarded && location.pathname !== "/onboarding") {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/onboarding" element={<Protected><OnboardingPage /></Protected>} />
      <Route path="/memory" element={<Protected><MemoryPage /></Protected>} />
      <Route path="/constellation" element={<Protected><ConstellationPage /></Protected>} />
      <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
      <Route path="/study" element={<Protected><StudyPage /></Protected>} />
      <Route path="/reflection" element={<Protected><ReflectionPage /></Protected>} />
      <Route path="/chat/:chatId?" element={<Protected><ChatPage /></Protected>} />
      <Route path="*" element={<Navigate to="/chat" replace />} />
    </Routes>
  );
}