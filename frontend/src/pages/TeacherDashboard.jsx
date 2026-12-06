import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LiveClassroomModal from "../components/LiveClassroomModal";
import PortalShell from "../components/PortalShell";
import RecordingPlayerModal from "../components/RecordingPlayerModal";
import { useAuth } from "../context/AuthContext";
import { apiFetch, formatDateTime } from "../lib/api";

function fmtSecs(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("overview");

  const [courses, setCourses] = useState([]);
  const [liveClasses, setLiveClasses] = useState([]);
  const [recordings, setRecordings] = useState([]);

  const [activeLiveRoom, setActiveLiveRoom] = useState(null);
  const [activeRecording, setActiveRecording] = useState(null);

  // Create live class form state
  const defaultLocalTime = useMemo(() => {
    const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }, []);
  const [lcCourse, setLcCourse] = useState("");
  const [lcTitle, setLcTitle] = useState("");
  const [lcMode, setLcMode] = useState("jitsi");
  const [lcUrl, setLcUrl] = useState("");
  const [lcScheduled, setLcScheduled] = useState(defaultLocalTime);
  const [lcDuration, setLcDuration] = useState(60);
  const [lcDesc, setLcDesc] = useState("");
  const [lcGoLiveNow, setLcGoLiveNow] = useState(false);

  // Studio MediaRecorder state
  const previewRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const timerRef = useRef(null);
  const [recMode, setRecMode] = useState("screen");
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [studioCourse, setStudioCourse] = useState("");
  const [studioTitle, setStudioTitle] = useState("");
  const [studioDesc, setStudioDesc] = useState("");
  const [studioStatus, setStudioStatus] = useState("");

  // File upload state
  const [upCourse, setUpCourse] = useState("");
  const [upTitle, setUpTitle] = useState("");
  const [upDuration, setUpDuration] = useState("45 min");
  const [upFile, setUpFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState("");

  // External video link state
  const [linkCourse, setLinkCourse] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  // Send Live Alert state
  const [alTitle, setAlTitle] = useState("");
  const [alMessage, setAlMessage] = useState("");
  const [alSeverity, setAlSeverity] = useState("urgent");
  const [alCourse, setAlCourse] = useState("");
  const [alertSendStatus, setAlertSendStatus] = useState("");

  const loadAll = useCallback(async () => {
    const [cData, lData, rData] = await Promise.all([
      apiFetch("/api/courses"),
      apiFetch("/api/live-classes"),
      apiFetch("/api/recordings"),
    ]);
    const cList = cData.courses || [];
    setCourses(cList);
    if (cList.length > 0) {
      const firstId = String(cList[0].id);
      setLcCourse((prev) => prev || firstId);
      setStudioCourse((prev) => prev || firstId);
      setUpCourse((prev) => prev || firstId);
      setLinkCourse((prev) => prev || firstId);
    }
    setLiveClasses(lData.live_classes || []);
    setRecordings(rData.recordings || []);
  }, []);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const loadLiveOnly = useCallback(() => {
    apiFetch("/api/live-classes")
      .then((d) => setLiveClasses(d.live_classes || []))
      .catch(() => {});
  }, []);

  async function handleCreateLive(e, refreshAlerts) {
    e.preventDefault();
    await apiFetch("/api/live-classes", {
      method: "POST",
      body: {
        course_id: Number(lcCourse),
        title: lcTitle.trim(),
        room_mode: lcMode,
        external_url: lcUrl.trim(),
        scheduled_at: lcScheduled,
        duration_mins: Number(lcDuration || 60),
        description: lcDesc.trim(),
        go_live_now: lcGoLiveNow,
      },
    });
    setLcTitle("");
    setLcUrl("");
    setLcDesc("");
    setLcGoLiveNow(false);
    await Promise.all([loadAll(), refreshAlerts()]);
  }

  async function handleLiveStatus(id, status, refreshAlerts) {
    await apiFetch(`/api/live-classes/${id}/status`, {
      method: "POST",
      body: { status },
    });
    await Promise.all([loadAll(), refreshAlerts()]);
  }

  async function handleDeleteLive(id) {
    await apiFetch(`/api/live-classes/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleStartRecording() {
    setStudioStatus("");
    setRecordedBlob(null);
    try {
      let stream;
      if (recMode === "screen") {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream = new MediaStream([
            ...displayStream.getVideoTracks(),
            ...micStream.getAudioTracks(),
          ]);
        } catch {
          stream = displayStream;
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }

      const vid = previewRef.current;
      if (vid) {
        vid.srcObject = stream;
        vid.controls = false;
        vid.muted = true;
        await vid.play();
      }

      const chunks = [];
      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
          ? "video/webm;codecs=vp8"
          : "video/webm",
      });
      mediaRecorderRef.current = recorder;
      setRecSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        clearInterval(timerRef.current);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: "video/webm" });
        setRecordedBlob(blob);
        setIsRecording(false);
        if (previewRef.current) {
          previewRef.current.srcObject = null;
          previewRef.current.src = URL.createObjectURL(blob);
          previewRef.current.muted = false;
          previewRef.current.controls = true;
        }
        setStudioStatus(
          `Recording ready (${(blob.size / 1024 / 1024).toFixed(2)} MB). Enter title and click Publish.`
        );
      };

      recorder.start(500);
      setIsRecording(true);
      timerRef.current = setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setStudioStatus(`Could not start capture: ${err.message}`);
    }
  }

  function handleStopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  async function handlePublishRecorded(e, refreshAlerts) {
    e.preventDefault();
    if (!recordedBlob) return;
    setStudioStatus("Uploading recording to server...");
    const params = new URLSearchParams({
      course_id: studioCourse,
      title: studioTitle.trim(),
      description: studioDesc.trim(),
      duration: fmtSecs(recSeconds),
      filename: "lecture_recording.webm",
    });
    try {
      await apiFetch(`/api/recordings/upload?${params.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "video/webm" },
        body: recordedBlob,
      });
      setStudioStatus("Recording published and students alerted!");
      setStudioTitle("");
      setStudioDesc("");
      setRecordedBlob(null);
      await Promise.all([loadAll(), refreshAlerts()]);
    } catch (err) {
      setStudioStatus(`Upload failed: ${err.message}`);
    }
  }

  async function handleFileUpload(e, refreshAlerts) {
    e.preventDefault();
    if (!upFile) return;
    setUploadStatus(`Uploading ${upFile.name}...`);
    const params = new URLSearchParams({
      course_id: upCourse,
      title: upTitle.trim(),
      duration: upDuration.trim() || "Recorded",
      filename: upFile.name,
    });
    try {
      await apiFetch(`/api/recordings/upload?${params.toString()}`, {
        method: "POST",
        headers: { "Content-Type": upFile.type || "application/octet-stream" },
        body: upFile,
      });
      setUploadStatus("Uploaded and students notified!");
      setUpTitle("");
      setUpFile(null);
      e.target.reset();
      await Promise.all([loadAll(), refreshAlerts()]);
    } catch (err) {
      setUploadStatus(`Upload error: ${err.message}`);
    }
  }

  async function handleLinkRec(e, refreshAlerts) {
    e.preventDefault();
    await apiFetch("/api/recordings/link", {
      method: "POST",
      body: {
        course_id: Number(linkCourse),
        title: linkTitle.trim(),
        external_url: linkUrl.trim(),
      },
    });
    setLinkTitle("");
    setLinkUrl("");
    await Promise.all([loadAll(), refreshAlerts()]);
  }

  async function handleSendAlert(e, refreshAlerts) {
    e.preventDefault();
    await apiFetch("/api/alerts", {
      method: "POST",
      body: {
        title: alTitle.trim(),
        message: alMessage.trim(),
        severity: alSeverity,
        alert_type: "live_alert",
        target_role: "student",
        target_course_id: alCourse ? Number(alCourse) : null,
        is_live_banner: true,
      },
    });
    setAlertSendStatus("Live alert broadcast sent to active students!");
    setAlTitle("");
    setAlMessage("");
    await refreshAlerts();
  }

  const liveNowCount = liveClasses.filter((c) => c.status === "live").length;
  const scheduledCount = liveClasses.filter((c) => c.status === "scheduled").length;
  const totalViews = recordings.reduce((acc, r) => acc + (r.views_count || 0), 0);

  return (
    <PortalShell
      roleLabel="Teacher"
      roleBadgeClass="badge-teacher"
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLiveClassEvent={loadLiveOnly}
      navItems={[
        { id: "overview", label: "Overview" },
        { id: "live", label: "Manage Live Classes", badge: liveNowCount },
        { id: "studio", label: "Record & Upload Class" },
        { id: "recordings", label: "Recorded Library" },
        { id: "alerts", label: "Send Live Alert" },
      ]}
    >
      {({ alerts, refreshAlerts }) => (
        <>
          {activeTab === "overview" && (
            <section>
              <div className="section-header">
                <div>
                  <h1 style={{ fontSize: "1.75rem" }}>Welcome, {user?.name}</h1>
                  <p>
                    Start live classes, record lectures in your browser, upload MP4s, and alert students in real time.
                  </p>
                </div>
                <div className="gap-8">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setActiveTab("live")}
                  >
                    + Schedule / Go Live
                  </button>
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={() => setActiveTab("studio")}
                  >
                    ⏺ Record Lecture
                  </button>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Active Live Classes</div>
                  <div className="kpi-value">{liveNowCount}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Scheduled Classes</div>
                  <div className="kpi-value">{scheduledCount}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Published Recordings</div>
                  <div className="kpi-value">{recordings.length}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Total Recording Views</div>
                  <div className="kpi-value">{totalViews}</div>
                </div>
              </div>

              <div className="card">
                <h3 className="mb-14">Quick Actions</h3>
                <div className="grid-3">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveTab("live")}
                  >
                    🎥 Host a Live Class
                  </button>
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() => setActiveTab("studio")}
                  >
                    ⏺ Record or Upload Class
                  </button>
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => setActiveTab("alerts")}
                  >
                    🚨 Broadcast Live Alert
                  </button>
                </div>
              </div>
            </section>
          )}

          {activeTab === "live" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Manage Live Classes</h2>
                  <p>
                    Create a live session and toggle Go Live to alert enrolled students immediately.
                  </p>
                </div>
              </div>

              <div className="card mb-14">
                <h3 className="mb-14">Schedule or Start Instant Live Class</h3>
                <form onSubmit={(e) => handleCreateLive(e, refreshAlerts)} className="grid-2">
                  <div className="form-group">
                    <label htmlFor="lcCourse">Course / Batch</label>
                    <select
                      id="lcCourse"
                      className="select"
                      value={lcCourse}
                      onChange={(e) => setLcCourse(e.target.value)}
                      required
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="lcTitle">Session Title</label>
                    <input
                      id="lcTitle"
                      className="input"
                      required
                      value={lcTitle}
                      onChange={(e) => setLcTitle(e.target.value)}
                      placeholder="e.g., Integration by Parts — Doubt Solving"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="lcMode">Classroom Mode</label>
                    <select
                      id="lcMode"
                      className="select"
                      value={lcMode}
                      onChange={(e) => setLcMode(e.target.value)}
                    >
                      <option value="jitsi">Built-in Live Classroom (Jitsi WebRTC)</option>
                      <option value="external">External Link (Zoom / Google Meet / YouTube)</option>
                    </select>
                  </div>
                  {lcMode === "external" && (
                    <div className="form-group">
                      <label htmlFor="lcUrl">External Meeting URL</label>
                      <input
                        id="lcUrl"
                        className="input"
                        type="url"
                        required
                        value={lcUrl}
                        onChange={(e) => setLcUrl(e.target.value)}
                        placeholder="https://meet.google.com/..."
                      />
                    </div>
                  )}
                  <div className="form-group">
                    <label htmlFor="lcScheduled">Scheduled Date &amp; Time</label>
                    <input
                      id="lcScheduled"
                      className="input"
                      type="datetime-local"
                      required
                      value={lcScheduled}
                      onChange={(e) => setLcScheduled(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="lcDuration">Duration (minutes)</label>
                    <input
                      id="lcDuration"
                      className="input"
                      type="number"
                      min={10}
                      max={300}
                      value={lcDuration}
                      onChange={(e) => setLcDuration(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                    <label htmlFor="lcDesc">Topic Description</label>
                    <input
                      id="lcDesc"
                      className="input"
                      value={lcDesc}
                      onChange={(e) => setLcDesc(e.target.value)}
                      placeholder="Key concepts covered in this live class..."
                    />
                  </div>
                  <div className="flex-between" style={{ gridColumn: "1 / -1" }}>
                    <label className="gap-8" style={{ cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={lcGoLiveNow}
                        onChange={(e) => setLcGoLiveNow(e.target.checked)}
                      />
                      <span>Go LIVE immediately (sends urgent Live Alert to enrolled students)</span>
                    </label>
                    <button type="submit" className="btn btn-primary">
                      Create Live Class
                    </button>
                  </div>
                </form>
              </div>

              <div className="grid-2">
                {liveClasses.length === 0 ? (
                  <div className="empty-state">No live classes created yet.</div>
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
                      <p className="muted mt-12" style={{ fontSize: "0.88rem" }}>
                        {lc.description}
                      </p>
                      <div className="muted mt-12" style={{ fontSize: "0.82rem" }}>
                        {formatDateTime(lc.scheduled_at)} • {lc.duration_mins} min •{" "}
                        {lc.room_mode.toUpperCase()}
                      </div>
                      <div className="gap-8 mt-18">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setActiveLiveRoom(lc)}
                        >
                          Open Classroom
                        </button>
                        {lc.status !== "live" ? (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => handleLiveStatus(lc.id, "live", refreshAlerts)}
                          >
                            Go Live &amp; Alert
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-warning btn-sm"
                            onClick={() => handleLiveStatus(lc.id, "ended", refreshAlerts)}
                          >
                            End Class
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteLive(lc.id)}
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

          {activeTab === "studio" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Record &amp; Upload Class</h2>
                  <p>
                    Record your screen or webcam directly in React, or upload an MP4/WebM video file.
                  </p>
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <h3 className="mb-14">In-Browser Lecture Recorder</h3>
                  <div className="form-group">
                    <label htmlFor="recModeSelect">Capture Source</label>
                    <select
                      id="recModeSelect"
                      className="select"
                      value={recMode}
                      onChange={(e) => setRecMode(e.target.value)}
                    >
                      <option value="screen">Screen + Microphone (Best for slides/whiteboard)</option>
                      <option value="camera">Camera + Microphone</option>
                    </select>
                  </div>

                  <video
                    ref={previewRef}
                    className="video-player"
                    muted
                    autoPlay
                    playsInline
                    style={{ height: 240, objectFit: "cover", marginBottom: 12 }}
                  />

                  <div className="flex-between mb-14">
                    <div className="gap-8">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={isRecording}
                        onClick={handleStartRecording}
                      >
                        ⏺ Start Recording
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!isRecording}
                        onClick={handleStopRecording}
                      >
                        ⏹ Stop
                      </button>
                    </div>
                    <span className="badge badge-info">{fmtSecs(recSeconds)}</span>
                  </div>

                  <form onSubmit={(e) => handlePublishRecorded(e, refreshAlerts)}>
                    <div className="form-group">
                      <label htmlFor="studioCourse">Course</label>
                      <select
                        id="studioCourse"
                        className="select"
                        value={studioCourse}
                        onChange={(e) => setStudioCourse(e.target.value)}
                        required
                      >
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} — {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label htmlFor="studioTitle">Lecture Title</label>
                      <input
                        id="studioTitle"
                        className="input"
                        required
                        value={studioTitle}
                        onChange={(e) => setStudioTitle(e.target.value)}
                        placeholder="e.g., Recorded Session: Wave Optics"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="studioDesc">Notes / Description</label>
                      <input
                        id="studioDesc"
                        className="input"
                        value={studioDesc}
                        onChange={(e) => setStudioDesc(e.target.value)}
                        placeholder="Summary of topics covered"
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-success"
                      disabled={!recordedBlob}
                      style={{ width: "100%" }}
                    >
                      Publish Recorded Lecture to Students
                    </button>
                    {studioStatus && (
                      <p className="muted mt-12" style={{ fontSize: "0.84rem" }}>
                        {studioStatus}
                      </p>
                    )}
                  </form>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                  <div className="card">
                    <h3 className="mb-14">Upload Video File (.mp4 / .webm / .mov)</h3>
                    <form onSubmit={(e) => handleFileUpload(e, refreshAlerts)}>
                      <div className="form-group">
                        <label htmlFor="upCourse">Course</label>
                        <select
                          id="upCourse"
                          className="select"
                          value={upCourse}
                          onChange={(e) => setUpCourse(e.target.value)}
                          required
                        >
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} — {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="upTitle">Recording Title</label>
                        <input
                          id="upTitle"
                          className="input"
                          required
                          value={upTitle}
                          onChange={(e) => setUpTitle(e.target.value)}
                          placeholder="Lecture 04: Matrices & Determinants"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="upDuration">Duration Label</label>
                        <input
                          id="upDuration"
                          className="input"
                          value={upDuration}
                          onChange={(e) => setUpDuration(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="upFile">Video File</label>
                        <input
                          id="upFile"
                          className="input"
                          type="file"
                          accept=".mp4,.webm,.mov,.mkv,.ogg,video/*"
                          required
                          onChange={(e) => setUpFile(e.target.files?.[0] || null)}
                        />
                      </div>
                      <button type="submit" className="btn btn-primary" style={{ width: "100%" }}>
                        Upload &amp; Notify Students
                      </button>
                      {uploadStatus && (
                        <p className="muted mt-12" style={{ fontSize: "0.84rem" }}>
                          {uploadStatus}
                        </p>
                      )}
                    </form>
                  </div>

                  <div className="card">
                    <h3 className="mb-14">Or Link External Recording (YouTube / MP4 URL)</h3>
                    <form onSubmit={(e) => handleLinkRec(e, refreshAlerts)}>
                      <div className="form-group">
                        <label htmlFor="linkCourse">Course</label>
                        <select
                          id="linkCourse"
                          className="select"
                          value={linkCourse}
                          onChange={(e) => setLinkCourse(e.target.value)}
                          required
                        >
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} — {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="linkTitle">Lecture Title</label>
                        <input
                          id="linkTitle"
                          className="input"
                          required
                          value={linkTitle}
                          onChange={(e) => setLinkTitle(e.target.value)}
                          placeholder="Revision Workshop Recording"
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="linkUrl">Video URL</label>
                        <input
                          id="linkUrl"
                          className="input"
                          type="url"
                          required
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="https://www.youtube.com/watch?v=..."
                        />
                      </div>
                      <button type="submit" className="btn btn-secondary" style={{ width: "100%" }}>
                        Save Recording Link
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </section>
          )}

          {activeTab === "recordings" && (
            <section>
              <div className="section-header">
                <div>
                  <h2>Recorded Classes Library</h2>
                  <p>Play or manage your published lecture recordings.</p>
                </div>
              </div>
              <div className="grid-3">
                {recordings.length === 0 ? (
                  <div className="empty-state">No recordings published yet.</div>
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
                      <p className="muted mt-12" style={{ fontSize: "0.86rem" }}>
                        {r.description || ""}
                      </p>
                      <div className="muted mt-12" style={{ fontSize: "0.8rem" }}>
                        Source: {r.source_type} • {r.views_count} views
                      </div>
                      <div className="gap-8 mt-18">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setActiveRecording(r)}
                        >
                          ▶ Preview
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
                  <h2>Send Live Alert</h2>
                  <p>Broadcast real-time popup alerts &amp; persistent notifications to your students.</p>
                </div>
              </div>
              <div className="grid-2">
                <div className="card">
                  <h3 className="mb-14">Compose Live Alert</h3>
                  <form onSubmit={(e) => handleSendAlert(e, refreshAlerts)}>
                    <div className="form-group">
                      <label htmlFor="alTitle">Alert Headline</label>
                      <input
                        id="alTitle"
                        className="input"
                        required
                        value={alTitle}
                        onChange={(e) => setAlTitle(e.target.value)}
                        placeholder="e.g., Extra Doubt Session at 7:30 PM!"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="alMessage">Message</label>
                      <textarea
                        id="alMessage"
                        className="textarea"
                        required
                        value={alMessage}
                        onChange={(e) => setAlMessage(e.target.value)}
                        placeholder="Details for students..."
                      />
                    </div>
                    <div className="grid-2">
                      <div className="form-group">
                        <label htmlFor="alSeverity">Urgency Level</label>
                        <select
                          id="alSeverity"
                          className="select"
                          value={alSeverity}
                          onChange={(e) => setAlSeverity(e.target.value)}
                        >
                          <option value="urgent">Urgent (Live Banner + Chime)</option>
                          <option value="warning">Warning (Important Reminder)</option>
                          <option value="info">Info (General Update)</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="alCourse">Target Batch (optional)</label>
                        <select
                          id="alCourse"
                          className="select"
                          value={alCourse}
                          onChange={(e) => setAlCourse(e.target.value)}
                        >
                          <option value="">All Students</option>
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} — {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <button type="submit" className="btn btn-warning" style={{ width: "100%" }}>
                      🚨 Broadcast Live Alert Now
                    </button>
                    {alertSendStatus && (
                      <p className="muted mt-12" style={{ fontSize: "0.84rem" }}>
                        {alertSendStatus}
                      </p>
                    )}
                  </form>
                </div>

                <div className="card">
                  <h3 className="mb-14">Recent Alerts Sent</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {alerts.length === 0 ? (
                      <div className="empty-state">No alerts sent yet.</div>
                    ) : (
                      alerts.slice(0, 8).map((a) => (
                        <div key={a.id} className="notif-item">
                          <div className="flex-between">
                            <span className={`badge badge-${a.severity}`}>{a.severity}</span>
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
