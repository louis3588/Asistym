import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageIntro from "../../components/PageIntro";
import WellnessLoading from "../../components/WellnessLoading";
import "../../styles/about.css";

type AboutRecord = {
  id: number;
  title?: string | null;
  description: string;
  imageUrl?: string | null;
  isPinned: boolean;
  createdAt: string;
};

const fallbackDescription =
  "Asistym is built around a simple idea: meaningful change begins with understanding where you are and deciding where you want to go.";

function About() {
  const [record, setRecord] = useState<AboutRecord | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    const request = fetch("/api/about", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });

    if (!request || typeof (request as Promise<Response>).then !== "function") {
      setLoaded(true);
      return () => controller.abort();
    }

    request
      .then(response => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error("Unable to load the About page.");
        return response.json() as Promise<AboutRecord>;
      })
      .then(data => {
        if (!controller.signal.aborted) setRecord(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecord(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });

    return () => controller.abort();
  }, []);

  const description = record?.description?.trim() || fallbackDescription;
  const hasImage = Boolean(record?.imageUrl?.trim());

  return (
    <>
      <PageIntro
        eyebrow="Our Approach"
        title="Simple. Effective. Tried. Tested."
        description="A practical, personal approach to building a life that feels more balanced and intentional."
        isAboutPage={true}
      />
      {/* make header fit the size of the page no matter device */}
      <section className="section about-section">
        <div className={`container about-content-grid${hasImage ? " about-content-grid-with-image" : ""}`}>
          {hasImage && (
            <div className="about-portrait-wrap">
              <img
                className="about-portrait"
                src={record?.imageUrl ?? ""}
                alt={record?.title?.trim() || "Practitioner portrait"}
                loading="lazy"
              />
            </div>
          )}
          <div className="about-content">
            <span className="eyebrow">
              <span aria-hidden="true" />
              The approach
            </span>
            {record?.title?.trim() && <h2>{record.title.trim()}</h2>}
            {!loaded && <WellnessLoading label="introduction" />}
            <div className="prose">
              {record ? (
                record.description
                  .split(/\r?\n\s*\r?\n/)
                  .filter(Boolean)
                  .map((paragraph, index) => <p key={`${record.id}-${index}`}>{paragraph}</p>)
              ) : (
                <>
                  <p>{description}</p>
                  <p>
                    Through conversations, reflection and practical goals, the aim is to help you develop the confidence and habits to move forward independently.
                  </p>
                </>
              )}
            </div>
            {!record && (
              <div className="notice">
                <strong>Practitioner introduction</strong>
                <p>An approved introduction will appear here when it is ready.</p>
              </div>
            )}
            <Link className="button" to="/contact">Get in touch</Link>
          </div>
        </div>
      </section>
    </>
  );
}

export default About;
