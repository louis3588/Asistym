import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarDays, ListChecks, Paperclip, PhoneCall, Settings2, TrendingUp, X } from "lucide-react";
import { sendRequest } from "../../api";
import CalendarBooking from "../../components/CalendarBooking";
import ClientFiles, { ClientFile } from "../../components/ClientFiles";
import TaskDetailsModal, { TaskDetails } from "../../components/TaskDetailsModal";
import WellnessLoading from "../../components/WellnessLoading";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type SharedNote = {
  id: number;
  content: string;
  sharedAt: string;
};

type ClientTask = {
  id: number;
  title: string;
  description: string;
  pillar: string;
  dueAt: string | null;
  completedAt: string | null;
  hasAttachedFile?: boolean;
  isProfileSetupTask?: boolean;
};

type ClientWork = {
  firstName?: string;
  profileImageUrl?: string;
  nextReviewDate?: string | null;
  notes: SharedNote[];
  tasks: ClientTask[];
  assessments?: { assessmentDate: string; score: number }[];
  notifications?: ClientNotification[];
};

type ClientNotification = {
  id: number;
  type: string;
  title: string;
  detail: string;
  anchor: string;
  createdAt: string;
};

type View = "loading" | "login" | "ready" | "error";
type TaskView = "active" | "completed";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function formatChartDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

export default function ClientPortal() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>("loading");
  const [work, setWork] = useState<ClientWork | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [scores, setScores] = useState<{ assessmentDate: string; score: number }[] | null>(null);
  const [taskView, setTaskView] = useState<TaskView>("active");
  const [filesOpen, setFilesOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskDetails | null>(null);
  const [taskFiles, setTaskFiles] = useState<ClientFile[]>([]);
  const [taskFilesLoading, setTaskFilesLoading] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsPinned, setNotificationsPinned] = useState(false);
  const [notifications, setNotifications] = useState<ClientNotification[]>([]);

  const loadWork = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/client/work/", {
        credentials: "same-origin",
        cache: "no-store",
        signal,
      });

      if (response.status === 401) {
        setWork(null);
        setScores(null);
        setNotifications([]);
        setView("login");
      } else if (response.status === 403) {
        const sessionResponse = await fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store", signal });
        const session = sessionResponse.ok ? await sessionResponse.json() as { role?: string } : null;
        if (session?.role === "Admin") {
          navigate("/admin", { replace: true });
          return;
        }
        setWork(null);
        setScores(null);
        setNotifications([]);
        setView("login");
      } else if (!response.ok) {
        setScores(null);
        setView("error");
      } else {
        const data = await response.json() as ClientWork;
        setWork(data);
        setScores(data.assessments ?? []);
        setNotifications(data.notifications ?? []);
        setView("ready");
      }
    } catch {
      if (!signal?.aborted) setView("error");
    }
  }, [navigate]);

  useEffect(() => {
    const controller = new AbortController();
    void loadWork(controller.signal);
    return () => controller.abort();
  }, [loadWork]);

  useEffect(() => {
    if (!notificationsOpen || !notificationsPinned) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.(".client-portal-header-tools")) {
        setNotificationsOpen(false);
        setNotificationsPinned(false);
      }
    };
    document.addEventListener("click", closeOnOutsideClick);
    return () => document.removeEventListener("click", closeOnOutsideClick);
  }, [notificationsOpen, notificationsPinned]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setFeedback("");

    try {
      const response = await sendRequest("/api/auth/login", "POST", {
        email: data.get("email"),
        password: data.get("password"),
      });
      if (!response.ok) {
        setFeedback("Sign-in failed. Please check your details and try again.");
        return;
      }

      const result: { passwordChangeRequired: boolean; role?: string } = await response.json();
      form.reset();
      if (result.passwordChangeRequired) {
        setFeedback("This account needs its initial password changed. Please use the administrator sign-in.");
        return;
      }
      if (result.role === "Admin") {
        navigate("/admin", { replace: true });
        return;
      }
      await loadWork();
    } catch {
      setFeedback("Unable to sign in. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const visibleTasks = work?.tasks.filter(task => taskView === "completed" ? task.completedAt : !task.completedAt) ?? [];

  async function openTask(task: ClientTask) {
    setSelectedTask(task);
    setTaskFilesLoading(true);
    try {
      const response = await fetch("/api/client/files/", { credentials: "same-origin", cache: "no-store" });
      if (response.ok) setTaskFiles(await response.json() as ClientFile[]);
      else setTaskFiles([]);
    } catch {
      setTaskFiles([]);
    } finally {
      setTaskFilesLoading(false);
    }
  }

  const notificationIcon = (type: string) => type === "TaskAssigned" ? ListChecks : type === "AssessmentUpdated" ? TrendingUp : type === "CallRequestStatus" ? PhoneCall : Bell;

  async function clearNotification(id: number) {
    try {
      const response = await sendRequest(`/api/client/notifications/${id}/clear`, "POST", {});
      if (response.ok) setNotifications(current => current.filter(notification => notification.id !== id));
    } catch {
      setFeedback("We could not clear that notification. Please try again.");
    }
  }

  async function clearAllNotifications() {
    try {
      const response = await sendRequest("/api/client/notifications/clear", "POST", {});
      if (response.ok) setNotifications([]);
    } catch {
      setFeedback("We could not clear your notifications. Please try again.");
    }
  }

  return (
    <section className="section client-portal">
      <div className="container">
        <header className={`client-portal-welcome-banner${work?.profileImageUrl && view === "ready" ? " has-avatar" : ""}`}>
          {work?.profileImageUrl && view === "ready" && <div className="client-portal-avatar"><img src={work.profileImageUrl} alt="" /></div>}
          <div className="client-portal-welcome-copy">
            <p className="client-portal-eyebrow">Your space</p>
            <h1>{view === "ready" && work ? `Welcome${work.firstName ? `, ${work.firstName}` : ""}` : "Your portal"}</h1>
            <p className="client-portal-intro">Your shared notes and next steps, all in one place.</p>
          </div>
          {view === "ready" && work && <div className="client-portal-header-tools">
            <nav className="client-quick-links" aria-label="Client shortcuts">
              <Link to="/client/weekly-review" aria-label="Start weekly review" title="Start weekly review"><CalendarDays size={17} aria-hidden="true" /><span className="client-action-label">Start weekly review</span>{work.nextReviewDate && <span className="client-action-badge">1</span>}</Link>
              <a href="#calendar-booking" aria-label="Request a call" title="Request a call"><PhoneCall size={17} aria-hidden="true" /><span className="client-action-label">Request a call</span></a>
              <div className="client-notification-control" onMouseEnter={() => { if (!notificationsPinned) setNotificationsOpen(true); }} onMouseLeave={() => { if (!notificationsPinned) setNotificationsOpen(false); }}>
                <button type="button" className="client-notification-trigger" aria-expanded={notificationsOpen} aria-controls="client-notification-menu" aria-label={`Notifications${notifications.length ? ` (${notifications.length})` : ""}`} title="Notifications" onClick={() => { setNotificationsPinned(value => !value); setNotificationsOpen(true); }}><Bell size={17} aria-hidden="true" /><span className="client-action-label">Notifications</span>{notifications.length > 0 && <span className="client-action-badge">{notifications.length}</span>}</button>
                {notificationsOpen && <div className="client-notification-menu" id="client-notification-menu" role="region" aria-label="Notifications">
                  <header className="client-notification-heading"><strong>Notifications</strong>{notifications.length > 0 && <button type="button" onClick={() => void clearAllNotifications()}>Clear all</button>}</header>
                  {notifications.length === 0 ? <p className="client-notification-empty">You’re all caught up.</p> : notifications.map(notification => { const Icon = notificationIcon(notification.type); return <div className="client-notification-item" key={notification.id}><a href={notification.anchor} onClick={() => { setNotificationsOpen(false); setNotificationsPinned(false); }}><Icon className="client-notification-watermark" size={62} aria-hidden="true" /><span className="client-notification-icon"><Icon size={18} aria-hidden="true" /></span><span><strong>{notification.title}</strong><small>{notification.detail}</small></span></a><button type="button" className="client-notification-clear" aria-label={`Clear ${notification.title}`} title="Clear notification" onClick={() => void clearNotification(notification.id)}><X size={15} aria-hidden="true" /></button></div>; })}
                </div>}
              </div>
              <Link to="/client/settings" aria-label="Profile settings" title="Profile settings"><Settings2 size={17} aria-hidden="true" /><span className="client-action-label">Profile settings</span>{work.tasks.some(task => task.isProfileSetupTask && !task.completedAt) && <span className="client-action-badge">1</span>}</Link>
            </nav>
          </div>}
        </header>

        {view === "loading" && <WellnessLoading label="your portal" />}
        {view === "error" && (
          <div role="alert">
            <p>We couldn’t load your portal. Please check your connection and try again.</p>
            <button type="button" onClick={() => { setView("loading"); void loadWork(); }}>Try again</button>
          </div>
        )}
        {view === "login" && (
          <form className="enquiry-form client-login" onSubmit={(event) => void signIn(event)}>
            <h2>Sign in</h2>
            <p>Use the account you set up with your invitation.</p>
            <label>Email <input name="email" type="email" autoComplete="username" required /></label>
            <label>Password <input name="password" type="password" autoComplete="current-password" required /></label>
            <p><Link to="/forgot-password">Forgot your password?</Link></p>
            <button className="button book-button" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
            <p role="status">{feedback}</p>
          </form>
        )}
        {view === "ready" && work && (
          <>
            <p role="status">{feedback}</p>
            <div className="client-portal-grid">
              {scores && scores.length >= 2 && <section className="client-score-section" aria-labelledby="score-history-heading">
                <div className="client-score-summary"><div><span>Most Recent Score</span><strong>{scores.length ? `${scores[scores.length - 1].score.toFixed(2)} / 10` : "Not yet recorded"}</strong></div><div><span>Average Wellness Score</span><strong>{scores.length > 1 ? `${(scores.slice(0, -1).reduce((sum, item) => sum + item.score, 0) / (scores.length - 1)).toFixed(2)} / 10` : "No earlier reviews"}</strong></div></div>
                <div className="client-score-heading"><div><span className="client-portal-eyebrow">Your progress</span><h2 id="score-history-heading">Wellness score over time</h2></div><span className="client-score-scale">0–10 scale</span></div>
                <p className="client-score-description">Your average score across the seven pillars, tracked from review to review.</p>
                <div className="assessment-chart" role="img" aria-label={`Score history: ${scores.map(item => `${formatDate(item.assessmentDate)}: ${item.score.toFixed(2)} out of 10`).join(", ")}`}><ResponsiveContainer width="100%" height="100%"><LineChart data={scores} margin={{ top: 18, right: 18, bottom: 8, left: 2 }}><CartesianGrid stroke="#dce9d9" strokeDasharray="4 5" vertical={false} /><XAxis dataKey="assessmentDate" tick={{ fontSize: 11, fill: "#657468" }} tickLine={false} axisLine={false} tickMargin={10} minTickGap={24} tickFormatter={formatChartDate} /><YAxis domain={[0, 10]} tickCount={6} width={30} tick={{ fontSize: 11, fill: "#657468" }} tickLine={false} axisLine={false} /><Tooltip contentStyle={{ border: "1px solid #cfe1cc", borderRadius: "12px", boxShadow: "0 10px 24px rgba(25,70,30,.12)" }} labelFormatter={(value) => formatDate(String(value))} formatter={(value) => typeof value === "number" ? [`${value.toFixed(2)} / 10`, "Wellness score"] : [value, "Wellness score"]} /><Line type="monotone" dataKey="score" name="Wellness score" stroke="#28744a" strokeWidth={3} dot={{ r: 4, fill: "#28744a", strokeWidth: 2, stroke: "#fff" }} activeDot={{ r: 6 }} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>
              </section>}
              <section className="client-tasks-section" aria-labelledby="client-tasks-heading">
                <h2 id="client-tasks-heading">Your tasks</h2>
                <div className="client-section-controls">
                  <label htmlFor="task-view">Show</label>
                  <select className="client-styled-select" id="task-view" value={taskView} onChange={event => setTaskView(event.target.value as TaskView)}>
                    <option value="active">Active tasks</option>
                    <option value="completed">Completed tasks</option>
                  </select>
                </div>
                {visibleTasks.length === 0 ? <p className="client-empty-card">{taskView === "active" ? "No tasks assigned yet." : "No completed tasks."}</p> : (
                  <div className="client-table-scroll">
                    <table className="client-data-table">
                      <thead><tr><th scope="col">Task</th><th scope="col">Pillar</th><th scope="col" className="client-table-date">Due</th><th scope="col">Actions</th></tr></thead>
                      <tbody>{visibleTasks.map(task => (
                        <tr key={task.id}>
                          <th scope="row">{task.isProfileSetupTask ? <Link className="client-task-row-button client-profile-task-link" to="/client/settings"><strong>{task.title}</strong>{task.description && <span>{task.description}</span>}</Link> : <button type="button" className="client-task-row-button" onClick={() => void openTask(task)}><strong>{task.title}</strong>{task.description && <span>{task.description}</span>}</button>}</th>
                          <td data-label="Pillar">{task.pillar}</td>
                          <td data-label="Due" className="client-table-date">{task.dueAt ? formatDate(task.dueAt) : "No date"}</td><td data-label="Actions" className="client-task-actions">{task.hasAttachedFile && <span className="task-file-indicator" title="Attached file"><Paperclip size={16} aria-hidden="true" /><span className="sr-only">Attached file</span></span>}<button type="button" className="task-details-trigger" onClick={() => void openTask(task)}>View details</button></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className="client-notes-section" aria-labelledby="client-notes-heading">
                <h2 id="client-notes-heading">Shared notes</h2>
                {work.notes.length === 0 ? <p className="client-empty-card">No notes shared with you yet.</p> : (
                  <div className="shared-notes-list">
                    {work.notes.map(note => (
                      <article className="shared-note-card" key={note.id}>
                        <header><strong>Shared note</strong><time dateTime={note.sharedAt}>{formatDate(note.sharedAt)}</time></header>
                        <p className="client-portal-content">{note.content}</p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
              <div className="client-calendar-tile"><CalendarBooking tasks={work.nextReviewDate ? [...work.tasks, { id: -1, title: "Weekly review", dueAt: work.nextReviewDate, completedAt: null }] : work.tasks} /></div>
              </div>
            {process.env.REACT_APP_FILES_ENABLED === "true" && <ClientFiles isOpen={filesOpen} onClose={() => setFilesOpen(false)} />}
            {selectedTask && <TaskDetailsModal task={selectedTask} files={taskFiles} filesLoading={taskFilesLoading} onClose={() => setSelectedTask(null)} />}
          </>
        )}
      </div>
    </section>
  );
}
