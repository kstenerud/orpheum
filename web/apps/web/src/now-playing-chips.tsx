// SPDX-License-Identifier: MPL-2.0

/**
 * The bar's two chips (R13, D752 §3): the output chip, where the film plays, which opens Play on
 * (cast-dialog.tsx); and the company chip, who watches with this person, which opens Watch Together's
 * dialog (together-dialog.tsx) through the tab's one session panel (session-panel-open.ts), so an old
 * address that opens the panel opens the same dialog. Each is read from the session store, the one
 * account of the output and the company, so the bar says what the pad and the Play button say.
 */

import { useState, type JSX } from "react";

import type { CastFilm } from "./cast.ts";
import { useLive } from "./page-live.ts";
import { LaterScreen } from "./screen-load.tsx";
import { SessionChip, type SessionChipState } from "./session-chip.tsx";
import { openSessionPanel } from "./session-panel-open.ts";
import type { SessionOutput } from "./session-output.ts";
import { useSessionOutput } from "./session-store.ts";
import { CastDialog } from "./start-dialog-code.tsx";
import type { Company } from "./session-company.ts";
import { useCompany } from "./together-membership.ts";

/**
 * The chips, a pill each (isCompact on a phone's chip row): pressed, the output's opens Play on over
 * the page, a cast started there moving film where the bar names one (the session's film this tab
 * hosts), else the Play page's own; the company's opens the session's panel, which the bar's place
 * draws (now-playing.tsx). A lit output chip is
 * faint while the live connection is down, as the server last said it (VQ477).
 */
export function NowPlayingChips(props: {
  readonly isCompact: boolean;
  readonly film?: CastFilm | undefined;
  /** Told as Play on opens and closes, as the player's overlay holds itself shown while it is open. */
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
}): JSX.Element {
  const [isCastOpen, setIsCastOpen] = useState(false);
  const castOpens = (isOpen: boolean): void => {
    setIsCastOpen(isOpen);
    props.onOpenChange?.(isOpen);
  };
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
          castOpens(true);
        }}
      />
      <SessionChip state={company} isCompact={props.isCompact} onPress={openSessionPanel} />
      {isCastOpen ? (
        <LaterScreen resetKey="cast-dialog">
          <CastDialog
            film={props.film}
            onClose={() => {
              castOpens(false);
            }}
          />
        </LaterScreen>
      ) : null}
    </div>
  );
}

/** The output chip's state: here, handing over to a screen, or on a screen that has it still. */
function outputChipOf(where: SessionOutput["where"]): SessionChipState {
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
function companyChipOf(company: Company): SessionChipState {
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
