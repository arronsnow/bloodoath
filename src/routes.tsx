import { createBrowserRouter } from "react-router-dom";
import SiteLayout from "./components/layout/SiteLayout";
import HomePage from "./pages/HomePage";

/**
 * Everything under AccountLayout is code-split; the landing page stays lean.
 *
 * The retry is for deploys. Chunk filenames carry a content hash, so once a
 * new build is live the old ones are gone -- and anyone with the site already
 * open is still running the previous index, pointing at files that 404. The
 * first they know of it is "Failed to fetch dynamically imported module" on
 * whatever page they clicked next.
 *
 * A reload fixes it, because index.html is served no-cache while /assets is
 * immutable, so the browser picks up the new index and its new chunk names.
 * Doing that reload here means nobody has to be told to press refresh.
 *
 * Guarded by a sessionStorage flag: if the import still fails after a reload
 * the problem is not a stale build, and looping would turn a broken chunk
 * into an unusable site.
 */
const RELOADED = "bo-chunk-reload";

const load = (importer: () => Promise<{ default: React.ComponentType }>) => async () => {
  try {
    const mod = await importer();
    try {
      sessionStorage.removeItem(RELOADED);
    } catch {
      /* blocked storage: the retry simply will not be suppressed */
    }
    return { Component: mod.default };
  } catch (e) {
    let triedAlready = true;
    try {
      triedAlready = sessionStorage.getItem(RELOADED) === "1";
      if (!triedAlready) sessionStorage.setItem(RELOADED, "1");
    } catch {
      /* no storage, so do not reload: we cannot tell a loop from a first try */
    }
    if (!triedAlready) {
      location.reload();
      // Never settles; the reload is already under way.
      await new Promise(() => {});
    }
    throw e;
  }
};

export const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    children: [
      { path: "/", element: <HomePage /> },
      {
        lazy: load(() => import("./components/layout/AccountLayout")),
        children: [
          { path: "/login", lazy: load(() => import("./pages/LoginPage")) },
          // Public: no guard, and both read publicProfiles rather than members.
          { path: "/u/:username", lazy: load(() => import("./pages/ProfilePage")) },
          { path: "/roster", lazy: load(() => import("./pages/RosterPage")) },
          { path: "/privacy", lazy: load(() => import("./pages/PrivacyPage")) },
          { path: "/auth/callback", lazy: load(() => import("./pages/AuthCallbackPage")) },
          {
            lazy: load(() => import("./components/layout/RequireAuth")),
            children: [{ path: "/me", lazy: load(() => import("./pages/MePage")) }],
          },
          {
            // Officers and admins only; the guard is convenience, the Firestore
            // rules are what actually protect the content.
            lazy: load(() => import("./components/layout/RequireOfficer")),
            children: [
              {
                path: "/admin",
                lazy: load(() => import("./pages/admin/AdminLayout")),
                children: [
                  { index: true, lazy: load(() => import("./pages/admin/AdminHome")) },
                  { path: "settings", lazy: load(() => import("./pages/admin/AdminSettings")) },
                  // Before ":key" in intent, though the router ranks the static
                  // segment higher regardless of order.
                  { path: "roster", lazy: load(() => import("./pages/admin/AdminRoster")) },
                  { path: "applicants", lazy: load(() => import("./pages/admin/AdminApplicants")) },
                  { path: ":key", lazy: load(() => import("./pages/admin/AdminCollection")) },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
]);
