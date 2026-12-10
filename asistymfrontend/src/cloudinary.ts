export type CloudinaryConfig = {
  cloudName: string;
  uploadPreset: string;
};

export function getBuildCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.REACT_APP_CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUDNAME;
  const uploadPreset = process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET || process.env.CLOUDINARY_UPLOADPRESET;
  return cloudName && uploadPreset ? { cloudName, uploadPreset } : null;
}

export function uploadCloudinaryImage(
  file: File,
  config: CloudinaryConfig,
  onProgress?: (progress: number) => void,
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    return Promise.reject(new Error("Choose an image file."));
  }

  if (file.size > 10 * 1024 * 1024) {
    return Promise.reject(new Error("Choose an image smaller than 10 MB."));
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", config.uploadPreset);

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`);
    request.responseType = "json";
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300 && request.response?.secure_url) {
        resolve(String(request.response.secure_url));
      } else {
        reject(new Error("Cloudinary could not upload this image."));
      }
    };
    request.onerror = () => reject(new Error("Cloudinary could not upload this image."));
    request.send(formData);
  });
}
