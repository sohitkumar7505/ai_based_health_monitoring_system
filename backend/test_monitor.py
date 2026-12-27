import unittest
from datetime import date
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app.database import Base, get_db
from app.models import User, Appointment
from app.monitor import router
from app.security import get_current_user


class Monitoring(unittest.TestCase):
    def setUp(self):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(engine)
        self.db = Session(engine, expire_on_commit=False)
        self.addCleanup(self.db.close)
        for uid in range(1, 4):
            self.db.add(
                User(
                    id=uid,
                    name=str(uid),
                    email=f"{uid}@example.org",
                    phone="123",
                    password_hash="x",
                    role="doctor" if uid == 3 else "patient",
                )
            )
        self.db.commit()
        app = FastAPI()
        app.include_router(router)
        self.uid = 1
        app.dependency_overrides[get_db] = lambda: self.db
        app.dependency_overrides[get_current_user] = lambda: self.db.get(User, self.uid)
        self.client = TestClient(app)
        self.path = "/api/v1/monitor"

    def post(self, body, url=""):
        return self.client.post(self.path + url, json=body)

    def read(self):
        return self.client.get(self.path).json()

    def test_consent(self):
        self.post({"kind": "note", "label": "private"})
        self.post({"kind": "reading", "label": "Glucose", "value": 102})
        invite = {"email": "3@example.org"}
        self.assertEqual(self.post(invite, "/share").status_code, 403)
        self.db.add(
            Appointment(
                patient_id=1,
                doctor_id=3,
                status="Accepted",
                facility_name="Clinic",
                appointment_date=date.today(),
                appointment_time="10:00",
            )
        )
        self.db.commit()
        self.assertTrue(self.post(invite, "/share").is_success)
        self.uid = 3
        shared = self.read()["shared"][0]["events"]
        self.assertEqual(len(shared), 1)
        review = {"kind": "review", "ref": shared[0]["id"]}
        self.assertTrue(self.post(review, "?patient=1").is_success)
        self.uid = 1
        self.client.delete(self.path + "/share/3")
        self.uid = 3
        self.assertFalse(self.read()["shared"])
        self.assertEqual(self.post(review, "?patient=1").status_code, 403)

    def test_family(self):
        self.post({"email": "2@example.org"}, "/share")
        self.post({"kind": "help", "label": "Call"})
        self.uid = 2
        entry = self.read()["shared"][0]["events"][0]
        self.assertEqual(entry["kind"], "help")
        self.assertEqual(self.client.delete(self.path + "/1").status_code, 404)
        self.assertEqual(
            self.post({"kind": "review", "ref": 1}, "?patient=1").status_code, 403
        )

    def test_validation(self):
        self.assertEqual(
            self.post({"kind": "reading", "label": "SpO₂", "value": 110}).status_code,
            400,
        )
        self.assertEqual(
            self.post({"kind": "medicine", "label": "test"}).status_code, 400
        )
        self.assertTrue(
            self.post({"kind": "medicine", "label": "test", "time": "08:00"}).is_success
        )
        self.assertTrue(
            self.post(
                {"kind": "taken", "ref": self.read()["events"][0]["id"]}
            ).is_success
        )

    def test_report_extraction(self):
        from unittest.mock import patch

        with patch("app.monitor.subprocess.run") as process:
            process.return_value.stdout = b"Glucose 100 mg/dL"
            result = self.client.post(
                self.path + "/extract", files={"file": ("test.pdf", b"%PDF-example")}
            )
            self.assertEqual(result.json()["text"], "Glucose 100 mg/dL")
            self.assertEqual(process.call_args.args[0][0], "pdftotext")
            self.assertFalse(self.read()["events"])

    def test_draft_scope(self):
        from unittest.mock import patch

        self.post({"kind": "reading", "label": "Glucose", "value": 111})
        self.post({"kind": "contact", "label": "private phone"})
        self.uid = 2
        self.post({"kind": "condition", "label": "other patient"})
        self.uid = 1
        with patch("app.monitor.httpx.post") as model:
            model.return_value.json.return_value = {"message": {"content": "Draft"}}
            self.assertEqual(
                self.post({"mode": "visit", "hindi": True}, "/draft").json()["text"],
                "Draft",
            )
            messages = str(model.call_args.kwargs["json"]["messages"])
            self.assertIn("Hindi", messages)
            self.assertIn("mg/dL", messages)
            self.assertNotIn("private phone", messages)
            self.assertNotIn("other patient", messages)
