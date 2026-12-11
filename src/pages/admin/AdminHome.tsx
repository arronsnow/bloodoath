import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { firestore } from "../../lib/firebase";
import { seedFromDefaults, contentCounts } from "../../lib/seed";
import { COLLECTIONS } from "../../lib/adminSchemas";
import { useAuth } from "../../lib/auth";

interface ApiWatch {
  checkedAt?: { seconds: number };
  foreverAvailable?: boolean;
  foreverNamespace?: string;
  controlsHealthy?: boolean;
}

export default function AdminHome() {
  const { isAdmin } = useAuth();
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [watch, setWatch] = useState<ApiWatch | null>(null);

  const refresh = () => void contentCounts().then(setCounts).catch(() => setCounts(null));
  useEffect(refresh, []);

  useEffect(
    () => onSnapshot(doc(firestore(), "site/apiWatch"), (s) => setWatch((s.data() as ApiWatch) ?? null)),
    [],
  );

  const empty = counts && Object.values(counts).every((n) => n === 0);

  async function seed() {
    setBusy(true);
    setMsg("");
    try {
      const r = await seedFromDefaults();
      setMsg(`Wrote ${r.written} documents.`);
      refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Seeding failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>Overview</h2>

      <section className="account-card">
        <h3>Content</h3>
        {counts ? (
          <ul className="admin-counts">
            {COLLECTIONS.map((c) => (
              <li key={c.key}>
                <strong>{counts[c.key] ?? 0}</strong> {c.title.toLowerCase()}
              </li>
            ))}
          </ul>
        ) : (
          <p className="account-note">Counting…</p>
        )}

        {empty && (
          <p className="account-note account-warn">
            Firestore is empty, so the site is running on the bundled defaults. Seeding copies them in so they
            become editable.
          </p>
        )}

        <button className="btn btn-primary" type="button" onClick={() => void seed()} disabled={busy}>
          {busy ? "Seeding…" : empty ? "Seed from defaults" : "Re-seed from defaults"}
        </button>
        <p className="account-fine">
          Writes <code>src/data/guild.json</code> into Firestore under stable slugs, so re-seeding overwrites the
          same documents rather than duplicating them. Anything you have edited in those fields is overwritten.
        </p>
        {msg && <p className="account-note">{msg}</p>}
      </section>

      {isAdmin && (
        <section className="account-card">
          <h3>Forever API watch</h3>
          {watch ? (
            <>
              <p className="account-note">
                {watch.foreverAvailable ? (
                  <>
                    <strong>Forever is live in the API</strong> under <code>{watch.foreverNamespace}</code>. Put
                    that namespace in site settings to switch character import on.
                  </>
                ) : (
                  <>Forever still has no namespace in the Battle.net API, so character import stays off.</>
                )}
              </p>
              <p className="account-fine">
                Checked {watch.checkedAt ? new Date(watch.checkedAt.seconds * 1000).toLocaleString() : "never"}
                {watch.controlsHealthy === false && ", but controls failed, so this result is unreliable"}
              </p>
            </>
          ) : (
            <p className="account-note">No check recorded yet. The watcher runs every six hours.</p>
          )}
        </section>
      )}
    </>
  );
}
