import { Link } from "react-router-dom";

type AboutAnchor = {
  id: number;
  label: string;
};

function PageIntro({
  eyebrow,
  title,
  description,
  aboutAnchors,
}: {
  eyebrow: string;
  title: string;
  description: string;
  aboutAnchors?: AboutAnchor[];
}) {
  return (
    <section className="page-intro">
      <div className="container">
        <span className="eyebrow">
          <span aria-hidden="true" />
          {eyebrow}
        </span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {aboutAnchors && aboutAnchors.length > 0 && (
        <nav className="about-page-buttons" aria-label="About page sections">
          {aboutAnchors.map(anchor => (
            <a className="button button-outline" key={anchor.id} href={`#about-passage-${anchor.id}`}>
              {anchor.label}
            </a>
          ))}
        </nav>
      )}
    </section>
  );
}


export default PageIntro;
