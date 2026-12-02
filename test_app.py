import tempfile
import unittest
from pathlib import Path

from app import CATEGORIES, DEVICES, PRIORITIES, TECHNICIANS, create_app


class HelpDeskTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database = Path(self.temp_dir.name) / "test.sqlite3"
        self.app = create_app({"TESTING": True, "DATABASE": str(database)})
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def valid_ticket(self):
        return {
            "room": "Room 204",
            "device": DEVICES[0],
            "category": CATEGORIES[0],
            "description": "The display will not connect.",
            "priority": PRIORITIES[1],
        }

    def create_ticket(self):
        response = self.client.post("/api/tickets", json=self.valid_ticket())
        self.assertEqual(response.status_code, 201)
        return response.get_json()["ticket"]

    def test_create_requires_valid_fields(self):
        response = self.client.post("/api/tickets", json={**self.valid_ticket(), "room": " "})
        self.assertEqual(response.status_code, 400)
        self.assertIn("room", response.get_json()["errors"])

        response = self.client.post("/api/tickets", json={**self.valid_ticket(), "device": "Personal phone"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("device", response.get_json()["errors"])

        response = self.client.post("/api/tickets", json={**self.valid_ticket(), "priority": "Urgent"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("priority", response.get_json()["errors"])

        response = self.client.post("/api/tickets", json={**self.valid_ticket(), "description": " "})
        self.assertEqual(response.status_code, 400)
        self.assertIn("description", response.get_json()["errors"])

    def test_ticket_has_id_timestamps_and_open_status(self):
        ticket = self.create_ticket()
        self.assertIsInstance(ticket["id"], int)
        self.assertEqual(ticket["status"], "Open")
        self.assertTrue(ticket["created_at"])
        self.assertEqual(ticket["created_at"], ticket["updated_at"])

    def test_status_transitions_and_resolution_notes(self):
        ticket = self.create_ticket()
        ticket_id = ticket["id"]

        response = self.client.patch(f"/api/tickets/{ticket_id}", json={"status": "Resolved"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("resolution_notes", response.get_json()["errors"])

        response = self.client.patch(
            f"/api/tickets/{ticket_id}",
            json={"status": "Resolved", "resolution_notes": "Reconnected the display."},
        )
        self.assertEqual(response.status_code, 400)

        response = self.client.patch(f"/api/tickets/{ticket_id}", json={"status": "In Progress"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["ticket"]["status"], "In Progress")

        response = self.client.patch(
            f"/api/tickets/{ticket_id}",
            json={"status": "Resolved", "resolution_notes": "Reconnected the display."},
        )
        self.assertEqual(response.status_code, 200)
        resolved = response.get_json()["ticket"]
        self.assertEqual(resolved["status"], "Resolved")
        self.assertEqual(resolved["resolution_notes"], "Reconnected the display.")

        response = self.client.patch(f"/api/tickets/{ticket_id}", json={"status": "Open"})
        self.assertEqual(response.status_code, 400)

    def test_assignment_and_search_persist(self):
        ticket = self.create_ticket()
        response = self.client.patch(
            f"/api/tickets/{ticket['id']}",
            json={"technician": TECHNICIANS[0]},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["ticket"]["technician"], TECHNICIANS[0])

        response = self.client.get("/api/tickets?search=display")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.get_json()["tickets"]), 1)


if __name__ == "__main__":
    unittest.main()
