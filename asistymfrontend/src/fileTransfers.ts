import { csrfToken } from "./api";

export type TransferProgress = {
  loaded: number;
  total: number | null;
};

export async function uploadFile(file: File, displayName: string, onProgress: (progress: TransferProgress) => void): Promise<void> {
  const token = await csrfToken();
  const form = new FormData();
  form.append("file", file);
  form.append("displayName", displayName);

  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/admin/files/");
    request.withCredentials = true;
    request.setRequestHeader("X-CSRF-TOKEN", token);
    request.upload.onprogress = event => onProgress({
      loaded: event.loaded,
      total: event.lengthComputable ? event.total : null,
    });
    request.onerror = () => reject(new Error("Upload failed."));
    request.onabort = () => reject(new Error("Upload cancelled."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error(request.status === 409 ? "The file storage limit has been reached." : "Upload failed."));
    };
    request.send(form);
  });
}

export async function downloadFile(fileId: number, fileName: string, onProgress: (progress: TransferProgress) => void): Promise<void> {
  const response = await fetch(`/api/client/files/${fileId}/download`, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok || !response.body) throw new Error("Download failed.");

  const length = Number(response.headers.get("content-length"));
  const total = Number.isSafeInteger(length) && length > 0 ? length : null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress({ loaded, total });
  }

  const url = URL.createObjectURL(new Blob(chunks, { type: "application/octet-stream" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
