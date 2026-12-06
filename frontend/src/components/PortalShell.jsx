import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiFetch, connectLiveAlerts, formatDateTime, playAlertChime } from "../lib/api";

export default function PortalShell({
  roleLabel,
  roleBadgeClass,
  navItems,
  activeTab,
  onTabChange,
  onLiveClassEvent,
  onAlertsChange,
  children,
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [sseConnected, setSseConnected] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveBanner, setLiveBanner] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );

  const refreshAlerts = useCallback(async () => {
    try {
      const data = await apiFetch("/api/alerts");
      const list = data.alerts || [];
      const unread = data.unread_count || 0;
      setAlerts(list);
      setUnreadCount(unread);
      onAlertsChange?.(list, unread);
      const urgentUnread = list.find(
        (a) => !a.is_read && a.is_live_banner && a.severity === "urgent"
      );
      if (urgentUnread) {
        setLiveBanner((prev) => prev || urgentUnread);
      }
    } catch {
      // ignore transient error
    }
  }, [onAlertsChange]);

  useEffect(() => {
    refreshAlerts();
  }, [refreshAlerts]);

  useEffect(() => {
    const disconnect = connectLiveAlerts({
      onStatusChange: (connected) => setSseConnected(connected),
      onLiveClassUpdate: (payload) => onLiveClassEvent?.(payload),
      onAlert: async (alert) => {
        playAlertChime(alert.severity);
        const toastId = `${alert.id || Date.now()}-${Math.random()}`;
        setToasts((prev) => [{ ...alert, _toastId: toastId }, ...prev].slice(0, 5));
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t._toastId !== toastId));
        }, 9000);

        if (alert.is_live_banner) {
          setLiveBanner(alert);
        }
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification(alert.title, { body: alert.message });
          } catch {
            // ignore
          }
        }
        await refreshAlerts();
      },
    });
    return disconnect;
  }, [onLiveClassEvent, refreshAlerts]);

  async function handleMarkRead(id) {
    await apiFetch(`/api/alerts/${id}/read`, { method: "POST" });
    await refreshAlerts();
  }

  async function handleMarkAllRead() {
    await apiFetch("/api/alerts/read-all", { method: "POST" });
    await refreshAlerts();
  }

  async function handleEnableDesktopAlerts() {
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
  }

  async function handleLogout() {
    const role = user?.role || "student";
    await logout();
    navigate(`/login/${role}`);
  }

  return (
    <>
      <header className="navbar">
        <div className="container navbar-inner" style={{ maxWidth: "100%", padding: "0 24px" }}>
          <Link to="/" className="brand">
            <span className="brand-mark">JRS</span>
            <span>JRS Coaching</span>
            <span className={`badge ${roleBadgeClass}`}>{roleLabel}</span>
          </Link>

          <div className="nav-actions">
            <span className="badge badge-info">
              {sseConnected ? (
                <>
                  <span className="pulse-dot" style={{ background: "#10b981" }} /> Live Alerts Connected
                </>
              ) : (
                "Reconnecting Alerts..."
              )}
            </span>

            {user?.role === "student" && notifPerm !== "unsupported" && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={notifPerm === "granted"}
                onClick={handleEnableDesktopAlerts}
              >
                {notifPerm === "granted" ? "Desktop Alerts Enabled" : "Enable Desktop Alerts"}
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary bell-btn"
              onClick={() => setDrawerOpen(true)}
              title="Alert Notifications"
            >
              🔔
              {unreadCount > 0 && <span className="bell-count">{unreadCount}</span>}
            </button>

            <span className="muted" style={{ fontSize: "0.9rem" }}>
              {user?.name}
            </span>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </div>
      </header>

      {liveBanner && (
        <div className="live-alert-banner">
          <div className="gap-8">
            <span className="badge badge-urgent">
              <span className="pulse-dot" /> LIVE ALERT
            </span>
            <strong>{liveBanner.title}</strong>
            <span className="muted">{liveBanner.message}</span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setLiveBanner(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="dash-layout">
        <aside className="sidebar">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`side-link ${activeTab === item.id ? "active" : ""}`}
              onClick={() => onTabChange(item.id)}
            >
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="badge badge-live">{item.badge}</span>
              )}
            </button>
          ))}
        </aside>

        <main className="dash-main">{children({ alerts, unreadCount, refreshAlerts })}</main>
      </div>

      {/* Real-time Toast Stack */}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t._toastId} className={`toast ${t.severity || "info"}`}>
            <div className="flex-between" style={{ marginBottom: 4 }}>
              <span className={`badge badge-${t.severity || "info"}`}>
                {t.alert_type === "live_class" ? "LIVE CLASS" : "LIVE ALERT"}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ padding: "2px 8px" }}
                onClick={() => setToasts((prev) => prev.filter((x) => x._toastId !== t._toastId))}
              >
                ✕
              </button>
            </div>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{t.title}</div>
            <div className="muted" style={{ fontSize: "0.86rem" }}>
              {t.message}
            </div>
          </div>
        ))}
      </div>

      {/* Notification Bell Slide-Over Drawer */}
      {drawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />
          <aside className="notif-drawer">
            <div className="flex-between">
              <h3>Alert Notifications</h3>
              <div className="gap-8">
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleMarkAllRead}>
                  Mark all read
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDrawerOpen(false)}
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="notif-list">
              {alerts.length === 0 ? (
                <div className="empty-state">No alert notifications yet.</div>
              ) : (
                alerts.map((a) => (
                  <div key={a.id} className={`notif-item ${a.is_read ? "" : "unread"}`}>
                    <div className="flex-between" style={{ marginBottom: 6 }}>
                      <span className={`badge badge-${a.severity || "info"}`}>
                        {a.alert_type.replace("_", " ")}
                      </span>
                      <span className="muted" style={{ fontSize: "0.76rem" }}>
                        {formatDateTime(a.created_at)}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>{a.title}</div>
                    <div className="muted" style={{ fontSize: "0.86rem", marginBottom: 8 }}>
                      {a.message}
                    </div>
                    <div className="flex-between">
                      <span className="muted" style={{ fontSize: "0.78rem" }}>
                        {a.course_code || "All Courses"} • By {a.sender_name || "System"}
                      </span>
                      {a.is_read ? (
                        <span className="muted" style={{ fontSize: "0.76rem" }}>
                          Read
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleMarkRead(a.id)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </>
      )}
    </>
  );
}
