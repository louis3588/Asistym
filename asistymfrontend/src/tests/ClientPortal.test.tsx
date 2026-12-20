import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClientPortal from "../pages/client/ClientPortal";

afterEach(() => {
  jest.restoreAllMocks();
});

test("client signs in, sees assigned work, and uses the task and note views", async () => {
  const responses = jest.fn()
    .mockResolvedValueOnce({ status: 401 } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ passwordChangeRequired: false }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({
      notes: [{ id: 1, content: "Your shared note", sharedAt: "2026-01-01T12:00:00Z" }],
      tasks: [
        { id: 2, title: "Make a plan", description: "Take a first step", pillar: "Physical", dueAt: null, completedAt: null, hasAttachedFile: true },
        { id: 3, title: "Finish plan", description: "Review the notes", pillar: "Practical", dueAt: "2026-02-01T12:00:00Z", completedAt: "2026-01-31T12:00:00Z" },
      ],
    }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: true } as Response);
  const fetchMock = jest.spyOn(window, "fetch").mockImplementation((input, init) => {
    if (String(input).startsWith("/api/client/calendar")) return Promise.resolve({ ok: true, json: async () => [] } as Response);
    if (String(input).startsWith("/api/client/files")) return Promise.resolve({ ok: true, json: async () => [{ id: 11, displayName: "Plan.pdf", originalFileName: "plan.pdf", sizeBytes: 47_000, canDownload: false, taskTitles: ["Make a plan"] }] } as Response);
    return responses(input, init);
  });

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClientPortal /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText(/^email/i), { target: { value: "client@example.invalid" } });
  expect(screen.queryByRole("link", { name: /start weekly review/i })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "test password" } });
  fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));

  expect(await screen.findByText("Your shared note")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /start weekly review/i })).toBeInTheDocument();
  expect(screen.getByText("Make a plan")).toBeInTheDocument();
  expect(screen.getByTitle("Attached file")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /make a plan/i }));
  expect(await screen.findByRole("dialog", { name: /make a plan/i })).toBeInTheDocument();
  expect(await screen.findByText("Plan.pdf")).toBeInTheDocument();
  expect(screen.queryByText("Finish plan")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^show/i), { target: { value: "completed" } });
  expect(screen.getByText("Finish plan")).toBeInTheDocument();
  expect(screen.getByText("01/01/2026")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/auth/login", expect.objectContaining({ method: "POST" }));

  expect(screen.queryByRole("button", { name: /sign out/i })).not.toBeInTheDocument();
});

test("shows empty states and sends a non-client session to sign in", async () => {
  jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: true, json: async () => ({ notes: [], tasks: [] }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response);
  const { unmount } = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClientPortal /></MemoryRouter>);
  expect(await screen.findByText(/no tasks assigned yet/i)).toBeInTheDocument();
  expect(screen.getByText(/no notes shared with you yet/i)).toBeInTheDocument();
  unmount();

  jest.restoreAllMocks();
  jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ status: 403 } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ authenticated: false }) } as Response);
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClientPortal /></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: /your portal/i })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
});
