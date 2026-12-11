import { useRef, useState } from "react";
import { deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../lib/firebase";
import { useContent } from "../../lib/content";
import { avatarPresets, avatarClass } from "../../lib/avatars";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Profile picture: a preset, or one of your own.
 *
 * Presets are the class icons the guild already licensed plus the Horde mark.
 * Blizzard's launcher portraits are their art and not ours to redistribute, so
 * this is the closest equivalent we can actually ship.
 *
 * The picker is open by default rather than hidden behind a hover state — the
 * first version put "Change" on hover over the avatar, which read as a static
 * image and nobody found it.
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
  const { classes, join } = useContent();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [drag, setDrag] = useState(false);

  const presets = avatarPresets(classes, join.races);

  const isUploaded = Boolean(current && current.includes("firebasestorage"));

  /*
   * Through the callable, not straight to Firestore: the picture is mirrored to
   * the public profile, and the server also checks the URL is a bundled preset
   * or this member's own upload rather than any address on the internet.
   */
  const save = async (photoURL: string | null) => {
    await httpsCallable(functions(), "updateProfile")({ photoURL });
  };

  async function upload(file: File) {
    setMsg("");
    if (!file.type.startsWith("image/")) return setMsg("That's not an image.");
    if (file.size > MAX_BYTES) return setMsg(`That's ${(file.size / 1048576).toFixed(1)}MB, and the limit is 2MB.`);

    setBusy(true);
    try {
      // Fixed filename per member, so replacing an avatar overwrites instead of
      // piling up uploads nobody ever cleans out.
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const storageRef = ref(getStorage(), `members/${uid}/avatar.${ext}`);
      await uploadBytes(storageRef, file, { contentType: file.type });
      await save(await getDownloadURL(storageRef));
      setMsg("Uploaded.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setBusy(true);
    setMsg("");
    try {
      // Drop the file too, not just the reference to it — otherwise "remove"
      // leaves the image sitting in Storage, still reachable by URL.
      if (isUploaded && current) {
        await deleteObject(ref(getStorage(), current)).catch(() => {});
      }
      await save(null);
      setMsg("Removed.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not remove that.");
    } finally {
      setBusy(false);
    }
  }

  const initial = (displayName || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="avatar-editor">
      <div className="avatar-current">
        <span className="avatar avatar-static">
          {current ? (
            <img src={current} alt="" className={avatarClass(current)} />
          ) : (
            <span className="avatar-initial">{initial}</span>
          )}
        </span>
        <div className="avatar-current-text">
          <strong>Your picture</strong>
          <span className="account-fine">Pick one below, or use your own image.</span>
          {current && (
            <button className="avatar-clear" type="button" disabled={busy} onClick={() => void clear()}>
              Remove picture
            </button>
          )}
        </div>
      </div>

      <div className="avatar-presets">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            className={current === p.src ? "avatar-preset on" : "avatar-preset"}
            title={p.label}
            aria-label={p.label}
            aria-pressed={current === p.src}
            disabled={busy}
            onClick={() => void save(p.src)}
          >
            <img src={p.src} alt="" className={p.contain ? "avatar-contain" : undefined} />
          </button>
        ))}
      </div>

      <div
        className={drag ? "avatar-drop over" : "avatar-drop"}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void upload(f);
        }}
      >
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
          {busy ? "Working…" : "Upload your own"}
        </button>
        <span className="account-fine">or drop an image here: PNG or JPG, up to 2MB</span>
      </div>

      {msg && <p className="account-fine">{msg}</p>}
    </div>
  );
}
