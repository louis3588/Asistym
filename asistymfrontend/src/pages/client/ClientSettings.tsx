import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowLeft, MapPin, Trash2, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { sendRequest } from "../../api";
import { CloudinaryConfig, getBuildCloudinaryConfig, uploadCloudinaryImage } from "../../cloudinary";
import WellnessLoading from "../../components/WellnessLoading";

type ClientProfile = {
  id: number;
  firstName: string;
  lastName: string | null;
  email: string;
  phoneNumber: string;
  city: string;
  dateOfBirth: string | null;
  profileImageUrl: string;
  isProfileComplete: boolean;
};

type View = "loading" | "ready" | "login" | "error";

function dateInputValue(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

function displayName(profile: ClientProfile): string {
  return [profile.firstName, profile.lastName].filter(Boolean).join(" ");
}

function initials(profile: ClientProfile): string {
  const names = [profile.firstName, profile.lastName].filter((value): value is string => Boolean(value));
  return names.map(value => value[0]).join("").slice(0, 2).toUpperCase();
}

export default function ClientSettings() {
  const [view, setView] = useState<View>("loading");
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [city, setCity] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [profileImageUrl, setProfileImageUrl] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [cloudinaryConfig, setCloudinaryConfig] = useState<CloudinaryConfig | null>(getBuildCloudinaryConfig());
  const [imageProgress, setImageProgress] = useState<number | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const imagePreview = useMemo(() => selectedImage ? URL.createObjectURL(selectedImage) : profileImageUrl, [selectedImage, profileImageUrl]);

  useEffect(() => () => {
    if (selectedImage && imagePreview.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
  }, [imagePreview, selectedImage]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/client/profile/", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (response.status === 401 || response.status === 403) {
          setView("login");
          return;
        }
        if (!response.ok) throw new Error();
        const result = await response.json() as ClientProfile;
        setProfile(result);
        setCity(result.city || "");
        setDateOfBirth(dateInputValue(result.dateOfBirth));
        setProfileImageUrl(result.profileImageUrl || "");
        setView("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setView("error"); });
    return () => controller.abort();
  }, []);

  async function loadCloudinaryConfig(): Promise<CloudinaryConfig | null> {
    if (cloudinaryConfig) return cloudinaryConfig;
    const response = await fetch("/api/client/profile/cloudinary-config", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return null;
    const result = await response.json() as { configured?: boolean; cloudName?: string; uploadPreset?: string };
    if (!result.configured || !result.cloudName || !result.uploadPreset) return null;
    const config = { cloudName: result.cloudName, uploadPreset: result.uploadPreset };
    setCloudinaryConfig(config);
    return config;
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || busy) return;
    setBusy(true);
    setFeedback("");
    setImageProgress(null);
    try {
      let imageUrl = profileImageUrl;
      if (selectedImage) {
        const config = await loadCloudinaryConfig();
        if (!config) throw new Error("picture_unavailable");
        imageUrl = await uploadCloudinaryImage(selectedImage, config, setImageProgress);
      }
      const response = await sendRequest("/api/client/profile/", "PUT", {
        city,
        dateOfBirth: dateOfBirth ? new Date(`${dateOfBirth}T00:00:00.000Z`).toISOString() : null,
        profileImageUrl: imageUrl,
      });
      if (!response.ok) throw new Error("save_failed");
      const result = await response.json() as ClientProfile;
      setProfile(result);
      setCity(result.city || "");
      setDateOfBirth(dateInputValue(result.dateOfBirth));
      setProfileImageUrl(result.profileImageUrl || "");
      setSelectedImage(null);
      setFeedback("Your profile has been saved.");
    } catch (error) {
      setFeedback(error instanceof Error && error.message === "picture_unavailable"
        ? "Profile pictures are not available right now. You can save the rest of your profile."
        : "We could not save your profile. Please try again.");
    } finally {
      setBusy(false);
      setImageProgress(null);
    }
  }

  function chooseImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      setFeedback("Choose an image smaller than 10 MB.");
      event.target.value = "";
      return;
    }
    setFeedback("");
    setSelectedImage(file);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation || locationBusy) {
      setFeedback("Location is not available in this browser.");
      return;
    }
    setLocationBusy(true);
    setFeedback("Finding your city…");
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const query = new URLSearchParams({ format: "jsonv2", zoom: "10", addressdetails: "1", lat: String(position.coords.latitude), lon: String(position.coords.longitude) });
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`, { headers: { Accept: "application/json", "Accept-Language": "en-GB" } });
        if (!response.ok) throw new Error();
        const result = await response.json() as { address?: Record<string, string> };
        const address = result.address || {};
        const locatedCity = address.city || address.town || address.village || address.municipality || address.county;
        if (!locatedCity) throw new Error();
        setCity(locatedCity);
        setFeedback("City found. Save your profile when you are ready.");
      } catch {
        setFeedback("We could not identify your city from that location. Enter it manually instead.");
      } finally {
        setLocationBusy(false);
      }
    }, () => {
      setLocationBusy(false);
      setFeedback("Location permission was not granted. Enter your city manually instead.");
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  }

  return <section className="section client-settings-page"><div className="container">
    <Link className="client-settings-back" to="/client"><ArrowLeft size={16} aria-hidden="true" /> Back to your portal</Link>
    {view === "loading" && <WellnessLoading label="your profile" />}
    {view === "error" && <div className="client-settings-message" role="alert"><p>We could not load your profile. Please try again.</p><button type="button" onClick={() => window.location.reload()}>Try again</button></div>}
    {view === "login" && <div className="client-settings-message"><p>Please sign in to manage your profile.</p><Link to="/client">Go to your portal</Link></div>}
    {view === "ready" && profile && <>
      <header className="client-settings-heading"><div><span className="client-portal-eyebrow">Your profile</span><h1>Profile settings</h1><p>Keep the details your practitioner uses to support you up to date.</p></div><div className="client-profile-avatar" aria-label={profileImageUrl ? `${displayName(profile)} profile picture` : `${displayName(profile)} initials`}>{imagePreview ? <img src={imagePreview} alt="" /> : <span>{initials(profile)}</span>}</div></header>
      {!profile.isProfileComplete && <aside className="client-settings-welcome" role="status"><strong>Finish setting up your account</strong><p>Add your city and date of birth below. These details help your practitioner tailor your programme. Your profile picture is optional.</p></aside>}
      <form className="client-settings-card" onSubmit={event => void saveProfile(event)}>
        <section className="client-settings-identity" aria-labelledby="identity-heading"><div><span className="client-settings-label">Account</span><h2 id="identity-heading">Your details</h2></div><div className="client-settings-readonly-grid"><div><span>Name</span><strong>{displayName(profile)}</strong></div><div><span>Email</span><strong>{profile.email}</strong></div><div><span>Phone</span><strong>{profile.phoneNumber || "Not added"}</strong></div></div></section>
        <div className="client-settings-form-grid"><label>City<input value={city} onChange={event => setCity(event.target.value)} maxLength={128} placeholder="e.g. Cardiff" /></label><button type="button" className="client-location-button" onClick={useCurrentLocation} disabled={locationBusy}><MapPin size={17} aria-hidden="true" /> {locationBusy ? "Finding your city…" : "Use my location"}</button><label>Date of birth<input type="date" value={dateOfBirth} onChange={event => setDateOfBirth(event.target.value)} max={new Date().toISOString().slice(0, 10)} /></label></div>
        <section className="client-settings-photo" aria-labelledby="photo-heading"><div><span className="client-settings-label">Optional</span><h2 id="photo-heading">Profile picture</h2><p>Use a clear image so your practitioner can recognise your account.</p></div><div className="client-settings-photo-actions"><label className="client-image-picker"><Upload size={17} aria-hidden="true" /> Choose an image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseImage} /></label>{profileImageUrl && <button type="button" className="client-remove-image" onClick={() => { setProfileImageUrl(""); setSelectedImage(null); }}><Trash2 size={16} aria-hidden="true" /> Remove picture</button>}</div>{imageProgress !== null && <div className="client-image-progress" role="status"><span>Uploading picture</span><progress max="100" value={imageProgress}>{imageProgress}%</progress></div>}</section>
        <footer className="client-settings-footer"><p role="status">{feedback}</p><button className="button book-button" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button></footer>
      </form>
      <p className="client-location-attribution">Location lookup uses <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> when you choose to use your location.</p>
    </>}
  </div></section>;
}
