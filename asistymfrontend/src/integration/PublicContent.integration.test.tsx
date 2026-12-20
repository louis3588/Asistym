import { request as httpRequest } from "node:http";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import About from "../pages/static/About";
import Blog from "../pages/static/Blog";

jest.setTimeout(60000);

type BlogPost = { id: number; title: string; content: string; releaseTime: string; labels: unknown[] };
type AboutRecord = { id: number; subheader: string; description?: string | null; position: number; isPublic: boolean };

const frontendOrigin = process.env.INTEGRATION_FRONTEND_URL || "http://127.0.0.1:3000";
function resolveRequest(input: RequestInfo | URL) {
  if (typeof input === "string" && input.startsWith("/")) return new URL(input, frontendOrigin).toString();
  if (input instanceof URL && input.pathname.startsWith("/")) return new URL(input.pathname + input.search, frontendOrigin).toString();
  return String(input);
}

function request(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(resolveRequest(input));
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      hostname: url.hostname,
      port: url.port,
      path: `${url.pathname}${url.search}`,
      method: init?.method || "GET",
    }, response => {
      const chunks: Buffer[] = [];
      response.on("data", chunk => chunks.push(Buffer.from(chunk)));
      response.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        resolve({
          ok: (response.statusCode || 500) >= 200 && (response.statusCode || 500) < 300,
          status: response.statusCode || 500,
          json: async () => JSON.parse(body),
          text: async () => body,
        } as Response);
      });
    });
    request.on("error", reject);
    request.end();
  });
}

beforeEach(() => {
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => request(input, init));
});

afterEach(() => jest.restoreAllMocks());

test("renders a published blog post returned by the Neon test branch", async () => {
  const response = await request(new URL("/api/blog/", frontendOrigin));
  expect(response.status).toBe(200);
  const posts = await response.json() as BlogPost[];
  expect(posts.length).toBeGreaterThan(0);

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Blog /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: posts[0].title })).toBeInTheDocument();
});

test("renders public About passages returned by the Neon test branch", async () => {
  const response = await request(new URL("/api/about", frontendOrigin));
  expect(response.status).toBe(200);
  const records = await response.json() as AboutRecord[];
  expect(records.length).toBeGreaterThan(0);
  expect(records.every(record => record.isPublic)).toBe(true);
  expect(records.map(record => record.position)).toEqual([...records].sort((a, b) => a.position - b.position).map(record => record.position));

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><About /></MemoryRouter>);

  await waitFor(() => expect(screen.getByRole("heading", { name: records[0].subheader })).toBeInTheDocument());
  if (records[0].description?.trim()) expect(screen.getByText(records[0].description.split(/\r?\n\s*\r?\n/)[0])).toBeInTheDocument();
});
