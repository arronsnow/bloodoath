import RequireAuth from "./RequireAuth";

/**
 * React Router's `lazy` gives a route a Component but no props, so the minimum
 * role has to be baked in rather than passed. This is the officer-and-above
 * flavour of RequireAuth.
 */
export default function RequireOfficer() {
  return <RequireAuth minRole="officer" />;
}
