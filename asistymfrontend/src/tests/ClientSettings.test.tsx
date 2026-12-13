import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClientSettings from "../pages/client/ClientSettings";

const profile = {
  id: 7,
  firstName: "Alex",
  lastName: "Morgan",
  email: "alex@example.invalid",
  phoneNumber: "",
  city: "",
  dateOfBirth: null,
  profileImageUrl: "",
  isProfileComplete: false,
};

afterEach(() => {
  jest.restoreAllMocks();
});

test("shows first-time directions and saves editable profile details", async () => {
  const fetchMock = jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: true, json: async () => profile } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ token: "csrf" }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...profile, city: "Cardiff", dateOfBirth: "1990-05-06T00:00:00Z", isProfileComplete: true }) } as Response);

  render(<MemoryRouter><ClientSettings /></MemoryRouter>);

  expect(await screen.findByText(/finish setting up your account/i)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^city/i), { target: { value: "Cardiff" } });
  fireEvent.change(screen.getByLabelText(/^date of birth/i), { target: { value: "1990-05-06" } });
  fireEvent.click(screen.getByRole("button", { name: /save profile/i }));

  expect(await screen.findByText(/your profile has been saved/i)).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/client/profile/", expect.objectContaining({ method: "PUT" }));
  expect(screen.queryByText(/finish setting up your account/i)).not.toBeInTheDocument();
});

test("uses optional browser location permission to fill the city", async () => {
  const fetchMock = jest.spyOn(window, "fetch")
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...profile, isProfileComplete: true }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ address: { town: "Swansea" } }) } as Response);
  const getCurrentPosition = jest.fn((success: PositionCallback) => success({ coords: { latitude: 51.62, longitude: -3.94 } } as GeolocationPosition));
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });

  render(<MemoryRouter><ClientSettings /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /use my location/i }));

  await waitFor(() => expect(screen.getByLabelText(/^city/i)).toHaveValue("Swansea"));
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("nominatim.openstreetmap.org/reverse"), expect.anything());
});
