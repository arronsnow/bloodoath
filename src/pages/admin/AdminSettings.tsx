import { useEffect, useState, type FormEvent } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { firestore } from "../../lib/firebase";
import { guild } from "../../types/guild";

type Settings = Record<string, unknown>;

const FIELDS: { key: string; label: string; type: "text" | "number" | "checkbox"; hint?: string }[] = [
  { key: "faction", label: "Faction", type: "text" },
  { key: "realm", label: "Realm", type: "text", hint: "Shown in the status strip. TBD until Blizzard announces." },
  // "Members signed" is deliberately absent: it is counted from the roster
  // into site/stats by a trigger, so an editable copy could only ever lie.
  { key: "recruitingOpen", label: "Recruiting open", type: "checkbox" },
  { key: "discordUrl", label: "Discord invite", type: "text", hint: "“#” leaves every Discord button inert." },
  { key: "launch", label: "Launch", type: "text", hint: "ISO 8601 — drives the countdown, e.g. 2026-11-04T15:00:00-05:00" },
  { key: "wowNamespace", label: "WoW profile namespace", type: "text", hint: "Blank keeps character import switched off." },
  { key: "wowRegion", label: "WoW region", type: "text", hint: "us, eu, kr or tw" },
];

export default function AdminSettings() {
  const [value, setValue] = useState<Settings | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onSnapshot(
        doc(firestore(), "site/settings"),
        (s) => setValue((v) => v ?? { ...guild.site, ...(s.data() ?? {}) }),
        (e) => setMsg(e.message),
      ),
    [],
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!value) return;
    setBusy(true);
    setMsg("");
    try {
      await setDoc(doc(firestore(), "site/settings"), value, { merge: true });
      setMsg("Saved.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!value) return <p className="account-note">Loading…</p>;

  return (
    <>
      <h2>Site settings</h2>
      <p className="account-note">
        These drive the status strip, the countdown and every Discord link. Changes are live the moment they save —
        there is no rebuild.
      </p>

      <form className="admin-fields" onSubmit={onSubmit}>
        {FIELDS.map((f) => (
          <label className="field" key={f.key}>
            {f.label}
            {f.type === "checkbox" ? (
              <input
                type="checkbox"
                checked={Boolean(value[f.key])}
                onChange={(e) => setValue({ ...value, [f.key]: e.target.checked })}
              />
            ) : (
              <input
                type={f.type === "number" ? "number" : "text"}
                value={String(value[f.key] ?? "")}
                onChange={(e) =>
                  setValue({ ...value, [f.key]: f.type === "number" ? Number(e.target.value) : e.target.value })
                }
              />
            )}
            {f.hint && <span className="account-fine">{f.hint}</span>}
          </label>
        ))}

        <div className="admin-row-footer">
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </button>
          {msg && <span className="account-fine">{msg}</span>}
        </div>
      </form>
    </>
  );
}
