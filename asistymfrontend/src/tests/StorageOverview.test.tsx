import { fireEvent, render, screen } from "@testing-library/react";
import StorageOverview from "../components/StorageOverview";

test("lists storage and marks active files for deletion", () => {
  const onMarkForDeletion = jest.fn();
  render(<StorageOverview busy={false} onMarkForDeletion={onMarkForDeletion} files={[
    { id: 1, displayName: "Plan.pdf", sizeBytes: 2_000_000, status: 1 },
    { id: 2, displayName: "Old.docx", sizeBytes: 3_000_000, status: 2 },
  ]} />);

  fireEvent.click(screen.getByText("File storage"));
  expect(screen.getByText("Pending deletion")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mark for deletion" }));
  expect(onMarkForDeletion).toHaveBeenCalledWith(1);
});
