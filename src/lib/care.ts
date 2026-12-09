// Care guide for a library plant, written from its attributes.
import {
  type Plant, growthForm, lifespan, leafHabit, LEAF_LABEL, LIFESPAN_LABEL, GROWTH_FORM_LABEL, REGION_NAMES,
} from "../data/plants";
import { monthRange } from "./design";
import { FROST_DATES } from "./hardiness";

export interface CareSection {
  title: string;
  text: string;
}

const SUN_TEXT = {
  full: "full sun (6+ hours of direct sun)",
  part: "part shade (3–6 hours, ideally morning sun)",
  shade: "shade (under 3 hours of direct sun)",
};

export function careGuide(p: Plant, zone?: number): CareSection[] {
  const form = growthForm(p);
  const life = lifespan(p);
  const sections: CareSection[] = [];
  sections.push({ title: "Light", text: `Best in ${p.sun.map((s) => SUN_TEXT[s]).join(", or ")}.` });
  const water = {
    low: "Drought tolerant once established. Water weekly for the first season, then only in long dry spells. Overwatering is the bigger risk.",
    medium: "Keep evenly moist: about 1 in. of water a week, more in heat. A 2–3 in. mulch layer holds moisture.",
    high: "Needs consistently moist soil and tolerates wet spots; good for rain gardens and pond edges. Don't let it dry out.",
  }[p.water];
  sections.push({ title: "Water", text: water });
  sections.push({
    title: "Soil",
    text: `Prefers pH ${p.ph[0]}–${p.ph[1]} and ${p.soils.join(", ")} soil. ` +
      (p.ph[1] <= 6 ? "Needs acidic soil; amend with elemental sulfur and pine-needle or oak-leaf mulch if your pH is higher. " : "") +
      (p.ph[0] >= 6.5 ? "Prefers sweet (neutral to alkaline) soil; add garden lime if yours is acidic. " : "") +
      (p.soils.includes("clay") ? "" : "Struggles in heavy clay: plant on a slight mound or amend with compost and grit."),
  });
  const plantTime =
    life === "annual"
      ? zone
        ? `Sow or set out after your last frost (around ${FROST_DATES[Math.min(13, Math.max(1, zone))][0]} in zone ${zone}).`
        : "Sow or set out after the last spring frost."
      : form === "tree" || form === "shrub"
        ? "Plant in fall or early spring. Dig the hole 2–3× as wide as the root ball but no deeper, and keep the root flare at grade."
        : p.type === "bulb"
          ? "Plant bulbs in fall, two to three times as deep as the bulb is tall."
          : "Plant in spring or early fall so roots establish before summer heat or winter cold.";
  sections.push({ title: "Planting", text: `${plantTime} Space ${Math.round(((p.spread[0] + p.spread[1]) / 2) * 12)} in. apart; mature size ${p.height[0]}–${p.height[1]} ft tall × ${p.spread[0]}–${p.spread[1]} ft wide.` });
  let winter: string;
  if (life === "annual") winter = "Completes its life in one season. Let some seed ripen if you want volunteers next year.";
  else if (zone != null && zone < p.zones[0]) winter = `Not reliably hardy in zone ${zone} (needs ${p.zones[0]}+). Grow it in a container you can bring in, or treat it as an annual.`;
  else if (zone != null && zone > p.zones[1]) winter = `Zone ${zone} is warmer than it likes (zones ${p.zones[0]}–${p.zones[1]}); it may lack the winter chill it needs and decline in summer heat.`;
  else winter = `Hardy in zones ${p.zones[0]}–${p.zones[1]}. ` + (leafHabit(p) === "herbaceous" ? "Dies back to the ground in winter; leave stems standing for overwintering insects and cut back in early spring." : leafHabit(p) === "evergreen" ? "Keeps its leaves in winter; water before the ground freezes to prevent winter burn." : "");
  sections.push({ title: "Winter", text: winter });
  sections.push({ title: "Gardener's tip", text: p.tip });
  return sections;
}

export function plantFacts(p: Plant): { label: string; value: string }[] {
  return [
    { label: "Growth form", value: GROWTH_FORM_LABEL[growthForm(p)] },
    { label: "Lifespan", value: LIFESPAN_LABEL[lifespan(p)] },
    { label: "Leaves", value: LEAF_LABEL[leafHabit(p)] },
    { label: "Zones", value: `${p.zones[0]}–${p.zones[1]}` },
    { label: "Size", value: `${p.height[0]}–${p.height[1]} ft tall` },
    { label: p.show === "flowers" ? "Blooms" : "Color", value: monthRange(p.months) },
    { label: "Native to", value: p.native.length ? p.native.map((r) => REGION_NAMES[r]).join(", ") : p.origin ?? "Not native" },
  ];
}
