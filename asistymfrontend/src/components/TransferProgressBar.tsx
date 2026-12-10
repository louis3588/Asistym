import { TransferProgress } from "../fileTransfers";

type Props = {
  label: string;
  progress: TransferProgress;
};

export default function TransferProgressBar({ label, progress }: Props) {
  const percentage = progress.total && progress.total > 0
    ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
    : null;

  return (
    <div className="transfer-progress" role="status">
      <span>{label}{percentage === null ? "…" : `: ${percentage}%`}</span>
      <progress aria-label={label} max={100} {...(percentage === null ? {} : { value: percentage })} />
    </div>
  );
}
