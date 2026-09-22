import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { guild } from "../../types/guild";
import { reduced } from "../../lib/motion";
import { hasDiscordInvite } from "../../lib/discord";
import { useTheme } from "../../lib/theme";
import { useToast } from "../../lib/toast";
import type { PaletteItem } from "../../types/guild";

const PaletteContext = createContext<{ open: () => void } | null>(null);

export function useCommandPalette() {
  const ctx = useContext(PaletteContext);
  if (!ctx) throw new Error("useCommandPalette must be used inside CommandPaletteProvider");
  return ctx;
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const items = guild.palette;
  const { cycleTheme } = useTheme();
  const toast = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const shown = useMemo(() => {
    const q = query.toLowerCase().trim();
    return items.filter((i) => i[0].toLowerCase().includes(q));
  }, [items, query]);

  const selected = Math.min(sel, Math.max(0, shown.length - 1));

  const open = useCallback(() => {
    setQuery("");
    setSel(0);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  const go = useCallback(
    (i: PaletteItem | undefined) => {
      if (!i) return;
      close();
      if (i[2] === "theme") {
        toast("Theme: " + cycleTheme());
        return;
      }
      if (i[2] === "discord") {
        if (!hasDiscordInvite()) {
          toast("Add the Discord invite link in the GUILD config.");
          return;
        }
        window.open(guild.site.discordUrl, "_blank", "noopener");
        return;
      }
      document.querySelector(i[2])?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    },
    [close, cycleTheme, toast],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) close();
        else open();
      }
      if (!isOpen) return;
      if (e.key === "Escape") close();
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSel((s) => (Math.min(s, Math.max(0, shown.length - 1)) + 1) % Math.max(1, shown.length));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSel((s) => {
          const c = Math.min(s, Math.max(0, shown.length - 1));
          return (c - 1 + shown.length) % Math.max(1, shown.length);
        });
      }
      if (e.key === "Enter") {
        e.preventDefault();
        go(shown[selected]);
      }
    };
    addEventListener("keydown", onKeyDown);
    return () => removeEventListener("keydown", onKeyDown);
  }, [isOpen, open, close, go, shown, selected]);

  return (
    <PaletteContext.Provider value={{ open }}>
      {children}
      <div
        className={isOpen ? "palette open" : "palette"}
        role="dialog"
        aria-modal="true"
        aria-label="Quick navigation"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="pal-box">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSel(0);
            }}
            placeholder="Where do you want to go?"
            autoComplete="off"
            aria-label="Search"
          />
          <ul className="pal-list" role="listbox">
            {shown.length ? (
              shown.map((i, k) => (
                <li
                  key={i[0]}
                  role="option"
                  aria-selected={k === selected}
                  className={k === selected ? "sel" : ""}
                  onClick={() => go(i)}
                >
                  <span>{i[0]}</span>
                  <span className="grp">{i[1]}</span>
                </li>
              ))
            ) : (
              <div className="pal-empty">No matches. Try "apply" or "raid".</div>
            )}
          </ul>
        </div>
      </div>
    </PaletteContext.Provider>
  );
}
