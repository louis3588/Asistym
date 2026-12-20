import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sendRequest } from "../../api";

export default function ForgotPassword() {
  const [token, setToken] = useState("");
  const [feedback, setFeedback] = useState("");
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (fragment) {
      setToken(fragment);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
  }, []);

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback("");
    const form = event.currentTarget;
    try {
      const data = new FormData(form);
      const response = await sendRequest("/api/auth/forgot-password", "POST", { email: data.get("email") });
      if (!response.ok) throw new Error();
      form.reset();
      setComplete(true);
      setFeedback("If an account exists for that email, we’ve sent a password reset link.");
    } catch {
      setFeedback("We couldn’t process that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    const data = new FormData(event.currentTarget);
    const newPassword = String(data.get("newPassword") ?? "");
    if (newPassword !== data.get("confirmation")) {
      setFeedback("The passwords do not match.");
      return;
    }

    setBusy(true);
    setFeedback("");
    try {
      const response = await sendRequest("/api/auth/reset-password", "POST", { token, newPassword });
      if (!response.ok) throw new Error();
      setToken("");
      setComplete(true);
      setFeedback("Your password has been reset. You can sign in now.");
    } catch {
      setFeedback("This reset link is invalid or has expired. Please request a new one.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section forgot-password-page">
      <div className="container">
        <h1 className="forgot-password-heading">{token ? "Choose a new password" : "Forgot your password?"}</h1>
        {!token && !complete && (
          <form className="enquiry-form forgot-password-form" onSubmit={(event) => void requestReset(event)}>
            <p>Enter your account email and we’ll send a secure reset link if we find a matching account.</p>
            <label>Email <input name="email" type="email" autoComplete="username" required /></label>
            <button className="button book-button" type="submit" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
            <p role="status">{feedback}</p>
          </form>
        )}
        {token && !complete && (
          <form className="enquiry-form forgot-password-form" onSubmit={(event) => void resetPassword(event)}>
            <p>Choose a password between 12 and 256 characters. This link can only be used once.</p>
            <label>New password <input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
            <label>Confirm password <input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={256} required /></label>
            <button className="button book-button" type="submit" disabled={busy}>{busy ? "Resetting…" : "Reset password"}</button>
            <p role="status">{feedback}</p>
          </form>
        )}
        {complete && <div className="forgot-password-complete" role="status"><p>{feedback}</p><div><Link to="/client">Client sign in</Link><Link to="/admin">Administrator sign in</Link></div></div>}
        {!token && !complete && <p className="forgot-password-footer"><Link className="forgot-password-back-link" to="/client">Back to sign in</Link></p>}
      </div>
    </section>
  );
}
