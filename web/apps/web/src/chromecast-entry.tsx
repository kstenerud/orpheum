// SPDX-License-Identifier: MPL-2.0

/**
 * Chromecast in Cast's menu (D465 §3): the entry that opens Chrome's own picker, and the Google
 * Cast sender it needs; the start of a cast to the device picked there is cast-starts.ts's.
 */

import "./cast-words.ts";

import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { loadCastSender } from "./cast-sdk.ts";
import { useShowsDebugTools } from "./debug-tools.tsx";
import {
  guestCastOf,
  isCastLogTicked,
  keepCastLogTicked,
  type GuestCastWays,
} from "./google-cast.ts";
import { FindDevicesIcon } from "./icons.tsx";
import { useServices, type AskGuestCastGrant } from "./services.tsx";

/**
 * What this page casts to a Google Cast device with, where the Cast menu offers Chromecast
 * (guestCastOf); Google's sender script is loaded then, at the menu's first opening, and not before
 * (D465 §3: the owner, 2026-11-12), so no page loads it until someone means to cast. Its grant is
 * the person's (useGuestCastAskingBy for another's).
 */
export function useGuestCast(): GuestCastWays | undefined {
  return useGuestCastAskingBy(useServices().askGuestCastGrant);
}

/**
 * What this page casts to a Google Cast device with, as useGuestCast, its grant asked for by
 * askGrant: a Watch Together guest's by their membership (D518), or none, where none is offered.
 */
export function useGuestCastAskingBy(
  askGrant: AskGuestCastGrant | undefined,
): GuestCastWays | undefined {
  const services = useServices();
  const guest = guestCastOf(
    { ...services, askGuestCastGrant: askGrant },
    globalThis.location.origin,
  );
  const isOffered = guest !== undefined;
  useEffect(() => {
    if (isOffered) {
      loadCastSender().catch(() => undefined); // loaded again at the press, which says its failure
    }
  }, [isOffered]);
  return guest;
}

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
 * After the person's devices, a separator, then a magnifying glass and Chromecast (D465 §3), which
 * opens Chrome's own picker of the Google Cast devices on the network; none is offered while the live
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
        {t("cast.chromecast")}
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
