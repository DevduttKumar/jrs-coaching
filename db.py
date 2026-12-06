"""Database schema, authentication helpers, and seed data for JRS Coaching."""

import hashlib
import hmac
import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR", BASE_DIR)
DB_PATH = os.path.join(DATA_DIR, "coaching.db")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads", "recordings")

VALID_ROLES = ("admin", "teacher", "student")


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def hash_password(password: str, salt: str | None = None) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        120_000,
    ).hex()
    return f"pbkdf2_sha256${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2 hash."""
    try:
        algo, salt, expected = stored_hash.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        candidate = hash_password(password, salt).split("$", 2)[2]
        return hmac.compare_digest(candidate, expected)
    except ValueError:
        return False


@contextmanager
def get_db():
    """Yield a SQLite connection configured with Row factory and foreign keys."""
    conn = sqlite3.connect(DB_PATH, timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Initialize SQLite tables, WAL mode, and initial demo seed data."""
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    with get_db() as conn:
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'student')),
                phone TEXT DEFAULT '',
                bio TEXT DEFAULT '',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS courses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                code TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL,
                description TEXT DEFAULT '',
                teacher_id INTEGER,
                schedule_text TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS enrollments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                course_id INTEGER NOT NULL,
                student_id INTEGER NOT NULL,
                enrolled_at TEXT NOT NULL,
                UNIQUE(course_id, student_id),
                FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS live_classes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                course_id INTEGER NOT NULL,
                teacher_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT DEFAULT '',
                room_mode TEXT NOT NULL CHECK(room_mode IN ('jitsi', 'external')),
                room_name TEXT DEFAULT '',
                external_url TEXT DEFAULT '',
                scheduled_at TEXT NOT NULL,
                duration_mins INTEGER NOT NULL DEFAULT 60,
                status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'live', 'ended')),
                started_at TEXT DEFAULT '',
                ended_at TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
                FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS recordings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                course_id INTEGER NOT NULL,
                teacher_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT DEFAULT '',
                source_type TEXT NOT NULL CHECK(source_type IN ('upload', 'link', 'demo')),
                file_path TEXT DEFAULT '',
                external_url TEXT DEFAULT '',
                duration_text TEXT DEFAULT '45 min',
                file_size_bytes INTEGER NOT NULL DEFAULT 0,
                views_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
                FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sender_id INTEGER,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                alert_type TEXT NOT NULL DEFAULT 'live_alert'
                    CHECK(alert_type IN ('live_alert', 'live_class', 'recording', 'announcement')),
                severity TEXT NOT NULL DEFAULT 'info'
                    CHECK(severity IN ('info', 'warning', 'urgent')),
                target_role TEXT NOT NULL DEFAULT 'all'
                    CHECK(target_role IN ('all', 'student', 'teacher', 'admin')),
                target_course_id INTEGER,
                link_url TEXT DEFAULT '',
                is_live_banner INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (target_course_id) REFERENCES courses(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS alert_reads (
                alert_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                read_at TEXT NOT NULL,
                PRIMARY KEY (alert_id, user_id),
                FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )

        # Seed only when empty
        existing_users = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if existing_users == 0:
            _seed_data(conn)


def _seed_data(conn: sqlite3.Connection) -> None:
    """Populate initial demo accounts, courses, live classes, recordings, and alerts."""
    now = datetime.now(timezone.utc)
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    users_seed = [
        (
            "Dr. Meera Kulkarni",
            "admin@jrscoaching.edu",
            hash_password("Admin@123"),
            "admin",
            "+91 98200 11223",
            "Academic Director & Platform Administrator",
        ),
        (
            "Prof. Arjun Nair",
            "arjun.teacher@jrscoaching.edu",
            hash_password("Teacher@123"),
            "teacher",
            "+91 98200 22334",
            "Senior Mathematics & Quantitative Aptitude Faculty (12 yrs exp.)",
        ),
        (
            "Prof. Priya Sharma",
            "priya.teacher@jrscoaching.edu",
            hash_password("Teacher@123"),
            "teacher",
            "+91 98200 33445",
            "Science, Physics & Analytical Reasoning Mentor",
        ),
        (
            "Rohan Verma",
            "rohan.student@jrscoaching.edu",
            hash_password("Student@123"),
            "student",
            "+91 98200 44556",
            "Foundation & Competitive Batch 2026",
        ),
        (
            "Ananya Iyer",
            "ananya.student@jrscoaching.edu",
            hash_password("Student@123"),
            "student",
            "+91 98200 55667",
            "Full-Stack & Aptitude Cohort 2026",
        ),
    ]

    for name, email, pw_hash, role, phone, bio in users_seed:
        conn.execute(
            """
            INSERT INTO users (name, email, password_hash, role, phone, bio, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (name, email, pw_hash, role, phone, bio, now_iso),
        )

    admin_id = conn.execute("SELECT id FROM users WHERE email='admin@jrscoaching.edu'").fetchone()["id"]
    arjun_id = conn.execute("SELECT id FROM users WHERE email='arjun.teacher@jrscoaching.edu'").fetchone()["id"]
    priya_id = conn.execute("SELECT id FROM users WHERE email='priya.teacher@jrscoaching.edu'").fetchone()["id"]
    rohan_id = conn.execute("SELECT id FROM users WHERE email='rohan.student@jrscoaching.edu'").fetchone()["id"]
    ananya_id = conn.execute("SELECT id FROM users WHERE email='ananya.student@jrscoaching.edu'").fetchone()["id"]

    courses_seed = [
        (
            "Advanced Mathematics & Problem Solving",
            "MATH-201",
            "Mathematics",
            "Calculus, Linear Algebra, Probability & timed mock drills.",
            arjun_id,
            "Mon, Wed, Fri • 6:00 PM IST",
        ),
        (
            "Applied Physics & Conceptual Mechanics",
            "PHYS-105",
            "Science",
            "Kinematics, Electromagnetism, Optics & visual lab simulations.",
            priya_id,
            "Tue, Thu, Sat • 5:30 PM IST",
        ),
        (
            "Logical Reasoning & Communication Mastery",
            "COMM-110",
            "Aptitude & Skills",
            "Data interpretation, verbal logic, and interview readiness.",
            arjun_id,
            "Sat, Sun • 11:00 AM IST",
        ),
    ]

    for title, code, cat, desc, t_id, sched in courses_seed:
        conn.execute(
            """
            INSERT INTO courses (title, code, category, description, teacher_id, schedule_text, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (title, code, cat, desc, t_id, sched, now_iso),
        )

    course_ids = [
        row["id"] for row in conn.execute("SELECT id FROM courses ORDER BY id ASC").fetchall()
    ]

    for cid in course_ids:
        for sid in (rohan_id, ananya_id):
            conn.execute(
                "INSERT INTO enrollments (course_id, student_id, enrolled_at) VALUES (?, ?, ?)",
                (cid, sid, now_iso),
            )

    in_20_min = (now + timedelta(minutes=20)).strftime("%Y-%m-%dT%H:%M")
    tomorrow = (now + timedelta(days=1)).strftime("%Y-%m-%dT18:00")

    live_classes_seed = [
        (
            course_ids[0],
            arjun_id,
            "Differential Equations & Exam Shortcuts",
            "Interactive live doubt-clearing and rapid problem solving session.",
            "jitsi",
            "JRSCoaching-MATH201-LiveSession1",
            "",
            now.strftime("%Y-%m-%dT%H:%M"),
            75,
            "live",
            now_iso,
            "",
        ),
        (
            course_ids[1],
            priya_id,
            "Electromagnetic Induction — Live Lab & Q&A",
            "Visual derivations and Lenz's Law practice problems.",
            "jitsi",
            "JRSCoaching-PHYS105-LiveSession2",
            "",
            in_20_min,
            60,
            "scheduled",
            "",
            "",
        ),
        (
            course_ids[2],
            arjun_id,
            "Data Interpretation Speed Drills",
            "Weekly weekend mastery workshop via Zoom / Jitsi.",
            "jitsi",
            "JRSCoaching-COMM110-LiveSession3",
            "",
            tomorrow,
            60,
            "scheduled",
            "",
            "",
        ),
    ]

    for lc in live_classes_seed:
        conn.execute(
            """
            INSERT INTO live_classes (
                course_id, teacher_id, title, description, room_mode, room_name,
                external_url, scheduled_at, duration_mins, status, started_at, ended_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (*lc, now_iso),
        )

    recordings_seed = [
        (
            course_ids[0],
            arjun_id,
            "Lecture 01: Limits, Continuity & Derivatives",
            "Complete foundational lecture with 12 solved board examples and formula recap.",
            "demo",
            "",
            "",
            "42 min",
            0,
            34,
        ),
        (
            course_ids[1],
            priya_id,
            "Lecture 02: Newton's Laws & Free Body Diagrams",
            "Step-by-step decomposition of pulley, wedge, and friction problems.",
            "demo",
            "",
            "",
            "38 min",
            0,
            29,
        ),
        (
            course_ids[2],
            arjun_id,
            "Lecture 03: Syllogisms & Critical Reasoning",
            "Venn diagram techniques for solving reasoning questions in under 30 seconds.",
            "demo",
            "",
            "",
            "31 min",
            0,
            18,
        ),
    ]

    for rec in recordings_seed:
        conn.execute(
            """
            INSERT INTO recordings (
                course_id, teacher_id, title, description, source_type, file_path,
                external_url, duration_text, file_size_bytes, views_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (*rec, now_iso),
        )

    alerts_seed = [
        (
            arjun_id,
            "Live Class Active: Differential Equations",
            "Prof. Arjun Nair is LIVE right now in MATH-201. Join the interactive classroom!",
            "live_class",
            "urgent",
            "student",
            course_ids[0],
            "/student#live",
            1,
        ),
        (
            admin_id,
            "Weekly Mock Test Window Opens Sunday 9:00 AM",
            "All students must complete Practice Mock #4 before 8:00 PM Sunday. Results release Monday.",
            "live_alert",
            "warning",
            "all",
            None,
            "",
            1,
        ),
        (
            priya_id,
            "New Recording Uploaded: Newton's Laws & FBD",
            "Lecture 02 recording for PHYS-105 is now available in your Recorded Classes library.",
            "recording",
            "info",
            "student",
            course_ids[1],
            "/student#recordings",
            0,
        ),
    ]

    for al in alerts_seed:
        conn.execute(
            """
            INSERT INTO alerts (
                sender_id, title, message, alert_type, severity, target_role,
                target_course_id, link_url, is_live_banner, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (*al, now_iso),
        )


def create_session(user_id: int, days: int = 7) -> str:
    """Create a persistent login session token for user_id."""
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = (now + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
    with get_db() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            (token, user_id, expires, now.strftime("%Y-%m-%dT%H:%M:%SZ")),
        )
    return token


def get_user_by_session(token: str | None) -> dict | None:
    """Look up active user for a session token, returning None if missing/expired."""
    if not token:
        return None
    now_iso = utc_now_iso()
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.name, u.email, u.role, u.phone, u.bio, u.is_active, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        if not row:
            return None
        if row["expires_at"] < now_iso or not row["is_active"]:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            return None
        return {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "role": row["role"],
            "phone": row["phone"],
            "bio": row["bio"],
            "is_active": bool(row["is_active"]),
        }


def delete_session(token: str | None) -> None:
    """Delete a session token on logout."""
    if not token:
        return
    with get_db() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
