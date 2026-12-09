import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Header } from "../components/SiteLayout";

afterEach(() => jest.restoreAllMocks());

test("the header signs out an authenticated user using a CSRF token", async () => {
  let authenticated = true;
  const request = jest.spyOn(global, "fetch").mockImplementation(async (input, options) => {
    if (String(input) === "/api/auth/session") return { ok: true, json: async () => ({ authenticated }) } as Response;
    if (String(input) === "/api/auth/csrf") return { ok: true, json: async () => ({ token: "csrf" }) } as Response;
    if (String(input) === "/api/auth/logout") { authenticated = false; return { ok: true } as Response; }
    throw new Error("Unexpected request");
  });
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Header /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  await waitFor(() => expect(screen.getByRole("link", { name: "Login" })).toBeInTheDocument());
  expect(request).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST", headers: expect.objectContaining({ "X-CSRF-TOKEN": "csrf" }) }));
});

test("a failed logout keeps the user signed in and shows an error", async () => {
  jest.spyOn(global, "fetch").mockImplementation(async input => {
    if (String(input) === "/api/auth/session") return { ok: true, json: async () => ({ authenticated: true }) } as Response;
    if (String(input) === "/api/auth/csrf") return { ok: true, json: async () => ({ token: "csrf" }) } as Response;
    return { ok: false } as Response;
  });
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Header /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to sign out");
  expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
});
