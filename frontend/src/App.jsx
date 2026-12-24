import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import LiveMatch from "./pages/LiveMatch";
import Login from "./pages/Login";
import Register from "./pages/Register";
import AdminDashboard from "./pages/AdminDashboard";

function AppShell() {
  const location = useLocation();
  const isDashboardRoute =
    location.pathname === "/live" ||
    location.pathname.startsWith("/matches/");

  if (isDashboardRoute) {
    return (
      <div className="min-h-[100dvh] bg-kb-bg text-kb-text">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-kb-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-kb-accent-fg focus:shadow-lg"
        >
          Skip to main content
        </a>
        <Routes>
          <Route path="/live" element={<LiveMatch />} />
          <Route path="/matches/:id" element={<LiveMatch />} />
        </Routes>
      </div>
    );
  }

  return (
    <div className="kb-theme-surface flex min-h-[100dvh] flex-col overflow-x-hidden bg-kb-bg text-kb-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-kb-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-kb-accent-fg focus:shadow-lg"
      >
        Skip to main content
      </a>
      <Navbar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute requireAdmin>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Home />} />
      </Routes>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
