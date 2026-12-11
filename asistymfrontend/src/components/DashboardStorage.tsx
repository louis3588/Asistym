import { useCallback, useEffect, useState } from "react";
import { csrfToken } from "../api";
import StorageOverview, { StorageFile } from "./StorageOverview";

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

  return <div className="admin-summary-card admin-metrics-card">
    <span>App metrics</span>
    <strong>File storage</strong>
    {!enabled ? <small>File storage is not enabled yet.</small> : loading ? <small>Loading storage usage…</small> :
      error && files.length === 0 ? null : <StorageOverview files={files} busy={busy} scheduleEnabled={scheduleEnabled} onMarkForDeletion={id => void markForDeletion(id)} />}
    {error && <p role="alert">{error}</p>}
  </div>;
}
