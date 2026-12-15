type CharacterCountFieldProps = {
  label: string;
  name: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
  type?: "text" | "email";
  autoComplete?: string;
  required?: boolean;
  pattern?: string;
  title?: string;
  inputMode?: "text" | "email" | "tel";
  multiline?: boolean;
  rows?: number;
};

function CharacterCountField({
  label,
  name,
  value,
  maxLength,
  onChange,
  type = "text",
  autoComplete,
  required = false,
  pattern,
  title,
  inputMode = "text",
  multiline = false,
  rows = 4,
}: CharacterCountFieldProps) {
  return (
    <label className="character-count-field">
      <span>{label}</span>
      <span className="character-count-control">
        {multiline ? (
          <textarea
            name={name}
            value={value}
            onChange={event => onChange(event.target.value)}
            maxLength={maxLength}
            rows={rows}
            required={required}
            aria-describedby={`${name}-character-count`}
          />
        ) : (
          <input
            name={name}
            type={type}
            value={value}
            onChange={event => onChange(event.target.value)}
            autoComplete={autoComplete}
            maxLength={maxLength}
            required={required}
            pattern={pattern}
            title={title}
            inputMode={inputMode}
            aria-describedby={`${name}-character-count`}
          />
        )}
        <span id={`${name}-character-count`} className="character-count" aria-live="polite">{value.length}/{maxLength}</span>
      </span>
    </label>
  );
}

export default CharacterCountField;
