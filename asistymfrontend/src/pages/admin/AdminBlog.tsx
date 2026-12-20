import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { sendRequest } from "../../api";
import BlogLabels, { BlogLabel } from "../../components/BlogLabels";
import WellnessLoading from "../../components/WellnessLoading";

type Post = {
  id: number;
  title: string;
  content: string;
  isPublished: boolean;
  releaseTime: string | null;
  labels: BlogLabel[];
};

type PageView = "loading" | "ready" | "denied" | "error";

function postStatus(post: Post) {
  if (!post.isPublished) return "Draft";
  if (post.releaseTime && new Date(post.releaseTime) > new Date()) return "Scheduled";
  return "Published";
}

function displayDate(value: string | null) {
  if (!value) return "Not scheduled";
  return new Date(value).toLocaleDateString("en-GB", { timeZone: "UTC" });
}

export default function AdminBlog() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [view, setView] = useState<PageView>("loading");
  const [editing, setEditing] = useState<Post | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [labels, setLabels] = useState<BlogLabel[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [editingLabel, setEditingLabel] = useState<BlogLabel | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/blog/", { credentials: "same-origin", cache: "no-store" });
      if (response.status === 401 || response.status === 403) { setView("denied"); return; }
      if (!response.ok) throw new Error();
      setPosts(await response.json());
      const labelResponse = await fetch("/api/admin/blog/labels", { credentials: "same-origin", cache: "no-store" });
      if (!labelResponse.ok) throw new Error();
      setLabels(await labelResponse.json());
      setView("ready");
    } catch { setView("error"); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const release = String(data.get("releaseTime") || "");
    setBusy(true);
    setMessage("");
    try {
      const response = await sendRequest(editing ? `/api/admin/blog/${editing.id}` : "/api/admin/blog/", editing ? "PUT" : "POST", {
        title: data.get("title"), content: data.get("content"),
        isPublished: data.get("publication") === "published",
        releaseTime: release ? new Date(release).toISOString() : null,
        labelIds: selected,
      });
      if (!response.ok) throw new Error();
      form.reset();
      setEditing(null);
      setSelected([]);
      await load();
      setMessage("Blog post saved.");
    } catch { setMessage("Unable to save the blog post. Please try again."); }
    finally { setBusy(false); }
  }

  async function saveLabel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    try {
      const response = await sendRequest(editingLabel ? `/api/admin/blog/labels/${editingLabel.id}` : "/api/admin/blog/labels", editingLabel ? "PUT" : "POST", { name: data.get("name"), colour: data.get("colour") });
      if (!response.ok) throw new Error();
      form.reset();
      setEditingLabel(null);
      await load();
      setMessage("Label saved.");
    } catch { setMessage("Unable to save the label."); }
    finally { setBusy(false); }
  }

  async function removeLabel(label: BlogLabel) {
    if (busy || !window.confirm(`Delete the ${label.name} label? Posts using it will keep their content.`)) return;
    setBusy(true);
    try {
      const response = await sendRequest(`/api/admin/blog/labels/${label.id}`, "DELETE", {});
      if (!response.ok) throw new Error();
      setSelected(previous => previous.filter(id => id !== label.id));
      if (editingLabel?.id === label.id) setEditingLabel(null);
      await load();
      setMessage("Label deleted.");
    } catch { setMessage("Unable to delete the label."); }
    finally { setBusy(false); }
  }

  async function remove(post: Post) {
    if (busy || !window.confirm(`Delete “${post.title}”?`)) return;
    setBusy(true);
    try {
      const response = await sendRequest(`/api/admin/blog/${post.id}`, "DELETE", {});
      if (!response.ok) throw new Error();
      if (editing?.id === post.id) setEditing(null);
      await load();
      setMessage("Blog post deleted.");
    } catch { setMessage("Unable to delete the blog post."); }
    finally { setBusy(false); }
  }

  function beginEditing(post: Post) {
    setEditing(post);
    setSelected((post.labels || []).map(label => label.id));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const workspaceClass = posts.length ? "admin-blog-workspace has-posts" : "admin-blog-workspace is-empty";

  return <section className="section admin-area admin-blog-page"><div className="container">
    <Link to="/admin" className="admin-back-link">← Admin dashboard</Link>
    <div className="admin-blog-heading"><div><span className="admin-eyebrow">Page content</span><h1 className="admin-blog-title">Manage blog</h1><p>Shape the ideas and guidance your clients can discover.</p></div><button className="blog-label-trigger" type="button" onClick={() => setLabelsOpen(true)}><Plus size={17} aria-hidden="true" /> Manage labels</button></div>

    {view === "loading" && <WellnessLoading label="blog content" />}
    {view === "denied" && <p className="dashboard-feedback-error">Administrator access is required. <Link to="/admin">Sign in</Link></p>}
    {view === "error" && <p className="dashboard-feedback-error" role="alert">Unable to load posts.</p>}
    {view === "ready" && <>
      <div className={workspaceClass}>
        <aside className="blog-composer-aside">
          <div className="blog-panel-heading"><div><span className="admin-eyebrow">{editing ? "Refine your story" : "New article"}</span><h2>{editing ? "Edit post" : "Create post"}</h2></div>{editing && <button className="icon-button subtle" type="button" aria-label="Cancel editing" title="Cancel editing" onClick={() => { setEditing(null); setSelected([]); }}><X size={17} aria-hidden="true" /></button>}</div>
          <form key={editing?.id ?? "new"} className="blog-composer-form" onSubmit={(event) => void save(event)}>
            <label className="blog-field-full">Title<input name="title" defaultValue={editing?.title} maxLength={128} required /></label>
            <label className="blog-field-full">Article content<textarea name="content" defaultValue={editing?.content} rows={11} maxLength={8192} required /></label>
            <div className="blog-form-grid">
              <fieldset className="blog-label-field"><legend>Labels</legend><BlogLabels labels={labels.filter(label => selected.includes(label.id))} onRemove={id => setSelected(previous => previous.filter(value => value !== id))} /><div className="blog-label-field-actions"><button className="blog-inline-action" type="button" onClick={() => setLabelsOpen(true)}><Plus size={14} aria-hidden="true" /> Add a label</button><label htmlFor="label-picker">Or choose your own<select id="label-picker" aria-label="Add label" value="" onChange={event => { const id = Number(event.target.value); if (id && !selected.includes(id)) setSelected(previous => [...previous, id]); }}><option value="">Choose a label</option>{labels.filter(label => !selected.includes(label.id)).map(label => <option key={label.id} value={label.id}>{label.name}</option>)}</select></label></div></fieldset>
              <label>Visibility<select name="publication" defaultValue={editing?.isPublished ? "published" : "draft"}><option value="draft">Draft</option><option value="published">Publish</option></select></label>
            </div>
            <label className="blog-field-full">Publication date and time <input name="releaseTime" type="datetime-local" defaultValue={editing?.releaseTime ? new Date(new Date(editing.releaseTime).getTime() - new Date(editing.releaseTime).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""} /></label>
            <p className="blog-form-hint">Leave the date empty to publish immediately. A future date schedules publication automatically.</p>
            <button className="button book-button" disabled={busy}>{editing ? "Save changes" : "Save post"}</button>
          </form>
        </aside>

        <section className="blog-posts-panel" aria-labelledby="all-posts-heading">
          <div className="blog-panel-heading"><div><span className="admin-eyebrow">Your library</span><h2 id="all-posts-heading">All posts</h2></div><span className="blog-post-count">{posts.length} {posts.length === 1 ? "post" : "posts"}</span></div>
          {posts.length === 0 ? <div className="blog-empty-state"><span className="blog-empty-mark" aria-hidden="true">✦</span><h3>No posts yet</h3><p>Your first article will appear here once you save it.</p></div> : <div className="blog-table-scroll"><table className="blog-post-table"><caption className="sr-only">All blog posts</caption><thead><tr><th scope="col">Post</th><th scope="col">Labels</th><th scope="col">Visibility</th><th scope="col">Published</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{posts.map(post => <tr key={post.id}><th scope="row"><strong>{post.title}</strong><span>{post.content.slice(0, 92)}{post.content.length > 92 ? "…" : ""}</span></th><td><BlogLabels labels={post.labels || []} /></td><td><span className={`blog-status blog-status-${postStatus(post).toLowerCase()}`}>{postStatus(post)}</span></td><td><time>{displayDate(post.releaseTime)}</time></td><td><div className="blog-row-actions"><button className="icon-button edit-action" type="button" aria-label={`Edit ${post.title}`} title={`Edit ${post.title}`} onClick={() => beginEditing(post)}><Pencil size={17} aria-hidden="true" /></button><button className="icon-button delete-action" type="button" aria-label={`Delete ${post.title}`} title={`Delete ${post.title}`} disabled={busy} onClick={() => void remove(post)}><Trash2 size={17} aria-hidden="true" /></button></div></td></tr>)}</tbody></table></div>}
        </section>
      </div>
      <p role="status" className="blog-feedback">{message}</p>
    </>}
  </div>

  {labelsOpen && <div className="blog-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setLabelsOpen(false); }}><section className="blog-label-modal" role="dialog" aria-modal="true" aria-labelledby="manage-labels-heading"><div className="blog-modal-heading"><div><span className="admin-eyebrow">Organisation</span><h2 id="manage-labels-heading">Manage labels</h2></div><button className="icon-button subtle" type="button" aria-label="Close manage labels" title="Close" onClick={() => { setLabelsOpen(false); setEditingLabel(null); }}><X size={19} aria-hidden="true" /></button></div><form className="blog-label-form" key={editingLabel?.id ?? "new-label"} onSubmit={event => void saveLabel(event)}><label>Label name<input name="name" maxLength={64} defaultValue={editingLabel?.name} required /></label><label>Colour<input name="colour" type="color" defaultValue={editingLabel?.colour || "#28744a"} required /></label><div className="blog-label-form-actions"><button className="button book-button" disabled={busy}>{editingLabel ? "Save changes" : "Create label"}</button>{editingLabel && <button type="button" onClick={() => setEditingLabel(null)}>Cancel</button>}</div></form><div className="blog-label-list">{labels.length === 0 ? <p className="blog-form-hint">No labels yet. Create one above.</p> : labels.map(label => <div className="blog-label-management-row" key={label.id}><BlogLabels labels={[label]} /><div className="blog-row-actions"><button className="icon-button edit-action" type="button" aria-label={`Edit ${label.name}`} title={`Edit ${label.name}`} onClick={() => setEditingLabel(label)}><Pencil size={17} aria-hidden="true" /></button><button className="icon-button delete-action" type="button" aria-label={`Delete ${label.name}`} title={`Delete ${label.name}`} disabled={busy} onClick={() => void removeLabel(label)}><Trash2 size={17} aria-hidden="true" /></button></div></div>)}</div></section></div>}
  </section>;
}
