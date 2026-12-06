import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import AdminDashboard from "./pages/AdminDashboard";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import StudentDashboard from "./pages/StudentDashboard";
import TeacherDashboard from "./pages/TeacherDashboard";

function RoleGuard({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="auth-shell">
        <div className="card muted">Loading {role} portal...</div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to={`/login/${role}`} replace />;
  }
  if (user.role !== role) {
    return <Navigate to={`/${user.role}`} replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />

          {/* Separate Role Login Routes */}
          <Route path="/login/student" element={<LoginPage role="student" />} />
          <Route path="/login/teacher" element={<LoginPage role="teacher" />} />
          <Route path="/login/admin" element={<LoginPage role="admin" />} />

          {/* Protected Role Dashboards */}
          <Route
            path="/student"
            element={
              <RoleGuard role="student">
                <StudentDashboard />
              </RoleGuard>
            }
          />
          <Route
            path="/teacher"
            element={
              <RoleGuard role="teacher">
                <TeacherDashboard />
              </RoleGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleGuard role="admin">
                <AdminDashboard />
              </RoleGuard>
            }
          />

          {/* Compatibility redirects */}
          <Route path="/student.html" element={<Navigate to="/student" replace />} />
          <Route path="/teacher.html" element={<Navigate to="/teacher" replace />} />
          <Route path="/admin.html" element={<Navigate to="/admin" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
