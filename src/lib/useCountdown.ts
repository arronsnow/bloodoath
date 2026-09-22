import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

export interface Countdown {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  /** true once the target has passed — swaps the hero pill and countdown label. */
  live: boolean;
}

function read(target: number): Countdown {
  let d = Math.max(0, target - Date.now());
  const live = d === 0;
  const D = Math.floor(d / 864e5);
  d -= D * 864e5;
  const H = Math.floor(d / 36e5);
  d -= H * 36e5;
  const M = Math.floor(d / 6e4);
  d -= M * 6e4;
  const S = Math.floor(d / 1e3);
  return { days: pad(D), hours: pad(H), minutes: pad(M), seconds: pad(S), live };
}

export function useCountdown(launch: string): Countdown {
  const target = new Date(launch).getTime();
  const [value, setValue] = useState(() => read(target));

  useEffect(() => {
    setValue(read(target));
    const id = setInterval(() => setValue(read(target)), 1000);
    return () => clearInterval(id);
  }, [target]);

  return value;
}
