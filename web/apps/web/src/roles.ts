// SPDX-License-Identifier: MPL-2.0

/**
 * The roles, a person's whole access (D243 §4), as the admin reads and changes them: every role and
 * the capabilities one may have, read under one key for every page that shows them (GET /roles);
 * a role made (POST /roles), changed (PUT /roles/{id}) or deleted (DELETE /roles/{id}); a person
 * given one (PUT /users/{id}/role); and a role's and a capability's words.
 */

import "./people-words.ts";

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { useMemo } from "react";

import { idempotent } from "@orpheum/sdk/idempotent";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Given, type Resource } from "./use-resource.ts";

/** A role as the admin sees it: a person's whole access (D243 §4). */
export type Role = components["schemas"]["RoleBody"];

/** A role as the admin describes it: its libraries are taken as given. */
export type RoleChange = components["schemas"]["RoleChangeBody"];

/** Every role, and the capabilities a role may have, as listRoles reads them. */
export interface RolesListed {
  readonly roles: readonly Role[];
  readonly capabilities: readonly string[];
}

/** Every role, and the capabilities a role may have. */
async function listRoles(
  api: Api,
): Promise<{ readonly roles: Role[]; readonly capabilities: string[] }> {
  return rolesListedOf(dataOrThrow(await api.GET("/roles")));
}

/** GET /roles' answer as listRoles reads it, wherever it came: its own read or a page's first. */
export function rolesListedOf(listed: components["schemas"]["RolesOutputBody"]): {
  readonly roles: Role[];
  readonly capabilities: string[];
} {
  return { roles: listed.roles ?? [], capabilities: listed.capabilities ?? [] };
}

/** Makes a role. */
async function createRole(api: Api, change: RoleChange, idempotencyKey: string): Promise<number> {
  return dataOrThrow(await api.POST("/roles", { body: change, ...idempotent(idempotencyKey) })).id;
}

/** Changes a role: a library left out is gone for its members at their next request. */
async function updateRole(api: Api, roleId: number, change: RoleChange): Promise<void> {
  throwIfRefused(await api.PUT("/roles/{id}", { params: { path: { id: roleId } }, body: change }));
}

/** Deletes a role the admin made that no one holds. */
async function deleteRole(api: Api, roleId: number): Promise<void> {
  throwIfRefused(await api.DELETE("/roles/{id}", { params: { path: { id: roleId } } }));
}

/** Gives a person a role, from their next request. */
export async function setUserRole(api: Api, userId: number, role: string): Promise<void> {
  throwIfRefused(
    await api.PUT("/users/{id}/role", { params: { path: { id: userId } }, body: { role } }),
  );
}

/**
 * Every role, and the capabilities a role may have (GET /roles), given the answer a page's first read
 * carried where it did; and how to read them again. One key for every page that shows them (the
 * People page, a person's role), so each shows what any of them read last (D478).
 */
export function useRolesRead(
  given: Given<RolesListed> | undefined,
): [Resource<RolesListed>, () => void] {
  const { api } = useServices();
  return useResource<RolesListed>("roles", () => listRoles(api), { given });
}

/** The admin's changes to roles; each fails with why the server refused it. */
export interface RoleChanges {
  /** Makes a role, under the click's key, answering its id. */
  readonly create: (change: RoleChange, idempotencyKey: string) => Promise<number>;
  readonly update: (roleId: number, change: RoleChange) => Promise<void>;
  /** Deletes a role the admin made that no one holds. */
  readonly remove: (roleId: number) => Promise<void>;
}

/** The admin's changes to roles, on the app's server. */
export function useRoleChanges(): RoleChanges {
  const { api } = useServices();
  return useMemo(
    () => ({
      create: (change, idempotencyKey) => createRole(api, change, idempotencyKey),
      update: (roleId, change) => updateRole(api, roleId, change),
      remove: (roleId) => deleteRole(api, roleId),
    }),
    [api],
  );
}

/** Whether a role's people see nothing: it does not administer and lists no library (D243 §4). */
export function isWithoutLibrary(role: Role): boolean {
  return !role.isEveryLibrary && (role.libraries ?? []).length === 0;
}

/** A role's name as a person reads it: the built-in ones in words, the admin's own as named. */
export function roleLabel(t: TFunction, name: string): string {
  if (name === "admin") {
    return t("people.roleAdmin");
  }
  return name === "user" ? t("people.roleUser") : name;
}

/** The catalogue's key for a capability's words: its wire name in camelCase. */
export function capabilityKey(capability: string): string {
  return `roles.capability.${capability.replace(/_([a-z])/gu, (_, letter: string) => letter.toUpperCase())}`;
}
