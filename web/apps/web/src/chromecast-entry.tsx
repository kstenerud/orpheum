// SPDX-License-Identifier: MPL-2.0

/**
 * Chromecast in Cast's menu (D465 §3): the entry that opens Chrome's own picker (the Google Cast
 * sender it needs is loaded by google-cast.ts's useGuestCast); the start of a cast to the device picked there is cast-starts.ts's.
 */

import "./cast-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useShowsDebugTools } from "./debug-tools.tsx";
import { isCastLogTicked, keepCastLogTicked } from "./google-cast.ts";
import { FindDevicesIcon } from "./icons.tsx";

/**
 * Show cast log, ticked or not in this browser (isTicked, kept by google-cast.ts), and
 * whether a Chromecast cast to now shows its log (showsLog): ticked while the person shows debug
 * tools, the one place the box is offered (the owner, 2026-11-12); off, it has no effect.
 */
interface CastLogChoice {
  readonly isOffered: boolean;
  readonly isTicked: boolean;
  readonly setTicked: (isTicked: boolean) => void;
  readonly showsLog: boolean;
}

/** Show cast log, as this browser keeps it, and whether it has effect now. */
function useCastLogChoice(): CastLogChoice {
  const isOffered = useShowsDebugTools();
  const [isTicked, setIsTicked] = useState(() => isCastLogTicked());
  const setTicked = (isNowTicked: boolean): void => {
    keepCastLogTicked(isNowTicked);
    setIsTicked(isNowTicked);
  };
  return { isOffered, isTicked, setTicked, showsLog: isOffered && isTicked };
}

/**
 * After the person's devices, a separator, then a magnifying glass and Chromecast or AirPlay… (D465
 * §3; D740 §1, BrowserCastEntry), which opens Chrome's own picker of the Google Cast devices on the network; none is offered while the live
 * connection is down, as no device is. While the person shows debug tools, Show cast log follows it
 * (CastLogChoice); onCast is told whether the device shows its log.
 */
export function ChromecastEntry(props: {
  readonly isStale: boolean;
  readonly onCast: (showsLog: boolean) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const castLog = useCastLogChoice();
  return (
    <>
      <hr className="cast-to__separator" />
      <button
        type="button"
        disabled={props.isStale}
        onClick={() => {
          props.onCast(castLog.showsLog);
        }}
      >
        <FindDevicesIcon />
        {t("cast.browserCast")}
      </button>
      {castLog.isOffered ? (
        <label>
          <input
            type="checkbox"
            checked={castLog.isTicked}
            onChange={(event) => {
              castLog.setTicked(event.target.checked);
            }}
          />{" "}
          {t("cast.showCastLog")}
        </label>
      ) : null}
    </>
  );
}
