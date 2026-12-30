// SPDX-License-Identifier: MPL-2.0

/**
 * Chromecast in Cast's menu (D465 §3): the entry that opens Chrome's own picker (the Google Cast
 * sender it needs is loaded by google-cast.ts's useGuestCast); the start of a cast to the device picked there is cast-starts.ts's.
 */

import "./cast-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { isCastLogTicked } from "./debug-tools.tsx";
import { useShowsDebugTools } from "./debug-tools-hooks.ts";
import { FindDevicesIcon } from "./icons.tsx";
import { useServices } from "./services.ts";

/**
 * After the person's devices, a separator, then a magnifying glass and Find Chromecast… (D465
 * §3; D740 §1, BrowserCastEntry), which opens Chrome's own picker of the Google Cast devices on the network; none is offered while the live
 * connection is down, as no device is. onCast is told whether the device shows its log: Show cast
 * log ticked in the Debug drawer (CastLogSetting) while the drawer is shown (R72).
 */
export function ChromecastEntry(props: {
  readonly isStale: boolean;
  readonly onCast: (showsLog: boolean) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const showsDebugTools = useShowsDebugTools();
  const { storage } = useServices();
  return (
    <>
      <hr className="cast-to__separator" />
      <button
        type="button"
        disabled={props.isStale}
        onClick={() => {
          // Read as the person casts: the drawer's box may have changed since this was drawn.
          props.onCast(showsDebugTools && isCastLogTicked(storage));
        }}
      >
        <FindDevicesIcon />
        {t("cast.chromecastSearch")}
      </button>
    </>
  );
}
