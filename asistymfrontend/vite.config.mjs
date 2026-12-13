import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react()],
    define: {
      // Preserve the existing REACT_APP_* names while the application is
      // migrated incrementally from Create React App.
      "process.env.REACT_APP_FILES_ENABLED": JSON.stringify(environment.REACT_APP_FILES_ENABLED || ""),
      "process.env.REACT_APP_CLOUDINARY_CLOUD_NAME": JSON.stringify(environment.REACT_APP_CLOUDINARY_CLOUD_NAME || environment.CLOUDINARY_CLOUDNAME || ""),
      "process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET": JSON.stringify(environment.REACT_APP_CLOUDINARY_UPLOAD_PRESET || environment.CLOUDINARY_UPLOADPRESET || ""),
      "process.env.PUBLIC_URL": JSON.stringify(""),
    },
    server: {
      host: "127.0.0.1",
      port: 3000,
      proxy: {
        "/api": {
          target: environment.ASISTYM_FRONTEND_API_TARGET || "https://localhost:7216",
          changeOrigin: true,
          secure: false,
        },
      },
    },
    build: {
      outDir: "build",
      sourcemap: environment.GENERATE_SOURCEMAP === "true",
    },
  };
});
