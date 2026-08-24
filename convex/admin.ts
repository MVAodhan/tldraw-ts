import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { isAdmin as isAdminFn, isEmailApproved } from "./accessConfig";
import { getClerkIdentity } from "./auth";

/**
 * Admin — manage the approved-email allowlist.
 *
 * Only users whose email is in the `ADMIN_EMAILS` env var can access these.
 * Admins can add/remove emails from the `approvedEmails` table, which controls
 * who can create rooms (keeping usage within the free tier).
 */

/** Whether the current user is an admin. Used by the frontend to show admin UI. */
export const isAdmin = query({
  args: {},
  handler: async (ctx) => {
    return await isAdminFn(ctx);
  },
});

/** Whether the given email is in the approved allowlist. Callable from actions. */
export const isEmailApprovedQuery = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await isEmailApproved(ctx, args.email);
  },
});

/** List all approved emails. Admin only. */
export const listApprovedEmails = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdminFn(ctx))) {
      throw new Error("Not authorized");
    }
    const rows = await ctx.db.query("approvedEmails").collect();
    return rows.map((row) => row.email);
  },
});

/** Add an email to the approved allowlist. Admin only. */
export const addApprovedEmail = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    if (!(await isAdminFn(ctx))) {
      throw new Error("Not authorized");
    }
    const email = args.email.trim().toLowerCase();
    if (!email) {
      throw new Error("Email is required");
    }
    const existing = await ctx.db
      .query("approvedEmails")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      throw new Error("That email is already approved");
    }
    await ctx.db.insert("approvedEmails", { email });
  },
});

/** Remove an email from the approved allowlist. Admin only. */
export const removeApprovedEmail = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    if (!(await isAdminFn(ctx))) {
      throw new Error("Not authorized");
    }
    const email = args.email.trim().toLowerCase();
    const existing = await ctx.db
      .query("approvedEmails")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
  },
});

/**
 * Request approval to create rooms. Any signed-in user can call this.
 * Creates a row in `pendingApprovals` for an admin to review.
 */
export const requestApproval = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await getClerkIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }
    const email = identity.email.toLowerCase();
    if (!email) {
      throw new Error("No email on account");
    }

    // If already approved, nothing to request.
    const approved = await ctx.db
      .query("approvedEmails")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (approved) {
      throw new Error("You're already approved");
    }

    const existing = await ctx.db
      .query("pendingApprovals")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      throw new Error("You've already requested approval");
    }

    await ctx.db.insert("pendingApprovals", {
      email,
      name: identity.name,
      requestedAt: Date.now(),
    });
  },
});

/** Whether the current user has a pending approval request. */
export const hasPendingApproval = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getClerkIdentity(ctx);
    if (!identity) {
      return false;
    }
    const row = await ctx.db
      .query("pendingApprovals")
      .withIndex("by_email", (q) => q.eq("email", identity.email.toLowerCase()))
      .unique();
    return !!row;
  },
});

/** List pending approval requests. Admin only. */
export const listPendingApprovals = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdminFn(ctx))) {
      throw new Error("Not authorized");
    }
    const rows = await ctx.db.query("pendingApprovals").order("desc").collect();
    return rows.map((row) => ({
      email: row.email,
      name: row.name,
      requestedAt: row.requestedAt,
    }));
  },
});

/** Approve a pending request: add to allowlist and remove the request. Admin only. */
export const approveRequest = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    if (!(await isAdminFn(ctx))) {
      throw new Error("Not authorized");
    }
    const email = args.email.trim().toLowerCase();
    const pending = await ctx.db
      .query("pendingApprovals")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!pending) {
      throw new Error("No pending request for that email");
    }
    // Add to allowlist (idempotent).
    const approved = await ctx.db
      .query("approvedEmails")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!approved) {
      await ctx.db.insert("approvedEmails", { email });
    }
    await ctx.db.delete(pending._id);
  },
});

/** Deny a pending request: remove it without approving. Admin only. */
export const denyRequest = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    if (!(await isAdminFn(ctx))) {
      throw new Error("Not authorized");
    }
    const email = args.email.trim().toLowerCase();
    const pending = await ctx.db
      .query("pendingApprovals")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (pending) {
      await ctx.db.delete(pending._id);
    }
  },
});