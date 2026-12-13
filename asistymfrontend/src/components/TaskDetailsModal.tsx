import { Download, FileText, X } from "lucide-react";
import { useState } from "react";
import { downloadFile, TransferProgress } from "../fileTransfers";
import { ClientFile } from "./ClientFiles";
import FilePreview from "./FilePreview";
import TransferProgressBar from "./TransferProgressBar";
import WellnessLoading from "./WellnessLoading";

export type TaskDetails = {
  id: number;
  title: string;
  description: string;
  pillar: string;
  dueAt: string | null;
  completedAt: string | null;
  hasAttachedFile?: boolean;
};

type Props = {
  task: TaskDetails;
  files: ClientFile[];
  filesLoading: boolean;
  onClose: () => void;
};

function formatDate(value: string | null) {
  if (!value) return "No date set";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}

export default function TaskDetailsModal({ task, files, filesLoading, onClose }: Props) {
  const [preview, setPreview] = useState<ClientFile | null>(null);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const linkedFiles = files.filter(file => file.taskTitles?.includes(task.title));

  async function download(file: ClientFile) {
    setBusy(true);
    setProgress({ loaded: 0, total: null });
    try {
      await downloadFile(file.id, file.originalFileName || file.displayName, setProgress);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return <div className="client-modal-backdrop task-details-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="task-details-modal" role="dialog" aria-modal="true" aria-labelledby="task-details-heading">
      <header className="client-modal-heading">
        <div><span className="client-portal-eyebrow">Task details</span><h2 id="task-details-heading">{task.title}</h2></div>
        <button type="button" className="client-modal-close" onClick={onClose} aria-label="Close task details"><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="task-detail-summary">
        <div><span>Pillar</span><strong>{task.pillar}</strong></div>
        <div><span>Due</span><strong>{formatDate(task.dueAt)}</strong></div>
        <div><span>Status</span><strong>{task.completedAt ? "Completed" : "Active"}</strong></div>
      </div>
      <div className="task-detail-copy"><h3>What to work on</h3><p>{task.description || "Your practitioner has not added further instructions."}</p></div>
      <section className="task-detail-files" aria-labelledby="task-files-heading">
        <div className="task-detail-section-heading"><div><span className="client-portal-eyebrow">Resources</span><h3 id="task-files-heading">Linked files</h3></div></div>
        {filesLoading && <WellnessLoading label="linked files" />}
        {!filesLoading && !linkedFiles.length && <p className="task-detail-empty">{task.hasAttachedFile ? "The linked file is not available right now." : "No files are linked to this task."}</p>}
        {!filesLoading && linkedFiles.length > 0 && <ul className="task-detail-file-list">{linkedFiles.map(file => <li key={file.id}>
          <div><FileText size={19} aria-hidden="true" /><span><strong>{file.displayName}</strong><small>{file.originalFileName || "Shared document"}</small></span></div>
          <div className="client-actions"><button type="button" className="client-icon-action" onClick={() => setPreview(file)}><FileText size={16} aria-hidden="true" /><span>View</span></button>{file.canDownload && <button type="button" className="client-icon-action" disabled={busy} onClick={() => void download(file)}><Download size={16} aria-hidden="true" /><span>Download</span></button>}</div>
        </li>)}</ul>}
        {progress && <TransferProgressBar label="Downloading" progress={progress} />}
      </section>
    </section>
    {preview && <FilePreview fileId={preview.id} name={preview.displayName} onClose={() => setPreview(null)} />}
  </div>;
}
