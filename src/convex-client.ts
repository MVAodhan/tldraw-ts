import { ConvexQueryClient } from "@convex-dev/react-query";
import { QueryClient } from "@tanstack/react-query";

const CONVEX_URL = (import.meta as any).env.VITE_CONVEX_URL!;
if (!CONVEX_URL) {
  console.error("missing envar VITE_CONVEX_URL");
}

export const convexQueryClient = new ConvexQueryClient(CONVEX_URL);

let connected = false;

export function connectConvexQueryClient(queryClient: QueryClient) {
  if (connected) return;
  connected = true;
  convexQueryClient.connect(queryClient);
}