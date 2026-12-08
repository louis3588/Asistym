import { FormEvent, useCallback, useEffect, useState } from "react";
import { csrfToken, sendRequest } from "../api";
import { TransferProgress, uploadFile } from "../fileTransfers";
import TransferProgressBar from "./TransferProgressBar";
import StorageOverview from "./StorageOverview";

type FileEntry = { id: number; displayName: string; sizeBytes: number; status: number; access: { clientId: number; canDownload: boolean }[] };

export default function AdminFiles({ clientId }: { clientId: number }) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [recoveryScheduled, setRecoveryScheduled] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/files/", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load files.");
    setFiles(await response.json());
  }, []);

  useEffect(() => { void load().catch(() => setFeedback("Unable to load files.")); }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/files/recovery-schedule", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(settings => { if (!controller.signal.aborted) setRecoveryScheduled(settings?.enabled === true); })
      .catch(() => { if (!controller.signal.aborted) setRecoveryScheduled(false); });
    return () => controller.abort();
  }, []);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("file");
    if (!(file instanceof File) || !file.size) return;
    setBusy(true);
    setFeedback("");
    setProgress({ loaded: 0, total: null });
    try {
      await uploadFile(file, String(values.get("displayName") || file.name), setProgress);
      form.reset();
      await load();
      setFeedback("File uploaded. Choose whether to share it with this client.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function changeAccess(fileId: number, action: "view" | "download" | "remove") {
    setBusy(true);
    setFeedback("");
    try {
      const response = action === "remove"
        ? await fetch(`/api/admin/files/${fileId}/clients/${clientId}`, { method: "DELETE", credentials: "same-origin", headers: { "X-CSRF-TOKEN": await csrfToken() } })
        : await sendRequest(`/api/admin/files/${fileId}/clients/${clientId}`, "PUT", { canDownload: action === "download" });
      if (!response.ok) throw new Error();
      await load();
      setFeedback("File access updated.");
    } catch {
      setFeedback("Unable to update file access.");
    } finally {
      setBusy(false);
    }
  }

  async function markForDeletion(fileId: number) {
    setBusy(true);
    setFeedback("");
    try {
      const response = await fetch(`/api/admin/files/${fileId}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "X-CSRF-TOKEN": await csrfToken() },
      });
      if (!response.ok) throw new Error();
      await load();
      setFeedback("File marked for deletion.");
    } catch {
      setFeedback("Unable to mark the file for deletion.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Client files">
    <StorageOverview files={files} busy={busy} scheduleEnabled={recoveryScheduled} onMarkForDeletion={fileId => void markForDeletion(fileId)} />
    <form onSubmit={event => void upload(event)}>
      <label>File <input name="file" type="file" required /></label>
      <label>Display name <input name="displayName" maxLength={255} required /></label>
      <button type="submit" disabled={busy}>Upload file</button>
    </form>
    {progress && <TransferProgressBar label="Uploading" progress={progress} />}
    {feedback && <p role="status">{feedback}</p>}
    <ul>{files.filter(file => file.status === 1).map(file => {
      const access = file.access.find(entry => entry.clientId === clientId);
      return <li key={file.id}>
        <strong>{file.displayName}</strong>{" "}
        <span>{access ? (access.canDownload ? "View and download" : "View only") : "Not shared"}</span>{" "}
        <button type="button" disabled={busy} onClick={() => void changeAccess(file.id, "view")}>Share for viewing</button>{" "}
        <button type="button" disabled={busy} onClick={() => void changeAccess(file.id, "download")}>Allow download</button>{" "}
        {access && <button type="button" disabled={busy} onClick={() => void changeAccess(file.id, "remove")}>Remove access</button>}
      </li>;
    })}</ul>
  </section>;
}
