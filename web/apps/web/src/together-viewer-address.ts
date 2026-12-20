// SPDX-License-Identifier: MPL-2.0

import { useEffect, useSyncExternalStore } from "react";

import { secretFromHash } from "./accounts.ts";
import { resumes } from "./router.ts";
import { browserStorage } from "./browser-storage.ts";
import { useRoute, useServices } from "./services.ts";
import { forgetMembership, readMembership, type Membership } from "./together-storage.ts";

// A Watch Together viewer's page and its address, whose link the guest joins by: a link pasted into
// the tab, the link already joined by leaving the address, and a signed-in guest's way to the
// group's film.

/**
 * Whether the page asks its guest to answer their link, a link's secret after # on their page
 * (/together): the page is the join's alone, no navigation and no bar of what plays around it, the
 * join the one thing to answer (the owner, 2026-12-20: "They should only have the option to answer
 * the join request"). Once joined, the secret leaves the address, and the page has them again.
 */
export function useIsTheJoinAsked(): boolean {
  const { navigation } = useServices();
  const route = useRoute();
  const fragment = useSyncExternalStore(
    navigation.subscribe,
    navigation.fragment,
    navigation.fragment,
  );
  return route.screen === "together" && secretFromHash(fragment) !== undefined;
}

/**
 * A link pasted into a tab already here changes only what follows #, and the page does not load
 * again: the new link is joined in place of whatever this browser was in, unless it is the same.
 */
export function usePastedLinks(setSecret: (secret: string) => void, again: () => void): void {
  const { navigation } = useServices();
  useEffect(
    () =>
      navigation.subscribe(() => {
        const pasted = secretFromHash(navigation.fragment());
        if (pasted !== undefined) {
          if (readMembership(browserStorage(), "viewer")?.link !== pasted) {
            forgetMembership(browserStorage(), "viewer");
          }
          setSecret(pasted);
          again();
        }
      }),
    [navigation, setSecret, again],
  );
}

/**
 * Takes the link out of the address when the page comes back by the link it already joined by
 * (membership kept, secret the link in the address), as the join takes it out.
 */
export function useJoinedLinkLeavesTheAddress(
  membership: Membership | undefined,
  secret: string | undefined,
): void {
  const { navigation } = useServices();
  useEffect(() => {
    if (membership !== undefined && secret !== undefined) {
      navigation.replace({ screen: "together" });
    }
  }, [membership, secret, navigation]);
}

/**
 * Replaces a signed-in guest's way in with the Play page of the group's film, fileId, once the
 * session says one plays (D384 §2); 0, nothing yet, stays.
 */
export function useGoesToTheGroupsFilm(fileId: number): void {
  const { navigation } = useServices();
  useEffect(() => {
    if (fileId !== 0) {
      navigation.replace({ screen: "play", fileId, start: resumes });
    }
  }, [fileId, navigation]);
}

/**
 * Replaces a guest by link's way in with their page (/together) when the film asked for is not the
 * one the group plays: a link guest plays only the group's film (D740's slice 8).
 */
export function useToTheGuestsPage(): void {
  const { navigation } = useServices();
  useEffect(() => {
    navigation.replace({ screen: "together" });
  }, [navigation]);
}
