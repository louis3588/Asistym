import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import About from "../pages/static/About";

const pinned = {
  id: 4,
  title: "A steadier way forward",
  description: "The first paragraph.\n\nThe second paragraph.",
  imageUrl: "https://res.cloudinary.com/demo/image/upload/practitioner.jpg",
  isPinned: true,
  createdAt: "2026-12-09T10:00:00Z",
};

afterEach(() => jest.restoreAllMocks());

test("renders the pinned About record with its optional image and title", async () => {
  jest.spyOn(window, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => pinned } as Response);

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><About /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "A steadier way forward" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "A steadier way forward" })).toHaveAttribute("src", pinned.imageUrl);
  expect(screen.getByText("The first paragraph.")).toBeInTheDocument();
  expect(screen.getByText("The second paragraph.")).toBeInTheDocument();
});

test("keeps the public fallback readable when no record is pinned", async () => {
  jest.spyOn(window, "fetch").mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><About /></MemoryRouter>);

  await waitFor(() => expect(screen.queryByText("Loading introduction…")).not.toBeInTheDocument());
  expect(screen.getByText(/meaningful change begins with understanding/i)).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
