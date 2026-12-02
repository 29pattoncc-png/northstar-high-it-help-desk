# Northstar High IT Help Desk

A beginner-friendly, fictional school IT help desk built with Python, Flask, SQLite, HTML, CSS, and browser JavaScript. Run locally with Flask and its JSON API, or publish the static version on GitHub Pages with tickets saved in that browser's local storage. Sample devices and technicians are fictional; no student or staff records are included.

## Features

- Switch between a read-only user view and an administrator ticket-management view; the selected view is remembered in the browser.
- Submit validated requests with room, device, category, description, and priority.
- Automatically assign each ticket a unique ID, UTC creation/update times, and **Open** status.
- Search tickets and filter by status, category, and priority.
- Assign or reassign a fictional technician, or ask the server to choose one randomly.
- Move tickets only from **Open → In Progress → Resolved**. Resolution notes are required.
- Persist tickets in a SQLite database created automatically when the app starts.
- Responsive interface with keyboard focus styles, labels, accessible status messages, and clear validation.

The User/Administrator switch is a demonstration-only interface preference, not authentication or authorization. The GitHub Pages version saves tickets only in the current browser and device; tickets are not shared across users or devices. The locally hosted Flask API shares its SQLite ticket list with anyone who can access that server. Do not use this demo with real or sensitive information.

## Requirements

- Python 3.9 or newer
- Git (optional for running locally, needed to follow the Git/GitHub steps)

## Run locally

Open a terminal in this project folder.

### Windows PowerShell

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

If PowerShell prevents environment activation, run `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`, then `.\.venv\Scripts\python.exe app.py`.

### macOS or Linux

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

Open <http://127.0.0.1:5000> in your browser. The SQLite file `helpdesk.sqlite3` is created next to `app.py` on first run; it is excluded from Git. Stop the local server with **Ctrl+C**.

## Run the tests

With the virtual environment active:

```bash
python -m unittest -v
```

Tests use a temporary SQLite database and do not alter your local help desk data.

## Git and GitHub

The project repository is [29pattoncc-png/northstar-high-it-help-desk](https://github.com/29pattoncc-png/northstar-high-it-help-desk). Clone it with:

```bash
git clone https://github.com/29pattoncc-png/northstar-high-it-help-desk.git
```

The `.gitignore` keeps the local SQLite database, virtual environment, and Python cache files out of commits. Never put passwords, private school information, or other sensitive data in this demo.

## Publish a static version on GitHub Pages

The root `index.html` and `static/` files let GitHub Pages host the interface without running Flask. In this static mode, tickets are stored in browser local storage. They persist in that browser on that device, but are not shared or backed up. For a shared ticket list, deploy the Flask app to a Python host instead; GitHub Pages cannot run the API or SQLite database.

After pushing the repository to GitHub:

1. Open the repository's **Settings → Pages**.
2. Under **Build and deployment**, select **Deploy from a branch**.
3. Choose the `main` branch and `/ (root)`, then save.
4. Wait for the Pages deployment, then open the URL shown in the Pages settings. It will look like `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

The GitHub Pages version is a public demo and has no authentication. Do not enter real or sensitive information.

## API overview

- `GET /api/tickets` — list tickets; optional `search`, `status`, `category`, and `priority` query parameters.
- `POST /api/tickets` — create a ticket using a JSON object with `room`, `device`, `category`, `description`, and `priority`.
- `PATCH /api/tickets/<id>` — update `technician`, request `{"assign_random": true}`, or advance `status`. A transition to `Resolved` must include non-empty `resolution_notes`.

Validation errors return HTTP 400 with a readable `error` and field-specific `errors` object. API failures return JSON and do not expose database details.
