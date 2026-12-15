import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AboutDraftsOverlay from "../components/AboutDraftsOverlay";

const passages = [
  { id: 1, subheader: "Our Founder", description: "Founder copy", position: 0, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z", isPublic: true },
  { id: 2, subheader: "Our Beliefs", description: null, position: 1, createdAt: "2026-12-02T10:00:00Z", updatedAt: "2026-12-02T10:00:00Z", isPublic: false },
];

afterEach(() => jest.restoreAllMocks());

function mockRequest() {
  const requests: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
  window.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    requests.push([input, init]);
    if (String(input) === "/api/admin/about/") return Promise.resolve({ ok: true, json: async () => passages } as Response);
    if (String(input) === "/api/auth/csrf") return Promise.resolve({ ok: true, json: async () => ({ token: "csrf" }) } as Response);
    return Promise.resolve({ ok: true, json: async () => passages[1] } as Response);
  }) as typeof fetch;
  return requests;
}

test("loads passages and can publish a private passage", async () => {
  const requests = mockRequest();
  render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  expect(await screen.findByText("Our Beliefs")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show on page" }));

  await waitFor(() => expect(screen.getByText(/added to the About page/i)).toBeInTheDocument());
  expect(requests.some(([input, init]) => String(input) === "/api/admin/about/2" && init?.method === "PUT")).toBe(true);
});

test("adds a passage with an optional description", async () => {
  mockRequest();
  render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  await screen.findByText("Our Founder");
  fireEvent.change(screen.getByLabelText(/^subheading/i), { target: { value: "Our Framework" } });
  fireEvent.click(screen.getByRole("button", { name: /add passage/i }));

  expect(await screen.findByText(/passage added/i)).toBeInTheDocument();
});

test("requires a subheading before saving", async () => {
  mockRequest();
  render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  await screen.findByText("Our Founder");
  fireEvent.click(screen.getByRole("button", { name: /add passage/i }));

  expect(await screen.findByText(/add a subheading before saving/i)).toBeInTheDocument();
});

test("shows the full-width empty editor when no passages exist", async () => {
  window.fetch = jest.fn((input: RequestInfo | URL) => String(input) === "/api/admin/about/"
    ? Promise.resolve({ ok: true, json: async () => [] } as Response)
    : Promise.resolve({ ok: true, json: async () => ({}) } as Response)) as typeof fetch;

  const { container } = render(<AboutDraftsOverlay open onClose={jest.fn()} />);

  expect(await screen.findByText(/no passages saved yet/i)).toBeInTheDocument();
  expect(container.querySelector(".about-drafts-body")).toHaveClass("about-drafts-empty");
});
