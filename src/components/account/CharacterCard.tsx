import { useEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { firestore } from "../../lib/firebase";
import { useContent } from "../../lib/content";
import CharacterFields, {
  characterProblem,
  fullName,
  toDeclared,
  type Declared,
} from "../character/CharacterFields";

/**
 * The character a member says they are rolling.
 *
 * Declared at sign-up and edited here, with the same control, so the two
 * cannot drift. Distinct from the Characters card above it, which holds what
 * the Battle.net import finds once Forever's profile API exists — this is an
 * intention, that is a fact.
 *
 * Collapsed to a summary by default, like Availability: it is set once and
 * read often, and the editor is six fields tall.
 */
export default function CharacterCard({ uid, character }: { uid: string; character?: unknown }) {
  const { classes, join } = useContent();
  const stored = toDeclared(character);

  const [draft, setDraft] = useState<Declared>(stored);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Adopt whatever the server has while the editor is shut.
  useEffect(() => {
    if (!editing) setDraft(toDeclared(character));
  }, [character, editing]);

  const specsRequired = Boolean(classes.find((c) => c.name === draft.className)?.specs.length);
  const isSet = Boolean(stored.firstName && stored.race && stored.className);

  /*
   * The art for whatever was chosen, so the shut card shows the character
   * rather than describing it. Same icons the editor picks from, looked up by
   * name because that is all the stored record keeps.
   */
  const storedClass = classes.find((c) => c.name === stored.className);
  // Race, class and spec only. Professions are still chosen in the editor, but
  // up to twelve of them would swamp the three that say who this character is.
  const storedRace = join.races.find((r) => r.name === stored.race);
  const chosen = [
    storedRace && { name: stored.race, icon: storedRace.icons[stored.gender] },
    storedClass,
    storedClass?.specs.find((sp) => sp.name === stored.spec),
  ].filter(Boolean) as { name: string; icon: string }[];

  async function save() {
    const problem = characterProblem(draft, specsRequired);
    if (problem) return setMsg(problem);

    setBusy(true);
    setMsg("");
    try {
      await setDoc(
        doc(firestore(), "members", uid),
        {
          character: {
            ...draft,
            firstName: draft.firstName.trim(),
            lastName: draft.lastName.trim(),
          },
        },
        { merge: true },
      );
      setMsg("Saved.");
      setEditing(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <section className="account-card">
        <div className="card-head">
          <h2>Rolling as</h2>
          <button className="btn btn-ghost" type="button" onClick={() => setEditing(true)}>
            {isSet ? "Edit" : "Set character"}
          </button>
        </div>

        {isSet ? (
          <>
            <div className="rolling">
              <span className="rolling-who">
                <strong>{fullName(stored)}</strong>
                <span className="account-fine">
                  {stored.race} {stored.className}
                  {stored.spec ? ` · ${stored.spec}` : ""}
                </span>
              </span>
              {chosen.length > 0 && (
                <span className="rolling-art">
                  {chosen.map((c) => (
                    <img key={c.name} src={c.icon} alt="" title={c.name} loading="lazy" />
                  ))}
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="account-note">
            Nothing set yet. Say what you're rolling on day one and officers can plan the roster around it.
          </p>
        )}
        {msg && <span className="account-fine">{msg}</span>}
      </section>
    );
  }

  return (
    <section className="account-card char-edit">
      <h2>Rolling as</h2>
      <p className="account-note">What you're planning for day one. None of it is binding.</p>

      <CharacterFields value={draft} onChange={setDraft} />

      <div className="admin-row-footer">
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save character"}
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={busy}
          onClick={() => {
            setDraft(toDeclared(character));
            setEditing(false);
            setMsg("");
          }}
        >
          Cancel
        </button>
        {msg && <span className="account-fine">{msg}</span>}
      </div>
    </section>
  );
}
