import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AboutDraftsOverlay from "../components/AboutDraftsOverlay";

const drafts = [
  { id: 1, title: "Current introduction", description: "Published copy", imageUrl: null, isPinned: true, createdAt: "2026-12-01T10:00:00Z" },
  { id: 2, title: "New introduction", description: "A draft for review", imageUrl: null, isPinned: false, createdAt: "2026-12-02T10:00:00Z" },
];

afterEach(() => jest.restoreAllMocks());

function mockRequest() {
  const requests: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
  const fetchMock = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    requests.push([input, init]);
    if (String(input) === "/api/admin/about/") return Promise.resolve({ ok: true, json: async () => drafts } as Response);
    if (String(input) === "/api/auth/csrf") return Promise.resolve({ ok: true, json: async () => ({ token: "csrf" }) } as Response);
    return Promise.resolve({ ok: true, json: async () => ({ ...drafts[1], isPinned: true }) } as Response);
  });
  window.fetch = fetchMock as typeof fetch;
  return requests;
}

test("loads drafts and publishes the selected draft", async () => {
  const requests = mockRequest();
  render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  expect(await screen.findByText("New introduction")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /use on about page/i }));

  await waitFor(() => expect(screen.getByText(/now shown on the about page/i)).toBeInTheDocument());
  expect(requests.some(([input, init]) => String(input) === "/api/admin/about/2" && init?.method === "PUT")).toBe(true);
});

test("validates a new draft before making a request", async () => {
  mockRequest();
  render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  await screen.findByText("New introduction");
  fireEvent.click(screen.getByRole("button", { name: /save draft/i }));

  expect(await screen.findByText(/add a description before saving/i)).toBeInTheDocument();
});

test("lets the empty editor expand across the overlay", async () => {
  window.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === "/api/admin/about/" && init?.method !== "POST") return Promise.resolve({ ok: true, json: async () => [] } as Response);
    return Promise.resolve({ ok: true, json: async () => ({ configured: false }) } as Response);
  }) as typeof fetch;

  const { container } = render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  expect(await screen.findByText("No drafts saved yet.")).toBeInTheDocument();
  expect(container.querySelector(".about-drafts-body")).toHaveClass("about-drafts-empty");
});

test("shows a short retry countdown when publishing meets a transient database failure", async () => {
  window.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === "/api/admin/about/" && init?.method !== "POST") return Promise.resolve({ ok: true, json: async () => [] } as Response);
    if (String(input) === "/api/admin/about/cloudinary-config") return Promise.resolve({ ok: true, json: async () => ({ configured: false }) } as Response);
    if (String(input) === "/api/auth/csrf") return Promise.resolve({ ok: true, json: async () => ({ token: "csrf" }) } as Response);
    return Promise.resolve({ ok: false, status: 503, json: async () => ({ error: "busy" }) } as Response);
  }) as typeof fetch;

  render(<AboutDraftsOverlay open onClose={jest.fn()} />);
  await screen.findByText("No drafts saved yet.");
  fireEvent.change(screen.getByLabelText(/^description/i), { target: { value: "A new draft" } });
  fireEvent.click(screen.getByRole("button", { name: /save draft/i }));

  expect(await screen.findByText(/really busy at the moment/i)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /try again in 6s/i })).toBeDisabled();
});
