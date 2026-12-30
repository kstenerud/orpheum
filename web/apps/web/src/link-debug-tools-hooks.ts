// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of link-debug-tools.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useTranslation } from "react-i18next";
import { useCapKbps } from "./link-debug.ts";
import { useServices } from "./services.ts";
import type { BannerNotice } from "./banner-notice.ts";

/** A cap as the page says it: megabits a second, as few digits as it needs ("0.5", "1"). */
export function capRateText(kbps: number): string {
  return String(kbps / 1000);
}

/**
 * The page's word, above every screen, that this tab's download rate is capped, the whole time it is
 * (D380 §4): a DevTools box left ticked once cost an afternoon (agent-failures A51). Shown whether or
 * not the person shows debug tools, as a cap outlives the screen it was set on. A warning Banner "For
 * testers", put away by nothing: it goes as the cap is lifted (D538 §1).
 */
export function useLinkCapNotice(): BannerNotice | undefined {
  const { t } = useTranslation();
  const { linkDebug } = useServices();
  const capKbps = useCapKbps(linkDebug);
  return capKbps === undefined
    ? undefined
    : {
        key: "link cap",
        tone: "warning",
        text: t("debugTools.throttled", { rate: capRateText(capKbps) }),
        putAway: { kind: "none" },
      };
}
