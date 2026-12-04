import { render, screen, waitFor } from "@testing-library/react";
import FilePreview from "../components/FilePreview";

afterEach(() => jest.restoreAllMocks());

test("shows a loading state and then an error when the preview fails", async () => {
  jest.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);

  render(<FilePreview fileId={3} name="Notes.docx" />);

  expect(screen.getByRole("status")).toHaveTextContent("Loading preview");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this preview"));
});
