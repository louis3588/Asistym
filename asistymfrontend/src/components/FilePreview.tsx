import { useEffect, useState } from "react";

type Props = {
  fileId: number;
  name: string;
};

export default function FilePreview({ fileId, name }: Props) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setPreviewUrl(null);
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
        setPreviewUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }

    void loadPreview();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId]);

  if (error) return <p role="alert">Unable to load this preview.</p>;
  if (!previewUrl) return <p role="status">Loading preview…</p>;

  return <iframe title={`Preview of ${name}`} src={previewUrl} sandbox="" className="file-preview" />;
}
