// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import {
  dropChoicesSeconds,
  linkCapChoicesKbps,
  useCapKbps,
  useDropLeftSeconds,
} from "./link-debug.ts";
import { useServices } from "./services.ts";
import { ValueChooser } from "./route-chooser.tsx";
import type { BannerNotice } from "./banner-notice.ts";

/** A cap as the page says it: megabits a second, as few digits as it needs ("0.5", "1"). */
function capRateText(kbps: number): string {
  return String(kbps / 1000);
}

/**
 * The debug link's tools of the player (D380 §1), in the Debug drawer with the player's other debug
 * tools (PlayerDebugTools, R72): a cap on this tab's download rate, and dropping its connection for
 * 10, 30 or 60 s, which says how long is left while it lasts. Chrome's DevTools throttling never
 * reached the WebRTC carrier (VQ128's run).
 */
export function LinkDebugTools(): JSX.Element | null {
  const { t } = useTranslation();
  const { linkDebug } = useServices();
  const capKbps = useCapKbps(linkDebug);
  const leftSeconds = useDropLeftSeconds(linkDebug);
  if (linkDebug === undefined) {
    return null;
  }
  return (
    <div className="play__link-debug">
      <ValueChooser
        fieldLabel={t("debugTools.linkCap")}
        choices={[
          { value: 0, label: t("debugTools.linkCapOff") },
          ...linkCapChoicesKbps.map((kbps) => ({
            value: kbps,
            label: t("debugTools.linkCapRate", { rate: capRateText(kbps) }),
          })),
        ]}
        current={capKbps ?? 0}
        onChoose={(chosen) => {
          linkDebug.setCap(chosen > 0 ? chosen : undefined);
        }}
      />
      {dropChoicesSeconds.map((seconds) => (
        <button
          key={seconds}
          type="button"
          disabled={leftSeconds > 0}
          onClick={() => {
            linkDebug.dropFor(seconds * 1000);
          }}
        >
          {t("debugTools.drop", { seconds })}
        </button>
      ))}
      {leftSeconds > 0 ? (
        <output>{t("debugTools.dropped", { seconds: leftSeconds })}</output>
      ) : null}
    </div>
  );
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
