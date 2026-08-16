import { useConvexQuery } from "@convex-dev/react-query";
import { api } from "convex/_generated/api";
import { useAuth } from "@clerk/tanstack-react-start";

/**
 * Whether the current user is an admin (has access to the /admin page).
 * Returns `null` while loading, `true` if admin, `false` if not.
 */
export function useIsAdmin(): boolean | null {
  const { isLoaded, isSignedIn } = useAuth();
  const isAdmin = useConvexQuery(
    api.admin.isAdmin,
    typeof document !== "undefined" ? {} : "skip"
  );

  if (!isLoaded) return null;
  if (!isSignedIn) return false;
  return isAdmin ?? null;
}