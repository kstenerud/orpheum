// SPDX-License-Identifier: MPL-2.0

/**
 * The bar's one pill (D766 §B9), which took the place of its two chips (R13, D752 §3), and over the
 * film in full screen too (D772 §4): where the film plays and whether anyone else watches, opening
 * the tab's one session sheet (session-sheet.tsx, session-panel-open.ts), so an old address that
 * opens the panel opens the same sheet. It is read from the session store, the one account of the
 * output and the company, so the bar says what the pad and the Play button say.
 */

import type { JSX } from "react";

import type { CastFilm } from "./cast.ts";
import { useLive } from "./page-live.ts";
import { SessionChip, type SessionChipState } from "./session-chip.tsx";
import { openSessionSheet } from "./session-panel-open.ts";
import type { SessionOutput } from "./session-output.ts";
import { useSessionOutput } from "./session-store.ts";
import type { Company } from "./session-company.ts";
import { useCompany } from "./together-membership.ts";
import { useHostedElsewhereHere } from "./together-mine.ts";

/**
 * The bar's one pill (D766 §B9), where it stands and whether anyone else watches: pressed, the
 * session sheet at its top, a cast started there moving film as the output chip's does. Faint while
 * lit and the live connection is down (VQ477). Inactive while the person's session is on another of
 * their devices, which this one takes over from the sheet (D867 §7).
 */
export function NowPlayingPill(props: {
  readonly isCompact: boolean;
  readonly film?: CastFilm | undefined;
}): JSX.Element {
  const output = outputChipOf(useSessionOutput().where);
  const ownCompany = companyChipOf(useCompany());
  const elsewhere = useHostedElsewhereHere();
  const company: Extract<SessionChipState, { kind: "company" }> =
    elsewhere === undefined
      ? ownCompany
      : { kind: "company", company: { who: "elsewhere", device: elsewhere.deviceName } };
  const isLastHeard = !useLive().isSendingToldNow;
  return (
    <SessionChip
      state={{ kind: "both", output: output.output, company: company.company }}
      isCompact={props.isCompact}
      isLastHeard={isLastHeard}
      onPress={() => {
        openSessionSheet("playingOn", props.film);
      }}
    />
  );
}

/** The output chip's state: here, handing over to a screen, or on a screen that has it still. */
function outputChipOf(
  where: SessionOutput["where"],
): Extract<SessionChipState, { kind: "output" }> {
  switch (where.kind) {
    case "here":
      return { kind: "output", output: { where: "here" } };
    case "handingOver":
      return { kind: "output", output: { where: "handingOver", screen: where.name } };
    case "another":
      return where.isOver
        ? { kind: "output", output: { where: "here" } }
        : { kind: "output", output: { where: "another", screen: where.cast.receiverName } };
  }
}

/**
 * The company chip's state: alone; hosting, with the others joined, or invited while none has; a
 * guest, with the host once the roster names them, else with one, the host not yet named.
 */
function companyChipOf(company: Company): Extract<SessionChipState, { kind: "company" }> {
  switch (company.kind) {
    case "alone":
      return { kind: "company", company: { who: "alone" } };
    case "hosting": {
      const others = company.people.filter((person) => !person.isYou).length;
      return others === 0
        ? { kind: "company", company: { who: "invited" } }
        : { kind: "company", company: { who: "with", count: others } };
    }
    case "guest":
      return company.host === undefined
        ? { kind: "company", company: { who: "with", count: 1 } }
        : { kind: "company", company: { who: "guest", host: company.host.name } };
  }
}
