import { useCallback, useEffect, useMemo, useState } from "react";
import LiveClassroomModal from "../components/LiveClassroomModal";
import PortalShell from "../components/PortalShell";
import RecordingPlayerModal from "../components/RecordingPlayerModal";
import { useAuth } from "../context/AuthContext";
import { apiFetch, formatDateTime } from "../lib/api";

export default function AdminDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("overview");

  const [users, setUsers] = useState([]);
  const [counts, setCounts] = useState({
    total_users: 0,
    teachers: 0,
    students: 0,
    live_now: 0,
    recordings: 0,
    alerts: 0,
  });
  const [courses, setCourses] = useState([]);
  const [liveClasses, setLiveClasses] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [roleFilter, setRoleFilter] = useState("");

  const [activeLiveRoom, setActiveLiveRoom] = useState(null);
  const [activeRecording, setActiveRecording] = useState(null);

  // Create User form
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uRole, setURole] = useState("teacher");
  const [uPassword, setUPassword] = useState("");
  const [uPhone, setUPhone] = useState("");
  const [userCreateStatus, setUserCreateStatus] = useState("");

  // Create Course form
  const [cTitle, setCTitle] = useState("");
  const [cCode, setCCode] = useState("");
  const [cCategory, setCCategory] = useState("Science");
  const [cTeacher, setCTeacher] = useState("");
  const [cSchedule, setCSchedule] = useState("");
  const [cDesc, setCDesc] = useState("");

  // Broadcast Alert form
  const [adTitle, setAdTitle] = useState("");
  const [adMessage, setAdMessage] = useState("");
  const [adSeverity, setAdSeverity] = useState("urgent");
  const [adTarget, setAdTarget] = useState("all");
  const [adminAlertStatus, setAdminAlertStatus] = useState("");

  const loadAll = useCallback(async () => {
    const [ovData, cData, lData, rData] = await Promise.all([
      apiFetch("/api/admin/overview"),
      apiFetch("/api/courses"),
      apiFetch("/api/live-classes"),
      apiFetch("/api/recordings"),
    ]);
    setUsers(ovData.users || []);
    if (ovData.counts) setCounts(ovData.counts);
    setCourses(cData.courses || []);
    setLiveClasses(lData.live_classes || []);
    setRecordings(rData.recordings || []);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const teachers = useMemo(() => users.filter((u) => u.role === "teacher"), [users]);
  const filteredUsers = useMemo(
    () => users.filter((u) => !roleFilter || u.role === roleFilter),
    [users, roleFilter]
  );

  async function handleCreateUser(e) {
    e.preventDefault();
    setUserCreateStatus("");
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        body: {
          name: uName.trim(),
          email: uEmail.trim(),
          role: uRole,
          password: uPassword,
          phone: uPhone.trim(),
        },
      });
      setUserCreateStatus("Account created successfully.");
      setUName("");
      setUEmail("");
      setUPassword("");
      setUPhone("");
      await loadAll();
    } catch (err) {
      setUserCreateStatus(`Error: ${err.message}`);
    }
  }

  async function handleCreateCourse(e) {
    e.preventDefault();
    await apiFetch("/api/courses", {
      method: "POST",
      body: {
        title: cTitle.trim(),
        code: cCode.trim(),
        category: cCategory.trim(),
        teacher_id: cTeacher || null,
        schedule_text: cSchedule.trim(),
        description: cDesc.trim(),
      },
    });
    setCTitle("");
    setCCode("");
    setCSchedule("");
    setCDesc("");
    await loadAll();
  }

  async function handleSendAlert(e, refreshAlerts) {
    e.preventDefault();
    await apiFetch("/api/alerts", {
      method: "POST",
      body: {
        title: adTitle.trim(),
        message: adMessage.trim(),
        severity: adSeverity,
        target_role: adTarget,
        alert_type: "live_alert",
        is_live_banner: true,
      },
    });
    setAdminAlertStatus("Global live alert broadcast sent!");
    setAdTitle("");
    setAdMessage("");
    await Promise.all([refreshAlerts(), loadAll()]);
  }

  return (
    <PortalShell
      roleLabel="Admin"
      roleBadgeClass="badge-admin"
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLiveClassEvent={loadAll}
      navItems={[
        { id: "overview", label: "Overview" },
        { id: "users", label: "Users (Teachers & Students)" },
        { id: "courses", label: "Courses & Batches" },
        { id: "live", label: "Live Classes Monitor", badge: counts.live_now },
        { id: "recordings", label: "Recordings Monitor" },
        { id: "alerts", label: "Broadcast Live Alert" },
      ]}
    >
      {({ alerts, refreshAlerts }) => (
        <>
          {activeTab === "overview" && (
            <section>
              <div className="section-header">
                <div>
                  <h1 style={{ fontSize: "1.75rem" }}>Admin Console — {user?.name}</h1>
                  <p>
                    Full operational control over users, courses, live classrooms, recordings, and live alerts.
                  </p>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Total Users</div>
                  <div className="kpi-value">{counts.total_users}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Teachers / Students</div>
                  <div className="kpi-value">
                    {counts.teachers} / {counts.students}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Live Classes Now</div>
                  <div className="kpi-value">{counts.live_now}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Recordings / Alerts</div>
                  <div className="kpi-value">
                    {counts.recordings} / {counts.alerts}
                  </div>
                </div>
              </div>

              <div className="card">
                <h3 className="mb-14">Institute Quick Controls</h3>
                <div className="grid-3">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveTab("users")}
                  >
                    👤 Add Teacher / Student
                  </button>
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() => setActiveTab("courses")}
                  >
                    📚 Create Course Batch
                  </button>
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => setActiveTab("alerts")}
                  >
                    🚨 Broadcast Global Live Alert
                  </button>
                </div>
              </div>
            </section>
          )}

          {activeTab === "users" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>User Management</h2>
                  <p>Create Teacher, Student, or Admin accounts and manage access.</p>
                </div>
                <select
                  className="select"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  style={{ width: 180 }}
                >
                  <option value="">All Roles</option>
                  <option value="student">Students</option>
                  <option value="teacher">Teachers</option>
                  <option value="admin">Admins</option>
                </select>
              </div>

              <div className="card mb-14">
                <h3 className="mb-14">Add New Account</h3>
                <form onSubmit={handleCreateUser} className="grid-3">
                  <div className="form-group">
                    <label htmlFor="uName">Full Name</label>
                    <input
                      id="uName"
                      className="input"
                      required
                      value={uName}
                      onChange={(e) => setUName(e.target.value)}
                      placeholder="Prof. Vikram Sethi"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="uEmail">Email</label>
                    <input
                      id="uEmail"
                      className="input"
                      type="email"
                      required
                      value={uEmail}
                      onChange={(e) => setUEmail(e.target.value)}
                      placeholder="vikram.teacher@apexcoaching.edu"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="uRole">Role</label>
                    <select
                      id="uRole"
                      className="select"
                      value={uRole}
                      onChange={(e) => setURole(e.target.value)}
                    >
                      <option value="teacher">Teacher</option>
                      <option value="student">Student</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="uPassword">Password (min 6 chars)</label>
                    <input
                      id="uPassword"
                      className="input"
                      type="password"
                      required
                      minLength={6}
                      value={uPassword}
                      onChange={(e) => setUPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="uPhone">Phone</label>
                    <input
                      id="uPhone"
                      className="input"
                      value={uPhone}
                      onChange={(e) => setUPhone(e.target.value)}
                      placeholder="+91 98..."
                    />
                  </div>
                  <div className="form-group" style={{ justifyContent: "flex-end" }}>
                    <button type="submit" className="btn btn-primary">
                      Create User Account
                    </button>
                  </div>
                </form>
                {userCreateStatus && (
                  <p className="muted" style={{ fontSize: "0.84rem" }}>
                    {userCreateStatus}
                  </p>
                )}
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.name}</strong>
                        </td>
                        <td className="muted">{u.email}</td>
                        <td>
                          <span className={`badge badge-${u.role}`}>{u.role}</span>
                        </td>
                        <td>
                          {u.is_active ? (
                            <span className="badge badge-teacher">Active</span>
                          ) : (
                            <span className="badge badge-danger">Disabled</span>
                          )}
                        </td>
                        <td>
                          {u.id === user?.id ? (
                            <span className="muted" style={{ fontSize: "0.8rem" }}>
                              Current Session
                            </span>
                          ) : (
                            <div className="gap-8">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/users/${u.id}`, {
                                    method: "PATCH",
                                    body: { is_active: !u.is_active },
                                  });
                                  await loadAll();
                                }}
                              >
                                {u.is_active ? "Deactivate" : "Activate"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/users/${u.id}`, {
                                    method: "DELETE",
                                  });
                                  await loadAll();
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === "courses" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Courses &amp; Batches</h2>
                  <p>Create courses and assign faculty instructors.</p>
                </div>
              </div>

              <div className="card mb-14">
                <h3 className="mb-14">Create Course</h3>
                <form onSubmit={handleCreateCourse} className="grid-3">
                  <div className="form-group">
                    <label htmlFor="cTitle">Course Title</label>
                    <input
                      id="cTitle"
                      className="input"
                      required
                      value={cTitle}
                      onChange={(e) => setCTitle(e.target.value)}
                      placeholder="Organic Chemistry Mastery"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cCode">Course Code</label>
                    <input
                      id="cCode"
                      className="input"
                      required
                      value={cCode}
                      onChange={(e) => setCCode(e.target.value)}
                      placeholder="CHEM-204"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cCategory">Category</label>
                    <input
                      id="cCategory"
                      className="input"
                      required
                      value={cCategory}
                      onChange={(e) => setCCategory(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cTeacher">Assigned Teacher</label>
                    <select
                      id="cTeacher"
                      className="select"
                      value={cTeacher}
                      onChange={(e) => setCTeacher(e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="cSchedule">Schedule Text</label>
                    <input
                      id="cSchedule"
                      className="input"
                      value={cSchedule}
                      onChange={(e) => setCSchedule(e.target.value)}
                      placeholder="Mon, Thu • 7:00 PM IST"
                    />
                  </div>
                  <div className="form-group" style={{ justifyContent: "flex-end" }}>
                    <button type="submit" className="btn btn-success">
                      Add Course
                    </button>
                  </div>
                  <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                    <label htmlFor="cDesc">Description</label>
                    <input
                      id="cDesc"
                      className="input"
                      value={cDesc}
                      onChange={(e) => setCDesc(e.target.value)}
                      placeholder="Course syllabus & goals..."
                    />
                  </div>
                </form>
              </div>

              <div className="grid-3">
                {courses.map((c) => (
                  <div key={c.id} className="card">
                    <div className="flex-between mb-14">
                      <span className="badge badge-info">{c.code}</span>
                      <span className="muted" style={{ fontSize: "0.8rem" }}>
                        {c.student_count} students
                      </span>
                    </div>
                    <h3>{c.title}</h3>
                    <p className="muted mt-12" style={{ fontSize: "0.88rem" }}>
                      {c.description}
                    </p>
                    <div className="muted mt-12" style={{ fontSize: "0.82rem" }}>
                      Teacher: <strong>{c.teacher_name || "Unassigned"}</strong>
                      <br />
                      {c.schedule_text}
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm mt-18"
                      onClick={async () => {
                        await apiFetch(`/api/courses/${c.id}`, { method: "DELETE" });
                        await loadAll();
                      }}
                    >
                      Delete Course
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === "live" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Live Classes Monitor</h2>
                  <p>View, enter, start, end, or remove any live session across all faculty.</p>
                </div>
              </div>
              <div className="grid-2">
                {liveClasses.length === 0 ? (
                  <div className="empty-state">No live classes found.</div>
                ) : (
                  liveClasses.map((lc) => (
                    <div key={lc.id} className="card">
                      <div className="flex-between mb-14">
                        <span className="badge badge-info">{lc.course_code}</span>
                        <span className={`badge badge-${lc.status}`}>
                          {lc.status === "live" ? (
                            <>
                              <span className="pulse-dot" /> LIVE NOW
                            </>
                          ) : (
                            lc.status
                          )}
                        </span>
                      </div>
                      <h3>{lc.title}</h3>
                      <div className="muted mt-12" style={{ fontSize: "0.84rem" }}>
                        Teacher: <strong>{lc.teacher_name}</strong> •{" "}
                        {formatDateTime(lc.scheduled_at)}
                      </div>
                      <div className="gap-8 mt-18">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setActiveLiveRoom(lc)}
                        >
                          Monitor Room
                        </button>
                        {lc.status !== "live" ? (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={async () => {
                              await apiFetch(`/api/live-classes/${lc.id}/status`, {
                                method: "POST",
                                body: { status: "live" },
                              });
                              await Promise.all([loadAll(), refreshAlerts()]);
                            }}
                          >
                            Set Live
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-warning btn-sm"
                            onClick={async () => {
                              await apiFetch(`/api/live-classes/${lc.id}/status`, {
                                method: "POST",
                                body: { status: "ended" },
                              });
                              await loadAll();
                            }}
                          >
                            End Class
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            await apiFetch(`/api/live-classes/${lc.id}`, { method: "DELETE" });
                            await loadAll();
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeTab === "recordings" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Recordings Monitor</h2>
                  <p>Preview or manage all uploaded and linked class recordings.</p>
                </div>
              </div>
              <div className="grid-3">
                {recordings.length === 0 ? (
                  <div className="empty-state">No recordings available.</div>
                ) : (
                  recordings.map((r) => (
                    <div key={r.id} className="card">
                      <div className="flex-between mb-14">
                        <span className="badge badge-info">{r.course_code}</span>
                        <span className="muted" style={{ fontSize: "0.8rem" }}>
                          {r.duration_text}
                        </span>
                      </div>
                      <h3>{r.title}</h3>
                      <div className="muted mt-12" style={{ fontSize: "0.82rem" }}>
                        By {r.teacher_name} • {r.views_count} views
                      </div>
                      <div className="gap-8 mt-18">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setActiveRecording(r)}
                        >
                          ▶ Watch
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            await apiFetch(`/api/recordings/${r.id}`, { method: "DELETE" });
                            await loadAll();
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeTab === "alerts" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Broadcast Live Alert</h2>
                  <p>
                    Send instant real-time banners and persistent notifications to everyone or specific roles.
                  </p>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <h3 className="mb-14">Send Institute Live Alert</h3>
                  <form onSubmit={(e) => handleSendAlert(e, refreshAlerts)}>
                    <div className="form-group">
                      <label htmlFor="adAlTitle">Alert Headline</label>
                      <input
                        id="adAlTitle"
                        className="input"
                        required
                        value={adTitle}
                        onChange={(e) => setAdTitle(e.target.value)}
                        placeholder="e.g., Holiday Notice / Exam Live Portal Open"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="adAlMessage">Alert Message</label>
                      <textarea
                        id="adAlMessage"
                        className="textarea"
                        required
                        value={adMessage}
                        onChange={(e) => setAdMessage(e.target.value)}
                        placeholder="Detailed announcement..."
                      />
                    </div>
                    <div className="grid-2">
                      <div className="form-group">
                        <label htmlFor="adAlSeverity">Severity</label>
                        <select
                          id="adAlSeverity"
                          className="select"
                          value={adSeverity}
                          onChange={(e) => setAdSeverity(e.target.value)}
                        >
                          <option value="urgent">Urgent (Live Banner + Sound)</option>
                          <option value="warning">Warning</option>
                          <option value="info">Info</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="adAlTarget">Target Audience</label>
                        <select
                          id="adAlTarget"
                          className="select"
                          value={adTarget}
                          onChange={(e) => setAdTarget(e.target.value)}
                        >
                          <option value="all">Everyone (Students + Teachers)</option>
                          <option value="student">Students Only</option>
                          <option value="teacher">Teachers Only</option>
                        </select>
                      </div>
                    </div>
                    <button type="submit" className="btn btn-warning" style={{ width: "100%" }}>
                      🚨 Broadcast Live Alert
                    </button>
                    {adminAlertStatus && (
                      <p className="muted mt-12" style={{ fontSize: "0.84rem" }}>
                        {adminAlertStatus}
                      </p>
                    )}
                  </form>
                </div>

                <div className="card">
                  <h3 className="mb-14">Alert History</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {alerts.length === 0 ? (
                      <div className="empty-state">No alerts yet.</div>
                    ) : (
                      alerts.slice(0, 10).map((a) => (
                        <div key={a.id} className="notif-item">
                          <div className="flex-between">
                            <span className={`badge badge-${a.severity}`}>
                              {a.severity} • {a.target_role}
                            </span>
                            <span className="muted" style={{ fontSize: "0.78rem" }}>
                              {formatDateTime(a.created_at)}
                            </span>
                          </div>
                          <div style={{ fontWeight: 700, marginTop: 4 }}>{a.title}</div>
                          <div className="muted" style={{ fontSize: "0.84rem" }}>
                            {a.message}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          <LiveClassroomModal
            liveClass={activeLiveRoom}
            user={user}
            onClose={() => setActiveLiveRoom(null)}
          />
          <RecordingPlayerModal
            recording={activeRecording}
            onClose={() => setActiveRecording(null)}
          />
        </>
      )}
    </PortalShell>
  );
}
