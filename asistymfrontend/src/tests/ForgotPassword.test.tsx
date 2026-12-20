import './setupTests';
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ForgotPassword from "../pages/auth/ForgotPassword";

afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

test("requests a reset without revealing whether an email exists", async () => {
  const request = jest.spyOn(global, "fetch").mockImplementation(async input => {
    if (String(input) === "/api/auth/csrf") return { ok: true, json: async () => ({ token: "csrf" }) } as Response;
    if (String(input) === "/api/auth/forgot-password") return { ok: true, status: 204 } as Response;
    throw new Error(`Unexpected request: ${String(input)}`);
  });

  render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText(/^email$/i), { target: { value: "client@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));

  expect(await screen.findByText(/if an account exists/i)).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("/api/auth/forgot-password", expect.objectContaining({ method: "POST" }));
});

test("consumes a reset fragment and submits the new password", async () => {
  window.history.pushState({}, "", "/forgot-password#reset-token");
  const request = jest.spyOn(global, "fetch").mockImplementation(async input => {
    if (String(input) === "/api/auth/csrf") return { ok: true, json: async () => ({ token: "csrf" }) } as Response;
    if (String(input) === "/api/auth/reset-password") return { ok: true, status: 204 } as Response;
    throw new Error(`Unexpected request: ${String(input)}`);
  });

  render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText(/^new password$/i), { target: { value: "new password example" } });
  fireEvent.change(screen.getByLabelText(/^confirm password$/i), { target: { value: "new password example" } });
  fireEvent.click(screen.getByRole("button", { name: /reset password/i }));

  expect(await screen.findByText(/password has been reset/i)).toBeInTheDocument();
  await waitFor(() => expect(request).toHaveBeenCalledWith("/api/auth/reset-password", expect.objectContaining({ method: "POST" })));
  expect(window.location.hash).toBe("");
});
