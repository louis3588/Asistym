import { FormEvent, useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { sendRequest } from "../../api";
import { Link } from "react-router-dom";
import AdminCalendar from "./AdminCalendar";
import DashboardStorage from "../../components/DashboardStorage";
import AboutDraftsOverlay from "../../components/AboutDraftsOverlay";
import WellnessLoading from "../../components/WellnessLoading";

type Enquiry = { id: number; name: string; email: string; phoneNumber?: string | null; service: number; message: string; status: string; createdAt: string };
type EnquiryThread = { enquiry: { id: number; name: string; email: string; phoneNumber?: string | null; message: string; createdAt: string }; replies: { id: number; content: string; createdAt: string }[] };
const statuses = ["New", "Under review", "Consultation requested", "Accepted", "Declined", "Converted to client", "Closed"];
const serviceProducts: Record<number, string> = {
  0: "1 Month Rolling",
  1: "3 Month Rolling",
  2: "6 Month Commitment",
  3: "Asistym for Enterprise",
  4: "Single consultation",
};

export default function AdminEnquiries() {
  const [items, setItems] = useState<Enquiry[]>([]);
  const [view, setView] = useState<"loading" | "login" | "ready" | "error">("loading");
  const [feedback, setFeedback] = useState("");
  const [bootstrap, setBootstrap] = useState<{ email: string; password: string } | null>(null);
  const [aboutOverlayOpen, setAboutOverlayOpen] = useState(false);
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<number | null>(null);
  const [thread, setThread] = useState<EnquiryThread | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/enquiries/", { credentials: "same-origin", cache: "no-store" });
      if (response.status === 401) { setView("login"); return; }
      if (!response.ok) throw new Error();
      setItems(await response.json());
      setView("ready");
    } catch {
      setView("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setFeedback("");
    try {
      const response = await sendRequest("/api/auth/login", "POST", { email: data.get("email"), password: data.get("password") });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.passwordChangeRequired) {
        setBootstrap({ email: String(data.get("email")), password: String(data.get("password")) });
        setFeedback("");
        return;
      }
      await load();
    } catch { setFeedback("Sign-in failed. Please check your details and try again."); }
  }

  async function setInitialPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bootstrap) return;

    const data = new FormData(event.currentTarget);
    const newPassword = String(data.get("newPassword") ?? "");
    const confirmation = String(data.get("confirmation") ?? "");

    if (newPassword !== confirmation) {
      setFeedback("The passwords do not match.");
      return;
    }

    try {
      const response = await sendRequest("/api/auth/bootstrap-password", "POST", { ...bootstrap, newPassword });
      if (!response.ok) throw new Error();
      setBootstrap(null);
      setFeedback("Password set. Please sign in with your new password.");
    } catch {
      setFeedback("Password setup failed. The one-time password may have expired.");
    }
  }

  async function update(id: number, status: string) {
    setFeedback("");
    try {
      const response = await sendRequest(`/api/admin/enquiries/${id}`, "PATCH", { status });
      if (!response.ok) throw new Error();
      await load();
      setFeedback("Status updated.");
    } catch { setFeedback("Could not update the enquiry. Please try again."); }
  }

  async function logout() {
    setFeedback("");

    try {
      const response = await sendRequest("/api/auth/logout", "POST", {});
      if (!response.ok) throw new Error();
      setItems([]);
      setView("login");
      setFeedback("You have been signed out.");
    } catch {
      setFeedback("Could not sign out. Please try again.");
    }
  }

  async function openConversation(enquiry: Enquiry) {
    setSelectedEnquiryId(enquiry.id);
    setThread(null);
    setThreadLoading(true);
    setReplyText("");
    try {
      const response = await fetch(`/api/admin/enquiries/${enquiry.id}/messages`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error();
      setThread(await response.json() as EnquiryThread);
    } catch {
      setFeedback("Unable to load this conversation.");
    } finally {
      setThreadLoading(false);
    }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedEnquiryId === null || !replyText.trim() || replyBusy) return;
    setReplyBusy(true);
    try {
      const response = await sendRequest(`/api/admin/enquiries/${selectedEnquiryId}/replies`, "POST", { content: replyText });
      if (!response.ok) throw new Error();
      const refreshed = await fetch(`/api/admin/enquiries/${selectedEnquiryId}/messages`, { credentials: "same-origin", cache: "no-store" });
      if (!refreshed.ok) throw new Error();
      setThread(await refreshed.json() as EnquiryThread);
      setReplyText("");
      setFeedback("Reply saved in the conversation.");
    } catch {
      setFeedback("Unable to save this reply. Please try again.");
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <section className="section admin-area"><div className="container">
      {view !== "ready" && <h1>Administrator portal</h1>}
      {view === "loading" && <WellnessLoading label="client messages" />}
      {view === "error" && <p role="alert">Unable to load enquiries. Check your connection and permissions.</p>}
      {view === "login" && !bootstrap && <form className="enquiry-form" onSubmit={login}>
        <h2>Administrator sign in</h2>
        <label>Email <input name="email" type="email" autoComplete="username" required /></label>
        <label>Password <input name="password" type="password" autoComplete="current-password" required /></label>
        <p><Link to="/forgot-password">Forgot your password?</Link></p>
        <button className="button book-button" type="submit">Sign in</button>
      </form>}
      {view === "login" && bootstrap && <form className="enquiry-form" onSubmit={setInitialPassword}>
        <h2>Set your password</h2>
        <p>Choose a password between 12 and 256 characters. You will sign in again after setting it.</p>
        <label>New password <input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
        <label>Confirm password <input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
        <button className="button book-button" type="submit">Set password</button>
        <button type="button" onClick={() => { setBootstrap(null); setFeedback(""); }}>Back to sign in</button>
      </form>}
      <p role="status">{feedback}</p>
      {view === "ready" && <>
        <div className="admin-hero">
          <div>
            <span className="admin-eyebrow">ADMIN PORTAL</span>
            <h1 className="admin-dashboard-title">Hello Daniel</h1>
            <p>Welcome back. Here's what needs your attention.</p>
          </div>
          <button className="button button-outline" type="button" onClick={() => void logout()}>Sign out</button>
        </div>
        <div className="admin-summary">
          <div className="admin-summary-card"><span>New client messages</span><strong>{items.filter(item => item.status === "New").length}</strong><small>Within the latest 100 messages</small></div>
          <div className="admin-summary-card"><span>Client management</span><strong>Your clients</strong><Link to="/admin/clients">View clients</Link></div>
          <div className="admin-summary-card">
            <span>Page content</span>
            <strong>Blog posts &amp; About</strong>
            <button type="button" className="admin-summary-link" aria-haspopup="false" onClick={() => {window.location.assign("/admin/blog")}}>Manage blog</button>
            <button type="button" className="admin-summary-link" aria-haspopup="dialog" onClick={() => setAboutOverlayOpen(true)}>Edit About page</button>
          </div>
          <DashboardStorage />
        </div>
        <div className="admin-inbox-heading"><div><span className="admin-eyebrow">YOUR INBOX</span><h2>Client messages</h2><p>Review conversations and reply here or through your email application.</p></div></div>
      </>}
      {view === "ready" && (items.length === 0 ? <p>No enquiries yet.</p> : <div className="enquiry-table-scroll">
        <table className="enquiry-table">
          <caption className="sr-only">Enquiries</caption>
          <thead><tr><th scope="col">Enquirer</th><th scope="col">Received</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <th scope="row"><strong>{item.name}</strong><span className="enquiry-contact">{item.email}</span>{item.phoneNumber && <span className="enquiry-contact">{item.phoneNumber}</span>}</th>
            <td className="enquiry-date">{new Date(item.createdAt).toLocaleString()}</td>
            <td>
              <label className="sr-only" htmlFor={`enquiry-status-${item.id}`}>Change status for {item.name}</label>
              <select id={`enquiry-status-${item.id}`} value={item.status} onChange={event => void update(item.id, event.target.value)}>{statuses.map(status => <option key={status}>{status}</option>)}</select>
            </td>
            <td className="enquiry-actions">
              <button type="button" onClick={() => void openConversation(item)}>See details</button>
              <a className="enquiry-action-link" href={`mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent("Your Asistym enquiry")}`}>View reply</a>
            </td>
          </tr>)}</tbody>
        </table>
      </div>)}
      {selectedEnquiryId !== null && (() => {
        const enquiry = items.find(item => item.id === selectedEnquiryId);
        if (!enquiry) return null;
        return <div className="enquiry-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedEnquiryId(null); }}>
          <section className="enquiry-details-modal" role="dialog" aria-modal="true" aria-labelledby="enquiry-details-heading">
            <header className="enquiry-details-heading">
              <div><span className="admin-eyebrow">ENQUIRY DETAILS</span><h2 id="enquiry-details-heading">{enquiry.name}</h2><p>{enquiry.email}{enquiry.phoneNumber && ` · ${enquiry.phoneNumber}`}</p></div>
              <button type="button" className="enquiry-modal-close" onClick={() => { setSelectedEnquiryId(null); setThread(null); }} aria-label="Close enquiry details"><X size={20} aria-hidden="true" /></button>
            </header>
            <div className="enquiry-details-body">
              <p className="enquiry-date">Received {new Date(enquiry.createdAt).toLocaleString()}</p>
              <div><strong>Service product</strong><p>{serviceProducts[enquiry.service] ?? "Other"}</p></div>
              <div className="enquiry-conversation"><strong>Conversation</strong>{threadLoading && <WellnessLoading label="conversation" />}{!threadLoading && thread && <div className="enquiry-chat" aria-live="polite"><article className="enquiry-chat-bubble enquiry-chat-client"><span>{thread.enquiry.name}</span><p>{thread.enquiry.message}</p><time>{new Date(thread.enquiry.createdAt).toLocaleString()}</time></article>{thread.replies.map(reply => <article className="enquiry-chat-bubble enquiry-chat-admin" key={reply.id}><span>Daniel</span><p>{reply.content}</p><time>{new Date(reply.createdAt).toLocaleString()}</time></article>)}</div>}</div>
              <div className="enquiry-details-actions">
                <a className="button" href={`mailto:${encodeURIComponent(enquiry.email)}?subject=${encodeURIComponent("Your Asistym enquiry")}`}>Reply via email</a>
              </div>
              <form className="enquiry-reply-form" onSubmit={event => void sendReply(event)}><label>Reply in app<textarea value={replyText} onChange={event => setReplyText(event.target.value)} rows={4} maxLength={4000} required placeholder="Write a reply for this conversation" /></label><button className="button book-button" disabled={replyBusy || !replyText.trim()}>{replyBusy ? "Saving…" : "Send in app"}</button></form>
            </div>
          </section>
        </div>;
      })()}
      {view === "ready" && <AdminCalendar />}
      <AboutDraftsOverlay open={aboutOverlayOpen} onClose={() => setAboutOverlayOpen(false)} />
    </div></section>
  );
}
