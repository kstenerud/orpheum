// SPDX-License-Identifier: MPL-2.0

import "./watch-together.css";

import { useState, type JSX } from "react";

import { useInviting, type Issued } from "./together-inviting.ts";
import { IssuedLink } from "./together-link.tsx";
import { MakeLinkInline } from "./together-people.tsx";

/**
 * The invite, the one there is, drawn in place of what opened it (D752 §4): in the session sheet, in
 * Watching with's section, the sheet staying open; in Watch Together's dialog, its body; in the place
 * of the host's session's controls (watch-together.tsx). Make link, which starts the session where
 * none is on (D740's slice 5), then the link to pass on, from which Invite someone else comes back to
 * the invite; or, opened at a link made before (firstShown), that link. Cancel and Done are onDone:
 * the sheet back to Watching with, the dialog closed, the controls back, the session left on (the
 * owner, 2026-12-17).
 */
export function InviteInline(props: {
  /** Told as Make link is pressed, before the session it starts is on: the invite stays shown. */
  readonly onMaking: () => void;
  readonly onDone: () => void;
  /**
   * Told the link made, and undefined as Invite someone else goes back to making one: the host's
   * controls read their session again with it, and put the invite away as its person joins.
   */
  readonly onIssued?: ((issued: Issued | undefined) => void) | undefined;
  /** The link it shows first, made before: a person's own shown again by the host's controls. */
  readonly firstShown?: Issued | undefined;
}): JSX.Element {
  const [issued, setIssued] = useState<Issued | undefined>(props.firstShown);
  const { onIssued } = props;
  const shown = (now: Issued | undefined): void => {
    setIssued(now);
    onIssued?.(now);
  };
  const inviting = useInviting(shown);
  if (issued !== undefined) {
    return (
      <IssuedLink
        issued={issued}
        onInviteAnother={() => {
          shown(undefined);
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
