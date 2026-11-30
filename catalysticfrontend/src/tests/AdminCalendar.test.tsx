import { fireEvent, render, screen, within } from "@testing-library/react";
import AdminCalendar from "../pages/admin/AdminCalendar";

afterEach(() => jest.restoreAllMocks());

test("filters the combined calendar by client and event type", async () => {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15, 12)).toISOString();
  jest.spyOn(window, "fetch").mockResolvedValue({ ok: true, json: async () => ({
    clients: [{ id: 1, firstName: "Alex", lastName: "One" }, { id: 2, firstName: "Sam", lastName: "Two" }],
    tasks: [{ id: 1, clientId: 1, firstName: "Alex", lastName: "One", title: "Alex task", description: "Walk", dueAt: date, completedAt: null }],
    appointments: [{ id: 2, clientId: 2, firstName: "Sam", lastName: "Two", title: "Sam meeting", description: "Review", type: "Meeting", startsAt: date, endsAt: date }],
  }) } as Response);
  render(<AdminCalendar />);
  expect(await screen.findByRole("button", { name: "Alex task" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sam meeting" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Client"), { target: { value: "2" } });
  expect(screen.queryByRole("button", { name: "Alex task" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sam meeting" }));
  expect(within(screen.getByRole("group", { name: "Sam meeting details" })).getByText("Client: Sam Two")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Event type"), { target: { value: "Task" } });
  expect(screen.queryByRole("button", { name: "Sam meeting" })).not.toBeInTheDocument();
});

test("shows an error when the combined calendar cannot be loaded", async () => {
  jest.spyOn(window, "fetch").mockResolvedValue({ ok: false } as Response);
  render(<AdminCalendar />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load the calendar");
});
