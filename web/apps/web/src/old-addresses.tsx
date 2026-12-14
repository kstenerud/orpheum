// SPDX-License-Identifier: MPL-2.0

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useCastingAddressLeft, useTogetherAddressLeft } from "./old-address-leaving.ts";
import { useToken } from "./services.ts";
import { useMembership } from "./together-membership.ts";
import { useTogether } from "./use-together.ts";
import { useLive } from "./page-live.ts";

/**
 * An address of the casting page, which D384 §2 took away, as a history entry may still hold one:
 * once the server has said what this device casts, the Play page of the film the cast plays, whose
 * video's area is its remote, in its place, else home. Never a film started here by it (D383 §1).
 */
export function CastingLeft(): null {
  const { sending, isSendingKnown } = useLive();
  useCastingAddressLeft(isSendingKnown, sending?.isAccepted === true ? sending.fileId : 0);
  return null;
}

/**
 * An address of Watch Together's page, which D384 §2 made a dialog, as a history entry may hold one:
 * once the session this browser is in says what it plays, the Play page of the group's film in its
 * place, the one page that plays it; with nothing playing, no session or one ended, home, the
 * session card open over it while a session is on (D722 §7). A signed-in guest's own page (/together) goes elsewhere: to the
 * group's film, or a page waiting for it (ToTheGroupsFilm), never the dialog.
 */
export function TogetherLeft(): null {
  const hosting = useMembership(tabStorage, "host");
  const viewing = useMembership(browserStorage, "viewer");
  const membership = hosting ?? viewing;
  const { snapshot } = useTogether({
    credential: membership?.credential,
    sessionToken: useToken(),
    role: "panel",
  });
  useTogetherAddressLeft({
    fileId: snapshot?.status === "connected" ? (snapshot.group?.fileId ?? 0) : undefined,
    isEnded: snapshot?.status === "ended",
    hasNone: membership === undefined,
  });
  return null;
}
