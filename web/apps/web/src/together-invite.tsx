// SPDX-License-Identifier: MPL-2.0

import "./watch-together.css";

import { useState, type JSX } from "react";

import { useInviting, type Issued } from "./together-inviting.ts";
import { IssuedLink } from "./together-link.tsx";
import { MakeLinkInline } from "./together-people.tsx";

/**
 * The invite, drawn in place of what opened it (D752 §4): in the session sheet, in Watching with's
 * section, the sheet staying open; in Watch Together's dialog, its body. Make link, which starts the
 * session where none is on (D740's slice 5), then the link to pass on, from which Invite someone else
 * comes back to the invite. Cancel and Done are onDone: the sheet back to Watching with, the dialog
 * closed, the session left on (the owner, 2026-12-17).
 */
export function InviteInline(props: {
  /** Told as Make link is pressed, before the session it starts is on: the invite stays shown. */
  readonly onMaking: () => void;
  readonly onDone: () => void;
}): JSX.Element {
  const [issued, setIssued] = useState<Issued | undefined>(undefined);
  const inviting = useInviting(setIssued);
  if (issued !== undefined) {
    return (
      <IssuedLink
        issued={issued}
        onInviteAnother={() => {
          setIssued(undefined);
        }}
        onDone={props.onDone}
      />
    );
  }
  return (
    <MakeLinkInline
      {...inviting}
      onMake={(hostNote) => {
        props.onMaking();
        inviting.make(hostNote);
      }}
      onCancel={props.onDone}
    />
  );
}
