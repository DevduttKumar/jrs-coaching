import { useCallback, useEffect, useMemo, useState } from "react";
import LiveClassroomModal from "../components/LiveClassroomModal";
import PortalShell from "../components/PortalShell";
import RecordingPlayerModal from "../components/RecordingPlayerModal";
import { useAuth } from "../context/AuthContext";
import { apiFetch, formatDateTime } from "../lib/api";

export default function StudentDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState(() => {
    if (window.location.hash === "#live") return "live";
    if (window.location.hash === "#recordings") return "recordings";
    return "overview";
  });

  const [courses, setCourses] = useState([]);
  const [liveClasses, setLiveClasses] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [recCourseFilter, setRecCourseFilter] = useState("");
  const [recSearch, setRecSearch] = useState("");
  const [activeLiveRoom, setActiveLiveRoom] = useState(null);
  const [activeRecording, setActiveRecording] = useState(null);

  const loadAll = useCallback(async () => {
    const [cData, lData, rData] = await Promise.all([
      apiFetch("/api/courses"),
      apiFetch("/api/live-classes"),
      apiFetch("/api/recordings"),
    ]);
    setCourses(cData.courses || []);
    setLiveClasses(lData.live_classes || []);
    setRecordings(rData.recordings || []);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const loadLiveOnly = useCallback(() => {
    apiFetch("/api/live-classes")
      .then((d) => setLiveClasses(d.live_classes || []))
      .catch(() => {});
  }, []);

  const liveCount = useMemo(
    () => liveClasses.filter((c) => c.status === "live").length,
    [liveClasses]
  );
  const scheduledCount = useMemo(
    () => liveClasses.filter((c) => c.status === "scheduled").length,
    [liveClasses]
  );
  const filteredRecordings = useMemo(() => {
    const q = recSearch.trim().toLowerCase();
    return recordings.filter((r) => {
      const okCourse = !recCourseFilter || String(r.course_id) === recCourseFilter;
      const okText =
        !q ||
        r.title.toLowerCase().includes(q) ||
        (r.description || "").toLowerCase().includes(q);
      return okCourse && okText;
    });
  }, [recordings, recCourseFilter, recSearch]);

  async function handleEnroll(courseId, refreshAlerts) {
    await apiFetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
    await Promise.all([loadAll(), refreshAlerts()]);
  }

  return (
    <PortalShell
      roleLabel="Student"
      roleBadgeClass="badge-student"
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLiveClassEvent={loadLiveOnly}
      navItems={[
        { id: "overview", label: "Overview" },
        { id: "live", label: "Live Classes", badge: liveCount },
        { id: "recordings", label: "Recorded Classes" },
        { id: "courses", label: "My Courses" },
        { id: "alerts", label: "Alert Notifications" },
      ]}
    >
      {({ alerts, unreadCount, refreshAlerts }) => (
        <>
          {activeTab === "overview" && (
            <section>
              <div className="section-header">
                <div>
                  <h1 style={{ fontSize: "1.75rem" }}>Welcome back, {user?.name}</h1>
                  <p>
                    Track active live classes, watch recorded lectures, and stay updated with real-time alerts.
                  </p>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Live Classes Now</div>
                  <div className="kpi-value">{liveCount}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Upcoming Sessions</div>
                  <div className="kpi-value">{scheduledCount}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Recorded Lectures</div>
                  <div className="kpi-value">{recordings.length}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Unread Alerts</div>
                  <div className="kpi-value">{unreadCount}</div>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <div className="flex-between mb-14">
                    <h3>Live &amp; Upcoming Classes</h3>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab("live")}
                    >
                      View All
                    </button>
                  </div>
                  {liveClasses.length === 0 ? (
                    <div className="empty-state">No live or upcoming classes yet.</div>
                  ) : (
                    liveClasses.slice(0, 3).map((lc) => (
                      <div key={lc.id} className="notif-item" style={{ marginBottom: 10 }}>
                        <div className="flex-between">
                          <strong>{lc.title}</strong>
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
                        <div className="muted" style={{ fontSize: "0.84rem", margin: "4px 0 8px" }}>
                          {lc.course_code} • {lc.teacher_name} • {formatDateTime(lc.scheduled_at)}
                        </div>
                        {lc.status === "live" && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setActiveLiveRoom(lc)}
                          >
                            Join Live Classroom
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="card">
                  <div className="flex-between mb-14">
                    <h3>Recent Recordings</h3>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab("recordings")}
                    >
                      Library
                    </button>
                  </div>
                  {recordings.length === 0 ? (
                    <div className="empty-state">No recordings available yet.</div>
                  ) : (
                    recordings.slice(0, 3).map((r) => (
                      <div key={r.id} className="notif-item" style={{ marginBottom: 10 }}>
                        <div className="flex-between">
                          <strong>{r.title}</strong>
                          <span className="muted" style={{ fontSize: "0.8rem" }}>
                            {r.duration_text}
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: "0.84rem", margin: "4px 0 8px" }}>
                          {r.course_code} • {r.teacher_name}
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setActiveRecording(r)}
                        >
                          ▶ Watch
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}

          {activeTab === "live" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Live Classes</h2>
                  <p>Join ongoing sessions instantly or check upcoming class schedules.</p>
                </div>
              </div>
              <div className="grid-2">
                {liveClasses.length === 0 ? (
                  <div className="empty-state">No live classes scheduled for your courses.</div>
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
                      <p className="muted mt-12" style={{ fontSize: "0.9rem" }}>
                        {lc.description || "Interactive coaching session."}
                      </p>
                      <div className="muted mt-12" style={{ fontSize: "0.84rem" }}>
                        <div>
                          Instructor: <strong>{lc.teacher_name}</strong>
                        </div>
                        <div>
                          Time: {formatDateTime(lc.scheduled_at)} ({lc.duration_mins} min)
                        </div>
                        <div>
                          Mode:{" "}
                          {lc.room_mode === "jitsi"
                            ? "Built-in Jitsi Live Room"
                            : "External Meeting Link"}
                        </div>
                      </div>
                      <div className="mt-18">
                        {lc.status === "live" ? (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => setActiveLiveRoom(lc)}
                          >
                            Join Live Classroom →
                          </button>
                        ) : lc.status === "scheduled" ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setActiveLiveRoom(lc)}
                          >
                            Preview Room
                          </button>
                        ) : (
                          <span className="muted" style={{ fontSize: "0.84rem" }}>
                            Class ended — check Recorded Classes for replay.
                          </span>
                        )}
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
                  <h2>Recorded Classes Library</h2>
                  <p>
                    Replay past lectures, review uploaded MP4/WebM recordings, and study at your own pace.
                  </p>
                </div>
                <div className="gap-8">
                  <select
                    className="select"
                    value={recCourseFilter}
                    onChange={(e) => setRecCourseFilter(e.target.value)}
                    style={{ width: "auto", minWidth: 190 }}
                  >
                    <option value="">All Enrolled Courses</option>
                    {courses
                      .filter((c) => c.is_enrolled)
                      .map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.code} — {c.title}
                        </option>
                      ))}
                  </select>
                  <input
                    className="input"
                    type="search"
                    value={recSearch}
                    onChange={(e) => setRecSearch(e.target.value)}
                    placeholder="Search lecture title..."
                    style={{ width: 220 }}
                  />
                </div>
              </div>
              <div className="grid-3">
                {filteredRecordings.length === 0 ? (
                  <div className="empty-state">No recorded classes match your filter.</div>
                ) : (
                  filteredRecordings.map((r) => (
                    <div key={r.id} className="card card-interactive">
                      <div className="flex-between mb-14">
                        <span className="badge badge-info">{r.course_code}</span>
                        <span className="muted" style={{ fontSize: "0.8rem" }}>
                          {r.duration_text}
                        </span>
                      </div>
                      <h3>{r.title}</h3>
                      <p className="muted mt-12" style={{ fontSize: "0.88rem" }}>
                        {r.description || ""}
                      </p>
                      <div className="muted mt-12" style={{ fontSize: "0.8rem" }}>
                        {r.teacher_name} • {r.views_count} views • {formatDateTime(r.created_at)}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm mt-18"
                        onClick={() => setActiveRecording(r)}
                      >
                        ▶ Watch Recording
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeTab === "courses" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Coaching Courses</h2>
                  <p>Your enrolled batches and available courses.</p>
                </div>
              </div>
              <div className="grid-3">
                {courses.map((c) => (
                  <div key={c.id} className="card">
                    <div className="flex-between mb-14">
                      <span className="badge badge-info">{c.code}</span>
                      {c.is_enrolled ? (
                        <span className="badge badge-teacher">Enrolled</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleEnroll(c.id, refreshAlerts)}
                        >
                          Enroll Now
                        </button>
                      )}
                    </div>
                    <h3>{c.title}</h3>
                    <p className="muted mt-12" style={{ fontSize: "0.9rem" }}>
                      {c.description}
                    </p>
                    <div className="muted mt-12" style={{ fontSize: "0.82rem" }}>
                      <div>
                        Faculty: <strong>{c.teacher_name || "TBA"}</strong>
                      </div>
                      <div>Schedule: {c.schedule_text}</div>
                      <div>
                        Recordings: {c.recording_count} • Live Now: {c.live_count}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === "alerts" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Alert Notifications</h2>
                  <p>Real-time live alerts, class reminders, and recording announcements.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    await apiFetch("/api/alerts/read-all", { method: "POST" });
                    await refreshAlerts();
                  }}
                >
                  Mark All as Read
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {alerts.length === 0 ? (
                  <div className="empty-state">No notifications found.</div>
                ) : (
                  alerts.map((a) => (
                    <div key={a.id} className={`notif-item ${a.is_read ? "" : "unread"}`}>
                      <div className="flex-between" style={{ marginBottom: 6 }}>
                        <div className="gap-8">
                          <span className={`badge badge-${a.severity || "info"}`}>
                            {a.severity}
                          </span>
                          <span className="muted" style={{ fontSize: "0.82rem" }}>
                            {a.alert_type.replace("_", " ")}
                          </span>
                        </div>
                        <span className="muted" style={{ fontSize: "0.8rem" }}>
                          {formatDateTime(a.created_at)}
                        </span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: "1.03rem" }}>{a.title}</div>
                      <p className="muted" style={{ margin: "6px 0 10px" }}>
                        {a.message}
                      </p>
                      <div className="flex-between">
                        <span className="muted" style={{ fontSize: "0.82rem" }}>
                          From: {a.sender_name || "System"} • {a.course_code || "All Courses"}
                        </span>
                        {a.is_read ? (
                          <span className="muted" style={{ fontSize: "0.82rem" }}>
                            Read
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={async () => {
                              await apiFetch(`/api/alerts/${a.id}/read`, { method: "POST" });
                              await refreshAlerts();
                            }}
                          >
                            Mark as Read
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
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
