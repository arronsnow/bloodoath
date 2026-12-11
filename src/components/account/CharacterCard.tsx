import { useEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { firestore } from "../../lib/firebase";
import { useContent } from "../../lib/content";
import { mainOf, newCharacterId, rosterPatch, toRoster, type Roster } from "../../lib/characters";
import CharacterFields, {
  blankCharacter,
  characterProblem,
  fullName,
  type Declared,
} from "../character/CharacterFields";

type Entry = Declared & { id: string };

/**
 * The characters a member says they are rolling: one main, any number of alts.
 *
 * Declared at sign-up and edited here, with the same control, so the two
 * cannot drift. Distinct from the Characters card above it, which holds what
 * the Battle.net import finds once Forever's profile API exists -- this is an
 * intention, that is a fact.
 *
 * Only the main reaches the guild roster and the public profile. The alts are
 * here so officers can see the whole picture on a member's own page without
 * nine rows per person appearing on /roster.
 */
export default function CharacterCard({
  uid,
  member,
}: {
  uid: string;
  member?: Record<string, unknown> | null;
}) {
  const { classes, join } = useContent();
  const roster = toRoster(member);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Declared>(blankCharacter);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Adopt whatever the server has while no editor is open.
  useEffect(() => {
    if (!editingId) setMsg("");
  }, [editingId]);

  const specsRequired = Boolean(classes.find((c) => c.name === draft.className)?.specs.length);

  /** Race, class and spec art, so a shut row shows the character rather than describing it. */
  const artFor = (c: Declared) => {
    const cls = classes.find((x) => x.name === c.className);
    const race = join.races.find((r) => r.name === c.race);
    return [
      race && { name: c.race, icon: race.icons[c.gender] },
      cls,
      cls?.specs.find((sp) => sp.name === c.spec),
    ].filter(Boolean) as { name: string; icon: string }[];
  };

  async function write(next: Roster, note: string) {
    setBusy(true);
    setMsg("");
    try {
      await setDoc(doc(firestore(), "members", uid), rosterPatch(next), { merge: true });
      setMsg(note);
      setEditingId(null);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    const problem = characterProblem(draft, specsRequired);
    if (problem) return setMsg(problem);

    const tidy: Entry = {
      ...draft,
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      id: editingId === "new" ? newCharacterId() : editingId!,
    };
    const exists = roster.characters.some((c) => c.id === tidy.id);
    const characters = exists
      ? roster.characters.map((c) => (c.id === tidy.id ? tidy : c))
      : [...roster.characters, tidy];
    // The very first character is the main by definition -- including the one
    // added later by somebody who skipped it at sign-up.
    const mainId = roster.mainId || tidy.id;
    await write({ characters, mainId }, exists ? "Saved." : "Character added.");
  }

  async function remove(id: string) {
    const characters = roster.characters.filter((c) => c.id !== id);
    // Deleting the main hands the title to whoever is left, rather than
    // leaving the member with alts and no main.
    const mainId = id === roster.mainId ? (characters[0]?.id ?? "") : roster.mainId;
    await write({ characters, mainId }, "Removed.");
  }

  const main = mainOf(roster);
  const alts = roster.characters.filter((c) => c.id !== main?.id);

  if (editingId) {
    return (
      <section className="account-card char-edit">
        <h2>{editingId === "new" ? "Add a character" : "Edit character"}</h2>
        <p className="account-note">What you're planning for day one. None of it is binding.</p>

        <CharacterFields value={draft} onChange={setDraft} />

        <div className="admin-row-footer">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void saveDraft()}>
            {busy ? "Saving…" : "Save character"}
          </button>
          <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setEditingId(null)}>
            Cancel
          </button>
          {msg && <span className="account-fine">{msg}</span>}
        </div>
      </section>
    );
  }

  const row = (c: Entry, isMain: boolean) => (
    <div className="rolling" key={c.id}>
      <span className="rolling-who">
        <strong>
          {fullName(c)}
          {isMain && <span className="badge open char-main">Main</span>}
        </strong>
        <span className="account-fine">
          {c.race} {c.className}
          {c.spec ? ` · ${c.spec}` : ""}
        </span>
      </span>
      <span className="rolling-art">
        {artFor(c).map((a) => (
          <img key={a.name} src={a.icon} alt="" title={a.name} loading="lazy" />
        ))}
      </span>
      <span className="rolling-actions">
        {!isMain && (
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy}
            onClick={() => void write({ ...roster, mainId: c.id }, `${fullName(c)} is now your main.`)}
          >
            Make main
          </button>
        )}
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => {
            setDraft(c);
            setEditingId(c.id);
          }}
        >
          Edit
        </button>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void remove(c.id)}>
          Remove
        </button>
      </span>
    </div>
  );

  return (
    <section className="account-card">
      <div className="card-head">
        <h2>Rolling as</h2>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => {
            setDraft(blankCharacter);
            setEditingId("new");
          }}
        >
          {roster.characters.length ? "Add a character" : "Set character"}
        </button>
      </div>

      {main ? (
        <>
          {row(main, true)}
          {alts.map((c) => row(c, false))}
          <span className="account-fine">
            Only your main is listed on the guild roster. Alts are visible here and to officers.
          </span>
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
