type CountryCode = {
  code: string;
  dialCode: string;
  name: string;
};

export const COUNTRY_CODES: CountryCode[] = [
  { code: "GB", dialCode: "+44", name: "United Kingdom" },
  { code: "IE", dialCode: "+353", name: "Ireland" },
  { code: "US", dialCode: "+1", name: "United States" },
  { code: "CA", dialCode: "+1", name: "Canada" },
  { code: "AU", dialCode: "+61", name: "Australia" },
  { code: "NZ", dialCode: "+64", name: "New Zealand" },
  { code: "FR", dialCode: "+33", name: "France" },
  { code: "DE", dialCode: "+49", name: "Germany" },
  { code: "ES", dialCode: "+34", name: "Spain" },
  { code: "IT", dialCode: "+39", name: "Italy" },
  { code: "NL", dialCode: "+31", name: "Netherlands" },
  { code: "ZA", dialCode: "+27", name: "South Africa" },
  { code: "IN", dialCode: "+91", name: "India" },
  { code: "AE", dialCode: "+971", name: "United Arab Emirates" },
];

type PhoneNumberFieldProps = {
  label?: string;
  value: string;
  countryCode: string;
  onChange: (value: string) => void;
  onCountryCodeChange: (value: string) => void;
};

function PhoneNumberField({
  label = "What is the best phone number to reach you on? (optional)",
  value,
  countryCode,
  onChange,
  onCountryCodeChange,
}: PhoneNumberFieldProps) {
  return (
    <div className="phone-number-field">
      <span className="phone-number-label">{label}</span>
      <div className="phone-number-inputs">
        <label>
          <span className="sr-only">Country code</span>
          <select name="phoneCountryCode" value={countryCode} onChange={event => onCountryCodeChange(event.target.value)} aria-label="Country code">
            {COUNTRY_CODES.map(country => (
              <option key={country.code} value={country.code}>
                {country.dialCode} ({country.code})
              </option>
            ))}
          </select>
        </label>
        <label className="phone-number-value">
          <span className="sr-only">Phone number</span>
          <input
            name="phoneNumber"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={value}
            maxLength={24}
            pattern="[0-9+()\s-]{7,24}"
            title="Enter a valid phone number using numbers, spaces, brackets or hyphens."
            aria-describedby="phoneNumber-character-count"
            onChange={event => onChange(event.target.value.replace(/[^0-9+()\s-]/g, ""))}
          />
          <span id="phoneNumber-character-count" className="character-count" aria-live="polite">{value.length}/24</span>
        </label>
      </div>
    </div>
  );
}

export default PhoneNumberField;
