import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { sendRequest } from "../api";
import TaskCalendar, { ScheduledEvent } from "./TaskCalendar";

type Task = { id: number; title: string; description?: string; dueAt: string | null; completedAt: string | null };
type Request = { id: number; message: string; status: string; createdAt: string };
type AppointmentFilter = "All" | "Call" | "Meeting";

function formatAppointmentDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/London",
  }).format(new Date(value));
}

export default function CalendarBooking({ clientId, tasks, onPendingCallsChange }: { clientId?: number; tasks: Task[]; onPendingCallsChange?: (count: number) => void }) {
  const admin = clientId !== undefined;
  const base = admin ? `/api/admin/clients/${clientId}/calendar` : "/api/client/calendar";
  const [events, setEvents] = useState<ScheduledEvent[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [appointmentFilter, setAppointmentFilter] = useState<AppointmentFilter>("All");
  const pendingChanged = useRef(onPendingCallsChange);
  pendingChanged.current = onPendingCallsChange;

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${base}/`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (admin) {
        if (!Array.isArray(data.events) || !Array.isArray(data.requests)) throw new Error();
        setEvents(data.events); setRequests(data.requests);
        pendingChanged.current?.(data.requests.filter((request: Request) => request.status === "Pending").length);
      }
      else {
        if (!Array.isArray(data)) throw new Error();
        setEvents(data);
        const requestResponse = await fetch(`${base}/requests`, { credentials: "same-origin", cache: "no-store" });
        if (!requestResponse.ok) throw new Error();
        setRequests(await requestResponse.json());
      }
      setError("");
    } catch { setError("Unable to load your calendar. Please try again."); }
  }, [admin, base]);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const requestId = data.get("requestId");
    let body: unknown = { message: data.get("message") };
    if (admin) {
      const start = new Date(String(data.get("startsAt")));
      const end = new Date(String(data.get("endsAt")));
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) { setError("Enter a valid start and end time."); return; }
      body = { type: data.get("type"), title: data.get("title"), description: data.get("description"), startsAt: start.toISOString(), endsAt: end.toISOString(), callRequestId: requestId ? Number(requestId) : null };
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await sendRequest(`${base}/${admin ? "events" : "requests"}`, "POST", body);
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Unable to save. Please try again.");
      }
      form.reset(); await load();
      setNotice(admin ? "Appointment scheduled." : "Your call request has been sent for review. It is not a confirmed booking.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save."); }
    finally { setBusy(false); }
  }

  async function decline(id: number) {
    setBusy(true); setError("");
    try {
      const response = await sendRequest(`${base}/requests/${id}/decline`, "POST", {});
      if (!response.ok) throw new Error();
      await load(); setNotice("Call request declined.");
    } catch { setError("Unable to update the request. Please refresh and try again."); }
    finally { setBusy(false); }
  }

  const upcomingEvents = events.filter(event => new Date(event.startsAt).getTime() >= Date.now());
  const filteredEvents = upcomingEvents.filter(event => appointmentFilter === "All" || event.type === appointmentFilter);

  const appointmentTable = <section className="appointment-table-section" aria-labelledby="scheduled-appointments-heading">
    <div className="appointment-table-heading">
      <div><span className="calendar-kicker">UPCOMING</span><h3 id="scheduled-appointments-heading">Scheduled appointments</h3></div>
      <label htmlFor="appointment-filter">Filter <select className="client-styled-select" id="appointment-filter" value={appointmentFilter} onChange={event => setAppointmentFilter(event.target.value as AppointmentFilter)}><option value="All">All appointments</option><option value="Call">Calls</option><option value="Meeting">Meetings</option></select></label>
    </div>
    {filteredEvents.length === 0 ? <p className="client-empty-card">No appointments match this filter.</p> : <div className="client-table-scroll"><table className="client-data-table appointment-table"><thead><tr><th scope="col">Appointment</th><th scope="col">Type</th><th scope="col" className="client-table-date">Date and time</th></tr></thead><tbody>{filteredEvents.map(event => <tr key={event.id}><th scope="row"><strong>{event.title}</strong>{event.description && <span>{event.description}</span>}</th><td>{event.type}</td><td className="client-table-date">{formatAppointmentDate(event.startsAt)}</td></tr>)}</tbody></table></div>}
  </section>;

  const clientRequestForm = <form className="enquiry-form client-call-request-form" onSubmit={event => void submit(event)}>
    <h3>Request a call</h3><p>Tell us when you would like to talk. Your practitioner will review your request; no time is booked until confirmed.</p>
    <label>Message <textarea className="client-styled-entry" name="message" maxLength={1000} rows={3} required /></label>
    <button className="button book-button" disabled={busy}>Send call request</button>
  </form>;

  const clientRequestHistory = requests.length > 0 && <section className="client-call-request-history" aria-labelledby="client-call-requests-heading">
    <h3 id="client-call-requests-heading">Your call requests</h3>
    <div className="client-table-scroll call-request-history"><table className="client-data-table"><caption className="sr-only">Your call requests</caption><thead><tr><th scope="col">Message</th><th scope="col">Status</th><th scope="col" className="client-table-date">Sent</th></tr></thead><tbody>{requests.map(request => <tr key={request.id}><th scope="row">{request.message}</th><td data-label="Status">{request.status}</td><td data-label="Sent" className="client-table-date">{new Date(request.createdAt).toLocaleDateString("en-GB", { timeZone: "Europe/London" })}</td></tr>)}</tbody></table></div>
  </section>;

  return <section className="calendar-booking" id="calendar-booking">
    {admin && <TaskCalendar tasks={tasks} events={events} exportBase={base} />}
    {admin ? <div className="admin-calendar-secondary">{appointmentTable}<section className="admin-call-requests-card" aria-labelledby="admin-call-requests-heading">
      <div className="appointment-table-heading"><div><span className="calendar-kicker">CLIENT MESSAGES</span><h3 id="admin-call-requests-heading">Call requests</h3></div></div>
      {requests.length === 0 ? <p className="client-empty-card">No call requests yet.</p> : <div className="client-table-scroll"><table className="client-data-table call-request-table"><thead><tr><th scope="col">Status</th><th scope="col">Message</th><th scope="col" className="client-table-date">Received</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{requests.map(request => <tr key={request.id}><td><strong>{request.status}</strong></td><td>{request.message}</td><td className="client-table-date">{new Date(request.createdAt).toLocaleDateString("en-GB", { timeZone: "Europe/London" })}</td><td>{request.status === "Pending" && <button type="button" disabled={busy} onClick={() => void decline(request.id)}>Decline request</button>}</td></tr>)}</tbody></table></div>}
    </section></div> : null}
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {admin ? <>
      <form className="enquiry-form" onSubmit={event => void submit(event)}>
        <h3>Schedule an appointment</h3>
        <p>Times use your device’s time zone. Confirm the date and time with the client.</p>
        <label>Type <select className="client-styled-select" name="type"><option value="Call">Call</option><option value="Meeting">Meeting</option></select></label>
        <label>Related pending call request (optional) <select className="client-styled-select" name="requestId"><option value="">None</option>{requests.filter(request => request.status === "Pending").map(request => <option key={request.id} value={request.id}>{request.message.slice(0, 80)}</option>)}</select></label>
        <label>Title <input className="client-styled-entry" name="title" maxLength={160} required /></label>
        <label>Details <textarea className="client-styled-entry" name="description" maxLength={4000} rows={3} /></label>
        <label>Starts <input className="client-styled-entry" name="startsAt" type="datetime-local" required /></label>
        <label>Ends <input className="client-styled-entry" name="endsAt" type="datetime-local" required /></label>
        <button className="button book-button" disabled={busy}>Schedule appointment</button>
      </form>
    </> : <div className="client-calendar-secondary"><div className={`client-call-request-layout${requests.length > 0 ? " has-history" : ""}`}>{clientRequestForm}{clientRequestHistory}</div>{appointmentTable}</div>}
    {!admin && <TaskCalendar tasks={tasks} events={upcomingEvents} exportBase={base} />}
  </section>;
}
