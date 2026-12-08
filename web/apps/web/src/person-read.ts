// SPDX-License-Identifier: MPL-2.0

/**
 * One person's page, as the admin reads it: the page's first read (GET /users/{id} with its
 * sections), the person and their devices, the first read standing for the others' first reads (the
 * client-server audit's finding 10).
 */

import { useMemo } from "react";

import {
  getUser,
  getUserPage,
  listUserDevices,
  personOf,
  type Device,
  type UserPageBody,
} from "./accounts.ts";
import {
  ownGiven,
  pageReadOf,
  sectionGiven,
  type PageRead,
  type UserSections,
} from "./page-sections.ts";
import { useServices } from "./services.tsx";
import { useResource, type Resource } from "./use-resource.ts";

/** A person's page as read: the sections it carried, the person, their devices, and reading again. */
export interface PersonRead {
  /** The page's first read's sections, for the sections drawn on it (UserSectionsContext). */
  readonly read: PageRead<UserSections>;
  readonly person: Resource<UserPageBody>;
  readonly reloadUser: () => void;
  readonly devices: Resource<Device[]>;
  readonly reloadDevices: () => void;
}

/**
 * The person userId's page. Its first read carries their devices and the roles to choose from, and
 * stands for each one's first read and the person's; good once, as the System page's, so a page
 * opened again reads it anew.
 */
export function usePersonRead(userId: number): PersonRead {
  const { api } = useServices();
  const [first] = useResource(`user-page/${String(userId)}`, () => getUserPage(api, userId), {
    isSingleUse: true,
  });
  const read = useMemo(() => pageReadOf<UserSections>(first), [first]);
  const [person, reloadUser] = useResource(
    `user/${String(userId)}`,
    () => getUser(api, userId),
    // Read again once a setting is saved, kept on screen meanwhile, so its Saved stays (D538 §4).
    { given: ownGiven(first, (value) => ({ value: personOf(value) })), isKeptOnReload: true },
  );
  const [devices, reloadDevices] = useResource(
    `person-devices/${String(userId)}`,
    () => listUserDevices(api, userId),
    { given: sectionGiven(read, (sections) => ({ value: sections.devices.devices ?? [] })) },
  );
  return { read, person, reloadUser, devices, reloadDevices };
}
