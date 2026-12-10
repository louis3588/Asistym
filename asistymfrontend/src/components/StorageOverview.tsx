import { nextFileRecovery } from "../storageSchedule";

export type StorageFile = {
  id: number;
  displayName: string;
  sizeBytes: number;
  status: number;
};

type Props = {
  files: StorageFile[];
  onMarkForDeletion: (fileId: number) => void;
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

export default function StorageOverview({ files, onMarkForDeletion, busy, scheduleEnabled = false }: Props) {
  const total = files.reduce((sum, file) => sum + file.sizeBytes, 0);
  const sorted = [...files].sort((first, second) => second.sizeBytes - first.sizeBytes);
  const next = nextFileRecovery(new Date()).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "full", timeStyle: "short" });

  return <details className="storage-overview">
    <summary><strong>File storage</strong><span>{formatSize(total)} of 9.5 GB used</span>
      <span className="storage-bar" aria-hidden="true">{sorted.slice(0, 5).map((file, index) =>
        <span key={file.id} style={{ width: `${Math.min(100, file.sizeBytes / limitBytes * 100)}%`, background: colours[index] }} />)}
        {sorted.length > 5 && <span style={{ width: `${Math.min(100, sorted.slice(5).reduce((sum, file) => sum + file.sizeBytes, 0) / limitBytes * 100)}%`, background: "#a4b4a1" }} />}
      </span>
    </summary>
    <p className="storage-schedule">{scheduleEnabled ? `Files marked for deletion are scheduled for removal on ${next} (UK time).` : "Automatic deletion is not configured yet."}</p>
    <div className="storage-table-scroll"><table>
      <caption>Files and storage usage</caption>
      <thead><tr><th scope="col">File</th><th scope="col">Size</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
      <tbody>{sorted.map(file => <tr key={file.id}>
        <td>{file.displayName}</td><td>{formatSize(file.sizeBytes)}</td>
        <td>{file.status === 2 ? "Pending deletion" : file.status === 0 ? "Uploading" : file.status === 3 ? "Needs recovery" : "Active"}</td>
        <td>{file.status === 1 && <button type="button" disabled={busy} onClick={() => onMarkForDeletion(file.id)}>Mark for deletion</button>}</td>
      </tr>)}</tbody>
    </table></div>
    {files.length === 0 && <p>No files have been uploaded.</p>}
  </details>;
}
