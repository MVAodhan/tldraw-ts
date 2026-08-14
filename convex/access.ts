import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getClerkIdentity } from "./auth";

/**
 * Phase 5 — role resolution and permission helpers.
 *
 * Roles are resolved per (user, project):
 *  - `owner`   — the project's `ownerId`. Can do everything.
 *  - `editor`  — an explicit `projectMembers` row with role `editor`. Can sync
 *                ops and save the snapshot, but not rename/delete/invite.
 *  - `viewer`  — an explicit `projectMembers` row with role `viewer`, OR anyone
 *                when the project's `shareLevel` is `anyone-with-link`.
 *  - `null`    — no access.
 *
 * `canEdit` is true for `owner` and `editor`; `canManage` is true only for
 * `owner` (rename/delete/share/member management).
 *
 * With Clerk, user IDs are Clerk user ID strings (e.g. `user_xxx`). A pending
 * invite stores the invitee's email as a placeholder `userId` until they sign
 * in, so role resolution also matches memberships by the caller's email.
 */

export type Role = "owner" | "editor" | "viewer";

/** Resolve the caller's role for a project. Returns `null` if no access. */
export async function getRole(
  ctx: QueryCtx | MutationCtx,
  project: Doc<"projects">
): Promise<Role | null> {
  const identity = await getClerkIdentity(ctx);
  if (!identity) {
    return null;
  }
  if (project.ownerId === identity.clerkId) {
    return "owner";
  }

  // Match an explicit membership by Clerk ID, or by email (pending invite).
  const member = await ctx.db
    .query("projectMembers")
    .withIndex("by_project_user", (q) =>
      q.eq("projectId", project._id).eq("userId", identity.clerkId)
    )
    .unique();
  if (member) {
    return member.role;
  }
  if (identity.email) {
    const memberByEmail = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", project._id).eq("userId", identity.email)
      )
      .unique();
    if (memberByEmail) {
      return memberByEmail.role;
    }
  }

  if (project.shareLevel === "anyone-with-link") {
    return "viewer";
  }
  return null;
}

export function canEdit(role: Role | null): boolean {
  return role === "owner" || role === "editor";
}

export function canManage(role: Role | null): boolean {
  return role === "owner";
}

/**
 * Load a project and resolve the caller's role, throwing if the caller has no
 * access. Returns `{ project, role }`.
 */
export async function requireAccess(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">
): Promise<{ project: Doc<"projects">; role: Role }> {
  const project = await ctx.db.get(projectId);
  if (!project) {
    throw new Error("Project not found");
  }
  const role = await getRole(ctx, project);
  if (role === null) {
    throw new Error("Not authorized");
  }
  return { project, role };
}

/** Like `requireAccess` but additionally requires edit permission. */
export async function requireEdit(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">
): Promise<{ project: Doc<"projects">; role: Role }> {
  const { project, role } = await requireAccess(ctx, projectId);
  if (!canEdit(role)) {
    throw new Error("Not authorized");
  }
  return { project, role };
}

/** Like `requireAccess` but additionally requires owner permission. */
export async function requireOwner(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">
): Promise<{ project: Doc<"projects">; role: Role }> {
  const { project, role } = await requireAccess(ctx, projectId);
  if (!canManage(role)) {
    throw new Error("Not authorized");
  }
  return { project, role };
}