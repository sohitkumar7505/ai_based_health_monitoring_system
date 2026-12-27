# Live monitoring on working2.0

Rebuild the stack with `docker compose up --build`. FastAPI creates the two additional tables on startup. Existing appointment snapshots and simulated readings are separate. Use synthetic accounts and data for evaluation. This academic prototype has no clinical validation or guaranteed response service.

## Walkthrough

1. Open Live monitoring from the patient sidebar. Save four readings for one metric to see the first comparison. The chart shows up to 30 samples in sequence, with equal spacing regardless of elapsed time. Select a condition to narrow the display. The 20% flag and five-day direction rule are demonstration heuristics. They can miss urgent readings or raise false alerts.
2. On HTTPS or localhost in a Web Bluetooth browser, pair a standard heart rate sensor. Stay on Measurements during capture. Other metrics require manual input or confirmed report values. No background collection occurs.
3. Use Lab reports to inspect page one. Docker installs Poppler and Tesseract with English and Hindi OCR. Only English marker names in supported units produce candidates. Verify values before saving. Report text is temporary. The assistant uses saved entries and the question, not the uploaded file.
4. In Daily care, enter medication times, conditions, goals, notes and an emergency number. The most recent phone is used. Browser speech input may use an external provider. Medication and reading reminders run only on this page in local time. Logging a dose records a self-report.
5. Use Sharing & SOS with another patient account or an accepted doctor. Verify the account first. Existing demo accounts do not establish professional credentials. Access covers the entire monitoring history and future readings, requests and reviews. Revocation blocks subsequent fetches. Open viewers refresh every 30 seconds and may retain previously downloaded information. Doctors can record a review. A review is not a promise of follow-up. SMS and calls require user action.
6. Use Timeline to print or export. Protect exported files. Assistant drafts use the configured Ollama endpoint. Use a trusted local endpoint. English and Hindi generation depends on model support. Navigation translation is partial. The draft feature is separate from the source-grounded educational chatbot.

## Checks

Run `node --test src/pages/monitoring.test.mjs` and `npm run build` from the project root. From the backend directory with its dependencies installed, run `DATABASE_URL=sqlite:// python -m unittest test_monitor`. Tests isolate persistence and mock OCR and model responses.

Before real-world use, validate devices, alert rules, model output and OCR, verify clinician identities, add durable notification delivery and escalation, and review privacy, retention and access controls. The prototype fetches full histories on refresh. Load-test and paginate before sustained high-volume monitoring.
