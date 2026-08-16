import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { isAdmin as isAdminFn } from "./accessConfig";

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