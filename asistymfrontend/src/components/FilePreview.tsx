import { useEffect, useState } from "react";
import { X } from "lucide-react";
import WellnessLoading from "./WellnessLoading";

type Props = {
  fileId: number;
  name: string;
  onClose?: () => void;
};

export default function FilePreview({ fileId, name, onClose }: Props) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setPreviewUrl(null);
    setPreviewType("");
    setError(false);

    async function loadPreview() {
      try {
        const response = await fetch(`/api/client/files/${fileId}/preview`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) throw new Error("Preview unavailable");

        const blob = await response.blob();
        if (controller.signal.aborted) return;

        objectUrl = URL.createObjectURL(blob);
        setPreviewType(blob.type || response.headers.get("content-type") || "");
        setPreviewUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }

    void loadPreview();

    return () => {
      controller.abort();
      if (objectUrl && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(objectUrl);
    };
  }, [fileId]);

  const content = error
      ? <p role="alert">Unable to load this preview.</p>
      : !previewUrl
      ? <WellnessLoading label="document preview" />
      : previewType.startsWith("image/")
      ? <img src={previewUrl} alt={`Preview of ${name}`} className="file-preview-image" />
      : <iframe title={`Preview of ${name}`} src={previewUrl} sandbox={previewType === "text/html" ? "" : undefined} className="file-preview" />;

  if (!onClose) return content;

  return <div className="file-preview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="file-preview-modal" role="dialog" aria-modal="true" aria-labelledby="file-preview-heading">
      <header className="file-preview-heading">
        <div><span className="client-portal-eyebrow">Document preview</span><h2 id="file-preview-heading">{name}</h2></div>
        <button type="button" className="client-modal-close" onClick={onClose} aria-label="Close document preview"><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="file-preview-stage">{content}</div>
    </section>
  </div>;
}
