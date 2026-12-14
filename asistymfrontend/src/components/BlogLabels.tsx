import { X } from "lucide-react";

export type BlogLabel = { id: number; name: string; colour: string };

export default function BlogLabels({ labels, onRemove }: { labels: BlogLabel[]; onRemove?: (id: number) => void }) {
  return <div className="blog-labels">{labels.map(label => <span className="blog-label" key={label.id} style={{ borderColor: label.colour }}><span className="blog-label-dot" style={{ backgroundColor: label.colour }} aria-hidden="true" />{label.name}{onRemove && <button className="blog-label-remove" type="button" aria-label={`Remove ${label.name}`} title={`Remove ${label.name}`} onClick={() => onRemove(label.id)}><X size={13} strokeWidth={2.2} aria-hidden="true" /></button>}</span>)}</div>;
}
