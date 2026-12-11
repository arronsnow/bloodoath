import raw from "../data/guild.json";

export type Role = "Tank" | "Healer" | "Melee" | "Ranged";
export type ClassStatus = "open" | "limited" | "closed";
export type RoadmapState = "done" | "now" | "";
export type SceneName = "orgrimmar" | "cliffs" | "tower" | "azeroth";

export interface SiteSettings {
  /** Set once by claimFirstAdmin; hides the first-run claim prompt for good. */
  adminClaimed?: boolean;
  photoURL?: string | null;
  faction: string;
  realm: string;
  membersSigned: number;
  recruitingOpen: boolean;
  discordUrl: string;
  launch: string;
}

export interface NavLink {
  label: string;
  href: string;
}

export interface HeroCopy {
  pill: string;
  pillLive: string;
  lede: string;
  countdownLabel: string;
  countdownLabelLive: string;
}

export interface SceneMedia {
  mp4: string;
  poster: string;
}

export interface ProgramCard {
  id: string;
  className: string;
  title: string;
  text: string;
  visual?: string;
  image?: string;
  tags?: string[];
  bigStat?: string;
  miniStat?: string;
}

export interface RoadmapStep {
  when: string;
  title: string;
  text: string;
  state: RoadmapState;
}

export type Gender = "male" | "female";

export interface GameRace {
  name: string;
  /** One portrait per gender; the picker shows them as a pair. */
  icons: Record<Gender, string>;
  /** Class names this race can roll. Drives the greying-out in the picker. */
  classes: string[];
}

export interface Profession {
  name: string;
  icon: string;
  /**
   * Secondaries -- Cooking, First Aid, Fishing -- sit outside the two-primary
   * limit, as in the game. Absent means primary.
   */
  kind?: "secondary";
}

export interface ClassSpec {
  name: string;
  role: Role;
  icon: string;
  status: ClassStatus;
}

export interface ClassEntry {
  name: string;
  color: string;
  /** Derived from specs, so the filter and the cards cannot disagree. */
  roles: Role[];
  status: ClassStatus;
  icon: string;
  specs: ClassSpec[];
}

export interface RoleFilter {
  role: Role | "All";
  label: string;
}

export interface NewsItem {
  date: string;
  tag: string;
  title: string;
  hue: number;
  /** Cover picture. Falls back to artwork generated from `hue`. */
  image?: string;
}

export interface Perk {
  title: string;
  text: string;
}

/** [label, group, target]: target is a hash, or "discord". */
export type PaletteItem = [string, string, string];

/** [question, answer] */
export type FaqItem = [string, string];

export interface Guild {
  site: SiteSettings;
  nav: NavLink[];
  hero: HeroCopy;
  media: Record<SceneName, SceneMedia>;
  sceneOrder: SceneName[];
  sceneSeconds: number;
  programs: { heading: string; intro: string; cards: ProgramCard[] };
  roadmapSection: { heading: string; intro: string };
  roadmap: RoadmapStep[];
  recruiting: { heading: string; intro: string; filters: RoleFilter[] };
  classes: ClassEntry[];
  newsSection: {
    heading: string;
    intro: string;
    soonMessage: string;
    emptyTitle: string;
    emptyNote: string;
  };
  news: NewsItem[];
  join: {
    heading: string;
    intro: string;
    perks: Perk[];
    races: GameRace[];
    roles: string[];
    focus: string[];
    professions: Profession[];
  };
  faqSection: { heading: string; intro: string };
  faq: FaqItem[];
  final: { heading: string; text: string; scene: SceneName };
  footer: { notice: string; links: NavLink[] };
  palette: PaletteItem[];
}

export const guild = raw as unknown as Guild;

/** Roles are stored short; the board and the wizard print the long form. */
export const ROLE_LABEL: Record<Role, string> = {
  Tank: "Tank",
  Healer: "Healer",
  Melee: "Melee DPS",
  Ranged: "Ranged DPS",
};

export const STATUS_LABEL: Record<ClassStatus, string> = {
  open: "Open",
  limited: "Limited",
  closed: "Closed",
};
