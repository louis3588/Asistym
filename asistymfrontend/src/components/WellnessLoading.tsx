import {
  BicepsFlexed,
  Brain,
  HeartHandshake,
  PoundSterling,
  Repeat2,
  UsersRound,
  Utensils,
} from "lucide-react";

const wellnessIcons = [
  BicepsFlexed,
  Utensils,
  UsersRound,
  HeartHandshake,
  Brain,
  Repeat2,
  PoundSterling,
];

export default function WellnessLoading({ label }: { label: string }) {
  return (
    <div className="wellness-loading" role="status" aria-live="polite">
      <span className="wellness-loading-spinner" aria-hidden="true" />
      <span className="wellness-loading-label">Loading {label}</span>
      <div className="wellness-loading-icons" aria-hidden="true">
        {wellnessIcons.map((Icon, index) => (
          <span className="wellness-loading-icon" key={index}>
            <Icon size={17} strokeWidth={1.8} />
          </span>
        ))}
      </div>
    </div>
  );
}
