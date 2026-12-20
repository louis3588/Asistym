import { useEffect, useState } from "react";
import TaskCalendar, { CalendarTask, ScheduledEvent } from "../../components/TaskCalendar";
import WellnessLoading from "../../components/WellnessLoading";

type Client = { id: number; firstName: string; lastName: string | null };
type Owner = { clientId: number; firstName: string; lastName: string | null };
type CalendarData = { clients: Client[]; tasks: (CalendarTask & Owner)[]; appointments: (ScheduledEvent & Owner)[] };

export default function AdminCalendar() {
  const [data, setData] = useState<CalendarData | null>(null);
  const [client, setClient] = useState("all");
  const [type, setType] = useState("all");
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/calendar", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);

  const matches = (id: number) => client === "all" || String(id) === client;
  const decorate = <T extends Owner & { id: number }>(item: T) => ({
    ...item,
    clientName: [item.firstName, item.lastName].filter(Boolean).join(" "),
    exportUrl: `/api/admin/clients/${item.clientId}/calendar/events/${item.id}/file`,
  });

  return <section className="admin-calendar-section" aria-labelledby="admin-calendar-title">
    <div className="admin-calendar-intro"><span className="admin-eyebrow">YOUR SCHEDULE</span><h2 id="admin-calendar-title">Client calendar</h2><p>See client task deadlines, calls and meetings in one place.</p></div>
    {error && <p role="alert">Unable to load the calendar. Please refresh and try again.</p>}
    {!data && !error && <WellnessLoading label="calendar" />}
    {data && <div className="admin-calendar-layout">
      <aside className="admin-calendar-filters" aria-label="Calendar filters">
        <h3>Filter calendar</h3>
        <label>Client <select value={client} onChange={event => setClient(event.target.value)}><option value="all">All clients</option>{data.clients.map(item => <option key={item.id} value={item.id}>{[item.firstName, item.lastName].filter(Boolean).join(" ")}</option>)}</select></label>
        <label>Event type <select value={type} onChange={event => setType(event.target.value)}><option value="all">All events</option><option value="Task">Tasks</option><option value="Call">Calls</option><option value="Meeting">Meetings</option></select></label>
      </aside>
      <TaskCalendar tasks={type === "all" || type === "Task" ? data.tasks.filter(item => matches(item.clientId)).map(decorate) : []} events={data.appointments.filter(item => matches(item.clientId) && (type === "all" || item.type === type)).map(decorate)} />
    </div>}
  </section>;
}
