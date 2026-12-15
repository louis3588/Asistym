import { FormEvent, useState } from "react";
import PageIntro from "../../components/PageIntro";
import PhoneNumberField, { COUNTRY_CODES } from "../../components/PhoneNumberField";
import CharacterCountField from "../../components/CharacterCountField";
import { sendRequest } from "../../api";

function Contact() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [isEnterpriseEnquiry, setIsEnterpriseEnquiry] = useState<boolean>(false);
  const [hasConsent, setHasConsent] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneCountryCode, setPhoneCountryCode] = useState("GB");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const enteredPhoneNumber = String(data.get("phoneNumber") ?? "").trim();
    const country = COUNTRY_CODES.find(item => item.code === data.get("phoneCountryCode"));
    setState("sending");
    
    try {
      const response = await sendRequest("/api/enquiries", "POST", {
        name: data.get("name"),
        email: data.get("email"),
        phoneNumber: enteredPhoneNumber ? `${country?.dialCode ?? "+44"} ${enteredPhoneNumber}` : null,
        service: Number(data.get("service")),
        message: data.get("message"),
        consent: data.has("consent"),
        website: data.get("website"),
      });

      if (!response.ok) throw new Error("Submission failed");
      form.reset();
      setHasConsent(false);
      setIsEnterpriseEnquiry(false);
      setName("");
      setEmail("");
      setPhoneNumber("");
      setPhoneCountryCode("GB");
      setMessage("");
      setState("sent");
    } catch {
      setState("error");
    }
  }

  const nameLabel = isEnterpriseEnquiry ? "What is your business’s name?" : "What should we call you?";
  return (
    <>
      <PageIntro eyebrow="Get in touch" title="Let’s start a conversation." description="Tell us a little about what you would like to work towards." />
      <section className="section">
        <div className="container content-grid contact-grid">
          <div>
            <h2>No perfect words <em>required.</em></h2>
            <p className="muted">Your enquiry will be reviewed by the practitioner, who can contact you by email or phone. Please avoid sharing sensitive personal or medical details at this stage.</p>
          </div>
          <form className="enquiry-form" onSubmit={submit}>
            <label htmlFor="service-product">Which service would you like to explore?
              <select
                  id="service-product"
                  name="service"
                  required
                  defaultValue=""
                  onChange={event => setIsEnterpriseEnquiry(event.target.value === "3")}
              >
                <option value="" disabled>Select a service</option>
                <option value="4">Single consultation</option>
                <option value="0">1 Month Rolling</option>
                <option value="1">3 Month Rolling</option>
                <option value="2">6 Month Commitment</option>
                <option value="3">Asistym for Enterprise</option>
              </select>
            </label>
            <CharacterCountField label={nameLabel} name="name" value={name} onChange={setName} maxLength={120} autoComplete="name" required />
            <CharacterCountField
              label="What is your email address?"
              name="email"
              value={email}
              onChange={setEmail}
              maxLength={254}
              type="email"
              inputMode="email"
              autoComplete="email"
              pattern="[^\s@]+@[^\s@]+\.[^\s@]+"
              title="Enter an email address containing an @ symbol, such as hello@example.com."
              required
            />
            <PhoneNumberField value={phoneNumber} countryCode={phoneCountryCode} onChange={setPhoneNumber} onCountryCodeChange={setPhoneCountryCode} />
            <CharacterCountField label="What would you like to tell us?" name="message" value={message} onChange={setMessage} maxLength={2000} multiline rows={4} required />
            <div className="honeypot" aria-hidden="true"><label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            <label className="check-label"><input type="checkbox" name="consent" required checked={hasConsent} onChange={event => setHasConsent(event.target.checked)} /> I agree to Asistym using these details to respond to my enquiry.</label>
            <button className="button book-button enquiry-submit" type="submit" disabled={state === "sending" || !hasConsent}>{state === "sending" ? "Sending…" : "Send enquiry"}</button>
            <p role="status" aria-live="polite">{state === "sent" ? "Thank you. Your enquiry has been received." : state === "error" ? "Your enquiry could not be sent. Please try again later." : ""}</p>
          </form>
        </div>
      </section>
    </>
  );
}

export default Contact;
