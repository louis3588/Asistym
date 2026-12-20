import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import FilePreview from "../components/FilePreview";
import ClientFiles from "../components/ClientFiles";
import AdminFiles from "../components/AdminFiles";
import DashboardStorage from "../components/DashboardStorage";
import StorageOverview from "../components/StorageOverview";
import TransferProgressBar from "../components/TransferProgressBar";
import { nextFileRecovery } from "../storageSchedule";

afterEach(() => jest.restoreAllMocks());

describe("File preview", () => {
  test("shows a loading state and then an error when the preview fails", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);
    render(<FilePreview fileId={3} name="Notes.docx" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading document preview");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this preview"));
  });

  test("keeps the native PDF viewer unsandboxed so its document canvas can render", async () => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: jest.fn(() => "blob:pdf-preview") });
    jest.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["%PDF-1.7"], { type: "application/pdf" }),
    } as Response);

    render(<FilePreview fileId={7} name="Workbook.pdf" />);

    const iframe = await screen.findByTitle("Preview of Workbook.pdf");
    expect(iframe).not.toHaveAttribute("sandbox");
  });

  test("renders supported image previews as an image rather than a document frame", async () => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: jest.fn(() => "blob:image-preview") });
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, blob: async () => new Blob(["gif"], { type: "image/gif" }) } as Response);

    render(<FilePreview fileId={8} name="Animation.gif" />);

    expect(await screen.findByRole("img", { name: "Preview of Animation.gif" })).toHaveAttribute("src", "blob:image-preview");
  });
});

describe("Client shared files", () => {
  test("shows task context and only offers downloads when permitted", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [{ id: 4, displayName: "Plan.docx", originalFileName: "plan.docx", sizeBytes: 2_000_000, canDownload: false, taskTitles: ["Make a plan"] }],
    } as Response);

    render(<ClientFiles isOpen onClose={jest.fn()} />);

    expect(await screen.findByText("Plan.docx")).toBeInTheDocument();
    expect(screen.getByText("Make a plan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download" })).not.toBeInTheDocument();
  });

  test("uses an appropriate byte unit and opens previews above the table", async () => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: jest.fn(() => "blob:preview") });
    jest.spyOn(global, "fetch").mockImplementation(async input => String(input).includes("/preview")
      ? { ok: true, blob: async () => new Blob(["preview"], { type: "text/html" }) } as Response
      : { ok: true, json: async () => [
        { id: 5, displayName: "Letter.docx", originalFileName: "letter.docx", sizeBytes: 47_000, canDownload: true },
        { id: 6, displayName: "Workbook.pdf", originalFileName: "workbook.pdf", sizeBytes: 20_000_000, canDownload: true },
      ] } as Response);

    render(<ClientFiles isOpen onClose={jest.fn()} />);

    expect(await screen.findByText("47 KB")).toBeInTheDocument();
    expect(screen.getByText("20 MB")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /view/i })[0]);
    expect(await screen.findByRole("dialog", { name: /letter\.docx/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close document preview" })).toBeInTheDocument();
  });
});

describe("Storage overview", () => {
  test("dashboard metrics show the actual storage usage when files are enabled", async () => {
    const previous = process.env.REACT_APP_FILES_ENABLED;
    process.env.REACT_APP_FILES_ENABLED = "true";
    jest.spyOn(global, "fetch").mockImplementation(async input => ({
      ok: true,
      json: async () => String(input).endsWith("/recovery-schedule")
        ? { enabled: true }
        : [{ id: 1, displayName: "Guide", sizeBytes: 2_000_000, status: 1 }],
    } as Response));
    try {
      render(<DashboardStorage />);
      expect(screen.getByText("App metrics")).toBeInTheDocument();
      expect(await screen.findByText("2.0 MB of 9.5 GB used")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Open file management" }));
      expect(screen.getByText("Guide")).toBeInTheDocument();
    } finally {
      process.env.REACT_APP_FILES_ENABLED = previous;
    }
  });

  test("shows the deletion schedule only when the backend reports it is configured", async () => {
    jest.spyOn(global, "fetch").mockImplementation(async input => ({
      ok: true,
      json: async () => String(input).endsWith("/recovery-schedule") ? { enabled: true } : [],
    } as Response));
    render(<AdminFiles clientId={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open file management" }));
    expect(await screen.findByText(/files marked for deletion are scheduled for removal/i)).toBeInTheDocument();
  });

  test("lists storage and only marks active files for deletion", () => {
    const onMarkForDeletion = jest.fn();
    render(<StorageOverview busy={false} onMarkForDeletion={onMarkForDeletion} files={[
      { id: 1, displayName: "Plan.pdf", sizeBytes: 2_000_000, status: 1 },
      { id: 2, displayName: "Old.docx", sizeBytes: 3_000_000, status: 2 },
    ]} />);
    fireEvent.click(screen.getByRole("button", { name: "Open file management" }));
    expect(screen.getByText("Pending deletion")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark for deletion" }));
    expect(onMarkForDeletion).toHaveBeenCalledWith(1);
  });

  test("disables deletion while another operation is running", () => {
    render(<StorageOverview busy onMarkForDeletion={jest.fn()} files={[{ id: 1, displayName: "Plan.pdf", sizeBytes: 1, status: 1 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Open file management" }));
    expect(screen.getByRole("button", { name: "Mark for deletion" })).toBeDisabled();
  });
});

describe("Transfer progress", () => {
  test("shows a proportion for a known total", () => {
    render(<TransferProgressBar label="Uploading" progress={{ loaded: 25, total: 100 }} />);
    expect(screen.getByRole("progressbar", { name: "Uploading" })).toHaveValue(25);
  });

  test("is indeterminate when the total is unknown", () => {
    render(<TransferProgressBar label="Downloading" progress={{ loaded: 25, total: null }} />);
    expect(screen.getByRole("progressbar", { name: "Downloading" })).not.toHaveAttribute("value");
  });

  test("does not display more than 100 percent", () => {
    render(<TransferProgressBar label="Uploading" progress={{ loaded: 110, total: 100 }} />);
    expect(screen.getByRole("progressbar", { name: "Uploading" })).toHaveValue(100);
  });

  test("is indeterminate when the reported total is zero", () => {
    render(<TransferProgressBar label="Uploading" progress={{ loaded: 0, total: 0 }} />);
    expect(screen.getByRole("progressbar", { name: "Uploading" })).not.toHaveAttribute("value");
  });
});

describe("Recovery schedule", () => {
  test.each([
    ["2026-12-06T23:59:59Z", "2026-12-07T00:00:00.000Z"],
    ["2026-12-07T00:00:00Z", "2026-12-10T00:00:00.000Z"],
    ["2026-12-10T00:01:00Z", "2026-12-14T00:00:00.000Z"],
    ["2026-12-31T10:00:00Z", "2027-01-04T00:00:00.000Z"],
    ["2026-07-05T23:59:59Z", "2026-07-06T00:00:00.000Z"],
  ])("finds the next recovery after %s", (now, expected) => {
    expect(nextFileRecovery(new Date(now)).toISOString()).toBe(expected);
  });
});
