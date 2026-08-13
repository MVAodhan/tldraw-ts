import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@clerk/tanstack-react-start";
import { useEffect } from "react";

/**
 * Redirects unauthenticated users to the sign-in page.
 * Returns `true` while auth state is still loading or the user is signed in,
 * and `false` once we know they're unauthenticated (so the caller can render
 * a loading state instead of flashing protected content).
 */
export function useRequireAuth(): boolean {
  const { isLoaded, isSignedIn } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      navigate({ to: "/sign-in/$" });
    }
  }, [isLoaded, isSignedIn, navigate]);

  return !isLoaded || isSignedIn;
}
