import { useRef, useState, type FormEvent } from "react";
import { useDiscordLink } from "../../lib/discord";
import { useToast } from "../../lib/toast";
import { useContent } from "../../lib/content";

const STEPS = [0, 1, 2, 3];

/**
 * Three-step application, unchanged from the prototype: the fields stay
 * uncontrolled and are read with FormData, so every step is still in the DOM
 * (hidden by CSS) while you move between them.
 */
export default function ApplyWizard() {
  const { join, classes } = useContent();
  const discordLink = useDiscordLink();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();

  const [cur, setCur] = useState(0);
  const [err, setErr] = useState("");
  const [appText, setAppText] = useState("");

  function show(i: number) {
    setCur(i);
    setErr("");
  }

  function validate(i: number) {
    const f = new FormData(formRef.current!);
    if (i === 0) {
      const miss = (
        [
          ["name", "character name"],
          ["discord", "Discord username"],
          ["race", "race"],
          ["cls", "class"],
        ] as const
      )
        .filter(([k]) => !String(f.get(k) || "").trim())
        .map(([, l]) => l);
      if (miss.length) return "Add your " + miss.join(", ") + " to continue.";
    }
    if (i === 1 && !f.get("role")) return "Pick a main role to continue.";
    return "";
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const m = validate(cur);
    if (m) {
      setErr(m);
      return;
    }
    if (cur < 2) return show(cur + 1);

    const f = new FormData(formRef.current!);
    const focus = f.getAll("focus");
    setAppText(
      `**Blood Oath application**
Character: ${String(f.get("name")).trim()} (${f.get("race")} ${f.get("cls")})
Discord: ${String(f.get("discord")).trim()}
Main role: ${f.get("role")}
Interested in: ${focus.length ? focus.join(", ") : "Everything"}
Experience: ${String(f.get("exp") || "").trim() || "Not given"}
Online: ${String(f.get("avail") || "").trim() || "Not given"}
Notes: ${String(f.get("about") || "").trim() || "None"}`,
    );
    show(3);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(appText);
      toast("Copied. Paste it into #applications.");
    } catch {
      toast("Copy was blocked. Select the text and copy it manually.");
    }
  }

  const stepClass = (i: number) => (i === cur ? "wstep active" : "wstep");
  const fieldsetStyle = { border: 0, padding: 0, margin: 0 } as const;

  return (
    <form className="wizard" ref={formRef} onSubmit={onSubmit} noValidate>
      <div className="progress" aria-hidden="true">
        {STEPS.map((k) => (
          <i className={k <= cur ? "on" : ""} key={k} />
        ))}
      </div>

      <fieldset className={stepClass(0)} style={fieldsetStyle}>
        <legend className="sr">Your character</legend>
        <h3>Your character</h3>
        <p className="sub">What you're rolling on day one.</p>
        <div className="fields">
          <label className="field">
            Character name
            <input name="name" autoComplete="off" required />
          </label>
          <label className="field">
            Discord username
            <input name="discord" autoComplete="off" required />
          </label>
          <label className="field">
            Race
            <select name="race" required defaultValue="">
              <option value="">Choose a race</option>
              {join.races.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Class
            <select name="cls" required defaultValue="">
              <option value="">Choose a class</option>
              {classes.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset className={stepClass(1)} style={fieldsetStyle}>
        <legend className="sr">How you play</legend>
        <h3>How you play</h3>
        <p className="sub">Pick your main role and what you want out of the guild.</p>
        <div className="field full" style={{ marginBottom: 18 }}>
          Main role
          <div className="seg" role="radiogroup">
            {join.roles.map((r) => (
              <label key={r}>
                <input type="radio" name="role" value={r} />
                <span>{r}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="field full">
          Interested in (pick any)
          <div className="seg">
            {join.focus.map((f) => (
              <label key={f}>
                <input type="checkbox" name="focus" value={f} />
                <span>{f}</span>
              </label>
            ))}
          </div>
        </div>
      </fieldset>

      <fieldset className={stepClass(2)} style={fieldsetStyle}>
        <legend className="sr">About you</legend>
        <h3>About you</h3>
        <p className="sub">History, availability, who sent you. Keep it short.</p>
        <div className="fields">
          <label className="field full">
            Past WoW experience
            <input name="exp" placeholder="e.g. Vanilla, Classic Era, SoD, retail raiding" />
          </label>
          <label className="field full">
            When are you usually online?
            <input name="avail" placeholder="e.g. weeknights after 8 ET, weekends" />
          </label>
          <label className="field full">
            Anything else
            <textarea name="about" placeholder="Who invited you, what you're excited for…" />
          </label>
        </div>
      </fieldset>

      <div className={stepClass(3) + " result"}>
        <h3>Your application is ready</h3>
        <p className="sub">
          Copy it and paste it into <strong>#applications</strong> on our Discord.
        </p>
        <pre>{appText}</pre>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn btn-primary" type="button" onClick={copy}>
            Copy application
          </button>
          <a className="btn btn-ghost" {...discordLink}>
            Open Discord
          </a>
        </div>
      </div>

      <div className="wnav" style={{ display: cur === 3 ? "none" : "flex" }}>
        <button
          className="btn btn-ghost"
          type="button"
          style={{ visibility: cur > 0 && cur < 3 ? "visible" : "hidden" }}
          onClick={() => show(cur - 1)}
        >
          Back
        </button>
        <span className="err" role="alert">
          {err}
        </span>
        <button className="btn btn-primary" type="submit">
          {cur === 2 ? "Create application" : "Continue"}
        </button>
      </div>
    </form>
  );
}
