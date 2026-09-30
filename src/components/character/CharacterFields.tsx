import { useState } from "react";
import { useContent } from "../../lib/content";

export interface Declared {
  firstName: string;
  lastName: string;
  race: string;
  className: string;
  spec: string;
  professions: string[];
}

export const blankCharacter: Declared = {
  firstName: "",
  lastName: "",
  race: "",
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
    className: str(c.className),
    spec: str(c.spec),
    professions: Array.isArray(c.professions) ? c.professions.filter((p) => typeof p === "string") : [],
  };
};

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
 * and professions stay behind a toggle because they are the one optional
 * field. It is also the order a character is actually made in.
 */
export default function CharacterFields({
  value,
  onChange,
}: {
  value: Declared;
  onChange: (next: Declared) => void;
}) {
  const { join, classes } = useContent();
  const [showProfessions, setShowProfessions] = useState(value.professions.length > 0);
  const picked = classes.find((c) => c.name === value.className);
  const race = join.races.find((r) => r.name === value.race);
  const allows = (className: string) => !race || race.classes.includes(className);

  const set = <K extends keyof Declared>(key: K, next: Declared[K]) => onChange({ ...value, [key]: next });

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

      <div className="field full">
        Race
        <div className="pick-grid">
          {join.races.map((r) => (
            <button
              key={r.name}
              type="button"
              className={value.race === r.name ? "pick on" : "pick"}
              aria-pressed={value.race === r.name}
              onClick={() =>
                // A class the new race cannot roll goes with the old race, and
                // its spec goes with it.
                onChange({
                  ...value,
                  race: r.name,
                  ...(value.className && !r.classes.includes(value.className) ? { className: "", spec: "" } : {}),
                })
              }
            >
              <img src={r.icon} alt="" loading="lazy" />
              <span>{r.name}</span>
            </button>
          ))}
        </div>
      </div>

      {race && (
      <div className="field full">
        Class
        <span className="account-fine"> {race.classes.length} available to {race.name}</span>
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
                title={allowed ? c.name : `${race?.name} cannot roll ${c.name}`}
                onClick={() => onChange({ ...value, className: c.name, spec: "" })}
              >
                <img src={c.icon} alt="" loading="lazy" />
                <span>{c.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {picked && picked.specs.length > 0 && (
        <div className="field full">
          Spec
          <div className="pick-grid">
            {picked.specs.map((s) => (
              <button
                key={s.name}
                type="button"
                className={value.spec === s.name ? "pick on" : "pick"}
                aria-pressed={value.spec === s.name}
                title={`${s.name} · ${s.role}`}
                onClick={() => set("spec", s.name)}
              >
                <img src={s.icon} alt="" loading="lazy" />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field full">
        <button type="button" className="linkish disclose" onClick={() => setShowProfessions((v) => !v)}>
          {showProfessions ? "Hide professions" : "Add professions"}
          <span className="account-fine">
            {value.professions.length ? ` ${value.professions.length} chosen` : " optional"}
          </span>
        </button>
        <div className="pick-grid" hidden={!showProfessions}>
          {join.professions.map((p) => (
            <button
              key={p.name}
              type="button"
              className={value.professions.includes(p.name) ? "pick on" : "pick"}
              aria-pressed={value.professions.includes(p.name)}
              onClick={() =>
                set(
                  "professions",
                  value.professions.includes(p.name)
                    ? value.professions.filter((x) => x !== p.name)
                    : [...value.professions, p.name],
                )
              }
            >
              <img src={p.icon} alt="" loading="lazy" />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
