import { useCallback, useEffect, useState } from "react";
import { csrfToken, sendRequest } from "../api";
import StorageOverview, { StorageFile } from "./StorageOverview";
import WellnessLoading from "./WellnessLoading";

export default function DashboardStorage() {
  const enabled = process.env.REACT_APP_FILES_ENABLED === "true";
  const [files, setFiles] = useState<StorageFile[]>([]);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/files/", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error();
    setFiles(await response.json());
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load().catch(() => setError("Unable to load storage usage.")).finally(() => setLoading(false));
    void fetch("/api/admin/files/recovery-schedule", { credentials: "same-origin", cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(settings => setScheduleEnabled(settings?.enabled === true))
      .catch(() => setScheduleEnabled(false));
  }, [enabled, load]);

  async function markForDeletion(fileId: number) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/files/${fileId}`, {
        method: "DELETE", credentials: "same-origin", headers: { "X-CSRF-TOKEN": await csrfToken() },
      });
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError("Unable to mark the file for deletion.");
    } finally {
      setBusy(false);
    }
  }

  async function renameFile(fileId: number, displayName: string) {
    setBusy(true);
    setError("");
    try {
      const response = await sendRequest(`/api/admin/files/${fileId}`, "PATCH", { displayName });
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError("Unable to rename the file.");
    } finally {
      setBusy(false);
    }
  }

  async function updateAccess(fileId: number, clientId: number, canDownload: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await sendRequest(`/api/admin/files/${fileId}/clients/${clientId}`, "PUT", { canDownload });
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError("Unable to update file access.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeAccess(fileId: number, clientId: number) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/files/${fileId}/clients/${clientId}`, { method: "DELETE", credentials: "same-origin", headers: { "X-CSRF-TOKEN": await csrfToken() } });
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError("Unable to revoke file access.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="admin-summary-card admin-metrics-card">
    <span>App metrics</span>
    {!enabled ? <><strong>Manage your files</strong><small>File storage is not enabled yet.</small></> : loading ? <><strong>Manage your files</strong><WellnessLoading label="storage usage" /></> :
      error && files.length === 0 ? null : <StorageOverview files={files} busy={busy} scheduleEnabled={scheduleEnabled} onMarkForDeletion={id => void markForDeletion(id)} onRename={(id, name) => void renameFile(id, name)} onSetAccess={(id, clientId, canDownload) => void updateAccess(id, clientId, canDownload)} onRevokeAccess={(id, clientId) => void revokeAccess(id, clientId)} />}
    {error && <p role="alert">{error}</p>}
  </div>;
}
