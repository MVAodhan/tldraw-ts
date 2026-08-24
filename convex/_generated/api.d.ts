/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as accessConfig from "../accessConfig.js";
import type * as admin from "../admin.js";
import type * as assets from "../assets.js";
import type * as auth from "../auth.js";
import type * as drawRestriction from "../drawRestriction.js";
import type * as http from "../http.js";
import type * as projectMembers from "../projectMembers.js";
import type * as projectOps from "../projectOps.js";
import type * as projects from "../projects.js";
import type * as scrapes from "../scrapes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  accessConfig: typeof accessConfig;
  admin: typeof admin;
  assets: typeof assets;
  auth: typeof auth;
  drawRestriction: typeof drawRestriction;
  http: typeof http;
  projectMembers: typeof projectMembers;
  projectOps: typeof projectOps;
  projects: typeof projects;
  scrapes: typeof scrapes;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
