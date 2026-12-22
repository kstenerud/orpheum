// SPDX-License-Identifier: MPL-2.0

/**
 * The discovery's loader at a core's client origin (D308): it reaches the core this origin is
 * bound to, by a link, a realm sign-in's hand-off or the session this origin keeps, and runs the
 * core's own client, checked. It refuses any start that names another core.
 */

import type { KeptCore } from "@orpheum/sdk/core-target";
import { reportFailure } from "@orpheum/sdk/problem";
import { useState, type JSX } from "react";

import { DiscoveryGate } from "./discovery-gate.tsx";
import type { KeptPath } from "./kept-path.ts";
import { StartRefusedPage } from "./client-failed.tsx";
import { ClientFailedPage, clientFailedText } from "./loader-client-failed.tsx";
import { PathRefusedNote } from "./loader-path-refused.tsx";
import { refusalOf } from "./compat-asked.ts";
import { ClientRefused } from "./loader-run-client.ts";
import type { Session } from "./session.ts";
import { tellCoreLog } from "./loader-core-log.ts";
import { tabStorage } from "./browser-storage.ts";
import { startRefusedText, type StartRefusal } from "./client-not-started.ts";
import {
  clientNotLoaded,
  forgetRefusedKey,
  goBy,
  heldAt,
  reloadOnceWhenUncontrolled,
  startAtClient,
  useClientOriginParts,
  type AtClientOrigin,
} from "./client-origin-run.ts";
import { reloadPage } from "./screen-code-load.ts";
import { isEndedHere } from "./together-storage.ts";

/**
 * Once kept's server refused the page's way back for good, shows the person over the client
 * (PathRefusedNote): a reload, or signing in again, which forgets what was refused as a refusal at
 * the gate does (forgetRefusedKey) and, for a core reached by a link alone, reloads. Nothing is shown
 * over a guest by link whose session ended here: their membership was spent with it, so its refusal
 * is what they asked for, and their page says the session is over, with somewhere to go (D774 §4).
 */
export function showWhenPathRefused(
  kept: Pick<KeptPath, "onPathRefused">,
  shown: {
    readonly at: Pick<AtClientOrigin, "storage" | "coreId" | "loaderOrigin" | "showFailure">;
    readonly core: KeptCore;
  },
  reload: () => void = reloadPage,
): void {
  const { at, core } = shown;
  kept.onPathRefused(() => {
    if (isEndedHere(tabStorage())) {
      return;
    }
    at.showFailure(
      <PathRefusedNote
        onReload={reload}
        onSignInAgain={() => {
          forgetRefusedKey(heldAt(at), { core, loaderOrigin: at.loaderOrigin, go: goBy });
          if (core.realm === undefined) {
            reload();
          }
        }}
      />,
    );
  });
}

/**
 * Says the core refused this loader before it ran the core's client, the core's answer naming a side
 * too old (D586 §6): its words and way to recover on the could-not-start page, which a reload or the
 * gate's dead end, saying the server cannot be reached, would not fix or tell.
 */
function showClientRefused(
  at: Pick<AtClientOrigin, "unmount" | "showFailure">,
  refusal: StartRefusal,
  happened: string,
): void {
  at.unmount();
  at.showFailure(<StartRefusedPage refusal={refusal} text={startRefusedText(happened)} />);
}

/** Says the core's client did not load, by the address of its script that did not. */
function showClientFailed(at: AtClientOrigin, coreId: string, address: string): void {
  const { isControlled, userAgent } = clientNotLoaded(address);
  const text = clientFailedText({ coreId, address, isControlled }, userAgent);
  at.showFailure(<ClientFailedPage text={text} isControlled={isControlled} />);
}

/**
 * The page a client origin opens on until the core's client runs. How it starts (startAtClient) is
 * read from the address and storage as the page opens, and held as state: a drawing reads nothing
 * that changes behind it (D650 §3), and the read clears the address's fragment.
 */
export function AtClientOriginPage({ at }: { readonly at: AtClientOrigin }): JSX.Element {
  const [opened, setOpened] = useState(() => ({ at, start: startAtClient(at) }));
  if (opened.at !== at) {
    setOpened(() => ({ at, start: startAtClient(at) }));
  }
  const { start } = opened;
  const parts = useClientOriginParts(at, start, {
    clientFailed: (coreId, address) => {
      showClientFailed(at, coreId, address);
    },
    whenPathRefused: (kept, core) => {
      showWhenPathRefused(kept, { at, core });
    },
    failed: failedToRun,
  });
  return <DiscoveryGate start={start} parts={parts} />;
}

/**
 * Ends the page's run of the core's client over kept, which failed for cause: says a core's refusal
 * of this loader on the could-not-start page (showClientRefused); reloads once in the tab for a page
 * no worker controlled (reloadOnceWhenUncontrolled); else throws cause for the gate to show.
 */
export async function failedToRun(
  cause: unknown,
  over: {
    readonly at: Pick<AtClientOrigin, "unmount" | "showFailure">;
    readonly kept: Pick<KeptPath, "close" | "fetch">;
    readonly session: Session;
  },
): Promise<void> {
  const { at, kept, session } = over;
  if (cause instanceof ClientRefused && cause.answer !== undefined) {
    kept.close();
    showClientRefused(at, refusalOf("loader", cause.answer), cause.message);
    return;
  }
  const isReloading = await reloadOnceWhenUncontrolled(cause, {
    tab: tabStorage(),
    tell: (text) => tellCoreLog(kept.fetch, session, text),
    reload: reloadPage,
  });
  kept.close();
  reportFailure(cause);
  if (!isReloading) {
    throw cause;
  }
}
