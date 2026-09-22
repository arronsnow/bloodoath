import { createBrowserRouter } from "react-router-dom";
import SiteLayout from "./components/layout/SiteLayout";
import HomePage from "./pages/HomePage";

/**
 * Public routes for now. The member area (/me) and admin panel (/admin) mount
 * under their own layouts once auth lands.
 */
export const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    children: [{ path: "/", element: <HomePage /> }],
  },
]);
