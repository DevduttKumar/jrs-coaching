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
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">AH</span>
            <span>Apex Horizon Coaching</span>
          </Link>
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
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <div className="hero-eyebrow">
                <span className="pulse-dot" />
                React + Python Live Coaching Platform
              </div>
              <h1>Learn Live, Replay Anytime, Never Miss an Alert.</h1>
              <p className="hero-subtitle">
                Apex Horizon Coaching brings together HD live classrooms, on-demand recorded lectures,
                instant live broadcast alerts, and dedicated role-based portals for Students, Teachers, and Admins.
              </p>
              <div className="gap-8">
                <Link to="/login/student" className="btn btn-primary">
                  Enter Student Portal
                </Link>
                <Link to="/login/teacher" className="btn btn-success">
                  Teacher Portal
                </Link>
                <Link to="/login/admin" className="btn btn-warning">
                  Admin Console
                </Link>
              </div>
              <div className="stats-strip">
                <div className="stat-chip">
                  <strong>{stats.courses}</strong>
                  <span>Active Courses</span>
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

            <div className="card">
              <div className="flex-between mb-14">
                <span className="badge badge-live">
                  <span className="pulse-dot" /> Platform Highlights
                </span>
                <span className="muted" style={{ fontSize: "0.82rem" }}>
                  Role-Separated Access
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="notif-item unread">
                  <div style={{ fontWeight: 700 }}>🎥 Live Classroom (WebRTC + Links)</div>
                  <div className="muted" style={{ fontSize: "0.86rem" }}>
                    Join built-in Jitsi video classrooms or external Zoom/Meet rooms in one click.
                  </div>
                </div>
                <div className="notif-item">
                  <div style={{ fontWeight: 700 }}>⏺️ Recorded Classes &amp; Browser Recorder</div>
                  <div className="muted" style={{ fontSize: "0.86rem" }}>
                    Teachers record screen/camera directly in React or upload MP4/WebM lectures.
                  </div>
                </div>
                <div className="notif-item">
                  <div style={{ fontWeight: 700 }}>🚨 Instant Live Alerts &amp; Notifications</div>
                  <div className="muted" style={{ fontSize: "0.86rem" }}>
                    Real-time SSE broadcast banners, sound chimes, and unread notification inbox.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="section-header">
              <div>
                <h2>Separate Login Portals</h2>
                <p>Each role has its own dedicated authentication page and permissions.</p>
              </div>
            </div>
            <div className="grid-3">
              <div className="card card-interactive portal-card portal-student">
                <div>
                  <span className="badge badge-student mb-14">Student Portal</span>
                  <h3>Student Login &amp; Registration</h3>
                  <p className="muted mt-12">
                    Join active live classes, watch recorded lectures anytime, receive live class alerts, and track unread notifications.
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
                    Schedule or start instant live classes, record &amp; upload video lectures, and push live alerts to enrolled batches.
                  </p>
                </div>
                <Link to="/login/teacher" className="btn btn-success" style={{ width: "100%" }}>
                  Go to Teacher Login →
                </Link>
              </div>

              <div className="card card-interactive portal-card portal-admin">
                <div>
                  <span className="badge badge-admin mb-14">Admin Portal</span>
                  <h3>Institute Admin Login</h3>
                  <p className="muted mt-12">
                    Manage teacher/student accounts, create courses, monitor live classes &amp; recordings, and send institute-wide live alerts.
                  </p>
                </div>
                <Link to="/login/admin" className="btn btn-warning" style={{ width: "100%" }}>
                  Go to Admin Login →
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="section" style={{ paddingBottom: 68 }}>
          <div className="container">
            <div className="section-header">
              <div>
                <h2>Coaching Courses &amp; Batches</h2>
                <p>Enrolled students get automatic access to live classes, recordings, and batch alerts.</p>
              </div>
            </div>
            <div className="grid-3">
              {courses.length === 0 ? (
                <div className="card muted">Loading courses...</div>
              ) : (
                courses.map((c) => (
                  <div key={c.id} className="card">
                    <div className="flex-between mb-14">
                      <span className="badge badge-info">{c.code}</span>
                      <span className="muted" style={{ fontSize: "0.8rem" }}>
                        {c.category}
                      </span>
                    </div>
                    <h3 style={{ marginBottom: 8 }}>{c.title}</h3>
                    <p className="muted" style={{ fontSize: "0.9rem", marginBottom: 12 }}>
                      {c.description}
                    </p>
                    <div className="muted" style={{ fontSize: "0.82rem" }}>
                      <div>
                        Instructor: <strong>{c.teacher_name || "Faculty"}</strong>
                      </div>
                      <div>Schedule: {c.schedule_text}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
