// SPDX-License-Identifier: MPL-2.0

import "./watch-together.css";

import { useState, type JSX } from "react";

import { useInviting } from "./together-inviting.ts";
import { IssuedLinkDialog } from "./together-link.tsx";
import { MakeLinkDialog, type Issued } from "./together-people.tsx";

/**
 * Watch Together opened with no session on (D740's slice 5): the invite at once, whose Make link
 * starts the session and makes the link in one step, then the link to pass on, from which Invite
 * someone else comes back to the invite. Cancel before the first link leaves Watch Together off;
 * once the session is on, Cancel and Done go to the session's own dialog, its people and the panel
 * over the film moved in (D440 §6).
 */
export function InviteDialogs(props: {
  /** Told as Make link is pressed, before the session it starts is on: the invite stays open. */
  readonly onMaking: () => void;
  /** Told as the invite or its link is closed with the session on. */
  readonly onDone: () => void;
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
        onClose={props.onDone}
      />
    );
  }
  // What a link gives at first is the server's to say until the session is on (D740 §3).
  return (
    <MakeLinkDialog
      {...inviting}
      nextRights={undefined}
      onMake={(hostNote, rights) => {
        props.onMaking();
        inviting.make(hostNote, rights);
      }}
      onClose={inviting.willStartSession ? props.onClose : props.onDone}
    />
  );
}
