import { ALL_ZONES } from "../lib/hardiness";

/** Zones 1 to 13 with the plant's range in the zone colours and the place's zone marked with a line. */
export default function ZoneBar({ min, max, here }: { min: number; max: number; here?: number | null }) {
  const nums = Array.from({ length: 13 }, (_, i) => i + 1);
  return (
    <div className="zonebar" role="img" aria-label={`Hardy in zones ${min} to ${max}${here ? `; this place is zone ${here}` : ""}`}>
      <div className="zonebar-track">
        {nums.map((n) => {
          const inRange = n >= min && n <= max;
          return (
            <span key={n} className={inRange ? "in" : ""} style={inRange ? { background: ALL_ZONES[(n - 1) * 2].color } : undefined}>{n}</span>
          );
        })}
        {here != null && here >= 1 && here <= 13 && <span className="zonebar-here" style={{ left: `${((here - 0.5) / 13) * 100}%` }} />}
      </div>
      <div className="zonebar-legend">
        <span>Hardy in zones {min} to {max}</span>
        {here != null && <span className={here >= min && here <= max ? "t-good" : "t-bad"}>{here >= min && here <= max ? `Fits zone ${here}` : `Not hardy in zone ${here}`}</span>}
      </div>
    </div>
  );
}
