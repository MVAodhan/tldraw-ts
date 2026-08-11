import { useNavigate } from "@tanstack/react-router";
import { useConvexAuth } from "@convex-dev/auth/react";
import { useEffect } from "react";

/**
 * Redirects unauthenticated users to the sign-in page.
 * Returns `true` while auth state is still loading or the user is signed in,
 * and `false` once we know they're unauthenticated (so the caller can render
 * a loading state instead of flashing protected content).
 */
export function useRequireAuth(): boolean {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      navigate({ to: "/sign-in/$" });
    }
  }, [isLoading, isAuthenticated, navigate]);

  return isLoading || isAuthenticated;
}
