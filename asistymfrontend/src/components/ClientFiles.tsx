import { useCallback, useEffect, useState } from "react";
import { downloadFile, TransferProgress } from "../fileTransfers";
import FilePreview from "./FilePreview";
import TransferProgressBar from "./TransferProgressBar";

type ClientFile = { id: number; displayName: string; originalFileName: string | null; sizeBytes: number; canDownload: boolean };

export default function ClientFiles() {
  const [files, setFiles] = useState<ClientFile[]>([]);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<number | null>(null);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const response = await fetch("/api/client/files/", { credentials: "same-origin", cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const result: ClientFile[] = await response.json();
      if (!signal.aborted) setFiles(result);
    } catch {
      if (!signal.aborted) setError("Unable to load files.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function download(file: ClientFile) {
    setError("");
    setBusy(true);
    setProgress({ loaded: 0, total: null });
    try {
      await downloadFile(file.id, file.originalFileName || file.displayName, setProgress);
    } catch {
      setError("Unable to download this file.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <section aria-labelledby="client-files-heading">
      <h2 id="client-files-heading">Your files</h2>
      {error && <p role="alert">{error}</p>}
      {progress && <TransferProgressBar label="Downloading" progress={progress} />}
      {!error && files.length === 0 && <p>No files have been shared with you yet.</p>}
      <ul className="client-portal-list">
        {files.map(file => (
          <li className="client-portal-card" key={file.id}>
            <strong>{file.displayName}</strong>
            <div className="client-actions">
              <button type="button" onClick={() => setPreview(preview === file.id ? null : file.id)}>
                {preview === file.id ? "Close preview" : "Preview"}
              </button>
              {file.canDownload && <button type="button" disabled={busy} onClick={() => void download(file)}>Download</button>}
            </div>
            {preview === file.id && <FilePreview fileId={file.id} name={file.displayName} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
