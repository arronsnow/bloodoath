import { useContent } from "../../lib/content";

export interface Declared {
  name: string;
  race: string;
  className: string;
  spec: string;
  professions: string[];
}

export const blankCharacter: Declared = { name: "", race: "", className: "", spec: "", professions: [] };

/** Read whatever is stored, tolerating a missing or half-filled record. */
export const toDeclared = (raw: unknown): Declared => {
  const c = (raw ?? {}) as Partial<Declared>;
  return {
    name: typeof c.name === "string" ? c.name : "",
    race: typeof c.race === "string" ? c.race : "",
    className: typeof c.className === "string" ? c.className : "",
    spec: typeof c.spec === "string" ? c.spec : "",
    professions: Array.isArray(c.professions) ? c.professions.filter((p) => typeof p === "string") : [],
  };
};

/** The first thing that is missing, or empty when it is ready to save. */
export const characterProblem = (c: Declared, specsRequired: boolean) => {
  if (!c.name.trim()) return "Give your character a name to continue.";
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

  const set = <K extends keyof Declared>(key: K, next: Declared[K]) => onChange({ ...value, [key]: next });

  return (
    <>
      <label className="field full">
        Character name
        <input
          value={value.name}
          onChange={(e) => set("name", e.target.value)}
          autoComplete="off"
          maxLength={24}
          placeholder="Grimfang"
        />
      </label>

      <div className="field full">
        Race
        <div className="pick-grid">
          {join.races.map((r) => (
            <button
              key={r.name}
              type="button"
              className={value.race === r.name ? "pick on" : "pick"}
              aria-pressed={value.race === r.name}
              onClick={() => set("race", r.name)}
            >
              <img src={r.icon} alt="" loading="lazy" />
              <span>{r.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field full">
        Class
        <div className="pick-grid">
          {classes.map((c) => (
            <button
              key={c.name}
              type="button"
              className={value.className === c.name ? "pick on" : "pick"}
              aria-pressed={value.className === c.name}
              onClick={() =>
                // The old spec belongs to the old class, so it goes with it.
                onChange({ ...value, className: c.name, spec: "" })
              }
            >
              <img src={c.icon} alt="" loading="lazy" />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      </div>

      {picked && picked.specs.length > 0 && (
        <div className="field full">
          Spec
          <div className="seg">
            {picked.specs.map((s) => (
              <label key={s.name}>
                <input
                  type="radio"
                  name="declared-spec"
                  checked={value.spec === s.name}
                  onChange={() => set("spec", s.name)}
                />
                <span>{s.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="field full">
        Professions <span className="account-fine">optional</span>
        <div className="seg">
          {join.professions.map((p) => (
            <label key={p}>
              <input
                type="checkbox"
                checked={value.professions.includes(p)}
                onChange={() =>
                  set(
                    "professions",
                    value.professions.includes(p)
                      ? value.professions.filter((x) => x !== p)
                      : [...value.professions, p],
                  )
                }
              />
              <span>{p}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}
