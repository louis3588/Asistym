import { Link } from "react-router-dom";
import PageIntro from "../../components/PageIntro";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

type Service = {
  name: string;
  label: string;
  text: string;
};

function Services() {
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const services: Service[] = [
    {
      name: "Single consultation",
      label: "PERSONAL DEVELOPMENT",
      text: "A standalone conversation to explore your priorities and what support could look like.",
    },
    {
      name: "One-month programme",
      label: "PERSONAL DEVELOPMENT",
      text: "A flexible month of structured support focused on your personal goals.",
    },
    {
      name: "Three-month commitment",
      label: "PERSONAL DEVELOPMENT",
      text: "A longer commitment with space to build momentum and review your progress.",
    },
    {
      name: "Asistym for Enterprise",
      label: "ENTERPRISE WELLNESS",
      text: "Wellness packages designed to help organisations build healthier, more sustainable foundations for their employees.",
    },
  ];

  useEffect(() => {
    if (!selectedService) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedService(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [selectedService]);
  
  return (
    <>
      <PageIntro
        eyebrow="Our services"
        title="Support that meets you where you are."
        description="Choose a starting point that feels right for your circumstances and goals."
      />
      <section className="section">
        <div className="container">
          <div className="service-grid">
            {services.map((service, index) => (
              <article className={`service-card${index === services.length - 1 ? " service-card-enterprise" : ""}`} key={service.name}>
                <span className="service-label">{service.label}</span>
                <h2>{service.name}</h2>
                <p>{service.text}</p>
                <span className="service-note">
                  Pricing and details to be confirmed
                </span>
                <button className="text-link service-more" type="button" onClick={() => setSelectedService(service)}>
                  Click to find out more
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>
      {selectedService && (
        <div className="service-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) setSelectedService(null); }}>
          <section className="service-modal" role="dialog" aria-modal="true" aria-labelledby="service-modal-title">
            <div className="service-modal-header">
              <div>
                <span className="service-label">{selectedService.label}</span>
                <h2 id="service-modal-title">{selectedService.name}</h2>
              </div>
              <button className="service-modal-close" type="button" onClick={() => setSelectedService(null)} aria-label="Close service details"><X size={20} aria-hidden="true" /></button>
            </div>
            <p className="service-modal-summary">{selectedService.text}</p>
            <div className="service-detail-placeholder">The practitioner will add more details about this service soon.</div>
            <Link className="button" to="/contact" onClick={() => setSelectedService(null)}>Enquire about this service</Link>
          </section>
        </div>
      )}
    </>
  );
}


export default Services;
