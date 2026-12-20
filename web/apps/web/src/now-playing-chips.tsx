// SPDX-License-Identifier: MPL-2.0

/**
 * The bar's two chips (R13, D752 §3): the output chip, where the film plays, and the company chip,
 * who watches with this person, each opening the tab's one session sheet (session-sheet.tsx,
 * session-panel-open.ts) at its section, so an old address that opens the panel opens the same
 * sheet. Each is read from the session store, the one
 * account of the output and the company, so the bar says what the pad and the Play button say.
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

/**
 * The chips, a pill each (isCompact on a phone's chip row): pressed, each opens the session sheet at
 * its section over the page (D752 §4), the output's at Playing on, a cast started there moving film
 * where the bar names one (the session's film this tab hosts), else the Play page's own; the
 * company's at Watching with. The bar's place draws the sheet (now-playing.tsx). A lit output chip
 * is faint while the live connection is down, as the server last said it (VQ477).
 */
export function NowPlayingChips(props: {
  readonly isCompact: boolean;
  readonly film?: CastFilm | undefined;
}): JSX.Element {
  const output = outputChipOf(useSessionOutput().where);
  const company = companyChipOf(useCompany());
  const isLastHeard = !useLive().isSendingToldNow;
  return (
    <div className="now-playing__chips">
      <SessionChip
        state={output}
        isCompact={props.isCompact}
        isLastHeard={isLastHeard}
        onPress={() => {
          openSessionSheet("playingOn", props.film);
        }}
      />
      <SessionChip
        state={company}
        isCompact={props.isCompact}
        onPress={() => {
          openSessionSheet("watchingWith");
        }}
      />
    </div>
  );
}

/**
 * The bar's one pill (D766 §B9), where it stands and whether anyone else watches: pressed, the
 * session sheet at its top, a cast started there moving film as the output chip's does. Faint while
 * lit and the live connection is down (VQ477).
 */
export function NowPlayingPill(props: {
  readonly isCompact: boolean;
  readonly film?: CastFilm | undefined;
}): JSX.Element {
  const output = outputChipOf(useSessionOutput().where);
  const company = companyChipOf(useCompany());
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
