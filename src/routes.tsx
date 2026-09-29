import { createBrowserRouter } from "react-router-dom";
import SiteLayout from "./components/layout/SiteLayout";
import HomePage from "./pages/HomePage";

/** Everything under AccountLayout is code-split; the landing page stays lean. */
const load = (importer: () => Promise<{ default: React.ComponentType }>) => async () => ({
  Component: (await importer()).default,
});

export const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    children: [
      { path: "/", element: <HomePage /> },
      {
        lazy: load(() => import("./components/layout/AccountLayout")),
        children: [
          { path: "/login", lazy: load(() => import("./pages/LoginPage")) },
          // Public: no guard, and it reads publicProfiles rather than members.
          { path: "/u/:username", lazy: load(() => import("./pages/ProfilePage")) },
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
