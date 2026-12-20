import { DragEvent, FormEvent, useEffect, useState } from "react";
import { GripVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import { sendRequest } from "../api";
import WellnessLoading from "./WellnessLoading";

type AboutPassage = {
  id: number;
  subheader: string;
  description?: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  isPublic: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
};

const emptyForm = { subheader: "", description: "", isPublic: false };

function AboutDraftsOverlay({ open, onClose }: Props) {
  const [passages, setPassages] = useState<AboutPassage[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [retrySeconds, setRetrySeconds] = useState<number | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);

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

  async function loadPassages() {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch("/api/admin/about/", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error();
      setPassages(await response.json() as AboutPassage[]);
    } catch {
      setError(true);
      setFeedback("Unable to load About page passages. Check your connection and permissions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) void loadPassages();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  function editPassage(passage: AboutPassage) {
    setEditingId(passage.id);
    setForm({
      subheader: passage.subheader,
      description: passage.description ?? "",
      isPublic: passage.isPublic,
    });
    setFeedback("");
  }

  function startNewPassage() {
    setEditingId(null);
    setForm(emptyForm);
    setFeedback("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (retrySeconds !== null || !form.subheader.trim()) {
      setFeedback("Add a subheading before saving the passage.");
      return;
    }

    setSaving(true);
    setFeedback("");
    try {
      const body = {
        subheader: form.subheader,
        description: form.description.trim() || null,
        position: editingId === null ? passages.length : passages.find(item => item.id === editingId)?.position ?? passages.length,
        isPublic: form.isPublic,
      };
      const response = await sendRequest(editingId === null ? "/api/admin/about/" : `/api/admin/about/${editingId}`, editingId === null ? "POST" : "PUT", body);
      if (!response.ok) {
        if (response.status === 503) {
          setFeedback("Sorry, we're really busy at the moment. Please try again in 6 seconds.");
          setRetrySeconds(6);
          return;
        }
        const result = await response.json().catch(() => null) as { error?: string } | null;
        setFeedback(result?.error || "Unable to save this passage.");
        return;
      }
      const successMessage = editingId === null ? "Passage added." : "Passage updated.";
      startNewPassage();
      await loadPassages();
      setFeedback(successMessage);
    } catch {
      setFeedback("Sorry, we're really busy at the moment. Please try again in 6 seconds.");
      setRetrySeconds(6);
    } finally {
      setSaving(false);
    }
  }

  async function togglePublic(passage: AboutPassage) {
    setSaving(true);
    setFeedback("");
    try {
      const response = await sendRequest(`/api/admin/about/${passage.id}`, "PUT", {
        subheader: passage.subheader,
        description: passage.description,
        position: passage.position,
        isPublic: !passage.isPublic,
      });
      if (!response.ok) throw new Error("Unable to update the public status.");
      setFeedback(!passage.isPublic ? "Passage added to the About page." : "Passage hidden from the About page.");
      await loadPassages();
    } catch (toggleError) {
      setFeedback(toggleError instanceof Error ? toggleError.message : "Unable to update the public status.");
    } finally {
      setSaving(false);
    }
  }

  async function reorder(next: AboutPassage[]) {
    const previous = passages;
    setPassages(next.map((item, index) => ({ ...item, position: index })));
    setSaving(true);
    try {
      const response = await sendRequest("/api/admin/about/reorder", "PUT", { ids: next.map(item => item.id) });
      if (!response.ok) throw new Error("Unable to save the passage order.");
      setFeedback("About page order saved.");
    } catch (reorderError) {
      setPassages(previous);
      setFeedback(reorderError instanceof Error ? reorderError.message : "Unable to save the passage order.");
    } finally {
      setSaving(false);
      setDraggedId(null);
    }
  }

  function dropPassage(event: DragEvent<HTMLDivElement>, targetId: number) {
    event.preventDefault();
    if (draggedId === null || draggedId === targetId) return;
    const from = passages.findIndex(item => item.id === draggedId);
    const to = passages.findIndex(item => item.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...passages];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void reorder(next);
  }

  async function deletePassage(passage: AboutPassage) {
    if (!window.confirm(`Delete “${passage.subheader}”?`)) return;
    setSaving(true);
    try {
      const response = await sendRequest(`/api/admin/about/${passage.id}`, "DELETE", {});
      if (!response.ok) throw new Error("Unable to delete this passage.");
      if (editingId === passage.id) startNewPassage();
      setFeedback("Passage deleted.");
      await loadPassages();
    } catch (deleteError) {
      setFeedback(deleteError instanceof Error ? deleteError.message : "Unable to delete this passage.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="about-drafts-overlay" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose(); }}>
      <section className="about-drafts-dialog" role="dialog" aria-modal="true" aria-labelledby="about-drafts-title">
        <div className="about-drafts-header">
          <div>
            <span className="admin-eyebrow">PAGE CONTENT</span>
            <h2 id="about-drafts-title">About page editor</h2>
            <p>Select, write and arrange the passages shown on the About page.</p>
          </div>
          <button type="button" className="about-drafts-close" onClick={onClose} aria-label="Close About page editor"><X size={20} aria-hidden="true" /></button>
        </div>

        <div className={`about-drafts-body${passages.length === 0 ? " about-drafts-empty" : ""}`}>
          <div className="about-drafts-list" aria-live="polite">
            {loading && <WellnessLoading label="About page passages" />}
            {error && <p role="alert">{feedback}</p>}
            {!loading && !error && passages.length === 0 && <p>No passages saved yet. Add the first one on the right.</p>}
            {!loading && !error && passages.length > 0 && (
              <div className="about-passage-sorter" aria-label="About page passage order">
                {passages.map((passage, index) => (
                  <div
                    className={`about-passage-sort-card${passage.isPublic ? " is-public" : ""}`}
                    key={passage.id}
                    draggable={!saving}
                    onDragStart={() => setDraggedId(passage.id)}
                    onDragOver={event => event.preventDefault()}
                    onDrop={event => dropPassage(event, passage.id)}
                  >
                    <button type="button" className="about-passage-drag-handle" aria-label={`Drag ${passage.subheader} into a new position`} title="Drag to reorder"><GripVertical size={19} aria-hidden="true" /></button>
                    <div className="about-passage-sort-content">
                      <div className="about-passage-sort-heading"><span>{index + 1}</span><h3>{passage.subheader}</h3>{passage.isPublic && <span className="about-draft-badge">Public</span>}</div>
                      {passage.description?.trim() ? <p>{passage.description}</p> : <p className="about-passage-empty">No description yet.</p>}
                      <div className="about-draft-actions">
                        <button type="button" onClick={() => void togglePublic(passage)} disabled={saving}>{passage.isPublic ? "Hide from page" : "Show on page"}</button>
                        <button type="button" className="icon-button" onClick={() => editPassage(passage)} disabled={saving} aria-label={`Edit ${passage.subheader}`} title={`Edit ${passage.subheader}`}><Pencil size={17} aria-hidden="true" /></button>
                        <button type="button" className="icon-button delete-action" onClick={() => void deletePassage(passage)} disabled={saving} aria-label={`Delete ${passage.subheader}`} title={`Delete ${passage.subheader}`}><Trash2 size={17} aria-hidden="true" /></button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form className="about-draft-editor" onSubmit={event => void save(event)}>
            <div className="about-draft-editor-heading">
              <div><span className="admin-eyebrow">PASSAGE</span><h3>{editingId === null ? "Add a passage" : "Edit passage"}</h3></div>
              {editingId !== null && <button type="button" onClick={startNewPassage}>New passage</button>}
            </div>
            <label>Subheading<input value={form.subheader} maxLength={280} onChange={event => setForm({ ...form, subheader: event.target.value })} /></label>
            <label>Description <span className="about-field-hint">Optional · {form.description.length}/3500</span><textarea value={form.description} maxLength={3500} rows={12} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
            <label className="about-draft-pin-field"><input type="checkbox" checked={form.isPublic} onChange={event => setForm({ ...form, isPublic: event.target.checked })} /> Show this passage on the About page</label>
            <div className="about-draft-editor-actions">
              <button className="button" type="submit" disabled={saving || retrySeconds !== null}>{retrySeconds !== null ? `Try again in ${retrySeconds}s` : saving ? "Saving…" : editingId === null ? "Add passage" : "Save changes"}</button>
              {editingId === null && <button type="button" onClick={startNewPassage} disabled={saving}>Clear</button>}
            </div>
            {feedback && <p className="about-draft-feedback" role="status">{feedback}</p>}
          </form>
        </div>
      </section>
    </div>
  );
}

export default AboutDraftsOverlay;
