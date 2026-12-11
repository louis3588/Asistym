const { createProxyMiddleware } = require("http-proxy-middleware");

module.exports = function setupProxy(app) {
  app.use("/api", createProxyMiddleware({
    target: process.env.ASISTYM_FRONTEND_API_TARGET || "https://localhost:7216",
    changeOrigin: true,
    secure: false,
  }));
};
