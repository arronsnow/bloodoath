import type { Countdown as CountdownValue } from "../../lib/useCountdown";
import { guild } from "../../types/guild";

const UNITS = [
  ["days", "days"],
  ["hours", "hours"],
  ["minutes", "minutes"],
  ["seconds", "seconds"],
] as const;

export default function Countdown({ value }: { value: CountdownValue }) {
  const { hero } = guild;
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
      <span className="label">{value.live ? hero.countdownLabelLive : hero.countdownLabel}</span>
    </div>
  );
}
