import type { Countdown as CountdownValue } from "../../lib/useCountdown";
import { useContent } from "../../lib/content";

const UNITS = [
  ["days", "days"],
  ["hours", "hours"],
  ["minutes", "minutes"],
  ["seconds", "seconds"],
] as const;

export default function Countdown({ value }: { value: CountdownValue }) {
  const { hero } = useContent();
  return (
    <div className="countdown" aria-live="off">
      <div className="cd-grid">
        {UNITS.map(([key, unit]) => (
          <div className="cd-cell" key={key}>
            <span className="cd-num">{value[key]}</span>
            <span className="cd-unit">{unit}</span>
          </div>
        ))}
      </div>
      <span className="label">
        <span className="forever-mark" aria-hidden="true" />
        {value.live ? hero.countdownLabelLive : hero.countdownLabel}
      </span>
    </div>
  );
}
