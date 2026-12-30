// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of watch-together.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useState, type RefObject } from "react";
import { useToken } from "./services.ts";
import { useFocusBackOnInvite } from "./together-invite-focus.ts";
import type { Issued } from "./together-inviting.ts";
import type { Membership } from "./together-storage.ts";
import { useTogether } from "./use-together.ts";
import { useClosedOnJoining, type SessionDetails } from "./hosted-details.ts";

/** Whether someone has joined by the link whose secret is secret. */
function isUsed(details: SessionDetails, secret: string): boolean {
  return (details.links ?? []).some(
    (link) => link.secret === secret && link.usedByMemberId !== undefined,
  );
}

/** Whether someone has joined by the link dialog shows, unused as it was shown (useClosedOnJoining). */
function isJoinedBy(dialog: SessionDialog, details: SessionDetails): boolean {
  return dialog?.kind === "issued" && !dialog.wasUsed && isUsed(details, dialog.secret);
}

/** What stands in the place of the session's controls: inviting, or a link to pass on (D752 §4). */
export type SessionDialog =
  | { readonly kind: "makeLink" }
  | ({ readonly kind: "issued"; readonly wasUsed: boolean } & Issued)
  | undefined;

/** The session page's own connection to its session, a panel: it plays nothing. */
export function usePanelConnection(membership: Membership): ReturnType<typeof useTogether> {
  const token = useToken();
  return useTogether({ credential: membership.credential, sessionToken: token, role: "panel" });
}

/**
 * What stands in the place of the host's session's controls, the invite or a link to pass on, gone as
 * the link's person joins (useClosedOnJoining).
 */
export function useSessionDialog(details: SessionDetails): {
  readonly dialog: SessionDialog;
  readonly invite: () => void;
  readonly showIssued: (issued: Issued) => void;
  readonly close: () => void;
  /** The controls, given back the focus as what stood in their place goes. */
  readonly controlsRef: RefObject<HTMLDivElement | null>;
} {
  const [dialog, setDialog] = useState<SessionDialog>(undefined);
  useClosedOnJoining(isJoinedBy(dialog, details), setDialog);
  const controlsRef = useFocusBackOnInvite(dialog !== undefined);
  return {
    dialog,
    controlsRef,
    invite: () => {
      setDialog({ kind: "makeLink" });
    },
    showIssued: (issued) => {
      setDialog({ kind: "issued", ...issued, wasUsed: isUsed(details, issued.secret) });
    },
    close: () => {
      setDialog(undefined);
    },
  };
}
