# Asistym frontend

The frontend is a React and TypeScript single-page application built with Vite.

## Available scripts

```text
npm start                 Start Vite on http://localhost:3000
npm run build             Build the deployable site into build/
npm run typecheck         Run the TypeScript compiler without emitting files
npm test                  Run the frontend unit tests
npm run test:integration  Start the test backend and frontend, then run integration tests
```

The Vite development server proxies `/api` to `ASISTYM_FRONTEND_API_TARGET`,
defaulting to `https://localhost:7216`. Production builds continue to emit to
`build/` so the existing Cloudflare Pages configuration remains unchanged.
