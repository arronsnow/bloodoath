import { useRef, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { firestore } from "../../lib/firebase";
import { useContent } from "../../lib/content";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Profile picture: a preset, or one of your own.
 *
 * Presets are drawn from the class icons the guild already licensed plus the
 * Horde mark — Blizzard's own launcher portraits are their art and are not ours
 * to redistribute, so this is the closest equivalent we can actually ship.
 */
export default function AvatarPicker({
  uid,
  current,
  displayName,
}: {
  uid: string;
  current?: string | null;
  displayName?: string;
}) {
  const { classes } = useContent();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);

  const presets = [
    { key: "horde", src: "/assets/brand/horde-symbol.png", label: "Horde" },
    ...classes.map((c) => ({ key: c.name, src: c.icon, label: c.name })),
  ];

  const save = async (photoURL: string | null) => {
    setBusy(true);
    setMsg("");
    try {
      await setDoc(doc(firestore(), "members", uid), { photoURL }, { merge: true });
      setOpen(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  };

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return setMsg("Pick an image file.");
    if (file.size > MAX_BYTES) return setMsg("That image is over 2MB — pick a smaller one.");

    setBusy(true);
    setMsg("");
    try {
      // Fixed filename per member: replacing an avatar overwrites rather than
      // piling up orphaned uploads nobody ever deletes.
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const storageRef = ref(getStorage(), `members/${uid}/avatar.${ext}`);
      await uploadBytes(storageRef, file, { contentType: file.type });
      await save(await getDownloadURL(storageRef));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Upload failed.");
      setBusy(false);
    }
  }

  const initial = (displayName || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="avatar-block">
      <button
        type="button"
        className="avatar"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Change your picture"
      >
        {current ? <img src={current} alt="" /> : <span className="avatar-initial">{initial}</span>}
        <span className="avatar-edit">Change</span>
      </button>

      {open && (
        <div className="avatar-panel">
          <p className="account-fine">Pick one, or upload your own.</p>
          <div className="avatar-presets">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                className={current === p.src ? "avatar-preset on" : "avatar-preset"}
                title={p.label}
                aria-label={p.label}
                disabled={busy}
                onClick={() => void save(p.src)}
              >
                <img src={p.src} alt="" />
              </button>
            ))}
          </div>

          <div className="avatar-actions">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
                e.target.value = "";
              }}
            />
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? "Working…" : "Upload an image"}
            </button>
            {current && (
              <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void save(null)}>
                Remove
              </button>
            )}
          </div>
          <p className="account-fine">PNG or JPG, up to 2MB.</p>
          {msg && <p className="account-note account-warn">{msg}</p>}
        </div>
      )}
    </div>
  );
}
