import { useCallback, useEffect, useState } from "react";
import { Download, Eye, X } from "lucide-react";
import { downloadFile, TransferProgress } from "../fileTransfers";
import FilePreview from "./FilePreview";
import TransferProgressBar from "./TransferProgressBar";

export type ClientFile = {
  id: number;
  displayName: string;
  originalFileName: string | null;
  sizeBytes: number;
  canDownload: boolean;
  taskTitles?: string[];
};

type Props = { isOpen?: boolean; onClose?: () => void };

function formatSize(bytes: number) {
  if (bytes < 1_000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1_000)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

export default function ClientFiles({ isOpen = true, onClose }: Props) {
  const [files, setFiles] = useState<ClientFile[]>([]);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ClientFile | null>(null);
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
          {onClose && <button type="button" className="client-modal-close" onClick={onClose} aria-label="Close shared files"><X size={20} aria-hidden="true" /></button>}
        </header>
      {error && <p role="alert">{error}</p>}
      {progress && <TransferProgressBar label="Downloading" progress={progress} />}
      {!error && files.length === 0 && <p>No files have been shared with you yet.</p>}
      {files.length > 0 && <div className="client-table-scroll"><table className="client-data-table client-files-table"><caption className="sr-only">Files shared with you</caption><thead><tr><th scope="col">File</th><th scope="col">Task</th><th scope="col">Size</th><th scope="col">Actions</th></tr></thead><tbody>
        {files.map(file => <tr key={file.id}>
          <th scope="row"><strong>{file.displayName}</strong><span>{file.originalFileName || "Shared document"}</span></th>
          <td>{file.taskTitles?.length ? file.taskTitles.join(", ") : "General"}</td>
          <td className="client-table-date">{formatSize(file.sizeBytes)}</td>
          <td><div className="client-actions"><button type="button" className="client-icon-action" onClick={() => setPreview(file)}><Eye size={17} aria-hidden="true" /><span>View</span></button>{file.canDownload && <button type="button" className="client-icon-action" disabled={busy} onClick={() => void download(file)}><Download size={17} aria-hidden="true" /><span>Download</span></button>}</div></td>
        </tr>)}
      </tbody></table></div>}
      </section>
      {preview && <FilePreview fileId={preview.id} name={preview.displayName} onClose={() => setPreview(null)} />}
    </div>
  );
}
