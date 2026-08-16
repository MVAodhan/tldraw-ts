import { useConvexQuery } from "@convex-dev/react-query";
import { api } from "convex/_generated/api";
import { useAuth } from "@clerk/tanstack-react-start";

/**
 * Whether the current user is approved to use the app.
 * Returns `null` while loading, `true` if approved, `false` if not approved.
 */
export function useIsApproved(): boolean | null {
  const { isLoaded, isSignedIn } = useAuth();
  const approved = useConvexQuery(
    api.projects.isApproved,
    typeof document !== "undefined" ? {} : "skip"
  );

  // Not signed in → not approved. Still loading auth → null.
  if (!isLoaded) return null;
  if (!isSignedIn) return false;
  return approved ?? null;
}