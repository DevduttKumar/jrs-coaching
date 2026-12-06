/** Shared API client, formatting, sound chime, and SSE live alerts listener. */

export function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).replace("T", " ");
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function apiFetch(url, options = {}) {
  const opts = {
    credentials: "same-origin",
    ...options,
  };
  if (opts.body && !(opts.body instanceof Blob) && typeof opts.body === "object") {
    opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function playAlertChime(severity = "info") {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = severity === "urgent" ? 880 : severity === "warning" ? 660 : 520;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // autoplay may block before user gesture
  }
}

export function connectLiveAlerts({ onAlert, onLiveClassUpdate, onStatusChange }) {
  const es = new EventSource("/api/events");
  es.addEventListener("connected", () => onStatusChange?.(true));
  es.addEventListener("alert", (ev) => {
    try {
      onAlert?.(JSON.parse(ev.data));
    } catch {
      // ignore malformed event
    }
  });
  es.addEventListener("live_class_status", (ev) => {
    try {
      onLiveClassUpdate?.(JSON.parse(ev.data));
    } catch {
      // ignore
    }
  });
  es.onerror = () => onStatusChange?.(false);
  return () => es.close();
}
