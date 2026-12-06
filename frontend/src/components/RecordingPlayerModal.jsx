import { useEffect, useState } from "react";
import { apiFetch, resolveMediaUrl } from "../lib/api";

function getYoutubeId(url) {
  const m = String(url || "").match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}

export default function RecordingPlayerModal({ recording, onClose }) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(15);

  useEffect(() => {
    if (!recording) return;
    apiFetch(`/api/recordings/${recording.id}/view`, { method: "POST" }).catch(() => {});
  }, [recording]);

  useEffect(() => {
    if (!recording || recording.source_type !== "demo") return;
    const timer = setInterval(() => {
      if (!playing) return;
      setProgress((prev) => {
        if (prev + 4 > 100) {
          setSlideIdx((s) => (s + 1) % 3);
          return 15;
        }
        return prev + 4;
      });
    }, 800);
    return () => clearInterval(timer);
  }, [recording, playing]);

  if (!recording) return null;

  const slides = [
    {
      heading: "1. Core Concept & Formula Overview",
      notes: recording.description || "Foundational principles and problem-solving framework.",
      formula: "Step 1: Identify given constraints -> Apply core theorem -> Verify edge cases.",
    },
    {
      heading: "2. Worked Example Walkthrough",
      notes: `Instructor ${recording.teacher_name} demonstrates two high-yield exam questions.`,
      formula: "Practice Tip: Eliminate wrong choices by checking units and boundary values.",
    },
    {
      heading: "3. Summary & Homework Checklist",
      notes: "Review the formula sheet and attempt the 10-question practice drill before next live class.",
      formula: "Next Live Class: Check your Live Classes tab for upcoming schedule!",
    },
  ];

  const ytId = recording.source_type === "link" ? getYoutubeId(recording.stream_url) : null;
  const activeSlide = slides[slideIdx];

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <div className="flex-between mb-14">
          <h3>{recording.title}</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close ✕
          </button>
        </div>

        <p className="muted mb-14">
          {recording.course_code} • {recording.teacher_name} • {recording.duration_text}
        </p>

        {recording.source_type === "upload" && recording.stream_url ? (
          <div>
            <video
              className="video-player"
              controls
              autoPlay
              src={resolveMediaUrl(recording.stream_url)}
            />
            <p className="muted mt-12">{recording.description}</p>
          </div>
        ) : recording.source_type === "link" && recording.stream_url ? (
          ytId ? (
            <div>
              <iframe
                className="classroom-frame"
                src={`https://www.youtube.com/embed/${ytId}?autoplay=1`}
                allow="autoplay; encrypted-media; fullscreen"
                allowFullScreen
                title={recording.title}
              />
              <p className="muted mt-12">{recording.description}</p>
            </div>
          ) : (
            <div>
              <video className="video-player" controls autoPlay src={recording.stream_url} />
              <div className="mt-12 flex-between">
                <span className="muted">{recording.description}</span>
                <a
                  className="btn btn-secondary btn-sm"
                  href={recording.stream_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Video Link ↗
                </a>
              </div>
            </div>
          )
        ) : (
          <div className="demo-lecture-stage">
            <div className="flex-between">
              <span className="badge badge-info">Recorded Lecture Replay</span>
              <span className="muted">
                Slide {slideIdx + 1} / {slides.length}
              </span>
            </div>

            <div>
              <h3 style={{ fontSize: "1.4rem", marginBottom: 10 }}>{activeSlide.heading}</h3>
              <p className="muted" style={{ fontSize: "1rem", marginBottom: 14 }}>
                {activeSlide.notes}
              </p>
              <div className="card" style={{ background: "rgba(11,16,32,0.7)", padding: 14 }}>
                <code style={{ color: "#67e8f9" }}>{activeSlide.formula}</code>
              </div>
            </div>

            <div>
              <div
                style={{
                  height: 6,
                  background: "rgba(255,255,255,0.12)",
                  borderRadius: 999,
                  overflow: "hidden",
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${progress}%`,
                    background: "linear-gradient(90deg,#6366f1,#06b6d4)",
                    transition: "width 0.3s",
                  }}
                />
              </div>
              <div className="flex-between">
                <div className="gap-8">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setPlaying((p) => !p)}
                  >
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const next = (slideIdx - 1 + slides.length) % slides.length;
                      setSlideIdx(next);
                      setProgress(Math.round(((next + 1) / slides.length) * 100));
                    }}
                  >
                    Prev Slide
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const next = (slideIdx + 1) % slides.length;
                      setSlideIdx(next);
                      setProgress(Math.round(((next + 1) / slides.length) * 100));
                    }}
                  >
                    Next Slide
                  </button>
                </div>
                <span className="muted" style={{ fontSize: "0.82rem" }}>
                  Upload or record real MP4/WebM in Teacher Portal
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
