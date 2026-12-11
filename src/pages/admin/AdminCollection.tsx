import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { collection, deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { firestore } from "../../lib/firebase";
import { schemaFor, type Field } from "../../lib/adminSchemas";

type Row = Record<string, unknown> & { id: string; order?: number };

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || `item-${Date.now()}`;

/** 8MB. A cover is displayed about 400px wide; anything larger is a mistake. */
const MAX_COVER = 8 * 1024 * 1024;

/**
 * Upload a cover picture, or point at one already hosted.
 *
 * Stored under `site/`, which the storage rules already open to officers for
 * exactly this. Keyed by the document id, so re-uploading replaces the old
 * file rather than accumulating orphans, and a cache-buster is appended to
 * the saved URL because the path is stable and the browser would otherwise
 * keep serving the picture that used to be there.
 *
 * The URL stays editable by hand: a cover may be an uploaded file, something
 * in /assets, or a link, and the field should not insist on one of those.
 */
function ImageField({
  value,
  onChange,
  docId,
}: {
  value: unknown;
  onChange: (v: unknown) => void;
  docId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const url = String(value ?? "");
  const uploaded = url.includes("firebasestorage");

  async function upload(file: File) {
    setErr("");
    if (!file.type.startsWith("image/")) return setErr("That is not an image.");
    if (file.size > MAX_COVER) {
      return setErr(`That is ${(file.size / 1048576).toFixed(1)}MB, and the limit is 8MB.`);
    }
    setBusy(true);
    try {
      const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const target = ref(getStorage(), `site/news/${docId}.${ext}`);
      await uploadBytes(target, file, { contentType: file.type });
      onChange(`${await getDownloadURL(target)}&v=${Date.now()}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    // The file goes too, not just the reference. Left behind it would be an
    // unreachable object nobody ever cleans up.
    if (uploaded) await deleteObject(ref(getStorage(), url)).catch(() => {});
    onChange("");
  }

  return (
    <span className="admin-image">
      {url && <img src={url} alt="" className="admin-image-preview" />}
      <input
        value={url}
        placeholder="No picture"
        onChange={(e) => onChange(e.target.value)}
        aria-label="Cover picture URL"
      />
      <span className="admin-image-actions">
        <label className="btn btn-ghost">
          {busy ? "Uploading…" : url ? "Replace" : "Upload"}
          <input
            type="file"
            accept="image/*"
            hidden
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
        </label>
        {url && (
          <button className="btn btn-ghost" type="button" onClick={() => void clear()} disabled={busy}>
            Remove
          </button>
        )}
      </span>
      {err && <span className="account-fine">{err}</span>}
    </span>
  );
}

function FieldInput({
  field,
  value,
  onChange,
  docId,
}: {
  field: Field;
  value: unknown;
  onChange: (v: unknown) => void;
  docId: string;
}) {
  const id = `f-${field.key}`;

  if (field.type === "image") {
    return <ImageField value={value} onChange={onChange} docId={docId} />;
  }

  if (field.type === "textarea") {
    return <textarea id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
  if (field.type === "select") {
    return (
      <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  if (field.type === "checkbox") {
    return (
      <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
    );
  }
  if (field.type === "number") {
    return (
      <input id={id} type="number" value={Number(value ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />
    );
  }
  if (field.type === "tags") {
    const list = Array.isArray(value) ? (value as string[]) : [];
    return (
      <input
        id={id}
        value={list.join(", ")}
        onChange={(e) =>
          onChange(
            e.target.value
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
      />
    );
  }
  if (field.type === "specs") {
    // Edited as text because a nested object-array editor would be a lot of UI
    // for a list that changes a few times a season.
    const specs = Array.isArray(value) ? (value as { name: string; role: string; status: string }[]) : [];
    return (
      <textarea
        id={id}
        rows={6}
        value={specs.map((s) => `${s.name} | ${s.role} | ${s.status}`).join("\n")}
        onChange={(e) =>
          onChange(
            e.target.value
              .split(/\r?\n/)
              .map((line) => line.split("|").map((x) => x.trim()))
              .filter((parts) => parts[0])
              .map(([name, role = "Melee", status = "open"]) => ({ name, role, status })),
          )
        }
      />
    );
  }
  if (field.type === "color") {
    return (
      <span className="admin-color">
        <input type="color" value={String(value ?? "#888888")} onChange={(e) => onChange(e.target.value)} />
        <input value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      </span>
    );
  }
  return <input id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
}

export default function AdminCollection() {
  const { key = "" } = useParams();
  const schema = schemaFor(key);

  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Record<string, Row>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const path = useMemo(() => schema?.path ?? [], [schema]);

  useEffect(() => {
    if (!schema) return;
    setDraft({});
    setOpenId(null);
    const db = firestore();
    const ref = collection(db, path[0], ...path.slice(1));
    return onSnapshot(
      ref,
      (snap) => {
        const next = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Row);
        next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setRows(next);
      },
      (e) => setMsg(e.message),
    );
  }, [schema, path]);

  if (!schema) return <p className="account-note">Unknown section.</p>;

  const current = (r: Row): Row => draft[r.id] ?? r;
  const dirty = (r: Row) => Boolean(draft[r.id]);

  const edit = (r: Row, k: string, v: unknown) =>
    setDraft((d) => ({ ...d, [r.id]: { ...current(r), [k]: v } }));

  async function save(r: Row) {
    const next = draft[r.id];
    if (!next) return;
    const { id, ...data } = next;
    try {
      await setDoc(doc(firestore(), path[0], ...path.slice(1), id), data, { merge: true });
      setDraft((d) => {
        const copy = { ...d };
        delete copy[r.id];
        return copy;
      });
      setMsg(`Saved ${id}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed.");
    }
  }

  async function remove(r: Row) {
    if (!confirm(`Delete “${String(r[schema!.titleField] ?? r.id)}”? This cannot be undone.`)) return;
    try {
      await deleteDoc(doc(firestore(), path[0], ...path.slice(1), r.id));
      setMsg(`Deleted ${r.id}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Delete failed.");
    }
  }

  async function add() {
    const base: Record<string, unknown> = { ...schema!.blank, order: rows.length };
    const id = slugify(String(base[schema!.titleField] ?? "item")) + "-" + Date.now().toString(36).slice(-4);
    try {
      await setDoc(doc(firestore(), path[0], ...path.slice(1), id), base);
      setOpenId(id);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not add.");
    }
  }

  /** Reordering swaps the two rows' order values, then persists both. */
  async function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const a = rows[i];
    const b = rows[j];
    const db = firestore();
    await Promise.all([
      setDoc(doc(db, path[0], ...path.slice(1), a.id), { order: j }, { merge: true }),
      setDoc(doc(db, path[0], ...path.slice(1), b.id), { order: i }, { merge: true }),
    ]);
  }

  return (
    <>
      <h2>{schema.title}</h2>
      <p className="account-note">{schema.blurb}</p>
      {msg && <p className="account-fine">{msg}</p>}

      <div className="admin-rows">
        {rows.map((r, i) => {
          const c = current(r);
          const open = openId === r.id;
          return (
            <article className={open ? "admin-row open" : "admin-row"} key={r.id}>
              <header>
                <button type="button" className="admin-row-title" onClick={() => setOpenId(open ? null : r.id)}>
                  <span>{String(c[schema.titleField] ?? r.id) || "(untitled)"}</span>
                  {dirty(r) && <em className="admin-dirty">unsaved</em>}
                </button>
                <div className="admin-row-actions">
                  <button type="button" onClick={() => void move(i, -1)} disabled={i === 0} aria-label="Move up">
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => void move(i, 1)}
                    disabled={i === rows.length - 1}
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                </div>
              </header>

              {open && (
                <div className="admin-fields">
                  {schema.fields.map((f) => (
                    <label className="field" key={f.key}>
                      {f.label}
                      <FieldInput field={f} value={c[f.key]} onChange={(v) => edit(r, f.key, v)} docId={r.id} />
                      {"hint" in f && f.hint && <span className="account-fine">{f.hint}</span>}
                    </label>
                  ))}
                  <div className="admin-row-footer">
                    <button className="btn btn-primary" type="button" disabled={!dirty(r)} onClick={() => void save(r)}>
                      Save
                    </button>
                    <button className="btn btn-ghost" type="button" onClick={() => void remove(r)}>
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {!rows.length && <p className="account-note">Nothing here yet. Seed from the overview, or add one.</p>}

      <button className="btn btn-ghost" type="button" onClick={() => void add()}>
        Add {schema.title.replace(/s$/, "").toLowerCase()}
      </button>
    </>
  );
}
