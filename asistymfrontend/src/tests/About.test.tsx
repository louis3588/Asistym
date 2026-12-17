import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import About from "../pages/static/About";

const passages = [
  { id: 1, subheader: "Our Founder", description: "The founder paragraph.", position: 0, createdAt: "2026-12-09T10:00:00Z", updatedAt: "2026-12-09T10:00:00Z", isPublic: true },
  { id: 2, subheader: "Our Beliefs", description: "First belief.\n\nSecond belief.", position: 1, createdAt: "2026-12-09T10:00:00Z", updatedAt: "2026-12-09T10:00:00Z", isPublic: true },
];

afterEach(() => jest.restoreAllMocks());

test("renders public passages in order with matching anchor buttons", async () => {
  jest.spyOn(window, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => passages } as Response);

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><About /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "Our Founder" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Our Founder" })).toHaveAttribute("href", "#about-passage-1");
  expect(screen.getByText("First belief.")).toBeInTheDocument();
  expect(screen.getByText("Second belief.")).toBeInTheDocument();
  expect(screen.queryByText("About Asistym", { selector: ".eyebrow" })).not.toBeInTheDocument();
});

test("keeps the public fallback readable when no passages are available", async () => {
  jest.spyOn(window, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => [] } as Response);

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><About /></MemoryRouter>);

  await waitFor(() => expect(screen.queryByText("Loading About page content…")).not.toBeInTheDocument());
  expect(screen.getByText(/meaningful change begins with understanding/i)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Our Founder" })).not.toBeInTheDocument();
});
