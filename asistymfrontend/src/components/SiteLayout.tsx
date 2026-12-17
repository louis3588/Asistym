import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { sendRequest } from "../api";

const navigation = [
  { label: "Home", path: "/" },
  { label: "About", path: "/about" },
  { label: "Services", path: "/services" },
  { label: "Blog", path: "/blog" },
  { label: "Contact Us", path: "/contact" },
];

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Asistym home">
      <span className="brand-symbol"><img src={`${process.env.PUBLIC_URL}/brand/svg/asistym-letter-A-white.svg`} alt="" /></span>
      <img className="brand-wordmark" src={`${process.env.PUBLIC_URL}/brand/svg/asistym-header-white.svg`} alt="" />
    </Link>
  );
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    let latestRequest = 0;
    let requestController: AbortController | null = null;
    const refresh = () => {
      requestController?.abort();
      requestController = new AbortController();
      const request = ++latestRequest;
      void fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store", signal: requestController.signal })
        .then(response => response.ok ? response.json() : null)
        .then(session => { if (active && request === latestRequest) setSignedIn(session?.authenticated === true); })
        .catch(error => { if (active && request === latestRequest && error?.name !== "AbortError") setSignedIn(false); });
    };
    refresh();
    window.addEventListener("asistym:session-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => { active = false; requestController?.abort(); window.removeEventListener("asistym:session-changed", refresh); window.removeEventListener("focus", refresh); };
  }, []);

  async function logout() {
    setSigningOut(true);
    setError("");
    try {
      const response = await sendRequest("/api/auth/logout", "POST", {});
      if (!response.ok) throw new Error();
      setSignedIn(false);
      setMenuOpen(false);
      navigate("/", { replace: true });
    } catch {
      setError("Unable to sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="site-header">
      <div className="header-inner container">
        <Brand />
        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="main-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? "Close" : "Menu"}{" "}
          <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span>
        </button>
        <nav
          id="main-navigation"
          className={menuOpen ? "main-nav is-open" : "main-nav"}
          aria-label="Main navigation"
        >
          {navigation.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            className="button button-small"
            to="/shop"
            onClick={() => setMenuOpen(false)}
          >
            Products
          </Link>
          {signedIn ? <button type="button" className="button button-small nav-logout" disabled={signingOut} onClick={() => void logout()}>
            {signingOut ? "Signing out…" : "Log out"}
          </button> : <Link
              className="button button-small"
              to="/client"
              onClick={() => setMenuOpen(false)}
          >
            Login
          </Link>}
          {error && <span role="alert" className="nav-error">{error}</span>}
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-intro">
          <Brand />
          <p>
            A more intentional approach to wellbeing, built around the life you
            want to lead.
          </p>
        </div>
        <div className="footer-links">
          <div>
            <h2>Explore</h2>
            <Link to="/about">About</Link>
            <Link to="/services">Services</Link>
            <Link to="/blog">Blog</Link>
          </div>
          <div>
            <h2>Connect</h2>
            <Link to="/contact">Get in touch</Link>
            <Link to="/shop">Shop</Link>
          </div>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} Asistym LTD.</span>
        <span>Progress, on your terms.</span>
      </div>
    </footer>
  );
}


export { Header, Footer };
