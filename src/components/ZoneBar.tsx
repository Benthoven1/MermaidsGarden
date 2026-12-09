import { ALL_ZONES } from "../lib/hardiness";

/** Zones 1-13 with the plant's range highlighted and the user's zone marked. */
export default function ZoneBar({ min, max, here }: { min: number; max: number; here?: number | null }) {
  const nums = Array.from({ length: 13 }, (_, i) => i + 1);
  return (
    <div className="zonebar" aria-label={`Hardy in zones ${min} to ${max}${here ? `; your zone is ${here}` : ""}`}>
      {nums.map((n) => {
        const inRange = n >= min && n <= max;
        const color = ALL_ZONES[(n - 1) * 2].color;
        return (
          <span key={n} className={`zb ${inRange ? "in" : ""} ${here === n ? "here" : ""}`} style={inRange ? { background: color } : undefined}>
            {n}
            {here === n && <span className="zb-pin">You</span>}
          </span>
        );
      })}
    </div>
  );
}
