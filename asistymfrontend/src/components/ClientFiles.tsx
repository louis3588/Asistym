import { useCallback, useEffect, useState } from "react";
import { downloadFile, TransferProgress } from "../fileTransfers";
import FilePreview from "./FilePreview";
import TransferProgressBar from "./TransferProgressBar";

type ClientFile = {
  id: number;
  displayName: string;
  originalFileName: string | null;
  sizeBytes: number;
  canDownload: boolean;
  taskTitles?: string[];
};

type Props = { isOpen?: boolean; onClose?: () => void };

function formatSize(bytes: number) {
  return bytes >= 1_000_000_000 ? `${(bytes / 1_000_000_000).toFixed(2)} GB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export default function ClientFiles({ isOpen = true, onClose }: Props) {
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
    if (!isOpen) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [isOpen, load]);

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

  if (!isOpen) return null;

  return (
    <div className="client-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose?.(); }}>
      <section className="client-files-modal" role="dialog" aria-modal="true" aria-labelledby="client-files-heading">
        <header className="client-modal-heading">
          <div><span className="client-portal-eyebrow">Shared with you</span><h2 id="client-files-heading">Files from your practitioner</h2></div>
          {onClose && <button type="button" className="client-modal-close" onClick={onClose} aria-label="Close shared files">×</button>}
        </header>
      {error && <p role="alert">{error}</p>}
      {progress && <TransferProgressBar label="Downloading" progress={progress} />}
      {!error && files.length === 0 && <p>No files have been shared with you yet.</p>}
      {files.length > 0 && <div className="client-table-scroll"><table className="client-data-table client-files-table"><caption className="sr-only">Files shared with you</caption><thead><tr><th scope="col">File</th><th scope="col">Task</th><th scope="col">Size</th><th scope="col">Actions</th></tr></thead><tbody>
        {files.map(file => <tr key={file.id}>
          <th scope="row"><strong>{file.displayName}</strong><span>{file.originalFileName || "Shared document"}</span></th>
          <td>{file.taskTitles?.length ? file.taskTitles.join(", ") : "General"}</td>
          <td className="client-table-date">{formatSize(file.sizeBytes)}</td>
          <td><div className="client-actions"><button type="button" onClick={() => setPreview(preview === file.id ? null : file.id)}>{preview === file.id ? "Close preview" : "View"}</button>{file.canDownload && <button type="button" disabled={busy} onClick={() => void download(file)}>Download</button>}</div>{preview === file.id && <FilePreview fileId={file.id} name={file.displayName} />}</td>
        </tr>)}
      </tbody></table></div>}
      </section>
    </div>
  );
}
