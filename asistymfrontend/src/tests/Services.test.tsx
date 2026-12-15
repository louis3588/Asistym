import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Services from "../pages/static/Services";

test("renders the three personal services and full-width enterprise service", () => {
  const { container } = render(<MemoryRouter><Services /></MemoryRouter>);

  expect(screen.getByRole("heading", { name: "Asistym for Enterprise" })).toBeInTheDocument();
  expect(container.querySelector(".service-card-enterprise")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /click to find out more/i })).toHaveLength(4);
  expect(screen.queryByText(/does not provide medical diagnosis/i)).not.toBeInTheDocument();
});

test("opens service details and links to the contact page", () => {
  render(<MemoryRouter><Services /></MemoryRouter>);

  fireEvent.click(screen.getAllByRole("button", { name: /click to find out more/i })[3]);

  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText(/practitioner will add more details/i)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /enquire about this service/i })).toHaveAttribute("href", "/contact");
  fireEvent.click(screen.getByRole("button", { name: /close service details/i }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
