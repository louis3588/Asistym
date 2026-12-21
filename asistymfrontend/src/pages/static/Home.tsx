import { Link } from "react-router-dom";
import { useEffect, useRef } from "react";
import SectionHeading from "../../components/SectionHeading";
import InteractiveGridWave from "../../components/InteractiveGridWave";
import "../../styles/home.css";

function Home() {
  const page = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!page.current || !("IntersectionObserver" in window) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const items = page.current.querySelectorAll<HTMLElement>(".pillar-card, .discover-card, .journey-steps article, .book-copy, .book-art");
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    items.forEach(item => { item.classList.add("scroll-reveal"); observer.observe(item); });
    return () => { observer.disconnect(); items.forEach(item => item.classList.remove("scroll-reveal", "is-visible")); };
  }, []);

  return (
    <div ref={page} className="home-page">
      <section className="hero home-hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">
              <span aria-hidden="true" />Systemised wellness development
            </span>
            <h1>
              <img className="hero-wordmark" src={`${process.env.PUBLIC_URL}/brand/svg/asistym-header-black.svg`} alt="Asistym" />
            </h1>
            <h2 className="slogan">Build foundations that last</h2>
            <div className="button-area">
              <div className="hero-actions">
                <Link className="button" to="/service">
                  Our Services
                </Link>
                <div className="discovery-slot">
                  <Link className="text-link" to="/contact">
                    Book a Discovery call
                  </Link>
                  <div className="enterprise-button">
                    <Link className="button" to="/contact">Discover Asistym for Enterprise</Link>
                  </div>
                </div>
                <Link className="button" to="/client">
                  Client Portal
                </Link>
              </div>
            </div>
            <div className="hero-caption">
              <span className="caption-line" /> For those ready to make a meaningful change.
            </div>
          </div>
        </div>
        <InteractiveGridWave />
      </section>

      <section className="intro-section section">
        <div className="container intro-grid">
          <div>
            <span className="eyebrow">
              <span aria-hidden="true" />
              Track your growth every step on the way
            </span>
            <h2>
              Lasting change starts with taking care of <em>the basics</em>
            </h2>
          </div>
          <div className="intro-copy">
            <p className="brand-emphasis">
              We teach you how to get <em>really good at it.</em>
            </p>
            <Link className="button" to="/about">
              Get to know Asistym
            </Link>
          </div>
        </div>
      </section>

      <section className="journey-section section">
        <div className="container journey-grid">
          <div>
            <SectionHeading
              eyebrow="Our Approach"
              title={<>A little structure. A lot of <em>possibility.</em></>}
            />
            <Link className="button button-outline" to="/about">
              Discover our approach
            </Link>
          </div>
          <div className="journey-steps">
            <article className="journey-card">
              <p>Your wellness consists of more than your physical and mental health.</p>
            </article>
            <article className="journey-card">
              <p>Our work is built on the idea that there are 7 different pillars of wellbeing that contribute to your overall wellness.</p>
            </article>
            <article className="journey-card">
              <p>When even one area is neglected it can affect everything else. We help people become self sufficient in developing and maintaining all 7 pillars with one simple framework.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="statement-section-wrap">
        <div className="statement-section">
          <div className="container statement-inner">
            <span className="eyebrow">
              <span aria-hidden="true" />
              Progress with purpose
            </span>
            <p>
              It’s not about becoming someone else.
              <br />
              <em>It’s about becoming more yourself.</em>
            </p>
            <Link className="button" to="/contact">
              Start a conversation
            </Link>
          </div>
        </div>
      </section>

      <section className="discover-section section home-discover">
        <div className="container">
          <div className="section-heading-row">
            <SectionHeading
              eyebrow="Keep exploring"
              title="More for your journey."
            />
            <Link className="text-link" to="/blog">
              Visit the blog
            </Link>
          </div>
          <div className="discover-grid">
            <Link className="discover-card discover-journal" to="/blog">
              <span>THE BLOG</span>
              <div>
                <h3>
                  Ideas for a more
                  <br />
                  intentional life.
                </h3>
                <p>Articles and perspectives, coming soon.</p>
                <span className="discover-link">Explore the blog</span>
              </div>
            </Link>
            <Link className="discover-card discover-shop" to="/shop">
              <span>THE ASISTYM SHOP</span>
              <div>
                <h3>
                  Tools for
                  <br />
                  moving forward.
                </h3>
                <p>Books and resources, coming soon.</p>
                <span className="discover-link">Explore the shop</span>
              </div>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Home;
