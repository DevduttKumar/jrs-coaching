"""HTTP server, REST APIs, SSE live-alert broker, and video streaming for JRS Coaching."""

import json
import mimetypes
import os
import queue
import re
import secrets
import threading
import urllib.parse
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if __package__:
    from . import db
else:
    import db

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BASE_DIR)
FRONTEND_DIST = os.path.join(ROOT_DIR, "frontend", "dist")
UPLOAD_DIR = db.UPLOAD_DIR

ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".mov", ".mkv", ".ogg"}
MAX_UPLOAD_BYTES = 500 * 1024 * 1024  # 500 MB
SESSION_COOKIE = "coaching_session"
CORS_ORIGIN = os.environ.get("CORS_ORIGIN", "").strip()


class SSEBroker:
    """Thread-safe Server-Sent Events pub/sub broker for real-time live alerts."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._clients: list[dict] = []

    def subscribe(self, user: dict, enrolled_course_ids: set[int]) -> queue.Queue:
        q: queue.Queue = queue.Queue(maxsize=100)
        client = {
            "queue": q,
            "user_id": user["id"],
            "role": user["role"],
            "courses": enrolled_course_ids,
        }
        with self._lock:
            self._clients.append(client)
        return q

    def unsubscribe(self, q: queue.Queue) -> None:
        with self._lock:
            self._clients = [c for c in self._clients if c["queue"] is not q]

    def publish(self, event_name: str, payload: dict) -> None:
        target_role = payload.get("target_role", "all")
        target_course_id = payload.get("target_course_id")

        with self._lock:
            clients_snapshot = list(self._clients)

        for client in clients_snapshot:
            role_ok = (
                target_role == "all"
                or client["role"] == target_role
                or client["role"] == "admin"
            )
            course_ok = (
                target_course_id is None
                or client["role"] in ("admin", "teacher")
                or int(target_course_id) in client["courses"]
            )
            if role_ok and course_ok:
                try:
                    client["queue"].put_nowait((event_name, payload))
                except queue.Full:
                    pass


BROKER = SSEBroker()


def _get_enrolled_course_ids(user_id: int) -> set[int]:
    with db.get_db() as conn:
        rows = conn.execute(
            "SELECT course_id FROM enrollments WHERE student_id = ?", (user_id,)
        ).fetchall()
    return {int(r["course_id"]) for r in rows}


def _create_and_broadcast_alert(
    *,
    sender_id: int | None,
    title: str,
    message: str,
    alert_type: str = "live_alert",
    severity: str = "info",
    target_role: str = "all",
    target_course_id: int | None = None,
    link_url: str = "",
    is_live_banner: bool = True,
) -> dict:
    now_iso = db.utc_now_iso()
    with db.get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO alerts (
                sender_id, title, message, alert_type, severity, target_role,
                target_course_id, link_url, is_live_banner, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sender_id,
                title,
                message,
                alert_type,
                severity,
                target_role,
                target_course_id,
                link_url,
                1 if is_live_banner else 0,
                now_iso,
            ),
        )
        alert_id = cur.lastrowid
        row = conn.execute(
            """
            SELECT a.*, u.name AS sender_name, c.title AS course_title, c.code AS course_code
            FROM alerts a
            LEFT JOIN users u ON u.id = a.sender_id
            LEFT JOIN courses c ON c.id = a.target_course_id
            WHERE a.id = ?
            """,
            (alert_id,),
        ).fetchone()

    alert_dict = dict(row)
    alert_dict["is_live_banner"] = bool(alert_dict["is_live_banner"])
    BROKER.publish("alert", alert_dict)
    return alert_dict


class CoachingHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        # Clean concise request logging
        print(f"[{self.address_string()}] {format % args}")

    # -------------------- Helpers --------------------

    def _cors_headers(self) -> list[tuple[str, str]]:
        origin = self.headers.get("Origin", "").strip()
        if not origin:
            return []
        allowed = [o.strip() for o in CORS_ORIGIN.split(",") if o.strip()]
        is_allowed = (
            "*" in allowed
            or origin in allowed
            or (
                os.environ.get("ALLOW_VERCEL_CORS", "1") == "1"
                and origin.startswith("https://")
                and origin.endswith(".vercel.app")
            )
            or origin.startswith(("http://localhost:", "http://127.0.0.1:"))
        )
        if not is_allowed:
            return []
        return [
            ("Access-Control-Allow-Origin", origin),
            ("Access-Control-Allow-Credentials", "true"),
            ("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS"),
            ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
            ("Vary", "Origin"),
        ]

    def _session_cookie_header(self, token: str, max_age: int) -> str:
        is_https = self.headers.get("X-Forwarded-Proto", "").lower() == "https"
        if is_https:
            return f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=None; Secure; Max-Age={max_age}"
        return f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}"

    def _send_json(
        self,
        data: dict | list,
        status: int = 200,
        extra_headers: list[tuple[str, str]] | None = None,
    ) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in self._cors_headers():
            self.send_header(k, v)
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_error_json(self, message: str, status: int = 400) -> None:
        self._send_json({"error": message}, status=status)

    def _read_json_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length")
        if length <= 0 or length > 2 * 1024 * 1024:
            raise ValueError("Request body empty or too large")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            raise ValueError("Invalid JSON payload") from exc
        if not isinstance(data, dict):
            raise ValueError("JSON object expected")
        return data

    def _get_session_token(self) -> str | None:
        cookie_header = self.headers.get("Cookie")
        if cookie_header:
            jar = cookies.SimpleCookie()
            try:
                jar.load(cookie_header)
                morsel = jar.get(SESSION_COOKIE)
                if morsel and morsel.value:
                    return morsel.value
            except Exception:
                pass
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            return auth_header[7:].strip() or None
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        token_q = qs.get("token", [""])[0].strip()
        return token_q or None

    def _current_user(self) -> dict | None:
        return db.get_user_by_session(self._get_session_token())

    def _require_auth(self, roles: tuple[str, ...] | None = None) -> dict | None:
        user = self._current_user()
        if not user:
            self._send_error_json("Authentication required", status=401)
            return None
        if roles and user["role"] not in roles:
            self._send_error_json(
                f"Access denied. Required role: {', '.join(roles)}", status=403
            )
            return None
        return user

    # -------------------- Routing --------------------

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Content-Length", "0")
        for k, v in self._cors_headers():
            self.send_header(k, v)
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/events":
            self._handle_sse()
            return
        if path.startswith("/api/"):
            self._route_api_get(path, parsed.query)
            return
        if path.startswith("/media/recordings/"):
            filename = path[len("/media/recordings/") :]
            self._serve_recording_file(filename)
            return
        self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if not path.startswith("/api/"):
            self._send_error_json("Not found", status=404)
            return
        self._route_api_post(path, parsed.query)

    def do_PATCH(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        m = re.fullmatch(r"/api/admin/users/(\d+)", path)
        if m:
            self._api_admin_update_user(int(m.group(1)))
            return
        self._send_error_json("Endpoint not found", status=404)

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if m := re.fullmatch(r"/api/courses/(\d+)", path):
            self._api_delete_course(int(m.group(1)))
            return
        if m := re.fullmatch(r"/api/live-classes/(\d+)", path):
            self._api_delete_live_class(int(m.group(1)))
            return
        if m := re.fullmatch(r"/api/recordings/(\d+)", path):
            self._api_delete_recording(int(m.group(1)))
            return
        if m := re.fullmatch(r"/api/admin/users/(\d+)", path):
            self._api_admin_delete_user(int(m.group(1)))
            return
        self._send_error_json("Endpoint not found", status=404)

    # -------------------- Static & Media Serving --------------------

    def _serve_static(self, req_path: str) -> None:
        dist_index = os.path.join(FRONTEND_DIST, "index.html")
        if not os.path.isfile(dist_index):
            self.send_response(503)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            msg = b"React frontend not built yet. Run 'npm run build' in frontend/."
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            return

        rel = req_path.lstrip("/")
        candidate = os.path.normpath(os.path.join(FRONTEND_DIST, rel)) if rel else dist_index
        if candidate.startswith(FRONTEND_DIST) and os.path.isfile(candidate):
            safe_path = candidate
        elif "." in os.path.basename(rel):
            self.send_response(404)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", "9")
            self.end_headers()
            self.wfile.write(b"Not Found")
            return
        else:
            # React Router SPA history fallback
            safe_path = dist_index

        ctype, _ = mimetypes.guess_type(safe_path)
        if safe_path.endswith((".js", ".mjs")):
            ctype = "application/javascript; charset=utf-8"
        elif safe_path.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        elif safe_path.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        elif safe_path.endswith(".svg"):
            ctype = "image/svg+xml"
        elif not ctype:
            ctype = "application/octet-stream"

        with open(safe_path, "rb") as f:
            data = f.read()

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache" if safe_path.endswith(".html") else "public, max-age=3600")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _serve_recording_file(self, filename: str) -> None:
        user = self._current_user()
        if not user:
            self._send_error_json("Authentication required to stream recording", status=401)
            return

        clean_name = os.path.basename(urllib.parse.unquote(filename))
        full_path = os.path.normpath(os.path.join(UPLOAD_DIR, clean_name))
        if not full_path.startswith(UPLOAD_DIR) or not os.path.isfile(full_path):
            self._send_error_json("Recording file not found", status=404)
            return

        file_size = os.path.getsize(full_path)
        ctype, _ = mimetypes.guess_type(full_path)
        if not ctype:
            ctype = "video/webm" if full_path.endswith(".webm") else "video/mp4"

        range_header = self.headers.get("Range")
        start = 0
        end = file_size - 1
        status = 200

        if range_header and range_header.startswith("bytes="):
            spec = range_header[6:].split(",")[0].strip()
            parts = spec.split("-")
            try:
                if parts[0]:
                    start = int(parts[0])
                if len(parts) > 1 and parts[1]:
                    end = min(int(parts[1]), file_size - 1)
                if start > end or start >= file_size:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                status = 206
            except ValueError:
                start = 0
                end = file_size - 1

        chunk_len = (end - start) + 1
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(chunk_len))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.end_headers()

        try:
            with open(full_path, "rb") as f:
                f.seek(start)
                remaining = chunk_len
                while remaining > 0:
                    buf = f.read(min(65536, remaining))
                    if not buf:
                        break
                    self.wfile.write(buf)
                    remaining -= len(buf)
        except (BrokenPipeError, ConnectionResetError):
            pass

    # -------------------- SSE Real-Time Stream --------------------

    def _handle_sse(self) -> None:
        user = self._current_user()
        if not user:
            self._send_error_json("Authentication required", status=401)
            return

        enrolled = _get_enrolled_course_ids(user["id"]) if user["role"] == "student" else set()
        q = BROKER.subscribe(user, enrolled)

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        for k, v in self._cors_headers():
            self.send_header(k, v)
        self.end_headers()

        try:
            hello = json.dumps({"user_id": user["id"], "role": user["role"]})
            self.wfile.write(f"event: connected\ndata: {hello}\n\n".encode("utf-8"))
            self.wfile.flush()

            while True:
                try:
                    event_name, payload = q.get(timeout=20)
                    msg = json.dumps(payload)
                    self.wfile.write(
                        f"event: {event_name}\ndata: {msg}\n\n".encode("utf-8")
                    )
                    self.wfile.flush()
                except queue.Empty:
                    self.wfile.write(b": heartbeat\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            BROKER.unsubscribe(q)

    # -------------------- API GET Routes --------------------

    def _route_api_get(self, path: str, query: str) -> None:
        if path == "/api/health":
            self._send_json({"status": "ok", "service": "jrs-coaching"})
        elif path == "/api/public/summary":
            self._api_public_summary()
        elif path == "/api/auth/me":
            user = self._current_user()
            self._send_json({"user": user})
        elif path == "/api/courses":
            self._api_get_courses()
        elif path == "/api/live-classes":
            self._api_get_live_classes()
        elif path == "/api/recordings":
            self._api_get_recordings()
        elif path == "/api/alerts":
            self._api_get_alerts()
        elif path == "/api/admin/overview":
            self._api_admin_overview()
        else:
            self._send_error_json("Endpoint not found", status=404)

    def _route_api_post(self, path: str, query: str) -> None:
        if path == "/api/auth/login":
            self._api_login()
        elif path == "/api/auth/register":
            self._api_register()
        elif path == "/api/auth/logout":
            self._api_logout()
        elif path == "/api/courses":
            self._api_create_course()
        elif m := re.fullmatch(r"/api/courses/(\d+)/enroll", path):
            self._api_enroll_course(int(m.group(1)))
        elif path == "/api/live-classes":
            self._api_create_live_class()
        elif m := re.fullmatch(r"/api/live-classes/(\d+)/status", path):
            self._api_update_live_status(int(m.group(1)))
        elif path == "/api/recordings/link":
            self._api_create_recording_link()
        elif path == "/api/recordings/upload":
            self._api_upload_recording(query)
        elif m := re.fullmatch(r"/api/recordings/(\d+)/view", path):
            self._api_increment_recording_view(int(m.group(1)))
        elif path == "/api/alerts":
            self._api_create_alert()
        elif m := re.fullmatch(r"/api/alerts/(\d+)/read", path):
            self._api_mark_alert_read(int(m.group(1)))
        elif path == "/api/alerts/read-all":
            self._api_mark_all_alerts_read()
        elif path == "/api/admin/users":
            self._api_admin_create_user()
        else:
            self._send_error_json("Endpoint not found", status=404)

    # -------------------- Auth Handlers --------------------

    def _api_public_summary(self) -> None:
        with db.get_db() as conn:
            courses = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT c.id, c.title, c.code, c.category, c.description, c.schedule_text,
                           u.name AS teacher_name
                    FROM courses c
                    LEFT JOIN users u ON u.id = c.teacher_id
                    ORDER BY c.id ASC
                    """
                ).fetchall()
            ]
            stats = {
                "courses": len(courses),
                "teachers": conn.execute(
                    "SELECT COUNT(*) AS c FROM users WHERE role='teacher' AND is_active=1"
                ).fetchone()["c"],
                "students": conn.execute(
                    "SELECT COUNT(*) AS c FROM users WHERE role='student' AND is_active=1"
                ).fetchone()["c"],
                "live_now": conn.execute(
                    "SELECT COUNT(*) AS c FROM live_classes WHERE status='live'"
                ).fetchone()["c"],
                "recordings": conn.execute(
                    "SELECT COUNT(*) AS c FROM recordings"
                ).fetchone()["c"],
            }
        self._send_json({"courses": courses, "stats": stats})

    def _api_login(self) -> None:
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        email = str(body.get("email", "")).strip().lower()
        password = str(body.get("password", ""))
        expected_role = str(body.get("expected_role", "")).strip().lower()

        if expected_role not in db.VALID_ROLES:
            self._send_error_json("Invalid login portal role specified.", status=400)
            return
        if not email or not password:
            self._send_error_json("Email and password are required.", status=400)
            return

        with db.get_db() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE LOWER(email) = ?", (email,)
            ).fetchone()

        if not row or not db.verify_password(password, row["password_hash"]):
            self._send_error_json("Invalid email or password.", status=401)
            return

        if not row["is_active"]:
            self._send_error_json(
                "Your account is currently deactivated. Please contact the Admin.", status=403
            )
            return

        if row["role"] != expected_role:
            portal_label = row["role"].capitalize()
            self._send_error_json(
                f"Wrong login portal: this account is registered as {portal_label}. "
                f"Please sign in on the {portal_label} Login page.",
                status=403,
            )
            return

        token = db.create_session(row["id"])
        user_payload = {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "role": row["role"],
            "phone": row["phone"],
            "bio": row["bio"],
        }
        cookie_val = self._session_cookie_header(token, 604800)
        self._send_json(
            {"user": user_payload, "token": token},
            status=200,
            extra_headers=[("Set-Cookie", cookie_val)],
        )

    def _api_register(self) -> None:
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        name = str(body.get("name", "")).strip()
        email = str(body.get("email", "")).strip().lower()
        password = str(body.get("password", ""))
        phone = str(body.get("phone", "")).strip()

        if len(name) < 2:
            self._send_error_json("Please enter your full name.", status=400)
            return
        if "@" not in email or "." not in email:
            self._send_error_json("Please enter a valid email address.", status=400)
            return
        if len(password) < 6:
            self._send_error_json("Password must be at least 6 characters.", status=400)
            return

        now_iso = db.utc_now_iso()
        pw_hash = db.hash_password(password)

        with db.get_db() as conn:
            exists = conn.execute(
                "SELECT id FROM users WHERE LOWER(email) = ?", (email,)
            ).fetchone()
            if exists:
                self._send_error_json("An account with this email already exists.", status=409)
                return

            cur = conn.execute(
                """
                INSERT INTO users (name, email, password_hash, role, phone, bio, is_active, created_at)
                VALUES (?, ?, ?, 'student', ?, 'New Coaching Student', 1, ?)
                """,
                (name, email, pw_hash, phone, now_iso),
            )
            student_id = cur.lastrowid

            # Auto-enroll in existing courses so student sees classes immediately
            courses = conn.execute("SELECT id FROM courses").fetchall()
            for c in courses:
                conn.execute(
                    "INSERT OR IGNORE INTO enrollments (course_id, student_id, enrolled_at) VALUES (?, ?, ?)",
                    (c["id"], student_id, now_iso),
                )

        token = db.create_session(student_id)
        user_payload = {
            "id": student_id,
            "name": name,
            "email": email,
            "role": "student",
            "phone": phone,
            "bio": "New Coaching Student",
        }
        cookie_val = self._session_cookie_header(token, 604800)
        self._send_json(
            {"user": user_payload, "token": token},
            status=201,
            extra_headers=[("Set-Cookie", cookie_val)],
        )

    def _api_logout(self) -> None:
        db.delete_session(self._get_session_token())
        cookie_val = self._session_cookie_header("", 0)
        self._send_json(
            {"ok": True},
            status=200,
            extra_headers=[("Set-Cookie", cookie_val)],
        )

    # -------------------- Courses --------------------

    def _api_get_courses(self) -> None:
        user = self._require_auth()
        if not user:
            return
        with db.get_db() as conn:
            rows = conn.execute(
                """
                SELECT c.*, u.name AS teacher_name,
                       (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS student_count,
                       (SELECT COUNT(*) FROM live_classes lc WHERE lc.course_id = c.id AND lc.status = 'live') AS live_count,
                       (SELECT COUNT(*) FROM recordings r WHERE r.course_id = c.id) AS recording_count
                FROM courses c
                LEFT JOIN users u ON u.id = c.teacher_id
                ORDER BY c.id ASC
                """
            ).fetchall()
            enrolled_ids = (
                _get_enrolled_course_ids(user["id"]) if user["role"] == "student" else set()
            )
        courses = []
        for r in rows:
            item = dict(r)
            item["is_enrolled"] = (r["id"] in enrolled_ids) if user["role"] == "student" else True
            courses.append(item)
        self._send_json({"courses": courses})

    def _api_create_course(self) -> None:
        user = self._require_auth(("admin",))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        title = str(body.get("title", "")).strip()
        code = str(body.get("code", "")).strip().upper()
        category = str(body.get("category", "General")).strip()
        description = str(body.get("description", "")).strip()
        schedule_text = str(body.get("schedule_text", "")).strip()
        teacher_id = body.get("teacher_id")

        if not title or not code:
            self._send_error_json("Course title and code are required.", status=400)
            return

        now_iso = db.utc_now_iso()
        with db.get_db() as conn:
            dup = conn.execute("SELECT id FROM courses WHERE code = ?", (code,)).fetchone()
            if dup:
                self._send_error_json("Course code already exists.", status=409)
                return
            cur = conn.execute(
                """
                INSERT INTO courses (title, code, category, description, teacher_id, schedule_text, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    title,
                    code,
                    category,
                    description,
                    int(teacher_id) if teacher_id else None,
                    schedule_text,
                    now_iso,
                ),
            )
            course_id = cur.lastrowid
        self._send_json({"id": course_id, "ok": True}, status=201)

    def _api_delete_course(self, course_id: int) -> None:
        user = self._require_auth(("admin",))
        if not user:
            return
        with db.get_db() as conn:
            conn.execute("DELETE FROM courses WHERE id = ?", (course_id,))
        self._send_json({"ok": True})

    def _api_enroll_course(self, course_id: int) -> None:
        user = self._require_auth()
        if not user:
            return
        student_id = user["id"]
        if user["role"] == "admin":
            try:
                body = self._read_json_body()
                student_id = int(body.get("student_id", student_id))
            except (ValueError, TypeError):
                pass
        elif user["role"] != "student":
            self._send_error_json("Only students or admins can enroll.", status=403)
            return

        with db.get_db() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO enrollments (course_id, student_id, enrolled_at) VALUES (?, ?, ?)",
                (course_id, student_id, db.utc_now_iso()),
            )
        self._send_json({"ok": True})

    # -------------------- Live Classes --------------------

    def _api_get_live_classes(self) -> None:
        user = self._require_auth()
        if not user:
            return
        with db.get_db() as conn:
            if user["role"] == "student":
                rows = conn.execute(
                    """
                    SELECT lc.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
                    FROM live_classes lc
                    JOIN courses c ON c.id = lc.course_id
                    JOIN users u ON u.id = lc.teacher_id
                    LEFT JOIN enrollments e ON e.course_id = lc.course_id AND e.student_id = ?
                    WHERE e.id IS NOT NULL
                    ORDER BY CASE lc.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, lc.scheduled_at ASC
                    """,
                    (user["id"],),
                ).fetchall()
            elif user["role"] == "teacher":
                rows = conn.execute(
                    """
                    SELECT lc.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
                    FROM live_classes lc
                    JOIN courses c ON c.id = lc.course_id
                    JOIN users u ON u.id = lc.teacher_id
                    WHERE lc.teacher_id = ? OR c.teacher_id = ?
                    ORDER BY CASE lc.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, lc.scheduled_at ASC
                    """,
                    (user["id"], user["id"]),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT lc.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
                    FROM live_classes lc
                    JOIN courses c ON c.id = lc.course_id
                    JOIN users u ON u.id = lc.teacher_id
                    ORDER BY CASE lc.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, lc.scheduled_at ASC
                    """
                ).fetchall()

        self._send_json({"live_classes": [dict(r) for r in rows]})

    def _api_create_live_class(self) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        title = str(body.get("title", "")).strip()
        description = str(body.get("description", "")).strip()
        room_mode = str(body.get("room_mode", "jitsi")).strip().lower()
        external_url = str(body.get("external_url", "")).strip()
        scheduled_at = str(body.get("scheduled_at", "")).strip()
        go_live_now = bool(body.get("go_live_now", False))

        try:
            course_id = int(body.get("course_id"))
            duration_mins = max(10, min(300, int(body.get("duration_mins", 60))))
        except (TypeError, ValueError):
            self._send_error_json("Valid course_id and duration are required.", status=400)
            return

        if not title:
            self._send_error_json("Live class title is required.", status=400)
            return
        if room_mode not in ("jitsi", "external"):
            self._send_error_json("room_mode must be 'jitsi' or 'external'.", status=400)
            return
        if room_mode == "external" and not external_url.startswith(("http://", "https://")):
            self._send_error_json("Valid http(s) external meeting URL is required.", status=400)
            return

        now_iso = db.utc_now_iso()
        if not scheduled_at:
            scheduled_at = now_iso[:16]

        with db.get_db() as conn:
            course = conn.execute(
                "SELECT id, code, title, teacher_id FROM courses WHERE id = ?", (course_id,)
            ).fetchone()
            if not course:
                self._send_error_json("Course not found.", status=404)
                return

            teacher_id = user["id"]
            if user["role"] == "admin" and body.get("teacher_id"):
                teacher_id = int(body["teacher_id"])

            slug_code = re.sub(r"[^A-Za-z0-9]", "", course["code"])
            room_name = (
                f"JRSCoaching-{slug_code}-{secrets.token_hex(4)}"
                if room_mode == "jitsi"
                else ""
            )
            status_val = "live" if go_live_now else "scheduled"
            started_at = now_iso if go_live_now else ""

            cur = conn.execute(
                """
                INSERT INTO live_classes (
                    course_id, teacher_id, title, description, room_mode, room_name,
                    external_url, scheduled_at, duration_mins, status, started_at, ended_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
                """,
                (
                    course_id,
                    teacher_id,
                    title,
                    description,
                    room_mode,
                    room_name,
                    external_url,
                    scheduled_at,
                    duration_mins,
                    status_val,
                    started_at,
                    now_iso,
                ),
            )
            class_id = cur.lastrowid

        if go_live_now:
            _create_and_broadcast_alert(
                sender_id=user["id"],
                title=f"LIVE NOW: {title}",
                message=f"{user['name']} started a live class for {course['code']} ({course['title']}). Join now!",
                alert_type="live_class",
                severity="urgent",
                target_role="student",
                target_course_id=course_id,
                link_url="/student#live",
                is_live_banner=True,
            )
        else:
            _create_and_broadcast_alert(
                sender_id=user["id"],
                title=f"New Live Class Scheduled: {title}",
                message=f"{course['code']} live class scheduled for {scheduled_at.replace('T', ' ')} ({duration_mins} min).",
                alert_type="live_class",
                severity="info",
                target_role="student",
                target_course_id=course_id,
                link_url="/student#live",
                is_live_banner=False,
            )

        BROKER.publish(
            "live_class_status",
            {"id": class_id, "status": status_val, "target_role": "all"},
        )
        self._send_json({"id": class_id, "room_name": room_name, "status": status_val}, status=201)

    def _api_update_live_status(self, class_id: int) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        new_status = str(body.get("status", "")).strip().lower()
        if new_status not in ("scheduled", "live", "ended"):
            self._send_error_json("Status must be scheduled, live, or ended.", status=400)
            return

        now_iso = db.utc_now_iso()
        with db.get_db() as conn:
            row = conn.execute(
                """
                SELECT lc.*, c.code AS course_code, c.title AS course_title
                FROM live_classes lc
                JOIN courses c ON c.id = lc.course_id
                WHERE lc.id = ?
                """,
                (class_id,),
            ).fetchone()
            if not row:
                self._send_error_json("Live class not found.", status=404)
                return
            if user["role"] == "teacher" and row["teacher_id"] != user["id"]:
                self._send_error_json("You can only manage your own classes.", status=403)
                return

            if new_status == "live":
                conn.execute(
                    "UPDATE live_classes SET status = 'live', started_at = ? WHERE id = ?",
                    (now_iso, class_id),
                )
            elif new_status == "ended":
                conn.execute(
                    "UPDATE live_classes SET status = 'ended', ended_at = ? WHERE id = ?",
                    (now_iso, class_id),
                )
            else:
                conn.execute(
                    "UPDATE live_classes SET status = 'scheduled' WHERE id = ?",
                    (class_id,),
                )

        if new_status == "live":
            _create_and_broadcast_alert(
                sender_id=user["id"],
                title=f"LIVE NOW: {row['title']}",
                message=f"{user['name']} is LIVE in {row['course_code']}. Click to enter the classroom!",
                alert_type="live_class",
                severity="urgent",
                target_role="student",
                target_course_id=row["course_id"],
                link_url="/student#live",
                is_live_banner=True,
            )

        BROKER.publish(
            "live_class_status",
            {"id": class_id, "status": new_status, "target_role": "all"},
        )
        self._send_json({"ok": True, "status": new_status})

    def _api_delete_live_class(self, class_id: int) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return
        with db.get_db() as conn:
            row = conn.execute(
                "SELECT teacher_id FROM live_classes WHERE id = ?", (class_id,)
            ).fetchone()
            if not row:
                self._send_error_json("Live class not found.", status=404)
                return
            if user["role"] == "teacher" and row["teacher_id"] != user["id"]:
                self._send_error_json("You can only delete your own classes.", status=403)
                return
            conn.execute("DELETE FROM live_classes WHERE id = ?", (class_id,))
        self._send_json({"ok": True})

    # -------------------- Recordings --------------------

    def _api_get_recordings(self) -> None:
        user = self._require_auth()
        if not user:
            return
        with db.get_db() as conn:
            if user["role"] == "student":
                rows = conn.execute(
                    """
                    SELECT r.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
                    FROM recordings r
                    JOIN courses c ON c.id = r.course_id
                    JOIN users u ON u.id = r.teacher_id
                    LEFT JOIN enrollments e ON e.course_id = r.course_id AND e.student_id = ?
                    WHERE e.id IS NOT NULL
                    ORDER BY r.created_at DESC
                    """,
                    (user["id"],),
                ).fetchall()
            elif user["role"] == "teacher":
                rows = conn.execute(
                    """
                    SELECT r.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
                    FROM recordings r
                    JOIN courses c ON c.id = r.course_id
                    JOIN users u ON u.id = r.teacher_id
                    WHERE r.teacher_id = ? OR c.teacher_id = ?
                    ORDER BY r.created_at DESC
                    """,
                    (user["id"], user["id"]),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT r.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
                    FROM recordings r
                    JOIN courses c ON c.id = r.course_id
                    JOIN users u ON u.id = r.teacher_id
                    ORDER BY r.created_at DESC
                    """
                ).fetchall()

        items = []
        for r in rows:
            item = dict(r)
            if item["source_type"] == "upload" and item["file_path"]:
                item["stream_url"] = f"/media/recordings/{urllib.parse.quote(item['file_path'])}"
            else:
                item["stream_url"] = item["external_url"]
            items.append(item)
        self._send_json({"recordings": items})

    def _api_create_recording_link(self) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        title = str(body.get("title", "")).strip()
        description = str(body.get("description", "")).strip()
        external_url = str(body.get("external_url", "")).strip()
        duration_text = str(body.get("duration_text", "45 min")).strip() or "45 min"

        try:
            course_id = int(body.get("course_id"))
        except (TypeError, ValueError):
            self._send_error_json("Valid course_id is required.", status=400)
            return

        if not title or not external_url.startswith(("http://", "https://")):
            self._send_error_json("Title and valid http(s) video URL are required.", status=400)
            return

        now_iso = db.utc_now_iso()
        with db.get_db() as conn:
            course = conn.execute(
                "SELECT id, code, title FROM courses WHERE id = ?", (course_id,)
            ).fetchone()
            if not course:
                self._send_error_json("Course not found.", status=404)
                return
            cur = conn.execute(
                """
                INSERT INTO recordings (
                    course_id, teacher_id, title, description, source_type, file_path,
                    external_url, duration_text, file_size_bytes, views_count, created_at
                ) VALUES (?, ?, ?, ?, 'link', '', ?, ?, 0, 0, ?)
                """,
                (course_id, user["id"], title, description, external_url, duration_text, now_iso),
            )
            rec_id = cur.lastrowid

        _create_and_broadcast_alert(
            sender_id=user["id"],
            title=f"New Recorded Class: {title}",
            message=f"{user['name']} published a recording for {course['code']} ({duration_text}).",
            alert_type="recording",
            severity="info",
            target_role="student",
            target_course_id=course_id,
            link_url="/student#recordings",
            is_live_banner=True,
        )
        self._send_json({"id": rec_id, "ok": True}, status=201)

    def _api_upload_recording(self, query: str) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return

        params = urllib.parse.parse_qs(query)
        title = params.get("title", [""])[0].strip()
        description = params.get("description", [""])[0].strip()
        duration_text = params.get("duration", ["Recorded"])[0].strip() or "Recorded"
        orig_filename = params.get("filename", ["recording.webm"])[0].strip()

        try:
            course_id = int(params.get("course_id", ["0"])[0])
            content_len = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_error_json("Invalid upload parameters or Content-Length.", status=400)
            return

        if not title or course_id <= 0:
            self._send_error_json("Title and course_id are required.", status=400)
            return
        if content_len <= 0 or content_len > MAX_UPLOAD_BYTES:
            self._send_error_json("Upload must be between 1 byte and 500 MB.", status=400)
            return

        ext = os.path.splitext(orig_filename)[1].lower()
        if ext not in ALLOWED_VIDEO_EXTS:
            self._send_error_json(
                f"Unsupported video format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTS))}",
                status=400,
            )
            return

        with db.get_db() as conn:
            course = conn.execute(
                "SELECT id, code, title FROM courses WHERE id = ?", (course_id,)
            ).fetchone()
            if not course:
                self._send_error_json("Course not found.", status=404)
                return

        os.makedirs(UPLOAD_DIR, exist_ok=True)
        stored_name = f"rec_{course_id}_{secrets.token_hex(8)}{ext}"
        dest_path = os.path.join(UPLOAD_DIR, stored_name)

        written = 0
        try:
            with open(dest_path, "wb") as out:
                remaining = content_len
                while remaining > 0:
                    chunk = self.rfile.read(min(65536, remaining))
                    if not chunk:
                        break
                    out.write(chunk)
                    written += len(chunk)
                    remaining -= len(chunk)
        except Exception as exc:
            if os.path.exists(dest_path):
                os.remove(dest_path)
            self._send_error_json(f"Failed to save upload: {exc}", status=500)
            return

        if written == 0:
            if os.path.exists(dest_path):
                os.remove(dest_path)
            self._send_error_json("Uploaded file was empty.", status=400)
            return

        now_iso = db.utc_now_iso()
        with db.get_db() as conn:
            cur = conn.execute(
                """
                INSERT INTO recordings (
                    course_id, teacher_id, title, description, source_type, file_path,
                    external_url, duration_text, file_size_bytes, views_count, created_at
                ) VALUES (?, ?, ?, ?, 'upload', ?, '', ?, ?, 0, ?)
                """,
                (
                    course_id,
                    user["id"],
                    title,
                    description,
                    stored_name,
                    duration_text,
                    written,
                    now_iso,
                ),
            )
            rec_id = cur.lastrowid

        _create_and_broadcast_alert(
            sender_id=user["id"],
            title=f"New Recorded Class Uploaded: {title}",
            message=f"{user['name']} uploaded a new class recording for {course['code']}.",
            alert_type="recording",
            severity="info",
            target_role="student",
            target_course_id=course_id,
            link_url="/student#recordings",
            is_live_banner=True,
        )
        self._send_json(
            {
                "id": rec_id,
                "stream_url": f"/media/recordings/{stored_name}",
                "bytes": written,
            },
            status=201,
        )

    def _api_increment_recording_view(self, rec_id: int) -> None:
        user = self._require_auth()
        if not user:
            return
        with db.get_db() as conn:
            conn.execute(
                "UPDATE recordings SET views_count = views_count + 1 WHERE id = ?",
                (rec_id,),
            )
        self._send_json({"ok": True})

    def _api_delete_recording(self, rec_id: int) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return
        with db.get_db() as conn:
            row = conn.execute(
                "SELECT teacher_id, source_type, file_path FROM recordings WHERE id = ?",
                (rec_id,),
            ).fetchone()
            if not row:
                self._send_error_json("Recording not found.", status=404)
                return
            if user["role"] == "teacher" and row["teacher_id"] != user["id"]:
                self._send_error_json("You can only delete your own recordings.", status=403)
                return
            conn.execute("DELETE FROM recordings WHERE id = ?", (rec_id,))

        if row["source_type"] == "upload" and row["file_path"]:
            fpath = os.path.join(UPLOAD_DIR, os.path.basename(row["file_path"]))
            if os.path.isfile(fpath):
                try:
                    os.remove(fpath)
                except OSError:
                    pass
        self._send_json({"ok": True})

    # -------------------- Live Alerts & Notifications --------------------

    def _api_get_alerts(self) -> None:
        user = self._require_auth()
        if not user:
            return

        with db.get_db() as conn:
            if user["role"] == "student":
                rows = conn.execute(
                    """
                    SELECT a.*, u.name AS sender_name, c.title AS course_title, c.code AS course_code,
                           CASE WHEN ar.alert_id IS NOT NULL THEN 1 ELSE 0 END AS is_read
                    FROM alerts a
                    LEFT JOIN users u ON u.id = a.sender_id
                    LEFT JOIN courses c ON c.id = a.target_course_id
                    LEFT JOIN alert_reads ar ON ar.alert_id = a.id AND ar.user_id = ?
                    LEFT JOIN enrollments e ON e.course_id = a.target_course_id AND e.student_id = ?
                    WHERE (a.target_role IN ('all', 'student'))
                      AND (a.target_course_id IS NULL OR e.id IS NOT NULL)
                    ORDER BY a.created_at DESC, a.id DESC
                    LIMIT 60
                    """,
                    (user["id"], user["id"]),
                ).fetchall()
            elif user["role"] == "teacher":
                rows = conn.execute(
                    """
                    SELECT a.*, u.name AS sender_name, c.title AS course_title, c.code AS course_code,
                           CASE WHEN ar.alert_id IS NOT NULL THEN 1 ELSE 0 END AS is_read
                    FROM alerts a
                    LEFT JOIN users u ON u.id = a.sender_id
                    LEFT JOIN courses c ON c.id = a.target_course_id
                    LEFT JOIN alert_reads ar ON ar.alert_id = a.id AND ar.user_id = ?
                    WHERE a.target_role IN ('all', 'teacher') OR a.sender_id = ?
                    ORDER BY a.created_at DESC, a.id DESC
                    LIMIT 60
                    """,
                    (user["id"], user["id"]),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT a.*, u.name AS sender_name, c.title AS course_title, c.code AS course_code,
                           CASE WHEN ar.alert_id IS NOT NULL THEN 1 ELSE 0 END AS is_read
                    FROM alerts a
                    LEFT JOIN users u ON u.id = a.sender_id
                    LEFT JOIN courses c ON c.id = a.target_course_id
                    LEFT JOIN alert_reads ar ON ar.alert_id = a.id AND ar.user_id = ?
                    ORDER BY a.created_at DESC, a.id DESC
                    LIMIT 80
                    """,
                    (user["id"],),
                ).fetchall()

        alerts = []
        unread_count = 0
        for r in rows:
            item = dict(r)
            item["is_read"] = bool(item["is_read"])
            item["is_live_banner"] = bool(item["is_live_banner"])
            if not item["is_read"]:
                unread_count += 1
            alerts.append(item)

        self._send_json({"alerts": alerts, "unread_count": unread_count})

    def _api_create_alert(self) -> None:
        user = self._require_auth(("teacher", "admin"))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        title = str(body.get("title", "")).strip()
        message = str(body.get("message", "")).strip()
        alert_type = str(body.get("alert_type", "live_alert")).strip()
        severity = str(body.get("severity", "warning")).strip()
        target_role = str(body.get("target_role", "all")).strip()
        target_course_id = body.get("target_course_id")
        is_live_banner = bool(body.get("is_live_banner", True))

        if not title or not message:
            self._send_error_json("Alert title and message are required.", status=400)
            return
        if alert_type not in ("live_alert", "live_class", "recording", "announcement"):
            alert_type = "live_alert"
        if severity not in ("info", "warning", "urgent"):
            severity = "warning"
        if target_role not in ("all", "student", "teacher", "admin"):
            target_role = "all"
        if user["role"] == "teacher" and target_role == "admin":
            target_role = "student"

        course_id_val = int(target_course_id) if target_course_id else None
        alert = _create_and_broadcast_alert(
            sender_id=user["id"],
            title=title,
            message=message,
            alert_type=alert_type,
            severity=severity,
            target_role=target_role,
            target_course_id=course_id_val,
            link_url="",
            is_live_banner=is_live_banner,
        )
        self._send_json({"alert": alert, "ok": True}, status=201)

    def _api_mark_alert_read(self, alert_id: int) -> None:
        user = self._require_auth()
        if not user:
            return
        with db.get_db() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO alert_reads (alert_id, user_id, read_at) VALUES (?, ?, ?)",
                (alert_id, user["id"], db.utc_now_iso()),
            )
        self._send_json({"ok": True})

    def _api_mark_all_alerts_read(self) -> None:
        user = self._require_auth()
        if not user:
            return
        now_iso = db.utc_now_iso()
        with db.get_db() as conn:
            rows = conn.execute("SELECT id FROM alerts").fetchall()
            for r in rows:
                conn.execute(
                    "INSERT OR IGNORE INTO alert_reads (alert_id, user_id, read_at) VALUES (?, ?, ?)",
                    (r["id"], user["id"], now_iso),
                )
        self._send_json({"ok": True})

    # -------------------- Admin Management --------------------

    def _api_admin_overview(self) -> None:
        user = self._require_auth(("admin",))
        if not user:
            return
        with db.get_db() as conn:
            users = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT id, name, email, role, phone, bio, is_active, created_at
                    FROM users
                    ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END, id ASC
                    """
                ).fetchall()
            ]
            for u in users:
                u["is_active"] = bool(u["is_active"])

            counts = {
                "total_users": len(users),
                "students": sum(1 for u in users if u["role"] == "student"),
                "teachers": sum(1 for u in users if u["role"] == "teacher"),
                "admins": sum(1 for u in users if u["role"] == "admin"),
                "courses": conn.execute("SELECT COUNT(*) AS c FROM courses").fetchone()["c"],
                "live_classes": conn.execute("SELECT COUNT(*) AS c FROM live_classes").fetchone()["c"],
                "live_now": conn.execute(
                    "SELECT COUNT(*) AS c FROM live_classes WHERE status='live'"
                ).fetchone()["c"],
                "recordings": conn.execute("SELECT COUNT(*) AS c FROM recordings").fetchone()["c"],
                "alerts": conn.execute("SELECT COUNT(*) AS c FROM alerts").fetchone()["c"],
            }
        self._send_json({"users": users, "counts": counts})

    def _api_admin_create_user(self) -> None:
        user = self._require_auth(("admin",))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        name = str(body.get("name", "")).strip()
        email = str(body.get("email", "")).strip().lower()
        password = str(body.get("password", ""))
        role = str(body.get("role", "student")).strip().lower()
        phone = str(body.get("phone", "")).strip()
        bio = str(body.get("bio", "")).strip()

        if role not in db.VALID_ROLES:
            self._send_error_json("Role must be admin, teacher, or student.", status=400)
            return
        if not name or "@" not in email or len(password) < 6:
            self._send_error_json("Name, valid email, and password (6+ chars) required.", status=400)
            return

        now_iso = db.utc_now_iso()
        with db.get_db() as conn:
            dup = conn.execute(
                "SELECT id FROM users WHERE LOWER(email) = ?", (email,)
            ).fetchone()
            if dup:
                self._send_error_json("Email already exists.", status=409)
                return
            cur = conn.execute(
                """
                INSERT INTO users (name, email, password_hash, role, phone, bio, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (name, email, db.hash_password(password), role, phone, bio, now_iso),
            )
            new_id = cur.lastrowid
            if role == "student":
                for c in conn.execute("SELECT id FROM courses").fetchall():
                    conn.execute(
                        "INSERT OR IGNORE INTO enrollments (course_id, student_id, enrolled_at) VALUES (?, ?, ?)",
                        (c["id"], new_id, now_iso),
                    )
        self._send_json({"id": new_id, "ok": True}, status=201)

    def _api_admin_update_user(self, target_id: int) -> None:
        user = self._require_auth(("admin",))
        if not user:
            return
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_error_json(str(exc), status=400)
            return

        if target_id == user["id"] and body.get("is_active") is False:
            self._send_error_json("You cannot deactivate your own admin account.", status=400)
            return

        with db.get_db() as conn:
            row = conn.execute("SELECT id FROM users WHERE id = ?", (target_id,)).fetchone()
            if not row:
                self._send_error_json("User not found.", status=404)
                return
            if "is_active" in body:
                conn.execute(
                    "UPDATE users SET is_active = ? WHERE id = ?",
                    (1 if body["is_active"] else 0, target_id),
                )
            if "role" in body and body["role"] in db.VALID_ROLES and target_id != user["id"]:
                conn.execute(
                    "UPDATE users SET role = ? WHERE id = ?",
                    (body["role"], target_id),
                )
        self._send_json({"ok": True})

    def _api_admin_delete_user(self, target_id: int) -> None:
        user = self._require_auth(("admin",))
        if not user:
            return
        if target_id == user["id"]:
            self._send_error_json("You cannot delete your own account.", status=400)
            return
        with db.get_db() as conn:
            conn.execute("DELETE FROM users WHERE id = ?", (target_id,))
        self._send_json({"ok": True})


class CoachingHTTPServer(ThreadingHTTPServer):
    """Multi-threaded HTTP server with daemon threads for clean SSE shutdown."""

    daemon_threads = True
    allow_reuse_address = True


def run_server(host: str = "127.0.0.1", port: int = 8000) -> None:
    db.init_db()
    server = CoachingHTTPServer((host, port), CoachingHandler)
    print(f"JRS Coaching Server running at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    default_host = "0.0.0.0" if (os.environ.get("RENDER") or os.environ.get("PORT")) else "127.0.0.1"
    host = os.environ.get("HOST", default_host)
    run_server(host=host, port=port)
