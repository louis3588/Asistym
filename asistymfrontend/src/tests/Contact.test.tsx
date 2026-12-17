import { fireEvent, render, screen } from "@testing-library/react";
import Contact from "../pages/static/Contact";

afterEach(() => jest.restoreAllMocks());

test("a failed CSRF request preserves the enquiry and a retry can succeed", async () => {
  const fetchMock = jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: false } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: true } as Response);
  render(<Contact />);
  fireEvent.change(screen.getByLabelText(/^what should we call you/i), { target: { value: "Test Visitor" } });
  fireEvent.change(screen.getByLabelText(/^what is your email address/i), { target: { value: "visitor@example.invalid" } });
  fireEvent.change(screen.getByLabelText(/^what would you like to tell us/i), { target: { value: "A test enquiry" } });
  fireEvent.change(screen.getByLabelText(/which service would you like to explore/i), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText(/^phone number/i), { target: { value: "7700900123" } });
  fireEvent.click(screen.getByLabelText(/i agree/i));
  fireEvent.click(screen.getByRole("button", { name: /send enquiry/i }));

  expect(await screen.findByText(/could not be sent/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/^what would you like to tell us/i)).toHaveValue("A test enquiry");
  expect(fetchMock.mock.calls.filter(([url]) => url === "/api/enquiries")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: /send enquiry/i }));
  expect(await screen.findByText(/enquiry has been received/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/^what would you like to tell us/i)).toHaveValue("");
  const request = fetchMock.mock.calls.find(([url]) => url === "/api/enquiries");
  expect(request?.[1]?.headers).toEqual(expect.objectContaining({ "X-CSRF-TOKEN": "csrf" }));
  expect(JSON.parse(String(request?.[1]?.body))).toEqual(expect.objectContaining({ consent: true, message: "A test enquiry", phoneNumber: "+44 7700900123" }));
});

test("a rejected enquiry keeps the visitor's entered details", async () => {
  jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: false, status: 429 } as Response);

  render(<Contact />);
  fireEvent.change(screen.getByLabelText(/^what should we call you/i), { target: { value: "Test Visitor" } });
  fireEvent.change(screen.getByLabelText(/^what is your email address/i), { target: { value: "visitor@example.invalid" } });
  fireEvent.change(screen.getByLabelText(/^what would you like to tell us/i), { target: { value: "Please contact me" } });
  fireEvent.change(screen.getByLabelText(/which service would you like to explore/i), { target: { value: "4" } });
  fireEvent.click(screen.getByLabelText(/i agree/i));
  fireEvent.click(screen.getByRole("button", { name: /send enquiry/i }));

  expect(await screen.findByText(/could not be sent/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/^what should we call you/i)).toHaveValue("Test Visitor");
  expect(screen.getByLabelText(/^what would you like to tell us/i)).toHaveValue("Please contact me");
  expect(screen.getByLabelText(/i agree/i)).toBeChecked();
});

test("keeps submission disabled until consent is selected and supports a different country code", () => {
  render(<Contact />);

  const submit = screen.getByRole("button", { name: /send enquiry/i });
  expect(submit).toBeDisabled();
  expect(screen.queryByRole("option", { name: /6 month commitment/i })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/country code/i), { target: { value: "IE" } });
  fireEvent.change(screen.getByLabelText(/^phone number/i), { target: { value: "851234567" } });
  expect(screen.getByLabelText(/^phone number/i)).toHaveValue("851234567");
  expect(screen.getByLabelText(/country code/i)).toHaveValue("IE");
});

test("filters non-phone characters, shows character counts, and blocks an invalid email", () => {
  const fetchMock = jest.spyOn(window, "fetch");
  render(<Contact />);

  fireEvent.change(screen.getByLabelText(/^what should we call you/i), { target: { value: "Visitor" } });
  fireEvent.change(screen.getByLabelText(/^what is your email address/i), { target: { value: "not-an-email" } });
  fireEvent.change(screen.getByLabelText(/^phone number/i), { target: { value: "abc 07700-900123" } });
  fireEvent.change(screen.getByLabelText(/which service would you like to explore/i), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText(/^what would you like to tell us/i), { target: { value: "Hello" } });
  fireEvent.click(screen.getByLabelText(/i agree/i));

  expect(screen.getByLabelText(/^phone number/i)).toHaveValue(" 07700-900123");
  expect(screen.getByText("7/120")).toBeInTheDocument();
  expect(screen.getByText("5/2000")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /send enquiry/i }));
  expect(fetchMock).not.toHaveBeenCalled();
});
