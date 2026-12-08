// SPDX-License-Identifier: MPL-2.0

/**
 * The Users page's three lists, as the admin reads them (D399): the accounts, the invitations
 * still waiting and the roles, with the page's first read standing for two of them.
 */

import {
  listAccounts,
  listAccountsPage,
  listInvitations,
  type Account,
  type Invitation,
} from "./accounts.ts";
import {
  ownGiven,
  pageReadOf,
  sectionGiven,
  wholeListOf,
  type UsersSections,
} from "./page-sections.ts";
import { rolesListedOf, useRolesRead, type RolesListed } from "./roles.ts";
import { useServices } from "./services.tsx";
import { useResource, type Resource } from "./use-resource.ts";

/** The Users page's three lists, and how to read each again. */
export interface PeopleReads {
  readonly accounts: Resource<Account[]>;
  readonly reloadAccounts: () => void;
  readonly invitations: Resource<Invitation[]>;
  readonly reloadInvitations: () => void;
  readonly roles: Resource<RolesListed>;
  readonly reloadRoles: () => void;
}

/**
 * The Users page's three lists. The accounts' first page carries the roles too, and stands for both
 * lists' first reads (the client-server audit's finding 10); good once, so a page opened again reads
 * it anew. The invitations carry their links, which a gzipped answer never does (D342): they read
 * their own.
 */
export function usePeopleReads(): PeopleReads {
  const { api } = useServices();
  const [first] = useResource("people-page", () => listAccountsPage(api), { isSingleUse: true });
  const read = pageReadOf<UsersSections>(first);
  const [accounts, reloadAccounts] = useResource("accounts", () => listAccounts(api), {
    given: ownGiven(first, (value) => wholeListOf(value.users, value.nextCursor)),
  });
  const [invitations, reloadInvitations] = useResource("invitations", () => listInvitations(api));
  const [roles, reloadRoles] = useRolesRead(
    "people-roles",
    sectionGiven(read, (sections) => ({ value: rolesListedOf(sections.roles) })),
  );
  return { accounts, reloadAccounts, invitations, reloadInvitations, roles, reloadRoles };
}
