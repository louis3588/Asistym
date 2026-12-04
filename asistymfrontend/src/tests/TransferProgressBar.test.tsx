import { render, screen } from "@testing-library/react";
import TransferProgressBar from "../components/TransferProgressBar";

test("shows the transferred proportion when the total is known", () => {
  render(<TransferProgressBar label="Uploading" progress={{ loaded: 25, total: 100 }} />);

  expect(screen.getByRole("progressbar", { name: "Uploading" })).toHaveValue(25);
  expect(screen.getByRole("status")).toHaveTextContent("Uploading: 25%");
});

test("shows an indeterminate progress bar when the total is unknown", () => {
  render(<TransferProgressBar label="Downloading" progress={{ loaded: 25, total: null }} />);

  expect(screen.getByRole("progressbar", { name: "Downloading" })).not.toHaveAttribute("value");
});
