import { useState } from "react";
import { useContent } from "../../lib/content";
import type { Gender } from "../../types/guild";

export interface Declared {
  firstName: string;
  lastName: string;
  race: string;
  gender: Gender;
  className: string;
  spec: string;
  professions: string[];
}

export const blankCharacter: Declared = {
  firstName: "",
  lastName: "",
  race: "",
  gender: "male",
  className: "",
  spec: "",
  professions: [],
};

/**
 * Read whatever is stored, tolerating a missing or half-filled record.
 *
 * Also reads the single `name` the first version of this wrote, before Forever
 * turned out to use a first and a last name. Whatever was in it was a first
 * name, so that is where it lands.
 */
export const toDeclared = (raw: unknown): Declared => {
  const c = (raw ?? {}) as Partial<Declared> & { name?: string };
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    firstName: str(c.firstName) || str(c.name),
    lastName: str(c.lastName),
    race: str(c.race),
    // Records written before the portraits came in pairs have no gender.
    gender: c.gender === "female" ? "female" : "male",
    className: str(c.className),
    spec: str(c.spec),
    professions: Array.isArray(c.professions) ? c.professions.filter((p) => typeof p === "string") : [],
  };
};

/** Two primaries, as in the game. Secondaries are outside this. */
const MAX_PRIMARY = 2;

type Tab = "race" | "class" | "spec" | "professions";

export const fullName = (c: Declared) => [c.firstName, c.lastName].filter(Boolean).join(" ").trim();

/** The first thing that is missing, or empty when it is ready to save. */
export const characterProblem = (c: Declared, specsRequired: boolean) => {
  if (!c.firstName.trim()) return "Give your character a first name to continue.";
  if (!c.lastName.trim()) return "Give your character a last name to continue.";
  if (!c.race) return "Pick a race to continue.";
  if (!c.className) return "Pick a class to continue.";
  if (specsRequired && !c.spec) return "Pick a spec to continue.";
  return "";
};

/**
 * Name, race, class, spec and professions.
 *
 * Shared between the sign-up wizard and the profile, so what somebody declares
 * on the way in is edited with the same control afterwards rather than a second
 * implementation that drifts from it.
 *
 * Classes a race cannot roll are shown greyed rather than hidden: a picker that
 * changes length as you choose is disorienting, and seeing that Tauren have no
 * Warlock is information worth keeping on screen.
 *
 * Revealed a step at a time. All four grids at once is thirty icons with no
 * hierarchy -- races, classes, specs and twelve professions competing for the
 * same attention. Class appears once a race is chosen, spec once a class is,
 * and professions start shut because they are the one optional field. It is
 * also the order a character is actually made in.
 *
 * The four groups sit on one row and behave as tabs, with a single grid under
 * them. Stacked, each one pushed the next further down and the form read as a
 * list of separate questions; side by side it reads as one question with four
 * parts, and only ever shows the grid you are working in.
 *
 * Choosing advances to the next tab, so the common path is four clicks with
 * no navigation at all. Each tab carries its own answer, which is what makes
 * one grid at a time safe -- you can still see everything you have picked.
 */
export default function CharacterFields({
  value,
  onChange,
}: {
  value: Declared;
  onChange: (next: Declared) => void;
}) {
  const { join, classes } = useContent();
  const picked = classes.find((c) => c.name === value.className);
  const race = join.races.find((r) => r.name === value.race);
  const allows = (className: string) => !race || race.classes.includes(className);

  const [tab, setTab] = useState<Tab>("race");
  const set = <K extends keyof Declared>(key: K, next: Declared[K]) => onChange({ ...value, [key]: next });

  const primaries = join.professions.filter((p) => p.kind !== "secondary");
  const secondaries = join.professions.filter((p) => p.kind === "secondary");
  const isSecondary = (name: string) => secondaries.some((p) => p.name === name);
  const primaryCount = value.professions.filter((n) => !isSecondary(n)).length;

  const toggleProfession = (name: string) =>
    set(
      "professions",
      value.professions.includes(name)
        ? value.professions.filter((x) => x !== name)
        : [...value.professions, name],
    );

  const hasSpecs = Boolean(picked?.specs.length);
  const tabs: { id: Tab; label: string; answer: string; ready: boolean }[] = [
    { id: "race", label: "Race", answer: value.race, ready: true },
    { id: "class", label: "Class", answer: value.className, ready: Boolean(race) },
    { id: "spec", label: "Spec", answer: value.spec, ready: hasSpecs },
    {
      id: "professions",
      label: "Professions",
      answer: value.professions.length ? String(value.professions.length) : "",
      ready: true,
    },
  ];

  return (
    <>
      <div className="name-row">
        <label className="field">
          First name
          <input
            value={value.firstName}
            onChange={(e) => set("firstName", e.target.value)}
            autoComplete="off"
            maxLength={24}
            placeholder="Grim"
          />
        </label>
        <label className="field">
          Last name
          <input
            value={value.lastName}
            onChange={(e) => set("lastName", e.target.value)}
            autoComplete="off"
            maxLength={24}
            placeholder="Fang"
          />
        </label>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            disabled={!t.ready}
            className={`btn btn-ghost group-head${tab === t.id ? " on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.answer && <span className="account-fine">{t.answer}</span>}
          </button>
        ))}
      </div>

      <div className="tab-body">
        {tab === "race" && (
          <div className="pick-grid races">
            {join.races.map((r) => (
              /*
               * One name under two portraits. The race is the choice; which of
               * the pair you click sets the gender with it, so it is one
               * decision rather than a race picker followed by a radio.
               */
              <div className={`pick pair${value.race === r.name ? " on" : ""}`} key={r.name}>
                <span className="pair-arts">
                  {(["male", "female"] as Gender[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={value.race === r.name && value.gender === g ? "pair-half on" : "pair-half"}
                      aria-pressed={value.race === r.name && value.gender === g}
                      title={`${g === "male" ? "Male" : "Female"} ${r.name}`}
                      onClick={() => {
                        // A class the new race cannot roll goes with the old race.
                        const keeps = !value.className || r.classes.includes(value.className);
                        onChange({
                          ...value,
                          race: r.name,
                          gender: g,
                          ...(keeps ? {} : { className: "", spec: "" }),
                        });
                        /*
                         * Stays on Race, unlike the other tabs. This is the one
                         * choice with two halves, and advancing on the first
                         * click carried people off before they could pick the
                         * other portrait or change their mind about it.
                         */
                      }}
                    >
                      <img src={r.icons[g]} alt="" loading="lazy" />
                    </button>
                  ))}
                </span>
                <span>{r.name}</span>
              </div>
            ))}
          </div>
        )}

        {tab === "class" && race && (
          <div className="pick-grid">
            {classes.map((c) => {
              const allowed = allows(c.name);
              return (
                <button
                  key={c.name}
                  type="button"
                  className={`pick${value.className === c.name ? " on" : ""}${allowed ? "" : " off"}`}
                  aria-pressed={value.className === c.name}
                  disabled={!allowed}
                  title={allowed ? c.name : `${race.name} cannot roll ${c.name}`}
                  onClick={() => {
                    onChange({ ...value, className: c.name, spec: "" });
                    setTab(c.specs.length ? "spec" : "professions");
                  }}
                >
                  <img src={c.icon} alt="" loading="lazy" />
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "spec" && picked && (
          <div className="pick-grid">
            {picked.specs.map((sp) => (
              <button
                key={sp.name}
                type="button"
                className={value.spec === sp.name ? "pick on" : "pick"}
                aria-pressed={value.spec === sp.name}
                title={`${sp.name} · ${sp.role}`}
                onClick={() => {
                  set("spec", sp.name);
                  setTab("professions");
                }}
              >
                <img src={sp.icon} alt="" loading="lazy" />
                <span>{sp.name}</span>
              </button>
            ))}
          </div>
        )}

        {tab === "professions" && (
          /*
           * Two groups, because they obey different rules. Two primaries is
           * the cap, as in the game; the three secondaries are outside it and
           * anyone may take all three.
           *
           * A primary that would be the third is greyed rather than hidden,
           * and still clickable to deselect. Hiding them would make the grid
           * jump as you choose, and leave somebody wondering where Mining
           * went.
           */
          <>
            <div className="pick-grid">
              {primaries.map((pr) => {
                const on = value.professions.includes(pr.name);
                return (
                  <button
                    key={pr.name}
                    type="button"
                    className={`pick${on ? " on" : ""}${!on && primaryCount >= MAX_PRIMARY ? " off" : ""}`}
                    aria-pressed={on}
                    disabled={!on && primaryCount >= MAX_PRIMARY}
                    title={!on && primaryCount >= MAX_PRIMARY ? "Two primaries is the limit" : pr.name}
                    onClick={() => toggleProfession(pr.name)}
                  >
                    <img src={pr.icon} alt="" loading="lazy" />
                    <span>{pr.name}</span>
                  </button>
                );
              })}
            </div>
            <span className="account-fine prof-note">
              {primaryCount} of {MAX_PRIMARY} primaries · secondaries below are free
            </span>
            <div className="pick-grid">
              {secondaries.map((pr) => (
                <button
                  key={pr.name}
                  type="button"
                  className={value.professions.includes(pr.name) ? "pick on" : "pick"}
                  aria-pressed={value.professions.includes(pr.name)}
                  onClick={() => toggleProfession(pr.name)}
                >
                  <img src={pr.icon} alt="" loading="lazy" />
                  <span>{pr.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

    </>
  );
}
