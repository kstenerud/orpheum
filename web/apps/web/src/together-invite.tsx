// SPDX-License-Identifier: MPL-2.0

import "./watch-together.css";

import { useState, type JSX } from "react";

import { useInviting, type Issued } from "./together-inviting.ts";
import { IssuedLinkDialog } from "./together-link.tsx";
import { MakeLinkDialog } from "./together-people.tsx";

/**
 * Watch Together opened with no session on (D740's slice 5): the invite at once, whose Make link
 * starts the session and makes the link in one step, then the link to pass on, from which Invite
 * someone else comes back to the invite. Cancel before the first link leaves Watch Together off;
 * once the session is on, Cancel and Done close Watch Together's dialog, the host back to what they
 * were doing and the session left on (the owner, 2026-12-17).
 */
export function InviteDialogs(props: {
  /** Told as Make link is pressed, before the session it starts is on: the invite stays open. */
  readonly onMaking: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const [issued, setIssued] = useState<Issued | undefined>(undefined);
  const inviting = useInviting(setIssued);
  if (issued !== undefined) {
    return (
      <IssuedLinkDialog
        issued={issued}
        onInviteAnother={() => {
          setIssued(undefined);
        }}
        onClose={props.onClose}
      />
    );
  }
  return (
    <MakeLinkDialog
      {...inviting}
      onMake={(hostNote, rights) => {
        props.onMaking();
        inviting.make(hostNote, rights);
      }}
      onClose={props.onClose}
    />
  );
}
