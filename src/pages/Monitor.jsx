import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import { units, stats, pulse, candidates } from "./monitoring.mjs";
import "./monitor.css";

const request = (url = "", body, method = "POST") =>
  apiRequest("/monitor" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const date = (e) => new Date(e.at).toLocaleString();
const describe = (e) =>
  e.label +
  " " +
  (e.kind === "reading"
    ? e.value + " " + units[e.label] + " · " + e.source
    : e.time || "");
function Trend({ rows }) {
  const readings = rows.slice(0, 30).reverse();
  if (readings.length < 2) return null;
  const values = readings.map((e) => e.value);
  const low = Math.min(...values),
    high = Math.max(...values);
  return (
    <svg
      viewBox="0 0 200 55"
      role="img"
      aria-label={
        "Last " + values.length + " samples, range " + low + " to " + high
      }
    >
      <polyline
        fill="none"
        stroke="#08756c"
        strokeWidth="2.5"
        points={values
          .map((v, i) =>
            [
              4 + (i * 192) / (values.length - 1),
              high === low ? 27 : 50 - (45 * (v - low)) / (high - low),
            ].join(","),
          )
          .join(" ")}
      />
    </svg>
  );
}
function Readings({ events, review }) {
  const [focus, filter] = useState("All");
  const groups = {
    Diabetes: ["Glucose", "HbA1c", "Weight"],
    "Blood pressure": ["Systolic", "Diastolic", "Pulse"],
    "Kidney health": ["Creatinine", "Weight", "Systolic", "Diastolic"],
    "Heart health": [
      "Pulse",
      "HRV",
      "Total cholesterol",
      "Systolic",
      "Diastolic",
    ],
  };

  const reviewed = (e) =>
    events.find((r) => r.kind === "review" && r.ref === e.id);
  function action(e) {
    return reviewed(e) ? (
      <small>{reviewed(e).label}</small>
    ) : (
      review && <button onClick={() => review(e.id)}>Mark reviewed</button>
    );
  }
  const list = stats(events).filter(
    (s) => focus === "All" || groups[focus].includes(s.latest.label),
  );
  return (
    <>
      {events
        .filter((e) => e.kind === "help" && !reviewed(e))
        .map((e) => (
          <p className="attention" key={e.id}>
            {date(e)} · {e.label} {action(e)}
          </p>
        ))}
      <label>
        Track by condition{" "}
        <select value={focus} onChange={(e) => filter(e.target.value)}>
          {["All", ...Object.keys(groups)].map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      {!list.length && (
        <p>No measurements yet. Simulated band data stays separate.</p>
      )}
      <div className="mgrid">
        {list.map(({ latest: e, baseline, change, trend, flag, rows }) => (
          <article key={e.id} className={flag ? "attention" : ""}>
            <small>
              {e.label} · {e.source}
            </small>
            <strong>
              {e.value} {units[e.label]}
            </strong>
            <small>{date(e)}</small>
            <Trend rows={rows} />
            <p>
              {baseline === null
                ? "Baseline needs 3 earlier readings"
                : "Median " +
                  baseline +
                  (change === null
                    ? ""
                    : " · " + (change > 0 ? "+" : "") + change + "%")}
            </p>
            {trend ? (
              <p>{trend === 1 ? "Rising" : "Falling"} across 5 recorded days</p>
            ) : null}
            {flag && <b>Review change </b>}
            {action(e)}
            <details>
              <summary>Recent samples ({Math.min(rows.length, 30)})</summary>
              {rows.slice(0, 30).map((r) => (
                <p key={r.id}>
                  {date(r)} · {r.value}
                </p>
              ))}
            </details>
          </article>
        ))}
      </div>
      <small>
        Flags show a 20% change from the previous median (up to 30 readings) or
        a consistent direction over five recorded UTC days. These experimental
        rules cannot determine medical urgency or rule out danger.
      </small>
    </>
  );
}
function Device({ save }) {
  const [status, set] = useState(""),
    [connected, setConnected] = useState(false),
    device = useRef(),
    last = useRef(0);
  useEffect(() => () => device.current?.gatt.disconnect(), []);
  async function connect() {
    try {
      if (!navigator.bluetooth)
        throw Error(
          "Use a Web Bluetooth browser over HTTPS or enter a reading manually.",
        );
      const d = await navigator.bluetooth.requestDevice({
        filters: [{ services: ["heart_rate"] }],
      });
      device.current = d;
      d.ongattserverdisconnected = () => {
        setConnected(false);
        set("");
      };
      const server = await d.gatt.connect();
      const service = await server.getPrimaryService("heart_rate");
      const c = await service.getCharacteristic("heart_rate_measurement");
      c.addEventListener("characteristicvaluechanged", (event) => {
        const value = pulse(event.target.value);
        set("Live pulse · " + value + " bpm");
        if (Date.now() - last.current >= 60000) {
          last.current = Date.now();
          save({ kind: "reading", label: "Pulse", value, source: "Bluetooth" });
        }
      });
      await c.startNotifications();
      setConnected(true);
      set("Waiting for pulse…");
    } catch (e) {
      device.current?.gatt.disconnect();
      set(e.message);
    }
  }
  return (
    <div>
      <button
        onClick={() =>
          device.current?.gatt.connected
            ? device.current.gatt.disconnect()
            : connect()
        }
      >
        {connected ? "Disconnect" : "Connect heart rate sensor"}
      </button>{" "}
      {status}
      <p>Bluetooth saves one sample per minute while this tab is open.</p>
    </div>
  );
}

export default function Monitor({ doctor = false }) {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [tab, select] = useState(0),
    [metric, choose] = useState("Pulse"),
    [value, edit] = useState(""),
    [report, write] = useState(""),
    [source, origin] = useState("manual"),
    [answer, show] = useState(""),
    [hi, hindi] = useState(false),
    [busy, wait] = useState(false),
    [kind, type] = useState("medicine"),
    [note, say] = useState("");
  const version = useRef(0);
  const [today, setToday] = useState(() => new Date());
  async function refresh() {
    const n = ++version.current;
    try {
      const result = await apiRequest("/monitor");
      if (n === version.current) {
        setToday(new Date());
        set(result);
        fail("");
      }
    } catch (e) {
      if (n === version.current) {
        set(null);
        fail(e.message);
      }
    }
  }
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    const id = setInterval(refresh, 30000);
    return () => {
      clearInterval(id);
      clearTimeout(initial);
    };
  }, []);
  async function run(fn) {
    try {
      fail("");
      await fn();
      return true;
    } catch (e) {
      fail(e.message);
      return false;
    }
  }
  const change = (body, url = "", method) =>
    run(async () => {
      await request(url, body, method);
      await refresh();
    });
  const save = (body) => change(body);
  const events = data?.events || [];

  const drugs = events.filter((e) => e.kind === "medicine");
  const taken = (e) =>
    events.some(
      (t) =>
        t.kind === "taken" &&
        t.ref === e.id &&
        new Date(t.at).toDateString() === today.toDateString(),
    );
  const schedules = events.filter((e) => e.kind === "schedule");
  const missing = schedules.filter(
    (e) =>
      e.time <= today.toTimeString().slice(0, 5) &&
      !events.some(
        (r) =>
          r.kind === "reading" &&
          r.label === e.label &&
          new Date(r.at).toDateString() === today.toDateString(),
      ),
  );
  const due = drugs.filter(
    (e) => !taken(e) && e.time <= today.toTimeString().slice(0, 5),
  );
  const alerts = (data?.shared || []).flatMap((p) =>
    [
      ...p.events.filter((e) => e.kind === "help"),
      ...stats(p.events)
        .filter((s) => s.flag)
        .map((s) => s.latest),
    ].filter(
      (e) => !p.events.some((r) => r.kind === "review" && r.ref === e.id),
    ),
  );
  const notified = useRef(new Set());
  useEffect(() => {
    for (const e of [...due, ...missing]) {
      const key = e.id + today.toDateString();
      if (
        window.Notification?.permission === "granted" &&
        !notified.current.has(key)
      ) {
        notified.current.add(key);
        try {
          new Notification("VitalSync · Check your daily schedule");
        } catch {
          /* In-page reminders remain visible */
        }
      }
    }
  }, [due, today, missing]);
  const timeline = [...events, ...(data?.history || [])].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
  const tabs = hi
    ? ["माप", "रिपोर्ट", "दैनिक देखभाल", "इतिहास", "साझा करें", "सहायक"]
    : [
        "Measurements",
        "Lab reports",
        "Daily care",
        "Timeline",
        "Sharing & SOS",
        "Assistant",
      ];
  useEffect(() => {
    for (const e of alerts) {
      if (
        window.Notification?.permission === "granted" &&
        !notified.current.has(e.id)
      ) {
        notified.current.add(e.id);
        try {
          new Notification("VitalSync · A shared update needs review");
        } catch {
          /* In-page alerts remain visible */
        }
      }
    }
  }, [alerts]);
  const shared = data?.shared.map((p) => (
    <section key={p.id}>
      <h3>{p.name}</h3>
      <Readings
        events={p.events}
        review={
          doctor
            ? (id) => change({ kind: "review", ref: id }, "?patient=" + p.id)
            : null
        }
      />
      {doctor && <Link to={"/doctor/patients/" + p.id}>Open care plan →</Link>}
    </section>
  ));
  const contact = events
    .find((e) => e.kind === "contact")
    ?.label.replace(/[^+0-9]/g, "");
  return (
    <div className="monitor">
      <header>
        <div>
          <small>VITALSYNC / {doctor ? "CLINIC" : "PERSONAL"}</small>
          <h1>{hi ? "स्वास्थ्य निगरानी" : "Live monitoring"}</h1>
        </div>
        {!doctor && (
          <button onClick={() => hindi(!hi)}>
            {hi ? "English" : "हिन्दी"}
          </button>
        )}
      </header>
      <p>
        Refreshes every 30 seconds while open. No guaranteed emergency response.{" "}
        <a href="tel:112">Call 112 in India</a>
      </p>
      {!!data?.shared.length && (
        <button onClick={() => run(() => Notification.requestPermission())}>
          Enable viewer notifications · {alerts.length} pending
        </button>
      )}
      {error && (
        <p role="alert" className="attention">
          {error} <button onClick={refresh}>Retry</button>
        </p>
      )}
      {data &&
        (doctor ? (
          shared.length ? (
            shared
          ) : (
            <section>No patients currently share ongoing readings.</section>
          )
        ) : (
          <>
            {missing.length > 0 && (
              <button onClick={() => select(0)}>
                Reading due · {missing.map(describe).join(", ")}
              </button>
            )}
            {due.length > 0 && (
              <button onClick={() => select(2)}>
                Due today · {due.map(describe).join(", ")}
              </button>
            )}
            <nav>
              {tabs.map((t, i) => (
                <button
                  key={t}
                  aria-pressed={i === tab}
                  onClick={() => select(i)}
                >
                  {t}
                </button>
              ))}
            </nav>
            {tab === 0 && (
              <>
                <section>
                  <h3>{hi ? "माप दर्ज करें" : "Record a measurement"}</h3>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = e.currentTarget;
                      if (
                        await save({
                          kind: "reading",
                          label: metric,
                          value: Number(value),
                          source,
                          at: f.when.value
                            ? new Date(f.when.value).toISOString()
                            : null,
                        })
                      ) {
                        edit("");
                        origin("manual");
                        f.when.value = "";
                      }
                    }}
                  >
                    <select
                      aria-label="Measurement"
                      value={metric}
                      onChange={(e) => {
                        choose(e.target.value);
                        edit("");
                        origin("manual");
                      }}
                    >
                      {Object.entries(units).map(([m, u]) => (
                        <option key={m} value={m}>
                          {m} ({u})
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="Value"
                      type="number"
                      min="0"
                      step="any"
                      required
                      placeholder={units[metric]}
                      value={value}
                      onChange={(e) => edit(e.target.value)}
                    />
                    <label>
                      Measured at{" "}
                      <input
                        name="when"
                        type="datetime-local"
                        required={source === "report"}
                      />
                    </label>
                    <button>
                      {source === "report"
                        ? "Confirm report value"
                        : hi
                          ? "सहेजें"
                          : "Save reading"}
                    </button>
                  </form>
                  <details>
                    <summary>Daily measurement reminders</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        save({
                          kind: "schedule",
                          label: metric,
                          time: e.currentTarget.clock.value,
                        });
                      }}
                    >
                      <label>
                        Remind me to log {metric} at{" "}
                        <input type="time" name="clock" required />
                      </label>
                      <button>Add reminder</button>
                    </form>
                    {schedules.map((e) => (
                      <p key={e.id}>
                        {describe(e)}{" "}
                        <button
                          onClick={() =>
                            change(undefined, "/" + e.id, "DELETE")
                          }
                        >
                          Stop
                        </button>
                      </p>
                    ))}
                  </details>
                  <Device save={save} />
                </section>
                <section>
                  <h3>Personal trends</h3>
                  <Readings events={events} />
                </section>
              </>
            )}
            {tab === 1 && (
              <section>
                <h3>Review a lab report</h3>
                <p>
                  First page only · PDF, PNG or JPEG up to 8 MB. Verify every
                  number, unit and date against the original before saving.
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    const body = new FormData();
                    body.append("file", file);
                    write("");
                    wait(true);
                    run(async () =>
                      write(
                        (
                          await apiRequest("/monitor/extract", {
                            method: "POST",
                            body,
                          })
                        ).text,
                      ),
                    ).finally(() => wait(false));
                  }}
                />
                <textarea
                  placeholder="Paste or correct report text"
                  value={report}
                  onChange={(e) => write(e.target.value)}
                />
                {busy
                  ? "Processing…"
                  : candidates(report).map(({ label, value }, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          choose(label);
                          edit(value);
                          origin("report");
                          select(0);
                        }}
                      >
                        Review {label} {value} {units[label]}
                      </button>
                    ))}
                <p>
                  Recognizes glucose, total cholesterol and creatinine in mg/dL
                  and HbA1c in %. Compare saved results under Measurements.
                  Choose Lab explanation in Assistant for a plain-language
                  draft.
                </p>
              </section>
            )}
            {tab === 2 && (
              <section>
                <h3>Daily care</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    if (
                      await save({
                        kind,
                        label: note,
                        time: f.clock?.value || "",
                      })
                    )
                      say("");
                  }}
                >
                  <select
                    aria-label="Entry type"
                    value={kind}
                    onChange={(e) => {
                      type(e.target.value);
                      say("");
                    }}
                  >
                    {Object.entries({
                      medicine: "Daily medicine",
                      condition: "Chronic condition",
                      goal: "Food or activity goal",
                      note: "Health note",
                      contact: "Emergency phone",
                    }).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    maxLength={300}
                    pattern={kind === "contact" ? "[+]?[0-9]{7,15}" : undefined}
                    placeholder={kind === "contact" ? "+91…" : "Details"}
                    value={note}
                    onChange={(e) => say(e.target.value)}
                  />
                  {kind === "medicine" && (
                    <input
                      aria-label="Daily time"
                      required
                      name="clock"
                      type="time"
                    />
                  )}
                  <button>Save</button>
                </form>
                <button
                  onClick={() => run(() => Notification.requestPermission())}
                >
                  Enable reminders while open
                </button>
                <button
                  onClick={() =>
                    run(() => {
                      const Speech =
                        window.SpeechRecognition ||
                        window.webkitSpeechRecognition;
                      if (!Speech) throw Error("Voice input unavailable");
                      const r = new Speech();
                      r.lang = hi ? "hi-IN" : "en-IN";
                      r.onresult = (e) => say(e.results[0][0].transcript);
                      r.start();
                    })
                  }
                >
                  Dictate using browser speech service
                </button>
                <p>
                  Speech may be processed by your browser provider. Reminders
                  use local time and require this page to stay open.
                </p>
                {drugs.map((e) => (
                  <p key={e.id}>
                    {describe(e)} ·{" "}
                    {
                      events.filter((t) => t.kind === "taken" && t.ref === e.id)
                        .length
                    }{" "}
                    doses logged{" "}
                    {taken(e) ? (
                      "Logged today"
                    ) : (
                      <button
                        onClick={() => save({ kind: "taken", ref: e.id })}
                      >
                        Log as taken
                      </button>
                    )}
                  </p>
                ))}
                {events
                  .filter((e) =>
                    ["condition", "goal", "contact"].includes(e.kind),
                  )
                  .map((e) => (
                    <p key={e.id}>
                      {e.kind} · {e.label}
                    </p>
                  ))}
                <Link to="/patient/care-plan">
                  Follow-up tasks and care plans →
                </Link>
              </section>
            )}
            {tab === 3 && (
              <section>
                <h3>Visit summary · {data.name}</h3>
                {stats(events).map(({ latest: e }) => (
                  <p key={e.id}>
                    {describe(e)} · {date(e)}
                  </p>
                ))}
                {events
                  .filter((e) =>
                    ["condition", "medicine", "goal"].includes(e.kind),
                  )
                  .map((e) => (
                    <p key={e.id}>{describe(e)}</p>
                  ))}
                <button onClick={() => window.print()}>Print summary</button>
                <button
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([JSON.stringify(timeline, null, 2)], {
                        type: "application/json",
                      }),
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "health-timeline.json";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  Export private timeline
                </button>
                <div className="log">
                  <h3>Health timeline</h3>
                  {timeline.map((e, i) => (
                    <p key={i}>
                      <small>
                        {date(e)} · {e.kind}
                      </small>{" "}
                      {describe(e)}{" "}
                      {e.id && !["review", "help"].includes(e.kind) && (
                        <button
                          onClick={() =>
                            confirm("Delete this entry?") &&
                            change(undefined, "/" + e.id, "DELETE")
                          }
                        >
                          Remove
                        </button>
                      )}
                    </p>
                  ))}
                </div>
              </section>
            )}
            {tab === 4 && (
              <>
                <section>
                  <h3>Request help</h3>
                  <p>
                    For emergencies call local services immediately. Sharing a
                    request only updates the monitoring page for current
                    viewers.
                  </p>
                  <a href="tel:112">Call 112</a> ·{" "}
                  <Link to="/patient/hospitals">Nearby hospitals</Link>
                  {contact ? (
                    <p>
                      <a href={"tel:" + contact}>Call {contact}</a> ·{" "}
                      <a
                        href={
                          "sms:" +
                          contact +
                          "?body=" +
                          encodeURIComponent("Please call me. I need help.")
                        }
                      >
                        Prepare SMS
                      </a>
                    </p>
                  ) : (
                    <p>Add an emergency phone in Daily care.</p>
                  )}
                  <button
                    disabled={!data.viewers.length}
                    onClick={() =>
                      save({ kind: "help", label: "Please contact me" })
                    }
                  >
                    Show help request to viewers
                  </button>
                </section>
                <section>
                  <h3>Ongoing access</h3>
                  <p>
                    Recipients can see your name, all past and future monitoring
                    readings, help requests and review activity until revoked.
                    Doctors need an accepted appointment. Family members need
                    their own patient account. Verify the email before sharing.
                    Revocation leaves appointment snapshots unchanged.
                  </p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = e.currentTarget;
                      if (
                        confirm(
                          "Share ongoing readings with " + f.email.value + "?",
                        ) &&
                        (await change({ email: f.email.value }, "/share"))
                      )
                        f.reset();
                    }}
                  >
                    <input
                      required
                      type="email"
                      name="email"
                      placeholder="Account email"
                    />
                    <button>Grant access</button>
                  </form>
                  {data.viewers.map((v) => (
                    <p key={v.id}>
                      {v.name} · {v.email} · {v.role}{" "}
                      <button
                        onClick={() =>
                          change(undefined, "/share/" + v.id, "DELETE")
                        }
                      >
                        Revoke
                      </button>
                    </p>
                  ))}
                </section>
                <h3>Shared with me</h3>
                {shared}
              </>
            )}
            {tab === 5 && (
              <section>
                <h3>{hi ? "स्वास्थ्य सहायक" : "Prepare for a visit"}</h3>
                <p>
                  Uses the configured Ollama model with up to 40 recent
                  readings, conditions, goals and medications. Drafts can be
                  wrong. Verify with a clinician. Never rely on this for
                  emergencies or treatment decisions.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    show("");
                    wait(true);
                    run(async () =>
                      show(
                        (
                          await request("/draft", {
                            mode: f.mode.value,
                            question: f.question.value,
                            hindi: hi,
                          })
                        ).text,
                      ),
                    ).finally(() => wait(false));
                  }}
                >
                  <select name="mode" aria-label="Draft type">
                    <option value="visit">Visit summary</option>
                    <option value="question">Ask about my history</option>
                    <option value="lab">Lab explanation</option>
                    <option value="wellness">Food and lifestyle ideas</option>
                  </select>
                  <textarea
                    name="question"
                    maxLength={1500}
                    placeholder={
                      hi ? "अपना सवाल लिखें" : "Optional question or context"
                    }
                  />
                  <button disabled={busy}>
                    {busy ? "Preparing…" : hi ? "उत्तर दें" : "Generate draft"}
                  </button>
                </form>
                <p style={{ whiteSpace: "pre-wrap" }}>{answer}</p>
              </section>
            )}
          </>
        ))}
    </div>
  );
}
