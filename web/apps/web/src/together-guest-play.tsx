// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useLinkGuest } from "./play-guest.ts";
import { useServices } from "./services.ts";
import { useMembership } from "./together-membership.ts";
import { GroupFilmPage } from "./together-viewer.tsx";
import { useHeldGuestSession } from "./together-voice-hold.ts";
import { groupPlaysOf, type GroupPlays } from "./together-group-plays.ts";
import { AsksWhatPlays } from "./together-what-plays.tsx";
import { useStartMounted } from "./start-marks.ts";

/**
 * Whose a Play page's film is (D384 §2, D372 §9): for a signed-in guest in a Watch Together session
 * that plays it, the group's, followed on this page with the session around it (GroupFilmPage); for
 * anyone else, or a film the group does not play, the person's own (own), a guest still a member
 * while they watch it. Decided once, as the session first says what it plays (AsksWhatPlays); a
 * session that cannot be reached leaves the film the person's own. A session found over ends as
 * every guest's session does (useSessionEnd): home, told why, the membership forgotten, the film never
 * played as their own: a page loaded again after the host ended it played the group's film on its
 * own (the owner's S23, staging, 2026-10-30), as did the page of a device that hosts it too, the
 * person's own, once the session ended under it. Moved to by the page before it as the group went
 * on to this film, the session that page held (useHeldGuestSession) says so at once: the page goes
 * on with the session's connection and voice, never asking again. A guest by link alone, whom the
 * core gives no film of their own (D740's slice 8), is taken from a film the group does not play to
 * their page (/together), which takes them on to the group's.
 */
export function WhoseFilm(props: { readonly fileId: number; readonly own: ReactNode }): ReactNode {
  useStartMounted(); // the Play page mounted, for its start's report
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const viewing = useMembership(browserStorage, "viewer");
  const isByLink = useLinkGuest() !== undefined;
  const { fileId } = props;
  const held = groupPlaysOf(useHeldGuestSession(viewing)?.snapshot);
  const [whose, setWhose] = useState<Whose | undefined>(() =>
    held?.kind === "film" && held.fileId === fileId ? "group" : undefined,
  );
  const answered = useCallback(
    (plays: GroupPlays) => {
      setWhose(whoseOf(plays, fileId));
    },
    [fileId],
  );
  if (whose === "over") {
    // Its session ended: the page goes home (useSessionEnd), and plays nothing meanwhile.
    return null;
  }
  if (whose === "own" && isByLink) {
    return <ToTheGuestsPage />;
  }
  if (viewing === undefined || isHosting || whose === "own") {
    return props.own;
  }
  if (whose === "group") {
    return <GroupFilmPage membership={viewing} />;
  }
  return <AsksWhatPlays membership={viewing} onAnswered={answered} />;
}

/** Whose a Play page's film is, as its session says: or that the session is over. */
type Whose = "group" | "own" | "over";

/** Whose a Play page's film fileId is, given what the guest's session plays. */
function whoseOf(plays: GroupPlays, fileId: number): Whose {
  if (plays.kind === "over") {
    return "over";
  }
  return plays.kind === "film" && plays.fileId === fileId ? "group" : "own";
}

/** Takes a guest by link from a film the group does not play to their page (/together). */
function ToTheGuestsPage(): null {
  const { navigation } = useServices();
  useEffect(() => {
    navigation.replace({ screen: "together" });
  }, [navigation]);
  return null;
}
