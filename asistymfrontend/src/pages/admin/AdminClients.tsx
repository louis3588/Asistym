import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { sendRequest } from "../../api";
import { CalendarDays, ClipboardCheck, FileText, CalendarRange, LockKeyhole, MessageSquare, ListChecks, X, UserPlus, Bell, type LucideIcon } from "lucide-react";
import ClientAssessments from "./ClientAssessments";
import CalendarBooking from "../../components/CalendarBooking";
import WeeklyReviews from "./WeeklyReviews";
import AdminFiles from "../../components/AdminFiles";
import { TransferProgress, uploadFile } from "../../fileTransfers";
import TransferProgressBar from "../../components/TransferProgressBar";
import WellnessLoading from "../../components/WellnessLoading";

type Client = {
  id: number;
  firstName: string;
  lastName: string | null;
  email: string;
  phoneNumber?: string;
  city?: string;
  profileImageUrl?: string;
  age?: number | null;
  isActive: boolean;
  accountState: number;
  pendingReviews?: number;
  pendingCalls?: number;
  notificationCount?: number;
};
type Note = {
  id: number;
  content: string;
  createdAt?: string;
  sharedAt?: string;
};
type Task = {
  id: number;
  title: string;
  description: string;
  pillar: string;
  dueAt: string | null;
  completedAt: string | null;
  hasAttachedFile?: boolean;
};
type AvailableFile = { id: number; displayName: string; status: number };
type Enquiry = { id: number; name: string; email: string; phoneNumber?: string | null; service: number | string; status: string; createdAt: string };
type Detail = {
  client: Client;
  privateNotes: Note[];
  sharedNotes: Note[];
  tasks: Task[];
  latestReview?: { reviewDate: string; status: string } | null;
  latestAssessment?: { assessmentDate: string; preos: number } | null;
  latestFile?: { displayName: string; createdAt: string } | null;
  latestCallRequest?: { message: string; status: string; createdAt: string } | null;
  latestAppointment?: { title: string; startsAt: string } | null;
};

type OverviewTile = "reviews" | "assessments" | "files" | "calendar" | "private-notes" | "shared-notes" | "tasks";

const overviewTiles: { key: OverviewTile; label: string; description: string; icon: LucideIcon; className?: string }[] = [
  { key: "assessments", label: "Wellness assessments", description: "Client progress across seven pillars.", icon: CalendarDays },
  { key: "reviews", label: "Weekly reviews", description: "Latest check-in and follow-up status.", icon: ClipboardCheck },
  { key: "files", label: "Files", description: "Shared documents and access settings.", icon: FileText },
  { key: "calendar", label: "Client calendar", description: "Appointments and call requests.", icon: CalendarRange },
  { key: "private-notes", label: "Private notes", description: "Practitioner-only notes.", icon: LockKeyhole },
  { key: "shared-notes", label: "Shared notes", description: "Notes visible to the client.", icon: MessageSquare },
  { key: "tasks", label: "Tasks and homework", description: "Assign work and attach a file in one place.", icon: ListChecks, className: "client-overview-tile-large" },
];

const pillars = [
  "Physical",
  "Dietary",
  "Social",
  "Emotional",
  "Intellectual",
  "Habitual",
  "Financial",
];

function accountStateLabel(client: Client): string {
  if (client.accountState === 0) return "Unactivated";
  if (client.accountState === 2) return "Dormant";
  return client.isActive ? "Active" : "Inactive";
}

function NoteEditor({ notes, description, kind, busy, onSubmit }: {
  notes: Note[];
  description: string;
  kind: "private-notes" | "shared-notes";
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>, kind: "private-notes" | "shared-notes" | "tasks") => void;
}) {
  return <div className="client-note-editor">
    <p>{description}</p>
    <div className="client-note-list">{notes.length === 0 ? <p>No notes yet.</p> : notes.map(note => <article className="client-note-card" key={note.id}><p>{note.content}</p><time>{new Date(note.createdAt || note.sharedAt || "").toLocaleDateString("en-GB", { timeZone: "Europe/London" })}</time></article>)}</div>
    <form className="enquiry-form" onSubmit={event => onSubmit(event, kind)}>
      <label>{kind === "private-notes" ? "Private note" : "Note to share"}<textarea name="content" rows={3} maxLength={4000} required /></label>
      <button className="button book-button" disabled={busy}>{kind === "private-notes" ? "Save private note" : "Share note"}</button>
    </form>
  </div>;
}

export default function AdminClients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "login" | "error">(
    "loading",
  );
  const [feedback, setFeedback] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [invitationLink, setInvitationLink] = useState("");
  const [invitationId, setInvitationId] = useState<number | null>(null);
  const [invitationDelivery, setInvitationDelivery] = useState<"sent" | "failed" | null>(null);
  const [invitationDeliveryError, setInvitationDeliveryError] = useState("");
  const deactivateDialog = useRef<HTMLDialogElement>(null);
  const [pendingDeactivation, setPendingDeactivation] = useState<Client | null>(null);
  const [assessmentVersion, setAssessmentVersion] = useState(0);
  const [availableFiles, setAvailableFiles] = useState<AvailableFile[]>([]);
  const [activeTile, setActiveTile] = useState<OverviewTile | null>(null);
  const [taskUploadProgress, setTaskUploadProgress] = useState<TransferProgress | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteMode, setInviteMode] = useState<"enquiry" | "manual">("enquiry");
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [enquiriesLoading, setEnquiriesLoading] = useState(false);
  const [notificationClientId, setNotificationClientId] = useState<number | null>(null);
  const [notificationPinned, setNotificationPinned] = useState(false);
  const [dismissedNotifications, setDismissedNotifications] = useState<Record<string, boolean>>({});

  const closeNotifications = useCallback(() => {
    setNotificationClientId(null);
    setNotificationPinned(false);
  }, []);

  const openInvite = useCallback(() => {
    setInviteOpen(true);
    setInviteMode("enquiry");
    setInvitationLink("");
    setInvitationId(null);
    setInvitationDelivery(null);
    setInvitationDeliveryError("");
    setFeedback("");
  }, []);

  useEffect(() => {
    if (!inviteOpen) return;
    const controller = new AbortController();
    setEnquiriesLoading(true);
    fetch("/api/admin/enquiries/", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        setEnquiries(await response.json());
      })
      .catch(() => { if (!controller.signal.aborted) setEnquiries([]); })
      .finally(() => { if (!controller.signal.aborted) setEnquiriesLoading(false); });
    return () => controller.abort();
  }, [inviteOpen]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/clients/", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401) {
          setState("login");
          return;
        }
        if (!response.ok) throw new Error();
        setClients(await response.json());
        setState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (process.env.REACT_APP_FILES_ENABLED !== "true") return;
    const controller = new AbortController();
    fetch("/api/admin/files/", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => response.ok ? setAvailableFiles(await response.json()) : undefined)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const selectClient = useCallback(async (id: number) => {
    setDetail(null);
    setActiveTile(null);
    setDetailLoading(true);
    setFeedback("");
    try {
      const response = await fetch(`/api/admin/clients/${id}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      setDetail(await response.json());
      setFeedback("");
    } catch {
      setFeedback("Unable to load this client.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    kind: "private-notes" | "shared-notes" | "tasks",
  ) {
    event.preventDefault();
    if (!detail || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setFeedback("");
    try {
      let uploadedFileId = data.get("fileId") ? Number(data.get("fileId")) : null;
      if (kind === "tasks") {
        const taskFile = data.get("taskFile");
        if (taskFile instanceof File && taskFile.size > 0) {
          setTaskUploadProgress({ loaded: 0, total: null });
          const uploaded = await uploadFile(taskFile, String(data.get("title") || taskFile.name), setTaskUploadProgress);
          uploadedFileId = uploaded.id;
        }
      }
      const body = kind === "tasks"
        ? {
            title: data.get("title"),
            description: data.get("description"),
            pillar: data.get("pillar"),
            dueAt: data.get("dueAt")
              ? new Date(`${data.get("dueAt")}T00:00:00Z`).toISOString()
              : null,
            fileId: uploadedFileId,
          }
        : { content: data.get("content") };

      const response = await sendRequest(
        `/api/admin/clients/${detail.client.id}/${kind}`,
        "POST",
        body,
      );
      if (!response.ok) throw new Error();
      form.reset();
      await selectClient(detail.client.id);
      setFeedback(
        kind === "private-notes"
          ? "Private note saved."
          : kind === "shared-notes"
            ? "Note shared with the client."
            : "Task assigned.",
      );
    } catch {
      setFeedback("Unable to save. Please try again.");
    } finally {
      setBusy(false);
      setTaskUploadProgress(null);
    }
  }

  async function changeAccess(client: Client) {
    if (busy) return;
    const clientId = client.id;
    const active = !client.isActive;
    setBusy(true);
    setFeedback("");

    try {
      const response = await sendRequest(
        `/api/admin/clients/${clientId}/access`,
        "PATCH",
        { active },
      );
      if (!response.ok) throw new Error();
      setClients((previous) =>
        previous.map((client) =>
          client.id === clientId ? { ...client, isActive: active, accountState: active ? 1 : 2 } : client,
        ),
      );
      setDetail((previous) =>
        previous && previous.client.id === clientId
          ? { ...previous, client: { ...previous.client, isActive: active, accountState: active ? 1 : 2 } }
          : previous,
      );
      setFeedback(
        active
          ? "Client access activated."
          : "Client access deactivated and existing sessions revoked.",
      );
    } catch {
      setFeedback(
        "Unable to change access. Activation requires a fully provisioned account.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function inviteClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setFeedback("");
    setInvitationLink("");
    setInvitationDelivery(null);
    setInvitationDeliveryError("");

    try {
      const selectedEnquiryId = String(data.get("enquiryId") || "");
      const selectedEnquiry = selectedEnquiryId ? enquiries.find(enquiry => String(enquiry.id) === selectedEnquiryId) : undefined;
      const manualName = String(data.get("firstName") || "").trim();
      const manualLastName = String(data.get("lastName") || "").trim();
      const manualEmail = String(data.get("email") || "").trim();
      const nameParts = selectedEnquiry?.name.trim().split(/\s+/) || [];
      const firstName = selectedEnquiry ? nameParts.shift() || "" : manualName;
      const lastName = selectedEnquiry ? nameParts.join(" ") : manualLastName;
      const email = selectedEnquiry?.email.trim() || manualEmail;

      const response = await sendRequest("/api/admin/invitations", "POST", {
        firstName,
        lastName,
        email,
        manuallyApproved: data.has("manuallyApproved"),
      });

      if (!response.ok) throw new Error();
      const result: { invitationId: number; token?: string | null; delivery?: "sent" | "failed"; deliveryError?: string | null } = await response.json();
      setInvitationId(result.invitationId);
      setInvitationDelivery(result.delivery === "failed" ? "failed" : "sent");
      setInvitationDeliveryError(result.deliveryError || "");
      if (result.token) setInvitationLink(`${window.location.origin}/onboarding#${result.token}`);
      form.reset();
      setFeedback(
        result.delivery === "failed"
          ? "The invitation was created, but the email could not be sent. You can retry it below."
          : "Invitation created and email sent.",
      );

      const clientsResponse = await fetch("/api/admin/clients/", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (clientsResponse.ok) setClients(await clientsResponse.json());
    } catch {
      setFeedback(
        "Unable to create the invitation. The email may already have an account or invitation.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function resendInvitation() {
    if (!invitationId || busy) return;
    setBusy(true);
    setInvitationDeliveryError("");
    try {
      const response = await sendRequest(`/api/admin/invitations/${invitationId}/resend`, "POST", {});
      if (!response.ok) throw new Error();
      const result: { token?: string | null; delivery?: "sent" | "failed"; deliveryError?: string | null } = await response.json();
      setInvitationDelivery(result.delivery === "failed" ? "failed" : "sent");
      setInvitationDeliveryError(result.deliveryError || "");
      if (result.token) setInvitationLink(`${window.location.origin}/onboarding#${result.token}`);
      setFeedback(result.delivery === "failed" ? "Email delivery failed again. Please check the sender configuration." : "Invitation email sent.");
    } catch {
      setInvitationDelivery("failed");
      setInvitationDeliveryError("Unable to retry email delivery.");
      setFeedback("Unable to retry email delivery.");
    } finally {
      setBusy(false);
    }
  }

  function tileSummary(tile: OverviewTile): string {
    if (!detail) return "";
    if (tile === "reviews") return detail.latestReview ? `${detail.latestReview.status} - ${new Date(detail.latestReview.reviewDate).toLocaleDateString("en-GB", { timeZone: "UTC" })}` : "No reviews submitted yet.";
    if (tile === "assessments") return detail.latestAssessment ? `Latest PREOS ${detail.latestAssessment.preos}/10 - ${new Date(detail.latestAssessment.assessmentDate).toLocaleDateString("en-GB", { timeZone: "UTC" })}` : "No assessment recorded yet.";
    if (tile === "files") return detail.latestFile ? `Latest shared file: ${detail.latestFile.displayName}` : "No shared files yet.";
    if (tile === "calendar") return detail.latestCallRequest ? `${detail.latestCallRequest.status} call request - ${new Date(detail.latestCallRequest.createdAt).toLocaleDateString("en-GB", { timeZone: "Europe/London" })}` : detail.latestAppointment ? `Next appointment: ${detail.latestAppointment.title}` : "No calendar activity yet.";
    if (tile === "private-notes") return detail.privateNotes[0]?.content || "No private notes yet.";
    if (tile === "shared-notes") return detail.sharedNotes[0]?.content || "No shared notes yet.";
    return detail.tasks[0] ? `${detail.tasks.filter(task => !task.completedAt).length} active - Latest: ${detail.tasks[0].title}` : "No tasks assigned yet.";
  }

  return (
    <section className="section admin-area">
      <div className="container">
        <Link className="text-link" to="/admin">
          <span aria-hidden="true">&lt;- </span>Back to your portal
        </Link>
        <div className="admin-clients-heading">
          <div>
            <span className="admin-eyebrow">CLIENT DIRECTORY</span>
            <h1 className="admin-clients-title">Your Clients</h1>
          </div>
          <button type="button" className="admin-add-client-button" onClick={openInvite}>
            <UserPlus size={18} aria-hidden="true" />
            <span>Add client</span>
          </button>
        </div>
        {state === "loading" && <WellnessLoading label="clients" />}
        {state === "login" && (
          <p>
            Please <Link to="/admin">sign in as an administrator</Link> to view
            clients.
          </p>
        )}
        {state === "error" && (
          <p role="alert">
            Unable to load clients. Check your connection and permissions.
          </p>
        )}
        {state === "ready" && (
          <>
            <div className="admin-directory-panel admin-directory-panel-full">
            <p>
              Client accounts appear here after they have been provisioned.
              Showing up to 100 clients.
            </p>
            {clients.length === 0 ? (
              <p>No client accounts yet.</p>
            ) : (
              <div className="client-table-scroll"><table className="client-directory"><caption className="sr-only">Client accounts</caption><thead><tr><th scope="col">Client</th><th scope="col">Account</th><th scope="col">Notifications</th><th scope="col">Client overview</th><th scope="col">Contact</th><th scope="col">Access</th></tr></thead><tbody>
                {clients.map((client) => (
                  <tr key={client.id}><td className="client-directory-client-cell" data-label="Client">{client.profileImageUrl && <img className="client-directory-avatar" src={client.profileImageUrl} alt="" />}<div><strong>{client.firstName} {client.lastName}</strong><small>{client.email}</small></div></td><td data-label="Account">{accountStateLabel(client)}</td><td className="client-notification-cell" data-label="Notifications">
                    {client.notificationCount ? <div className="client-notification-wrapper" onMouseEnter={() => { if (!notificationPinned) setNotificationClientId(client.id); }} onMouseLeave={() => { if (!notificationPinned) closeNotifications(); }}>
                      <button type="button" className="client-notification-button" aria-label={`${client.notificationCount} notifications for ${client.firstName}`} aria-expanded={notificationClientId === client.id} onClick={() => { setNotificationClientId(notificationClientId === client.id ? null : client.id); setNotificationPinned(notificationClientId !== client.id); }}><Bell size={17} aria-hidden="true" /><span>{client.notificationCount}</span></button>
                      {notificationClientId === client.id && <div className="client-notification-drawer" role="region" aria-label={`Notifications for ${client.firstName}`}>
                        {!!client.pendingReviews && !dismissedNotifications[`review:${client.id}`] && <button type="button" className="client-notification-item" onClick={() => { closeNotifications(); void selectClient(client.id); }}><ClipboardCheck size={16} aria-hidden="true" /><span><strong>Weekly review</strong><small>{client.pendingReviews} review{client.pendingReviews === 1 ? "" : "s"} need attention</small></span></button>}
                        {!!client.pendingCalls && !dismissedNotifications[`calls:${client.id}`] && <button type="button" className="client-notification-item" onClick={() => { closeNotifications(); void selectClient(client.id); }}><CalendarRange size={16} aria-hidden="true" /><span><strong>Call requests</strong><small>{client.pendingCalls} request{client.pendingCalls === 1 ? "" : "s"} need attention</small></span></button>}
                        <div className="client-notification-drawer-actions"><button type="button" onClick={() => { setDismissedNotifications(previous => ({ ...previous, ...(client.pendingReviews ? { [`review:${client.id}`]: true } : {}), ...(client.pendingCalls ? { [`calls:${client.id}`]: true } : {}) })); setClients(previous => previous.map(item => item.id === client.id ? { ...item, pendingReviews: 0, pendingCalls: 0, notificationCount: 0 } : item)); closeNotifications(); }}>Clear notifications</button></div>
                      </div>}
                    </div> : <span className="client-no-notifications">Up to date</span>}
                  </td><td data-label="Client overview">
                    <button
                      type="button"
                      onClick={() => void selectClient(client.id)}
                    >
                      Client overview
                    </button>
                  </td><td data-label="Contact"><a className="client-contact-link" href={`mailto:${encodeURIComponent(client.email)}`}>Contact {client.firstName}</a>
                  </td><td data-label="Access"><button type="button" className={client.isActive ? "client-danger-button" : "client-access-button"} disabled={busy} onClick={() => { if (client.isActive) { setPendingDeactivation(client); deactivateDialog.current?.showModal(); } else { void changeAccess(client); } }}>{client.isActive ? "Deactivate access" : "Activate access"}</button></td></tr>
                ))}
              </tbody></table></div>
            )}
            </div>
            {inviteOpen && <div className="client-invite-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setInviteOpen(false); }}>
              <section className="client-invite-modal" role="dialog" aria-modal="true" aria-labelledby="client-invite-heading">
                <header className="client-invite-heading">
                  <div><span className="admin-eyebrow">CLIENT ONBOARDING</span><h2 id="client-invite-heading">Add a client</h2><p>Choose an existing enquiry or enter the client details manually.</p></div>
                  <button type="button" className="client-overview-close" aria-label="Close add client" onClick={() => setInviteOpen(false)}><X size={20} aria-hidden="true" /></button>
                </header>
                <form className="client-invite-form" onSubmit={event => void inviteClient(event)}>
                  <div className="client-invite-mode" role="group" aria-label="Invitation source">
                    <button type="button" className={inviteMode === "enquiry" ? "is-selected" : ""} onClick={() => setInviteMode("enquiry")}>Invite from enquiry</button>
                    <button type="button" className={inviteMode === "manual" ? "is-selected" : ""} onClick={() => setInviteMode("manual")}>Enter details</button>
                  </div>
                  {inviteMode === "enquiry" ? <label>Enquiry to invite<select name="enquiryId" required defaultValue="" disabled={enquiriesLoading || enquiries.length === 0}><option value="">{enquiriesLoading ? "Loading enquiries…" : enquiries.length ? "Choose an enquiry" : "No enquiries available"}</option>{enquiries.map(enquiry => <option key={enquiry.id} value={enquiry.id}>{enquiry.name} — {enquiry.email}</option>)}</select></label> : <div className="client-invite-fields"><label>First name<input name="firstName" maxLength={64} required /></label><label>Last name (optional)<input name="lastName" maxLength={64} /></label><label className="client-invite-email">Email<input name="email" type="email" maxLength={254} required /></label></div>}
                  <label className="check-label"><input name="manuallyApproved" type="checkbox" required /> I have personally approved this client for onboarding.</label>
                  <p className="client-invite-note">The invitation email contains a one-time link that expires after 48 hours.</p>
                  <div className="client-invite-actions"><button type="button" onClick={() => setInviteOpen(false)}>Cancel</button><button className="button book-button" disabled={busy || (inviteMode === "enquiry" && enquiries.length === 0)}>Create invitation</button></div>
                  {invitationDelivery && <div className={`invitation-result invitation-delivery-${invitationDelivery}`} role="status"><strong>{invitationDelivery === "sent" ? "Invitation email sent" : "Invitation email failed"}</strong>{invitationDeliveryError && <p>{invitationDeliveryError}</p>}{invitationDelivery === "failed" && <button type="button" onClick={() => void resendInvitation()} disabled={busy}>Retry email</button>}</div>}
                  {invitationLink && <div className="invitation-result"><label>Development invitation link<input value={invitationLink} readOnly onFocus={event => event.currentTarget.select()} /></label><p>This local development link is shown for testing only.</p><button type="button" onClick={() => setInvitationLink("")}>Hide link</button></div>}
                </form>
              </section>
            </div>}
            {detailLoading && <WellnessLoading label="client details" />}
            <p role="status">{feedback}</p>
            <dialog ref={deactivateDialog} className="client-confirm-dialog" aria-labelledby="deactivate-title">
              <h3 id="deactivate-title">Deactivate client access?</h3>
              <p>{pendingDeactivation?.firstName} will be signed out and unable to access the portal until reactivated.</p>
              <div className="client-actions"><button type="button" onClick={() => deactivateDialog.current?.close()}>Cancel</button><button type="button" className="client-danger-button" onClick={() => { deactivateDialog.current?.close(); if (pendingDeactivation) void changeAccess(pendingDeactivation); }}>Deactivate access</button></div>
            </dialog>
            {detail && (
              <div className="client-overview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) { setDetail(null); setActiveTile(null); } }}>
                <section className="client-overview-modal" role="dialog" aria-modal="true" aria-labelledby="client-overview-heading">
                  <header className="client-overview-header">
                    <div>
                      <span className="admin-eyebrow">CLIENT OVERVIEW</span>
                      <div className="client-overview-name"><h2 id="client-overview-heading">{detail.client.firstName} {detail.client.lastName}</h2>{detail.client.profileImageUrl && <img className="client-overview-avatar" src={detail.client.profileImageUrl} alt="" />}</div>
                    </div>
                    <button type="button" className="client-overview-close" aria-label="Close client overview" onClick={() => { setDetail(null); setActiveTile(null); }}><X size={20} aria-hidden="true" /></button>
                  </header>
                  <div className="client-overview-banner" aria-label="Client details">
                    <div><span>Name</span><strong>{detail.client.firstName} {detail.client.lastName || ""}</strong></div>
                    <div><span>Age</span><strong>{detail.client.age ?? "Not provided"}</strong></div>
                    <div><span>Location</span><strong>{detail.client.city || "Not provided"}</strong></div>
                    <div><span>Email</span><strong>{detail.client.email}</strong></div>
                    <div><span>Phone</span><strong>{detail.client.phoneNumber || "Not provided"}</strong></div>
                  </div>
                  <div className="client-overview-tiles">
                    {overviewTiles.filter(tile => tile.key !== "files" || process.env.REACT_APP_FILES_ENABLED === "true").map(tile => (
                      tile.key === "assessments" ? <div key={tile.key} className={`client-overview-tile client-overview-wellness-tile ${tile.className || ""}`}>
                        <div className="client-overview-tile-heading"><span className="client-overview-tile-icon" aria-hidden="true"><tile.icon size={22} strokeWidth={2} /></span><strong>{tile.label}</strong></div>
                        <ClientAssessments key={`${detail.client.id}-${assessmentVersion}-overview`} clientId={detail.client.id} compact />
                      </div> : <button type="button" key={tile.key} className={`client-overview-tile ${tile.className || ""}`} onClick={() => setActiveTile(tile.key)}>
                        <span className="client-overview-tile-icon" aria-hidden="true"><tile.icon size={22} strokeWidth={2} /></span>
                        <strong>{tile.label}</strong>
                        <span>{tileSummary(tile.key)}</span>
                      </button>
                    ))}
                  </div>
                  <p className="client-overview-account">Account access: {accountStateLabel(detail.client)}</p>
                </section>
                {activeTile && (
                  <section className="client-tile-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setActiveTile(null); }}>
                    <div className="client-tile-modal" role="dialog" aria-modal="true" aria-labelledby="client-tile-heading">
                      <header className="client-tile-modal-heading"><div><span className="admin-eyebrow">CLIENT DETAILS</span><h3 id="client-tile-heading">{overviewTiles.find(tile => tile.key === activeTile)?.label}</h3></div><button type="button" className="client-overview-close" aria-label="Close tile" onClick={() => setActiveTile(null)}><X size={20} aria-hidden="true" /></button></header>
                      <div className="client-tile-modal-body">
                        {activeTile === "reviews" && <WeeklyReviews key={detail.client.id} clientId={detail.client.id} onCompleted={() => { setAssessmentVersion(value => value + 1); setClients(previous => previous.map(client => client.id === detail.client.id ? { ...client, pendingReviews: 0, notificationCount: Math.max(0, (client.notificationCount || 0) - 1) } : client)); }} />}
                        {activeTile === "assessments" && <ClientAssessments key={`${detail.client.id}-${assessmentVersion}`} clientId={detail.client.id} />}
                        {activeTile === "files" && <AdminFiles key={`files-${detail.client.id}`} clientId={detail.client.id} />}
                        {activeTile === "calendar" && <CalendarBooking key={`calendar-${detail.client.id}`} clientId={detail.client.id} tasks={detail.tasks} onPendingCallsChange={count => setClients(previous => previous.map(client => client.id === detail.client.id ? { ...client, pendingCalls: count } : client))} />}
                        {activeTile === "private-notes" && <NoteEditor notes={detail.privateNotes} description="Only administrators can see these notes." kind="private-notes" busy={busy} onSubmit={submit} />}
                        {activeTile === "shared-notes" && <NoteEditor notes={detail.sharedNotes} description="Sharing makes the note visible to this client." kind="shared-notes" busy={busy} onSubmit={submit} />}
                        {activeTile === "tasks" && <>
                          <div className="client-task-list">{detail.tasks.map(task => <div className="client-note-card" key={task.id}><strong>{task.title}{task.hasAttachedFile && <span className="task-file-indicator" title="Attached file"> [file]<span className="sr-only">Attached file</span></span>}</strong><p>{task.pillar} - {task.completedAt ? "Completed" : "Assigned"}{task.dueAt ? ` - Due ${new Date(task.dueAt).toLocaleDateString("en-GB", { timeZone: "UTC" })}` : ""}</p><p className="enquiry-message">{task.description}</p></div>)}</div>
                          <form className="enquiry-form" onSubmit={event => void submit(event, "tasks")}>
                            <h4>Assign task and attach file</h4>
                            <label>Title <input name="title" maxLength={160} required /></label>
                            <label>Description <textarea name="description" rows={3} maxLength={4000} /></label>
                            <label>Pillar <select name="pillar">{pillars.map(pillar => <option key={pillar}>{pillar}</option>)}</select></label>
                            <label>Due date (optional) <input name="dueAt" type="date" /></label>
                            {process.env.REACT_APP_FILES_ENABLED === "true" && <>
                              <label>Attach an existing shared file (optional) <select name="fileId" defaultValue=""><option value="">No file attached</option>{availableFiles.filter(file => file.status === 1).map(file => <option key={file.id} value={file.id}>{file.displayName}</option>)}</select></label>
                              <label>Or upload and attach a new file <input name="taskFile" type="file" /></label>
                              {taskUploadProgress && <TransferProgressBar label="Uploading task file" progress={taskUploadProgress} />}
                            </>}
                            <button className="button book-button" disabled={busy}>Assign task</button>
                          </form>
                        </>}
                      </div>
                    </div>
                  </section>
                )}
              </div>
            )}           </>
        )}
      </div>
    </section>
  );
}
