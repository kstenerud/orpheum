// SPDX-License-Identifier: MPL-2.0

/**
 * Inviting someone to watch together in one step (D740's slice 5): Make link starts the session where
 * this tab hosts none, then makes the link, so Cancel leaves Watch Together off.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { emptyDeviceFilm } from "./device-film.ts";
import { playbackPlayingHere } from "./playing-here.ts";
import { fieldProblemText } from "./problem.ts";
import { useHostRequests, type HostRequests } from "./together-hosting.ts";
import { useMembership } from "./together-membership.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import { noteLinkMade } from "./session-company.ts";
import { keepMembership } from "./together-storage.ts";
import { useRequest } from "./use-request.ts";
import { rememberAnswer } from "./use-resource.ts";

/** A link to pass on, and the note of whom it is for. */
export interface Issued {
  readonly note: string;
  readonly secret: string;
  /** The link in the discovery's form, which the server names while a discovery has claimed it. */
  readonly link?: string | undefined;
  /** When it stops admitting anyone (D346); absent for one already used. */
  readonly expiresAtMs?: number | undefined;
}

/** How a refusal to host or to make a link is told: a role that may not host says so. */
export function hostingWords(t: (key: string) => string): Parameters<typeof fieldProblemText>[2] {
  return {
    fields: { "body.hostNote": t("watchTogether.whoForName") },
    overrides: { forbidden: t("watchTogether.mayNotHost") },
  };
}

/** The invite's request: whether it runs, why it failed, and whether it starts the session. */
export interface Inviting {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** Whether this tab hosts no session, so making the link starts one. */
  readonly willStartSession: boolean;
  /**
   * Makes the link for hostNote, starting the session first where none is on. A link gives no
   * control: the host gives it to each guest once they are in (R24, D752 §7).
   */
  readonly make: (hostNote: string) => void;
}

/**
 * The session this tab hosts, started under idempotencyKey and kept as its host's membership. Its
 * details come with it, so the session's page draws them at once (D478), kept as a read answer and
 * not a handed one: the link made next is not in them, so the page asks again as it opens.
 */
async function started(requests: HostRequests, idempotencyKey: string): Promise<number> {
  const opened = await requests.start(idempotencyKey);
  rememberAnswer(hostedDetailsKey(opened.sessionId), opened.details);
  keepMembership(tabStorage(), "host", {
    sessionId: opened.sessionId,
    credential: opened.membershipCredential,
  });
  // A host starting with nothing playing here shows the group no film of their own: the bar's goes,
  // for good; one playing stays (D787 §6).
  if (playbackPlayingHere() === undefined) {
    emptyDeviceFilm();
  }
  return opened.sessionId;
}

/** Whether the invite shows in place of the session sheet's Watching with, and the ways to show and hide it. */
export interface InviteShown {
  readonly isShown: boolean;
  readonly show: () => void;
  /** Back from the invite to Watching with. */
  readonly hide: () => void;
}

/**
 * The invite, shown as Invite someone is pressed, never at once: the session sheet opens at Watching
 * with, Invite one of its buttons (D752 §4). Once it makes a link it stays through the session its
 * link starts, until Done or Cancel brings Watching with back, the session left on.
 */
export function useInviteShown(): InviteShown {
  const [isInviting, setIsInviting] = useState(false);
  return {
    isShown: isInviting,
    show: () => {
      setIsInviting(true);
    },
    hide: () => {
      setIsInviting(false);
    },
  };
}

/**
 * Making one person's link, onIssued told it once made. A link that fails after its session started
 * leaves the session on, and the next press makes the link alone.
 */
export function useInviting(onIssued: (issued: Issued) => void): Inviting {
  const { t } = useTranslation();
  const requests = useHostRequests();
  const membership = useMembership(tabStorage, "host");
  const { isBusy, problem, runRequest } = useRequest((cause) =>
    fieldProblemText(t, cause, hostingWords(t)),
  );
  return {
    isBusy,
    problem,
    willStartSession: membership === undefined,
    make: (hostNote) => {
      runRequest(async (idempotencyKey) => {
        // One key serves both: the server scopes a key by its method and path.
        const sessionId = membership?.sessionId ?? (await started(requests, idempotencyKey));
        const made = await requests.makeLink(sessionId, { hostNote }, idempotencyKey);
        // The person it is for is invited from now on, before the details are read again (D752).
        noteLinkMade(sessionId, { id: made.linkId, hostNote, joinOrder: made.joinOrder });
        onIssued({
          note: hostNote,
          secret: made.secret,
          link: made.link,
          expiresAtMs: made.expiresAtMs,
        });
      });
    },
  };
}
