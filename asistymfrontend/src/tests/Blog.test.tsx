import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Blog from "../pages/static/Blog";
import AdminBlog from "../pages/admin/AdminBlog";

afterEach(() => jest.restoreAllMocks());

test("public article renders content as text", async () => {
  jest.spyOn(window, "fetch").mockResolvedValueOnce({ ok: true, json: async () => ({ id: 1, title: "A post", content: "<script>alert(1)</script>", releaseTime: "2026-01-01T12:00:00Z" }) } as Response);
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={["/blog/1"]}><Routes><Route path="/blog/:id" element={<Blog />} /></Routes></MemoryRouter>);
  expect(await screen.findByText("<script>alert(1)</script>")).toBeInTheDocument();
  expect(document.querySelector("script")).toBeNull();
});

test("public blog shows the coming-soon panel when no posts are published", async () => {
  jest.spyOn(window, "fetch").mockResolvedValueOnce({ ok: true, json: async () => [] } as Response);
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Blog /></MemoryRouter>);

  expect(await screen.findByRole("heading", { name: /blog coming soon/i })).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveClass("blog-coming-soon");
});

test("admin can create a scheduled post", async () => {
  const fetchMock = jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 1, name: "Habits", colour: "#123456" }] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: true } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response);
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AdminBlog /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText(/^title/i), { target: { value: "A title" } });
  fireEvent.change(screen.getByLabelText(/article content/i), { target: { value: "Some content" } });
  fireEvent.change(screen.getByLabelText(/add label/i), { target: { value: "1" } });
  expect(screen.getByRole("button", { name: /remove habits/i })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/visibility/i), { target: { value: "published" } });
  fireEvent.change(screen.getByLabelText(/publication date/i), { target: { value: "2030-01-01T12:00" } });
  fireEvent.click(screen.getByRole("button", { name: /save post/i }));
  expect(await screen.findByText(/blog post saved/i)).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url, options]) => url === "/api/admin/blog/" && options?.method === "POST")).toBe(true);
  const saved = fetchMock.mock.calls.find(([url, options]) => url === "/api/admin/blog/" && options?.method === "POST");
  expect(JSON.parse(String(saved?.[1]?.body)).labelIds).toEqual([1]);
});

test("admin blog uses the centred seven-pillar loading state", () => {
  jest.spyOn(window, "fetch").mockImplementation(() => new Promise(() => undefined));
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AdminBlog /></MemoryRouter>);
  expect(screen.getByRole("status")).toHaveTextContent("Loading blog content");
  expect(document.querySelectorAll(".wellness-loading-icon")).toHaveLength(7);
});

test("admin can manage labels from the modal and confirms deletion", async () => {
  const fetchMock = jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 1, name: "Habits", colour: "#123456" }] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: true } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => [] } as Response);
  jest.spyOn(window, "confirm").mockReturnValue(true);
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AdminBlog /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /add a label/i }));
  expect(screen.getByRole("dialog", { name: /manage labels/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /delete habits/i }));
  await waitFor(() => expect(screen.getByText(/label deleted/i)).toBeInTheDocument());
  expect(fetchMock.mock.calls.some(([url, options]) => url === "/api/admin/blog/labels/1" && options?.method === "DELETE")).toBe(true);
});

test("filters public posts by label", async () => {
  jest.spyOn(window, "fetch").mockResolvedValueOnce({ ok: true, json: async () => [
    { id: 1, title: "Habits article", content: "Text", releaseTime: "2026-01-01T12:00:00Z", labels: [{ id: 1, name: "Habits", colour: "#123456" }] },
    { id: 2, title: "Other article", content: "Text", releaseTime: "2026-01-01T12:00:00Z", labels: [] },
  ] } as Response);
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Blog /></MemoryRouter>);
  expect(await screen.findByText("Other article")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/filter by label/i), { target: { value: "1" } });
  expect(screen.queryByText("Other article")).not.toBeInTheDocument();
  expect(screen.getByText("Habits article")).toBeInTheDocument();
});
