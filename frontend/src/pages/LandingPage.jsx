import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../lib/api";

export default function LandingPage() {
  const [courses, setCourses] = useState([]);
  const [stats, setStats] = useState({
    courses: "—",
    live_now: "—",
    recordings: "—",
    students: "—",
  });

  useEffect(() => {
    apiFetch("/api/public/summary")
      .then((data) => {
        setCourses(data.courses || []);
        if (data.stats) setStats(data.stats);
      })
      .catch(() => {});
  }, []);

  return (
    <>
      {/* Top Academic Notice Strip */}
      <div className="notice-strip">
        <div className="container notice-strip-inner">
          <div className="gap-8">
            <span className="notice-pill">Admissions Open 2026–27</span>
            <span>
              JRS Coaching — Interactive Live Classes, Recorded Lecture Backup &amp; Instant Batch Alerts.
            </span>
          </div>
          <div className="gap-8">
            <Link to="/login/student" style={{ color: "#fbbf24", fontWeight: 700 }}>
              New Student Sign Up →
            </Link>
          </div>
        </div>
      </div>

      {/* Main Academic Navbar */}
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">JRS</span>
            <div>
              <div>JRS Coaching</div>
              <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)" }}>
                Institute of Concept &amp; Excellence
              </div>
            </div>
          </Link>

          <div className="nav-links">
            <a href="#features">Features</a>
            <a href="#courses">Courses</a>
            <a href="#portals">Login Portals</a>
            <a href="#results">Results</a>
          </div>

          <nav className="nav-actions">
            <Link to="/login/student" className="btn btn-secondary btn-sm">
              Student Login
            </Link>
            <Link to="/login/teacher" className="btn btn-secondary btn-sm">
              Teacher Login
            </Link>
            <Link to="/login/admin" className="btn btn-primary btn-sm">
              Admin Login
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <div className="hero-eyebrow">
                <span className="pulse-dot" />
                Live Classes • Recorded Revision • Real-Time Alerts
              </div>
              <h1>Master Every Concept with JRS Coaching.</h1>
              <p className="hero-subtitle">
                Structured classroom coaching designed for clarity and results. Attend interactive
                live lectures, revise anytime from HD recorded classes, and receive instant live
                alerts for schedules, tests, and faculty updates.
              </p>
              <div className="gap-8">
                <Link to="/login/student" className="btn btn-primary">
                  Join Student Portal
                </Link>
                <a href="#courses" className="btn btn-secondary">
                  Explore Batches
                </a>
                <Link to="/login/teacher" className="btn btn-success">
                  Faculty Portal
                </Link>
              </div>
              <div className="stats-strip">
                <div className="stat-chip">
                  <strong>{stats.courses}</strong>
                  <span>Active Batches</span>
                </div>
                <div className="stat-chip">
                  <strong>{stats.live_now}</strong>
                  <span>Live Classes Now</span>
                </div>
                <div className="stat-chip">
                  <strong>{stats.recordings}</strong>
                  <span>Recorded Lectures</span>
                </div>
                <div className="stat-chip">
                  <strong>{stats.students}</strong>
                  <span>Enrolled Students</span>
                </div>
              </div>
            </div>

            <div className="card" style={{ borderTop: "4px solid var(--gold)" }}>
              <div className="flex-between mb-14">
                <span className="badge badge-live">
                  <span className="pulse-dot" /> Campus Digital Desk
                </span>
                <span className="muted" style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                  24×7 Learning Access
                </span>
              </div>
              <h3 style={{ marginBottom: 12 }}>What Happens Inside JRS Coaching</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="notif-item unread">
                  <div style={{ fontWeight: 700, color: "var(--navy)" }}>
                    1. Live Interactive Classrooms
                  </div>
                  <div className="muted" style={{ fontSize: "0.86rem" }}>
                    Join live sessions with built-in WebRTC video rooms or Zoom/Meet links with real-time doubt solving.
                  </div>
                </div>
                <div className="notif-item">
                  <div style={{ fontWeight: 700, color: "var(--navy)" }}>
                    2. Recorded Class Archive
                  </div>
                  <div className="muted" style={{ fontSize: "0.86rem" }}>
                    Missed a lecture or revising for exams? Replay recorded classes anytime by batch.
                  </div>
                </div>
                <div className="notif-item">
                  <div style={{ fontWeight: 700, color: "var(--navy)" }}>
                    3. Instant Live Alerts &amp; Bell Inbox
                  </div>
                  <div className="muted" style={{ fontSize: "0.86rem" }}>
                    Receive live popups, sound alerts, and unread notification history the moment a class goes live.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Why JRS Coaching */}
        <section className="section section-alt" id="features">
          <div className="container">
            <div className="section-header">
              <div>
                <h2>Why Students &amp; Parents Trust JRS Coaching</h2>
                <p>Built like a complete digital campus with separate access for every academic role.</p>
              </div>
            </div>
            <div className="grid-4">
              <div className="card">
                <div className="feature-icon">🎥</div>
                <h3>Live Classes</h3>
                <p className="muted mt-12" style={{ fontSize: "0.9rem" }}>
                  Two-way interactive classrooms where teachers go live in one click and students join immediately.
                </p>
              </div>
              <div className="card">
                <div className="feature-icon">⏺️</div>
                <h3>Recorded Lectures</h3>
                <p className="muted mt-12" style={{ fontSize: "0.9rem" }}>
                  Teachers record lectures directly in-browser or upload MP4/WebM files for unlimited student revision.
                </p>
              </div>
              <div className="card">
                <div className="feature-icon">🔔</div>
                <h3>Live Alerts</h3>
                <p className="muted mt-12" style={{ fontSize: "0.9rem" }}>
                  Real-time SSE broadcast banners and notification bell tracking ensure zero missed classes or tests.
                </p>
              </div>
              <div className="card">
                <div className="feature-icon">🛡️</div>
                <h3>Role-Based Portals</h3>
                <p className="muted mt-12" style={{ fontSize: "0.9rem" }}>
                  Strict separate login pages and dashboards tailored for Students, Teachers, and Institute Admins.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Coaching Courses & Batches */}
        <section className="section" id="courses">
          <div className="container">
            <div className="section-header">
              <div>
                <h2>Active Coaching Batches &amp; Courses</h2>
                <p>Enroll in a batch to unlock live classes, recorded lectures, and batch-specific alerts.</p>
              </div>
              <Link to="/login/student" className="btn btn-primary btn-sm">
                Enroll via Student Portal →
              </Link>
            </div>
            <div className="grid-3">
              {courses.length === 0 ? (
                <div className="card muted">Loading batches...</div>
              ) : (
                courses.map((c) => (
                  <div key={c.id} className="card course-card">
                    <div>
                      <div className="flex-between mb-14">
                        <span className="badge badge-info">{c.code}</span>
                        <span className="muted" style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                          {c.category}
                        </span>
                      </div>
                      <h3 style={{ marginBottom: 8 }}>{c.title}</h3>
                      <p className="muted" style={{ fontSize: "0.9rem" }}>
                        {c.description}
                      </p>
                    </div>
                    <div
                      style={{
                        borderTop: "1px solid var(--border)",
                        paddingTop: 12,
                        fontSize: "0.84rem",
                      }}
                      className="flex-between"
                    >
                      <div className="muted">
                        <div>
                          Faculty: <strong style={{ color: "var(--navy)" }}>{c.teacher_name || "Senior Faculty"}</strong>
                        </div>
                        <div>{c.schedule_text}</div>
                      </div>
                      <Link to="/login/student" className="btn btn-secondary btn-sm">
                        Join Batch
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Separate Login Portals */}
        <section className="section section-alt" id="portals">
          <div className="container">
            <div className="section-header">
              <div>
                <h2>Separate Login Portals</h2>
                <p>Choose your role portal below. Each login verifies and restricts access by role.</p>
              </div>
            </div>
            <div className="grid-3">
              <div className="card card-interactive portal-card portal-student">
                <div>
                  <span className="badge badge-student mb-14">Student Portal</span>
                  <h3>Student Login &amp; Sign Up</h3>
                  <p className="muted mt-12">
                    Join active live classes, watch recorded lectures anytime, receive live class alerts,
                    and manage your notification inbox.
                  </p>
                </div>
                <Link to="/login/student" className="btn btn-primary" style={{ width: "100%" }}>
                  Go to Student Login →
                </Link>
              </div>

              <div className="card card-interactive portal-card portal-teacher">
                <div>
                  <span className="badge badge-teacher mb-14">Teacher Portal</span>
                  <h3>Faculty &amp; Instructor Login</h3>
                  <p className="muted mt-12">
                    Schedule or launch live classes, record &amp; upload video lectures directly, and push
                    real-time live alerts to students.
                  </p>
                </div>
                <Link to="/login/teacher" className="btn btn-success" style={{ width: "100%" }}>
                  Go to Teacher Login →
                </Link>
              </div>

              <div className="card card-interactive portal-card portal-admin">
                <div>
                  <span className="badge badge-admin mb-14">Admin Console</span>
                  <h3>Institute Admin Login</h3>
                  <p className="muted mt-12">
                    Manage teacher and student accounts, create batches, monitor live classrooms &amp;
                    recordings, and send global live alerts.
                  </p>
                </div>
                <Link to="/login/admin" className="btn btn-warning" style={{ width: "100%" }}>
                  Go to Admin Login →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Results & Student Voices */}
        <section className="section" id="results">
          <div className="container">
            <div className="section-header">
              <div>
                <h2>Student Success &amp; Academic Impact</h2>
                <p>Consistent mentorship, concept clarity, and structured revision at JRS Coaching.</p>
              </div>
            </div>
            <div className="grid-3">
              <div className="testimonial-card">
                <div style={{ fontWeight: 700, color: "var(--navy)", marginBottom: 6 }}>
                  "Recorded lectures saved my board revision."
                </div>
                <p className="muted" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
                  Whenever I missed a complex derivation in Physics, I could replay the exact lecture
                  recording and clear doubts in the next live class.
                </p>
                <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--primary)" }}>
                  — Rohan Verma • 96.4% Batch Topper
                </div>
              </div>
              <div className="testimonial-card">
                <div style={{ fontWeight: 700, color: "var(--navy)", marginBottom: 6 }}>
                  "Live alerts keep our whole batch on track."
                </div>
                <p className="muted" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
                  Instant alerts pop up right when Prof. Arjun starts an extra problem-solving class,
                  so we never miss an important session.
                </p>
                <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--primary)" }}>
                  — Ananya Iyer • Aptitude &amp; Math Cohort
                </div>
              </div>
              <div className="testimonial-card">
                <div style={{ fontWeight: 700, color: "var(--navy)", marginBottom: 6 }}>
                  "Built for real faculty workflows."
                </div>
                <p className="muted" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
                  Having a separate Teacher Portal to start live rooms, record classes in browser, and
                  send instant batch alerts makes teaching effortless.
                </p>
                <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--primary)" }}>
                  — Prof. Priya Sharma • Senior Science Faculty
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Coaching Institute Footer */}
      <footer className="site-footer">
        <div className="container flex-between">
          <div>
            <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "#ffffff" }}>
              JRS Coaching
            </div>
            <div style={{ fontSize: "0.86rem", marginTop: 4 }}>
              Excellence in Live &amp; Recorded Coaching • Academic Support: support@jrscoaching.edu
            </div>
          </div>
          <div className="gap-8" style={{ fontSize: "0.88rem" }}>
            <Link to="/login/student">Student Portal</Link>
            <span>•</span>
            <Link to="/login/teacher">Teacher Portal</Link>
            <span>•</span>
            <Link to="/login/admin">Admin Console</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
