import {Link} from "react-router-dom";

function PageIntro({
  eyebrow,
  title,
  description,
  isAboutPage
}: {
  eyebrow: string;
  title: string;
  description: string;
  isAboutPage?: boolean;
}) {
  
  const ABOUT_BUTTONS = [
      "Our Founder", "What We've Solved", "Our Framework", "How Asistym Works", "Our Beliefs", "Making Wellness Accessible"
  ]
  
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
      {isAboutPage && (
          <div className="about-page-buttons">
            {/* add anchor */}
            {ABOUT_BUTTONS.map((button, index) => (
                <Link className="button button-outline" key={index} to={`/`}>{button}</Link>
            ))}
          </div>
      )}
    </section>
  );
}


export default PageIntro;
