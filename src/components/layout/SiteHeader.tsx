import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AUTH_CHANGED, hasPersistedSession } from "../../lib/authPresence";
import { reduced } from "../../lib/motion";
import ApplyButton from "./ApplyButton";
import { useContent } from "../../lib/content";

// Only ever loaded for someone who already has a session, so the landing page
// bundle stays free of the Firebase SDK.
const AccountChip = lazy(() => import("./AccountChip"));
const AdminNavLink = lazy(() => import("./AdminNavLink"));

export default function SiteHeader() {
  const { nav } = useContent();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [maybeSignedIn, setMaybeSignedIn] = useState(false);

  /*
   * Re-checked on every navigation, not only on mount.
   *
   * Signing in is client-side: the app routes to /me without ever reloading,
   * so a check that ran once at mount stayed false forever and the header
   * went on offering "Sign in" to somebody who had just used it. Every
   * sign-in and sign-out ends in a navigation, so the pathname is the signal.
   *
   * The event covers the rest -- a sign-out that lands you back where you
   * already were, and anything that changes the session without moving.
   */
  const { pathname } = useLocation();
  useEffect(() => {
    let live = true;
    const check = () =>
      void hasPersistedSession().then((yes) => {
        if (live) setMaybeSignedIn(yes);
      });

    check();
    window.addEventListener(AUTH_CHANGED, check);
    return () => {
      live = false;
      window.removeEventListener(AUTH_CHANGED, check);
    };
  }, [pathname]);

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
          {/* A route, not an anchor. As href="#top" it only jumped within the
              current page, so from /me or /admin the mark did nothing at all.
              The scroll is explicit because the router does not reset it, and
              clicking it while already home should still take you to the top. */}
          <Link
            className="logo"
            to="/"
            aria-label="Blood Oath home"
            onClick={() => scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })}
          >
            <img src="/assets/brand/blood-oath-mark.webp" alt="" />
            Blood Oath
          </Link>
          <nav className="nav-links" aria-label="Main">
            {/* A link to a section is an anchor; a link to a page is a route.
                As a plain href, /roster reloaded the whole app. */}
            {nav.map((l) =>
              l.href.startsWith("/") ? (
                <Link to={l.href} key={l.href}>
                  {l.label}
                </Link>
              ) : (
                <a href={l.href} key={l.href}>
                  {l.label}
                </a>
              ),
            )}
            {/* After FAQ, and only for officers. Suspense with no fallback so
                the nav never reflows waiting for a chunk most visitors will
                never load. */}
            {maybeSignedIn && (
              <Suspense fallback={null}>
                <AdminNavLink />
              </Suspense>
            )}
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
        {nav.map((l) =>
          l.href.startsWith("/") ? (
            <Link to={l.href} key={l.href} onClick={() => setMenuOpen(false)}>
              {l.label}
            </Link>
          ) : (
            <a href={l.href} key={l.href} onClick={() => setMenuOpen(false)}>
              {l.label}
            </a>
          ),
        )}
        {maybeSignedIn && (
          <Suspense fallback={null}>
            <AdminNavLink onNavigate={() => setMenuOpen(false)} />
          </Suspense>
        )}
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
