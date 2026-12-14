import { FormEvent, useEffect, useState } from "react";
import { sendRequest } from "../api";
import { CloudinaryConfig, getBuildCloudinaryConfig, uploadCloudinaryImage } from "../cloudinary";
import WellnessLoading from "./WellnessLoading";

type AboutDraft = {
  id: number;
  title?: string | null;
  description: string;
  imageUrl?: string | null;
  isPinned: boolean;
  createdAt: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
};

const emptyForm = { title: "", description: "", imageUrl: "", isPinned: false };

function AboutDraftsOverlay({ open, onClose }: Props) {
  const [drafts, setDrafts] = useState<AboutDraft[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [cloudinaryConfig, setCloudinaryConfig] = useState<CloudinaryConfig | null>(getBuildCloudinaryConfig());
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [retrySeconds, setRetrySeconds] = useState<number | null>(null);

  useEffect(() => {
    if (retrySeconds === null) return undefined;
    if (retrySeconds === 0) {
      setRetrySeconds(null);
      setFeedback("");
      return undefined;
    }
    const timer = window.setTimeout(() => setRetrySeconds(current => current === null ? null : current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [retrySeconds]);

  async function loadDrafts() {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch("/api/admin/about/", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error();
      setDrafts(await response.json());
    } catch {
      setError(true);
      setFeedback("Unable to load About drafts. Check your connection and permissions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    void loadDrafts();
  }, [open]);

  useEffect(() => {
    if (!open || cloudinaryConfig) return;
    fetch("/api/admin/about/cloudinary-config", { credentials: "same-origin", cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(config => {
        if (config?.configured && config.cloudName && config.uploadPreset) {
          setCloudinaryConfig({ cloudName: config.cloudName, uploadPreset: config.uploadPreset });
        }
      })
      .catch(() => undefined);
  }, [open, cloudinaryConfig]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  function setDraftForm(draft: AboutDraft) {
    setEditingId(draft.id);
    setForm({
      title: draft.title ?? "",
      description: draft.description,
      imageUrl: draft.imageUrl ?? "",
      isPinned: draft.isPinned,
    });
  }

  function editDraft(draft: AboutDraft) {
    setDraftForm(draft);
    setFeedback("");
  }

  function startNewDraft() {
    setEditingId(null);
    setForm(emptyForm);
    setFeedback("");
  }

  async function save(display: boolean, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (retrySeconds !== null) return;
    if (!form.description.trim()) {
      setFeedback("Add a description before saving the draft.");
      return;
    }

    setSaving(true);
    setFeedback("");
    try {
      const body = { ...form, isPinned: display || form.isPinned };
      const response = await sendRequest(
        editingId === null ? "/api/admin/about/" : `/api/admin/about/${editingId}`,
        editingId === null ? "POST" : "PUT",
        body,
      );
      if (!response.ok) {
        if (response.status === 503) {
          setFeedback("Sorry, we're really busy at the moment. Please try again in 6 seconds.");
          setRetrySeconds(6);
          return;
        }
        const result = await response.json().catch(() => null) as { error?: string } | null;
        setFeedback(result?.error || "Unable to save this draft.");
        return;
      }
      setFeedback(display ? "Draft saved and published on the About page." : "Draft saved.");
      const saved = await response.json().catch(() => null) as AboutDraft | null;
      if (saved) setDraftForm(saved);
      await loadDrafts();
    } catch {
      setFeedback("Sorry, we're really busy at the moment. Please try again in 6 seconds.");
      setRetrySeconds(6);
    } finally {
      setSaving(false);
    }
  }

  async function pinDraft(draft: AboutDraft) {
    if (retrySeconds !== null) return;
    setSaving(true);
    setFeedback("");
    try {
      const response = await sendRequest(`/api/admin/about/${draft.id}`, "PUT", {
        title: draft.title,
        description: draft.description,
        imageUrl: draft.imageUrl,
        isPinned: true,
      });
      if (!response.ok) {
        if (response.status === 503) {
          setFeedback("Sorry, we're really busy at the moment. Please try again in 6 seconds.");
          setRetrySeconds(6);
          return;
        }
        throw new Error("Unable to publish this draft.");
      }
      setFeedback("This draft is now shown on the About page.");
      await loadDrafts();
    } catch (pinError) {
      setFeedback(pinError instanceof Error ? pinError.message : "Unable to publish this draft.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteDraft(draft: AboutDraft) {
    if (!window.confirm("Delete this About draft?")) return;
    setSaving(true);
    try {
      const response = await sendRequest(`/api/admin/about/${draft.id}`, "DELETE", {});
      if (!response.ok) throw new Error("Unable to delete this draft.");
      if (editingId === draft.id) startNewDraft();
      setFeedback("Draft deleted.");
      await loadDrafts();
    } catch (deleteError) {
      setFeedback(deleteError instanceof Error ? deleteError.message : "Unable to delete this draft.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    setFeedback("");
    setUploadProgress(0);
    try {
      if (!cloudinaryConfig) {
        setFeedback("Image upload is not configured yet. Please try again shortly.");
        return;
      }
      const imageUrl = await uploadCloudinaryImage(file, cloudinaryConfig, setUploadProgress);
      setForm(current => ({ ...current, imageUrl }));
      setFeedback("Image uploaded.");
    } catch (uploadError) {
      setFeedback(uploadError instanceof Error ? uploadError.message : "Unable to upload this image.");
    } finally {
      setUploadProgress(null);
    }
  }

  if (!open) return null;

  return (
    <div className="about-drafts-overlay" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose(); }}>
      <section className="about-drafts-dialog" role="dialog" aria-modal="true" aria-labelledby="about-drafts-title">
        <div className="about-drafts-header">
          <div>
            <span className="admin-eyebrow">PAGE CONTENT</span>
            <h2 id="about-drafts-title">About page drafts</h2>
            <p>Choose which saved introduction is shown publicly.</p>
          </div>
          <button type="button" className="about-drafts-close" onClick={onClose} aria-label="Close About drafts">×</button>
        </div>

        <div className={`about-drafts-body${drafts.length === 0 ? " about-drafts-empty" : ""}`}>
          <div className="about-drafts-list" aria-live="polite">
            {loading && <WellnessLoading label="About drafts" />}
            {error && <p role="alert">{feedback}</p>}
            {!loading && !error && drafts.length === 0 && <p>No drafts saved yet.</p>}
            {!loading && drafts.map(draft => (
              <article className={`about-draft-card${draft.isPinned ? " about-draft-card-pinned" : ""}`} key={draft.id}>
                <div>
                  <div className="about-draft-card-heading">
                    <h3>{draft.title || "Untitled draft"}</h3>
                    {draft.isPinned && <span className="about-draft-badge">Published</span>}
                  </div>
                  <p>{draft.description}</p>
                </div>
                <div className="about-draft-actions">
                  {!draft.isPinned && <button type="button" onClick={() => void pinDraft(draft)} disabled={saving}>Use on About page</button>}
                  <button type="button" onClick={() => editDraft(draft)} disabled={saving}>Edit</button>
                  <button type="button" onClick={() => void deleteDraft(draft)} disabled={saving}>Delete</button>
                </div>
              </article>
            ))}
          </div>

          <form className="about-draft-editor" onSubmit={event => void save(form.isPinned, event)}>
            <div className="about-draft-editor-heading">
              <h3>{editingId === null ? "New draft" : "Edit draft"}</h3>
              {editingId !== null && <button type="button" onClick={startNewDraft}>New draft</button>}
            </div>
            <label>Title (not required)<input value={form.title} maxLength={280} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
            <label>Description <textarea value={form.description} maxLength={4000} rows={8} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
            <label className="about-image-picker">
              <span>Select an image from your computer</span>
              <input type="file" accept="image/*" onChange={event => void uploadImage(event.target.files?.[0])} />
            </label>
            {uploadProgress !== null && <progress value={uploadProgress} max="100" aria-label={`Image upload ${uploadProgress}%`}>{uploadProgress}%</progress>}
            <label className="about-draft-pin-field"><input type="checkbox" checked={form.isPinned} onChange={event => setForm({ ...form, isPinned: event.target.checked })} /> Publish this draft on the About page</label>
            <div className="about-draft-editor-actions">
              <button className="button" type="submit" disabled={saving || retrySeconds !== null}>{retrySeconds !== null ? `Try again in ${retrySeconds}s` : saving ? "Saving…" : form.isPinned ? "Save and publish" : "Save draft"}</button>
              {!form.isPinned && <button type="button" onClick={() => void save(true)} disabled={saving || retrySeconds !== null}>Save and publish</button>}
            </div>
            {feedback && !error && <p className="about-draft-feedback" role="status">{feedback}</p>}
          </form>
        </div>
      </section>
    </div>
  );
}

export default AboutDraftsOverlay;
