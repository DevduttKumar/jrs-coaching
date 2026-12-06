export default function LiveClassroomModal({ liveClass, user, onClose }) {
  if (!liveClass) return null;

  const isExternal = liveClass.room_mode === "external" && liveClass.external_url;
  const room = encodeURIComponent(liveClass.room_name || `ApexCoaching-${liveClass.id}`);
  const displayName = encodeURIComponent(user?.name || "Participant");
  const jitsiUrl = `https://meet.jit.si/${room}#userInfo.displayName="${displayName}"&config.prejoinPageEnabled=false`;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <div className="flex-between mb-14">
          <h3>Live Classroom — {liveClass.title}</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close ✕
          </button>
        </div>

        {isExternal ? (
          <div>
            <p className="muted mb-14">
              Course: <strong>{liveClass.course_code}</strong> • Host:{" "}
              <strong>{liveClass.teacher_name}</strong>
            </p>
            <div className="card">
              <p style={{ marginBottom: 14 }}>This live class is hosted on an external meeting link:</p>
              <a
                className="btn btn-primary"
                href={liveClass.external_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Live Meeting Room ↗
              </a>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex-between mb-14">
              <div className="gap-8">
                <span className="badge badge-live">
                  <span className="pulse-dot" /> LIVE ROOM
                </span>
                <span className="muted">
                  {liveClass.course_code} • Instructor: {liveClass.teacher_name}
                </span>
              </div>
              <a
                className="btn btn-secondary btn-sm"
                href={jitsiUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in Full Tab ↗
              </a>
            </div>
            <iframe
              className="classroom-frame"
              src={jitsiUrl}
              allow="camera; microphone; fullscreen; display-capture; autoplay"
              title="Live Coaching Classroom"
            />
            <p className="muted mt-12" style={{ fontSize: "0.82rem" }}>
              Tip: If your browser blocks camera/mic inside an iframe or you are offline, use "Open in Full Tab" above.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
