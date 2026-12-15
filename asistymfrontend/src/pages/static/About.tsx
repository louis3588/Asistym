import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageIntro from "../../components/PageIntro";
import WellnessLoading from "../../components/WellnessLoading";
import "../../styles/about.css";

type AboutRecord = {
  id: number;
  subheader: string;
  description?: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  isPublic: boolean;
};

const fallbackDescription =
  "Asistym is built around a simple idea: meaningful change begins with understanding where you are and deciding where you want to go.";

function About() {
  const [records, setRecords] = useState<AboutRecord[]>([]);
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
        if (!response.ok) throw new Error("Unable to load the About page.");
        return response.json() as Promise<AboutRecord[]>;
      })
      .then(data => {
        if (!controller.signal.aborted) setRecords(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecords([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });

    return () => controller.abort();
  }, []);

  return (
    <>
      <PageIntro
        eyebrow="Our Approach"
        title="Simple. Effective. Tried. Tested."
        description="A practical, personal approach to building a life that feels more balanced and intentional."
        aboutAnchors={records.map(record => ({ id: record.id, label: record.subheader }))}
      />
      <section className="section about-section">
        <div className="container about-content">
          <div className="about-passage-list">
            {records.length > 0 ? records.map(record => (
              <article className="about-passage" id={`about-passage-${record.id}`} key={record.id}>
                <span className="eyebrow"><span aria-hidden="true" /> About Asistym</span>
                <h2>{record.subheader}</h2>
                {record.description?.trim() && (
                  <div className="prose">
                    {record.description.split(/\r?\n\s*\r?\n/).filter(Boolean).map((paragraph, index) => (
                      <p key={`${record.id}-${index}`}>{paragraph}</p>
                    ))}
                  </div>
                )}
              </article>
            )) : (
              <article className="about-passage">
                <span className="eyebrow"><span aria-hidden="true" /> The approach</span>
                <h2>About Asistym</h2>
                {!loaded && <WellnessLoading label="About page content" />}
                <div className="prose">
                  <p>{fallbackDescription}</p>
                  <p>Through conversations, reflection and practical goals, the aim is to help you develop the confidence and habits to move forward independently.</p>
                </div>
              </article>
            )}
          </div>
          <div className="about-content-actions">
            <Link className="button" to="/contact">Get in touch</Link>
          </div>
          {/* Keep the fallback loading state available without introducing a blank page during the request. */}
          {!loaded && records.length > 0 && <WellnessLoading label="About page content" />}
        </div>
      </section>
    </>
  );
}

export default About;
