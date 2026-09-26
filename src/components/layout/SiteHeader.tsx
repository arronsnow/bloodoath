import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { hasPersistedSession } from "../../lib/authPresence";
import ApplyButton from "./ApplyButton";
import { useContent } from "../../lib/content";

// Only ever loaded for someone who already has a session, so the landing page
// bundle stays free of the Firebase SDK.
const AccountChip = lazy(() => import("./AccountChip"));

export default function SiteHeader() {
  const { nav } = useContent();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [maybeSignedIn, setMaybeSignedIn] = useState(false);

  useEffect(() => {
    let live = true;
    void hasPersistedSession().then((yes) => {
      if (live) setMaybeSignedIn(yes);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(scrollY > 30);
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <>
      <header className={scrolled ? "nav scrolled" : "nav"} id="nav">
        <div className="wrap">
          <a className="logo" href="#top" aria-label="Blood Oath home">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M16 2 L28 8 V17 C28 24 22.5 28.5 16 30 C9.5 28.5 4 24 4 17 V8 Z" fill="#e3263a" />
              <path d="M16 8 C19 13 21 16 21 19 A5 5 0 0 1 11 19 C11 16 13 13 16 8Z" fill="#fff" />
            </svg>
            Blood Oath
          </a>
          <nav className="nav-links" aria-label="Main">
            {nav.map((l) => (
              <a href={l.href} key={l.href}>
                {l.label}
              </a>
            ))}
          </nav>
          <div className="nav-right">
            {/* Signed out, there was no way into an account from the front
                page at all — the only door was typing /login. Signed in, the
                chip replaces both of these. */}
            {maybeSignedIn ? (
              <Suspense
                fallback={
                  <>
                    <Link className="btn btn-ghost nav-signin" to="/login">
                      Sign in
                    </Link>
                    <ApplyButton />
                  </>
                }
              >
                <AccountChip />
              </Suspense>
            ) : (
              <>
                <Link className="btn btn-ghost nav-signin" to="/login">
                  Sign in
                </Link>
                <ApplyButton />
              </>
            )}
            <button
              className="menu-btn"
              type="button"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <nav className={menuOpen ? "mnav open" : "mnav"} id="mnav" aria-label="Mobile">
        {nav.map((l) => (
          <a href={l.href} key={l.href} onClick={() => setMenuOpen(false)}>
            {l.label}
          </a>
        ))}
        <Link to="/login" onClick={() => setMenuOpen(false)}>
          Sign in
        </Link>
        <a href="#join" style={{ color: "var(--crimson-2)" }} onClick={() => setMenuOpen(false)}>
          Apply
        </a>
      </nav>
    </>
  );
}
