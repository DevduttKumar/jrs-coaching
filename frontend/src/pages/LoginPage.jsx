import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ROLE_META = {
  student: {
    badge: "Student Portal",
    badgeClass: "badge-student",
    title: "Student Sign In",
    subtitle: "Access your live classes, recorded lectures, and batch alert notifications.",
    btnClass: "btn-primary",
    btnText: "Sign In to Student Dashboard",
    demoLabel: "Demo Student Account",
    demoEmail: "rohan.student@apexcoaching.edu",
    demoPass: "Student@123",
    allowSignup: true,
    note: "",
  },
  teacher: {
    badge: "Teacher Portal",
    badgeClass: "badge-teacher",
    title: "Faculty & Teacher Sign In",
    subtitle: "Host live classes, record & upload video lectures, and broadcast live alerts to students.",
    btnClass: "btn-success",
    btnText: "Sign In to Teacher Dashboard",
    demoLabel: "Demo Teacher Account",
    demoEmail: "arjun.teacher@apexcoaching.edu",
    demoPass: "Teacher@123",
    allowSignup: false,
    note: "Note: Teacher accounts are provisioned by the Institute Admin. Student or Admin credentials will not work on this portal.",
  },
  admin: {
    badge: "Admin Console",
    badgeClass: "badge-admin",
    title: "Administrator Sign In",
    subtitle: "Manage teachers, students, courses, live class monitoring, recordings, and global live alerts.",
    btnClass: "btn-warning",
    btnText: "Sign In to Admin Console",
    demoLabel: "Demo Admin Account",
    demoEmail: "admin@apexcoaching.edu",
    demoPass: "Admin@123",
    allowSignup: false,
    note: "Restricted portal: only Administrator accounts are authorized here.",
  },
};

export default function LoginPage({ role }) {
  const meta = ROLE_META[role];
  const { user, login, registerStudent } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError("");
    setTab("login");
    setEmail("");
    setPassword("");
  }, [role]);

  useEffect(() => {
    if (user && user.role === role) {
      navigate(`/${role}`, { replace: true });
    }
  }, [user, role, navigate]);

  async function handleLoginSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const signedIn = await login({
        email: email.trim(),
        password,
        expectedRole: role,
      });
      navigate(`/${signedIn.role}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await registerStudent({
        name: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
      });
      navigate("/student");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">AH</span>
            <span>Apex Horizon Coaching</span>
          </Link>
          <nav className="nav-actions">
            <Link to="/" className="btn btn-secondary btn-sm">
              Home
            </Link>
            {role !== "student" && (
              <Link to="/login/student" className="btn btn-secondary btn-sm">
                Student Login
              </Link>
            )}
            {role !== "teacher" && (
              <Link to="/login/teacher" className="btn btn-secondary btn-sm">
                Teacher Login
              </Link>
            )}
            {role !== "admin" && (
              <Link to="/login/admin" className="btn btn-secondary btn-sm">
                Admin Login
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="auth-shell">
        <div className="auth-card">
          <span className={`badge ${meta.badgeClass} mb-14`}>{meta.badge}</span>
          <h1 style={{ fontSize: "1.6rem", marginBottom: 6 }}>{meta.title}</h1>
          <p className="muted mb-14" style={{ fontSize: "0.9rem" }}>
            {meta.subtitle}
          </p>

          {meta.allowSignup && (
            <div className="auth-tabs">
              <button
                type="button"
                className={`auth-tab ${tab === "login" ? "active" : ""}`}
                onClick={() => {
                  setTab("login");
                  setError("");
                }}
              >
                Student Login
              </button>
              <button
                type="button"
                className={`auth-tab ${tab === "register" ? "active" : ""}`}
                onClick={() => {
                  setTab("register");
                  setError("");
                }}
              >
                New Student Sign Up
              </button>
            </div>
          )}

          {error && <div className="error-banner">{error}</div>}

          {tab === "login" ? (
            <form onSubmit={handleLoginSubmit}>
              <div className="form-group">
                <label htmlFor="loginEmail">Email Address</label>
                <input
                  id="loginEmail"
                  className="input"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={meta.demoEmail}
                />
              </div>
              <div className="form-group">
                <label htmlFor="loginPassword">Password</label>
                <input
                  id="loginPassword"
                  className="input"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className={`btn ${meta.btnClass}`}
                style={{ width: "100%" }}
              >
                {submitting ? "Signing in..." : meta.btnText}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit}>
              <div className="form-group">
                <label htmlFor="regName">Full Name</label>
                <input
                  id="regName"
                  className="input"
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Your full name"
                />
              </div>
              <div className="form-group">
                <label htmlFor="regEmail">Email Address</label>
                <input
                  id="regEmail"
                  className="input"
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="form-group">
                <label htmlFor="regPhone">Phone Number (optional)</label>
                <input
                  id="regPhone"
                  className="input"
                  type="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="+91 98..."
                />
              </div>
              <div className="form-group">
                <label htmlFor="regPassword">Create Password (min 6 chars)</label>
                <input
                  id="regPassword"
                  className="input"
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary"
                style={{ width: "100%" }}
              >
                {submitting ? "Creating account..." : "Create Student Account"}
              </button>
            </form>
          )}

          {meta.note && (
            <p className="muted mt-12" style={{ fontSize: "0.82rem" }}>
              {meta.note}
            </p>
          )}

          <div className="demo-box">
            <div className="flex-between">
              <div>
                <strong>{meta.demoLabel}</strong>
                <br />
                <span className="muted">
                  {meta.demoEmail} / {meta.demoPass}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setTab("login");
                  setEmail(meta.demoEmail);
                  setPassword(meta.demoPass);
                  setError("");
                }}
              >
                Fill Demo
              </button>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
