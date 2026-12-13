import { useState } from "react";
import { X } from "lucide-react";
import { nextFileRecovery } from "../storageSchedule";

export type StorageAccess = {
  clientId: number;
  clientName?: string;
  canDownload: boolean;
};

export type StorageFile = {
  id: number;
  displayName: string;
  sizeBytes: number;
  status: number;
  access?: StorageAccess[];
};

type Props = {
  files: StorageFile[];
  onMarkForDeletion: (fileId: number) => void;
  onRename?: (fileId: number, displayName: string) => void;
  onSetAccess?: (fileId: number, clientId: number, canDownload: boolean) => void;
  onRevokeAccess?: (fileId: number, clientId: number) => void;
  busy: boolean;
  scheduleEnabled?: boolean;
};

const limitBytes = 9_500_000_000;
const colours = ["#34774b", "#79aa72", "#b6ce85", "#6b9992", "#b08c67"];

function formatSize(bytes: number) {
  return bytes >= 1_000_000_000
    ? `${(bytes / 1_000_000_000).toFixed(2)} GB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function statusLabel(status: number) {
  if (status === 2) return "Pending deletion";
  if (status === 0) return "Uploading";
  if (status === 3) return "Needs recovery";
  return "Active";
}

export default function StorageOverview({
  files,
  onMarkForDeletion,
  onRename,
  onSetAccess,
  onRevokeAccess,
  busy,
  scheduleEnabled = false,
}: Props) {
  const [managementOpen, setManagementOpen] = useState(false);
  const [expandedFile, setExpandedFile] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const total = files.reduce((sum, file) => sum + file.sizeBytes, 0);
  const sorted = [...files].sort((first, second) => second.sizeBytes - first.sizeBytes);
  const next = nextFileRecovery(new Date()).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    dateStyle: "full",
    timeStyle: "short",
  });

  function editFile(file: StorageFile) {
    setExpandedFile(expandedFile === file.id ? null : file.id);
    setRenameValue(file.displayName);
  }

  return <div className="storage-overview">
    <button type="button" className="storage-overview-trigger" onClick={() => setManagementOpen(true)} aria-haspopup="dialog" aria-label="Open file management">
      <span className="storage-overview-heading"><strong>Manage your files</strong><span>{formatSize(total)} of 9.5 GB used</span></span>
      <span className="storage-bar" aria-hidden="true">
        {sorted.slice(0, 5).map((file, index) => <span key={file.id} style={{ width: `${Math.min(100, file.sizeBytes / limitBytes * 100)}%`, background: colours[index] }} />)}
        {sorted.length > 5 && <span style={{ width: `${Math.min(100, sorted.slice(5).reduce((sum, file) => sum + file.sizeBytes, 0) / limitBytes * 100)}%`, background: "#a4b4a1" }} />}
      </span>
      <span className="storage-overview-hint">Open the file overview to manage access, names and deletion</span>
    </button>
    {managementOpen && <div className="storage-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setManagementOpen(false); }}>
      <section className="storage-management-modal" role="dialog" aria-modal="true" aria-labelledby="storage-management-heading">
        <header className="storage-modal-heading">
          <div><span className="admin-eyebrow">APP METRICS</span><h3 id="storage-management-heading">Manage your files</h3></div>
          <button type="button" className="storage-modal-close" onClick={() => setManagementOpen(false)} aria-label="Close file management"><X size={20} aria-hidden="true" /></button>
        </header>
        <p className="storage-schedule">{scheduleEnabled ? `Files marked for deletion are scheduled for removal on ${next} (UK time).` : "Automatic deletion is not configured yet."}</p>
        <div className="storage-table-scroll"><table className="storage-management-table">
          <caption>Files, access and storage usage</caption>
          <thead><tr><th scope="col">File</th><th scope="col">Size</th><th scope="col">Status</th><th scope="col">View access</th><th scope="col">Download access</th><th scope="col">Manage file</th></tr></thead>
          <tbody>{sorted.map(file => {
            const access = file.access ?? [];
            const viewers = access.map(entry => entry.clientName || `Client ${entry.clientId}`);
            const downloaders = access.filter(entry => entry.canDownload).map(entry => entry.clientName || `Client ${entry.clientId}`);
            return <tr key={file.id}>
              <th scope="row"><strong>{file.displayName}</strong>{expandedFile === file.id && onRename && <form className="storage-rename-form" onSubmit={event => { event.preventDefault(); if (renameValue.trim()) onRename(file.id, renameValue.trim()); }}><label className="sr-only" htmlFor={`rename-${file.id}`}>New file name</label><input id={`rename-${file.id}`} value={renameValue} onChange={event => setRenameValue(event.target.value)} maxLength={255} /><button type="submit" disabled={busy || !renameValue.trim()}>Save name</button></form>}</th>
              <td className="client-table-date">{formatSize(file.sizeBytes)}</td>
              <td><span className={`storage-status storage-status-${file.status}`}>{statusLabel(file.status)}</span></td>
              <td><span className="storage-access-icon" title={viewers.length ? viewers.join(", ") : "No clients can view this file"}>◉<span className="sr-only">{viewers.length ? viewers.join(", ") : "No clients can view this file"}</span></span></td>
              <td><span className="storage-access-icon" title={downloaders.length ? downloaders.join(", ") : "No clients can download this file"}>⇩<span className="sr-only">{downloaders.length ? downloaders.join(", ") : "No clients can download this file"}</span></span></td>
              <td className="storage-management-actions">{file.status === 1 && <button type="button" disabled={busy} onClick={() => onMarkForDeletion(file.id)}>Mark for deletion</button>} <button type="button" disabled={busy} onClick={() => editFile(file)}>Manage file</button>{expandedFile === file.id && <div className="storage-file-actions"><div className="storage-client-access-list">{access.length ? access.map(entry => <div key={entry.clientId}><span>{entry.clientName || `Client ${entry.clientId}`}</span><button type="button" disabled={busy || !onSetAccess} onClick={() => onSetAccess?.(file.id, entry.clientId, !entry.canDownload)}>{entry.canDownload ? "View only" : "Allow download"}</button><button type="button" disabled={busy || !onRevokeAccess} onClick={() => onRevokeAccess?.(file.id, entry.clientId)}>Revoke</button></div>) : <span>No client access configured.</span>}</div></div>}</td>
            </tr>;
          })}</tbody>
        </table></div>
        {files.length === 0 && <p>No files have been uploaded.</p>}
      </section>
    </div>}
  </div>;
}
