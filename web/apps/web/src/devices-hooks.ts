// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of devices.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./devices-words.ts";
import { registrationUrl } from "./accounts.ts";
import { useOwnLink } from "./own-account.ts";
import { useServices } from "./services.ts";

/**
 * The link this person registered by, which leads any device of theirs back to the server and signs
 * no one in (D292 §4, D290 §10); undefined while they have none the server kept, or where it is not
 * theirs to show.
 */
export function useOwnLinkText(isAsked: boolean): string | undefined {
  const { navigation } = useServices();
  const own = useOwnLink();
  if (!isAsked || own.state !== "loaded" || own.value?.secret === undefined) {
    return undefined;
  }
  return registrationUrl(navigation.origin(), {
    secret: own.value.secret,
    link: own.value.link,
  });
}
