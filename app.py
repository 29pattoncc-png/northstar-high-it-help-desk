import logging
import random
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path


from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import BadRequest




BASE_DIR = Path(__file__).resolve().parent
CATEGORIES = ("Hardware", "Software", "Network", "Account Access", "Other")
PRIORITIES = ("Low", "Medium", "High")
STATUSES = ("Open", "In Progress", "Resolved")
DEVICES = (
    "Chromebook",
    "Staff Laptop",
    "Classroom Desktop",
    "Projector",
    "Interactive Display",
    "Printer",
    "Network Equipment",
)
TECHNICIANS = (
    "Alex Rivera",
    "Jordan Lee",
    "Morgan Patel",
    "Casey Nguyen",
)
ROOM_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 -]{0,29}$")
MAX_DESCRIPTION_LENGTH = 2000
MAX_RESOLUTION_LENGTH = 2000




def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_mapping(
        DATABASE=str(BASE_DIR / "helpdesk.sqlite3"),
        JSON_SORT_KEYS=False,
    )
    if test_config:
        app.config.update(test_config)
    app.logger.setLevel(logging.INFO)
    initialize_database(app)


    @app.get("/")
    def index():
        return send_from_directory(BASE_DIR, "index.html")


    @app.get("/api/tickets")
    def list_tickets():
        filters = {
            "status": request.args.get("status", "").strip(),
            "category": request.args.get("category", "").strip(),
            "priority": request.args.get("priority", "").strip(),
            "search": request.args.get("search", "").strip(),
        }
        for field, values in (
            ("status", STATUSES),
            ("category", CATEGORIES),
            ("priority", PRIORITIES),
        ):
            if filters[field] and filters[field] not in values:
                return validation_error({field: f"Choose a valid {field} filter."})


        clauses = []
        parameters = []
        for field in ("status", "category", "priority"):import logging
import random
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import BadRequest


BASE_DIR = Path(__file__).resolve().parent
CATEGORIES = ("Hardware", "Software", "Network", "Account Access", "Other")
PRIORITIES = ("Low", "Medium", "High")
STATUSES = ("Open", "In Progress", "Resolved")
DEVICES = (
    "Chromebook",
    "Staff Laptop",
    "Classroom Desktop",
    "Projector",
    "Interactive Display",
    "Printer",
    "Network Equipment",
)
TECHNICIANS = (
    "Alex Rivera",
    "Jordan Lee",
    "Morgan Patel",
    "Casey Nguyen",
)
ROOM_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 -]{0,29}$")
MAX_DESCRIPTION_LENGTH = 2000
MAX_RESOLUTION_LENGTH = 2000


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_mapping(
        DATABASE=str(BASE_DIR / "helpdesk.sqlite3"),
        JSON_SORT_KEYS=False,
    )
    if test_config:
        app.config.update(test_config)
    app.logger.setLevel(logging.INFO)
    initialize_database(app)

    @app.get("/")
    def index():
        return render_template(
            "index.html",
            categories=CATEGORIES,
            devices=DEVICES,
            priorities=PRIORITIES,
            technicians=TECHNICIANS,
        )

    @app.get("/api/tickets")
    def list_tickets():
        filters = {
            "status": request.args.get("status", "").strip(),
            "category": request.args.get("category", "").strip(),
            "priority": request.args.get("priority", "").strip(),
            "search": request.args.get("search", "").strip(),
        }
        for field, values in (
            ("status", STATUSES),
            ("category", CATEGORIES),
            ("priority", PRIORITIES),
        ):
            if filters[field] and filters[field] not in values:
                return validation_error({field: f"Choose a valid {field} filter."})

        clauses = []
        parameters = []
        for field in ("status", "category", "priority"):
            if filters[field]:
                clauses.append(f"{field} = ?")
                parameters.append(filters[field])
        if filters["search"]:
            clauses.append(
                "(CAST(id AS TEXT) LIKE ? OR room LIKE ? OR device LIKE ? "
                "OR description LIKE ? OR COALESCE(technician, '') LIKE ?)"
            )
            term = f"%{filters['search']}%"
            parameters.extend([term] * 5)
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""

        try:
            with connect_db(app) as connection:
                rows = connection.execute(
                    f"SELECT * FROM tickets{where} ORDER BY created_at DESC, id DESC",
                    parameters,
                ).fetchall()
                summary_rows = connection.execute(
                    "SELECT status, COUNT(*) AS count FROM tickets GROUP BY status"
                ).fetchall()
            summary = {status: 0 for status in STATUSES}
            summary.update({row["status"]: row["count"] for row in summary_rows})
            summary["all"] = sum(summary[status] for status in STATUSES)
            return jsonify({"tickets": [dict(row) for row in rows], "summary": summary})
        except sqlite3.Error:
            app.logger.exception("Unable to load tickets")
            return jsonify({"error": "Tickets could not be loaded. Please try again."}), 500

    @app.post("/api/tickets")
    def create_ticket():
        data, error_response = read_json_object()
        if error_response:
            return error_response
        if set(data) != {"room", "device", "category", "description", "priority"}:
            return validation_error(
                {"request": "Include only the required ticket fields."}
            )
        errors = validate_ticket(data)
        if errors:
            return validation_error(errors)

        timestamp = utc_now()
        try:
            with connect_db(app) as connection:
                cursor = connection.execute(
                    """
                    INSERT INTO tickets
                        (room, device, category, description, priority, status,
                         technician, resolution_notes, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 'Open', NULL, '', ?, ?)
                    """,
                    (
                        data["room"].strip(),
                        data["device"],
                        data["category"],
                        data["description"].strip(),
                        data["priority"],
                        timestamp,
                        timestamp,
                    ),
                )
                ticket = connection.execute(
                    "SELECT * FROM tickets WHERE id = ?", (cursor.lastrowid,)
                ).fetchone()
            return jsonify({"ticket": dict(ticket)}), 201
        except sqlite3.Error:
            app.logger.exception("Unable to create ticket")
            return jsonify({"error": "The ticket could not be saved. Please try again."}), 500

    @app.patch("/api/tickets/<int:ticket_id>")
    def update_ticket(ticket_id):
        data, error_response = read_json_object()
        if error_response:
            return error_response
        allowed = {"status", "technician", "assign_random", "resolution_notes"}
        unknown = set(data) - allowed
        if unknown:
            return validation_error({"request": "The update contains an unknown field."})
        if not data:
            return validation_error({"request": "Choose an update to make."})

        if "assign_random" in data and not isinstance(data["assign_random"], bool):
            return validation_error({"assign_random": "Choose a valid assignment option."})
        if "technician" in data and data["technician"] not in (None, *TECHNICIANS):
            return validation_error({"technician": "Choose a technician from the list."})
        if "status" in data and data["status"] not in STATUSES:
            return validation_error({"status": "Choose a valid ticket status."})
        if "resolution_notes" in data:
            notes = data["resolution_notes"]
            if not isinstance(notes, str) or not notes.strip():
                return validation_error(
                    {"resolution_notes": "Add resolution notes before resolving this ticket."}
                )
            if len(notes.strip()) > MAX_RESOLUTION_LENGTH:
                return validation_error(
                    {"resolution_notes": "Resolution notes must be 2000 characters or fewer."}
                )
            if data.get("status") != "Resolved":
                return validation_error(
                    {"resolution_notes": "Resolution notes can only be saved when resolving."}
                )
        if data.get("status") == "Resolved" and not (
            isinstance(data.get("resolution_notes"), str)
            and data["resolution_notes"].strip()
        ):
            return validation_error(
                {"resolution_notes": "Add resolution notes before resolving this ticket."}
            )

        try:
            with connect_db(app) as connection:
                ticket = connection.execute(
                    "SELECT * FROM tickets WHERE id = ?", (ticket_id,)
                ).fetchone()
                if ticket is None:
                    return jsonify({"error": "Ticket not found."}), 404

                new_status = data.get("status")
                if new_status and new_status != ticket["status"]:
                    next_status = {
                        "Open": "In Progress",
                        "In Progress": "Resolved",
                    }.get(ticket["status"])
                    if new_status != next_status:
                        return validation_error(
                            {"status": f"A {ticket['status']} ticket cannot move to {new_status}."}
                        )

                updates = {}
                if data.get("assign_random"):
                    updates["technician"] = random.choice(TECHNICIANS)
                elif "technician" in data:
                    updates["technician"] = data["technician"]
                if new_status and new_status != ticket["status"]:
                    updates["status"] = new_status
                if "resolution_notes" in data:
                    updates["resolution_notes"] = data["resolution_notes"].strip()

                if updates:
                    updates["updated_at"] = utc_now()
                    assignments = ", ".join(f"{key} = ?" for key in updates)
                    connection.execute(
                        f"UPDATE tickets SET {assignments} WHERE id = ?",
                        [*updates.values(), ticket_id],
                    )
                updated_ticket = connection.execute(
                    "SELECT * FROM tickets WHERE id = ?", (ticket_id,)
                ).fetchone()
            return jsonify({"ticket": dict(updated_ticket)})
        except sqlite3.Error:
            app.logger.exception("Unable to update ticket %s", ticket_id)
            return jsonify({"error": "The ticket could not be updated. Please try again."}), 500

    @app.errorhandler(404)
    def handle_not_found(error):
        if request.path.startswith("/api/"):
            return jsonify({"error": "The requested resource was not found."}), 404
        return error

    @app.errorhandler(500)
    def handle_server_error(error):
        app.logger.error("Unhandled server error: %s", error)
        if request.path.startswith("/api/"):
            return jsonify({"error": "Something went wrong. Please try again."}), 500
        return "Something went wrong. Please try again.", 500

    return app


def read_json_object():
    if not request.is_json:
        return None, (jsonify({"error": "Send the request as JSON."}), 415)
    try:
        data = request.get_json()
    except BadRequest:
        return None, (jsonify({"error": "The request contains invalid JSON."}), 400)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "The request must be a JSON object."}), 400)
    return data, None


def validate_ticket(data):
    errors = {}
    room = data.get("room")
    if not isinstance(room, str) or not room.strip():
        errors["room"] = "Enter a room number or location."
    elif not ROOM_PATTERN.fullmatch(room.strip()):
        errors["room"] = "Use 1–30 letters, numbers, spaces, or hyphens for the room."

    for field, choices, message in (
        ("device", DEVICES, "Choose a device from the list."),
        ("category", CATEGORIES, "Choose a category from the list."),
        ("priority", PRIORITIES, "Choose a priority from the list."),
    ):
        if data.get(field) not in choices:
            errors[field] = message

    description = data.get("description")
    if not isinstance(description, str) or not description.strip():
        errors["description"] = "Describe the issue so the help desk can assist."
    elif len(description.strip()) > MAX_DESCRIPTION_LENGTH:
        errors["description"] = "Description must be 2000 characters or fewer."
    return errors


def validation_error(errors):
    return jsonify({"error": "Please check the highlighted information.", "errors": errors}), 400


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


@contextmanager
def connect_db(app):
    connection = sqlite3.connect(app.config["DATABASE"])
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize_database(app):
    database_path = Path(app.config["DATABASE"])
    if str(database_path) != ":memory:":
        database_path.parent.mkdir(parents=True, exist_ok=True)
    with connect_db(app) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room TEXT NOT NULL,
                device TEXT NOT NULL,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                priority TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('Open', 'In Progress', 'Resolved')),
                technician TEXT,
                resolution_notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )


app = create_app()


if __name__ == "__main__":
    app.run(debug=False)
