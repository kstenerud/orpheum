// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of app.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { components } from "@orpheum/sdk/gen/api";
import { useCallback, useState } from "react";
import { usePathMoveCount, useRoute, useServices } from "./services.ts";
import { forgetMembership } from "./together-storage.ts";
import { Remembered, useRemembered } from "./remembered.ts";
import { useShellPart, type ShellRead } from "./shell-read.ts";
import { useShellMeRead, type Me } from "./signed-in-me.ts";
import { useClientSettingsRead } from "./client-settings-read.ts";
import { forgetTheSession } from "./session-forgetting.ts";
import { rememberAnswer, type Resource } from "./use-resource.ts";

/**
 * Has the tab forget everything it holds of the session as it changes, signed out or signed in anew,
 * in the one place that does (session-forgetting.ts), so no one's page draws what an earlier session
 * read: drawn in the same render, before any page under it reads what it remembers. A sign-in ended
 * elsewhere, as a 401 ends it, lets a signed-in guest's session go too: they go to sign in, not to a
 * guest by link's page holding them (P16, D787 §7).
 */
export function useTheSessionForgottenAsItChanges(token: string | undefined): void {
  const { storage } = useServices();
  const [heldOf, setHeldOf] = useState(token);
  if (token !== heldOf) {
    forgetTheSession();
    if (token === undefined) {
      forgetMembership(storage, "viewer");
    }
    setHeldOf(token);
  }
}

/**
 * Whether this page, under a discovery's loader that leaves for the discovery's sign-in once signed
 * out (Services.willLeaveWhenSignedOut; client-origin-run.ts's leaveWhenSignedOut), was signed
 * out: the server's sign-in, drawn meanwhile, showed for a while before the discovery's replaced it
 * (the owner's Fire TV, 2026-10-29: "That would be confusing for a user"). A page that opened signed
 * out shows the server's sign-in as before, the loader going nowhere.
 */
export function useIsLeavingForTheDiscovery(isSignedIn: boolean): boolean {
  const { realm, willLeaveWhenSignedOut } = useServices();
  const [wasSignedIn, setWasSignedIn] = useState(isSignedIn);
  if (isSignedIn && !wasSignedIn) {
    setWasSignedIn(true);
  }
  return (willLeaveWhenSignedOut ?? realm !== undefined) && wasSignedIn && !isSignedIn;
}

/** Who is signed in, a way to read it again, and what the shell's one essential read said. */
interface SignedInRead {
  readonly me: Resource<components["schemas"]["UserBody"]>;
  readonly readMeAgain: () => void;
  /** Keeps a change the client made to who is signed in as the answer read, asking nothing. */
  readonly keepMe: (me: Me) => void;
  readonly shellRead: ShellRead;
}

/**
 * Reads who is signed in, again on each path the page moves to, its first read the shell's one
 * essential read (D476), and keeps what it said last while it is read again.
 */
export function useSignedInRead(): SignedInRead {
  const { session, firstRead } = useServices();
  const route = useRoute();
  // Read again on each path the page moves to: an admin administers only from home (D297 §6), and a
  // page that started on the core's public name and moved to its LAN name showed no admin until
  // reloaded (the owner's Chrome, 2026-10-15).
  const meKey = `me:${String(usePathMoveCount())}`;
  // The first read is the shell's one essential read, which carries what the shell reads as it starts
  // (D476, principles §30); after a sign-in, its answer stands for that read, and none is made; so
  // does the first read the page's start handed, with the screen's and the sessions' (D723 §2).
  const [firstMeKey] = useState(meKey);
  const [handedUser] = useState(() => {
    firstRead?.handOnce(route);
    return session.handedUser() ?? firstRead?.me();
  });
  const isFirstRead = meKey === firstMeKey;
  const [meNow, readMeAgain] = useShellMeRead(meKey, {
    isShellRead: isFirstRead,
    given: isFirstRead && handedUser !== undefined ? { value: handedUser } : undefined,
  });
  const [shellRead, setShellRead] = useState<ShellRead>(
    handedUser === undefined ? { state: "waiting" } : { state: "read", shell: handedUser.shell },
  );
  if (shellRead.state === "waiting" && meNow.state !== "loading") {
    setShellRead({
      state: "read",
      shell: meNow.state === "loaded" ? meNow.value.shell : undefined,
    });
  }
  // While it is read again, what it said last stays: the warning sign and the admin's places went
  // and came back at each move (the owner, 2026-10-17: "disappears for a split-second every now and
  // then").
  // Kept by this signed-in page alone, so another sign-in never starts from it.
  const [rememberedMe] = useState(() => new Remembered<components["schemas"]["UserBody"]>());
  const me = useRemembered("me", meNow, rememberedMe);
  const keepMe = useCallback(
    (value: Me): void => {
      rememberAnswer(meKey, value);
    },
    [meKey],
  );
  return { me, readMeAgain, keepMe, shellRead };
}

/** The server settings every client reads, once read. */
export function useClientSettings(): components["schemas"]["ClientSettingsBody"] | undefined {
  const clientSettings = useClientSettingsRead(useShellPart((shell) => shell.clientSettings));
  return clientSettings.state === "loaded" ? clientSettings.value : undefined;
}
