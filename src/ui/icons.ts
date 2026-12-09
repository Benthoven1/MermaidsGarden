// Glyphs for the filter options. The data layer (lib/filters) names options; the UI draws them.
import type { LucideIcon } from "lucide-react";
import {
  Bean, Cherry, Clover, Flower, Flower2, Grape, Infinity as Ever, Leaf, LeafyGreen, Repeat, Repeat1, Shrub,
  Sprout, Sun, TreeDeciduous, TreePine, Trees, Wheat, Snowflake, Mountain, Ban, Hexagon, Sparkle,
} from "lucide-react";
import {
  GROWTH_FORMS, GROUPS_OPTIONS, LIFESPAN_OPTIONS, SEASON_OPTIONS,
  type GrowthFormKey, type GroupKey, type LifespanKey, type SeasonKey,
} from "../lib/filters";
import type { Option } from "./kit";

const FORM_ICON: Record<GrowthFormKey, LucideIcon> = {
  trees: TreeDeciduous, shrubs: Shrub, herbs: Flower, graminoids: Wheat, vines: Grape, succulents: Hexagon,
};
const GROUP_ICON: Record<GroupKey, LucideIcon> = {
  flowering: Flower2, monocots: Sprout, orchids: Sparkle, cone: TreePine, ferns: Leaf, lycophytes: LeafyGreen, mosses: Clover,
};
const SEASON_ICON: Record<SeasonKey, LucideIcon> = {
  flowering: Flower2, budding: Bean, fruiting: Cherry, leafout: Sprout, fallcolor: Leaf, leafless: Ban, evergreen: Trees, deciduous: TreeDeciduous,
};
const LIFE_ICON: Record<LifespanKey, LucideIcon> = { annual: Repeat1, biennial: Repeat, perennial: Ever };

const withIcons = <K extends string>(opts: { key: K; label: string; hint: string }[], icons: Record<K, LucideIcon>): Option<K>[] =>
  opts.map((o) => ({ ...o, icon: icons[o.key] }));

export const FORM_OPTS = withIcons(GROWTH_FORMS, FORM_ICON);
export const GROUP_OPTS = withIcons(GROUPS_OPTIONS, GROUP_ICON);
export const SEASON_OPTS = withIcons(SEASON_OPTIONS, SEASON_ICON);
export const LIFE_OPTS = withIcons(LIFESPAN_OPTIONS, LIFE_ICON);

/** The map's details: one glyph each, used in the lens bar, the layer picker and the legend. */
export const LENS_ICON = { hardiness: Snowflake, soil: Mountain, plants: Flower2, none: Ban, sun: Sun } as const;
