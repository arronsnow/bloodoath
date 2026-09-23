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
          { path: "/auth/callback", lazy: load(() => import("./pages/AuthCallbackPage")) },
          {
            lazy: load(() => import("./components/layout/RequireAuth")),
            children: [{ path: "/me", lazy: load(() => import("./pages/MePage")) }],
          },
        ],
      },
    ],
  },
]);
