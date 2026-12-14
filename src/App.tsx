import { useEffect } from "react";
import { installHaptics } from "./lib/haptics";
import { installAudioUnlock } from "./lib/sounds";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import useAuthStore from "./stores/authStore";
import useThemeStore, { useResolvedTheme } from "./stores/themeStore";
import ProtectedRoute from "./components/layout/ProtectedRoute";
import AppLayout from "./components/layout/AppLayout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Transactions from "./pages/Transactions";
import Services from "./pages/Services";
import Profile from "./pages/Profile";
import { Toaster } from "./components/ui/toaster";
import PublicRoute from "./components/layout/PublicRoute";
import ThemeColorSync from "./components/layout/ThemeColorSync";
import ForgotPassword from "./pages/ForgotPassword";
import SplashScreen from "./components/SplashScreen";
import ResetPassword from "./pages/ResetPassword";
import AuthConfirmed from "./pages/AuthConfirmed";
import Analytics from "./pages/Analytics";
import Reminders from "./pages/Reminders";
import Loans from "./pages/Loans";
import CreditCards from "./pages/CreditCards";
import LoanAnalysis from "./pages/LoanAnalysis";
import Investments from "./pages/Investments";
import InvestmentLineDetail from "./pages/InvestmentLineDetail";
import Privacy from "./pages/legal/Privacy";
import Terms from "./pages/legal/Terms";
import DeleteAccount from "./pages/legal/DeleteAccount";

function App() {
  const initAuth = useAuthStore((state) => state.initAuth);
  const theme = useResolvedTheme();
  const customColors = useThemeStore((state) => state.customColors);

  // Initialize auth on mount
  // Vibraciones automáticas en botones, pestañas, opciones e interruptores (lib/haptics)
  useEffect(() => {
    installHaptics();
    installAudioUnlock();
  }, []);

  useEffect(() => {
    initAuth(); // se llama UNA SOLA VEZ cuando la app monta
  }, [initAuth]);

  // Effect to apply theme
  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark", "custom");
    root.classList.add(theme);

    // Apply custom colors if theme is custom
    if (theme === "custom") {
      root.style.setProperty("--primary", customColors.primary);
      root.style.setProperty("--border", customColors.primary);
      root.style.setProperty("--ring", customColors.primary);
      root.style.setProperty("--background", customColors.background);
      root.style.setProperty("--card", customColors.background);
      root.style.setProperty("--popover", customColors.background);
      root.style.setProperty("--foreground", customColors.foreground);
      root.style.setProperty("--card-foreground", customColors.foreground);
      root.style.setProperty("--popover-foreground", customColors.foreground);
      root.style.setProperty("--muted-foreground", customColors.foreground);
      root.style.setProperty("--accent-foreground", customColors.foreground);
      root.style.setProperty("--secondary-foreground", customColors.foreground);
    } else {
      // Clear custom properties when not in custom mode
      root.style.removeProperty("--primary");
      root.style.removeProperty("--border");
      root.style.removeProperty("--ring");
      root.style.removeProperty("--background");
      root.style.removeProperty("--card");
      root.style.removeProperty("--popover");
      root.style.removeProperty("--foreground");
      root.style.removeProperty("--card-foreground");
      root.style.removeProperty("--popover-foreground");
      root.style.removeProperty("--muted-foreground");
      root.style.removeProperty("--accent-foreground");
      root.style.removeProperty("--secondary-foreground");
    }
  }, [theme, customColors]);

  return (
    <BrowserRouter>
      <ThemeColorSync />
      {/* 
        Note: AnimatePresence mode="wait" works best with unique keys on Routes. 
        However, React Router v6 Routes don't accept keys easily for transitions 
        without a location hook wrapper. The AppLayout handles the page transition animation.
       */}
      <Routes>
        <Route path="/splash" element={<SplashScreen />} />
        <Route
          path="/login"
          element={
            <PublicRoute>
              <Login />
            </PublicRoute>
          }
        />
        <Route path="/reset-password" element={<ResetPassword />} />
        {/* Sin PublicRoute: tras confirmar el usuario ya tiene sesión y debe ver la confirmación */}
        <Route path="/auth/confirmed" element={<AuthConfirmed />} />
        {/* <Route path="/login" element={<TestAuth />} /> */}
        <Route
          path="/register"
          element={
            <PublicRoute>
              <Register />
            </PublicRoute>
          }
        />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        {/* Páginas legales públicas (Google Play: política de privacidad y URL de eliminación de cuenta) */}
        <Route path="/privacidad" element={<Privacy />} />
        <Route path="/terminos" element={<Terms />} />
        <Route path="/eliminar-cuenta" element={<DeleteAccount />} />
        <Route path="/privacy" element={<Navigate to="/privacidad" replace />} />
        <Route path="/terms" element={<Navigate to="/terminos" replace />} />
        <Route path="/delete-account" element={<Navigate to="/eliminar-cuenta" replace />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Home />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="accounts" element={<Analytics />} />
          <Route path="services" element={<Services />} />
          <Route path="profile" element={<Profile />} />
          <Route path="reminders" element={<Reminders />} />
          <Route path="loans" element={<Loans />} />
          <Route path="cards" element={<CreditCards />} />
          <Route path="loans/:id/analysis" element={<LoanAnalysis />} />
          <Route path="investments" element={<Investments />} />
          <Route path="investments/:lineId" element={<InvestmentLineDetail />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
    </BrowserRouter>
  );
}

export default App;
