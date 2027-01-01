// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import { use, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useAirPlayHere, useIsOnAirPlay } from "./airplay-here.ts";
import { BrowserCastEntry } from "./browser-cast-entry.tsx";
import { layoutNow } from "./layout-decision.ts";
import { useRoute } from "./services.ts";
import { StatusNote } from "./status-note.tsx";
import { stopCastingQuestion } from "./cast-ending.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { LinkGuestsCastContext, type LinkGuestsCast } from "./play-guest.ts";

/**
 * The session sheet's Playing on (session-sheet.tsx, D752 §4) for those who are not a person signed
 * in, a person's devices being Local devices (D875): a guest by link's (LinkGuestsPlayingOn), else
 * this device alone, a person's screens needing a sign-in (D515 §2).
 */
export function PlayingOn(props: { readonly onClose: () => void }): JSX.Element {
  const linkGuests = use(LinkGuestsCastContext);
  const route = useRoute();
  if (linkGuests !== undefined) {
    return <LinkGuestsPlayingOn {...linkGuests} onClose={props.onClose} />;
  }
  return <ThisDevice isPlayingHere={route.screen === "play"} onPick={props.onClose} />;
}

/**
 * The picker's first choice, this device ("This TV" on a television, D740's board 44), the current one while no cast is taken: picked, the picker
 * closes and every Play plays here as it did. Its line says the Play page's film plays here now, or
 * that a Play elsewhere plays here (the handoff's boards 25 and 1).
 */
function ThisDevice(props: {
  readonly isPlayingHere: boolean;
  readonly onPick: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ul className="cast-picker">
      <li>
        <button
          type="button"
          className="cast-picker__choice"
          aria-current="true"
          onClick={props.onPick}
        >
          <span className="cast-picker__name">
            {t(layoutNow().form === "television" ? "cast.thisTelevision" : "cast.thisDevice")}
          </span>
          <span className="cast-picker__what">
            {props.isPlayingHere
              ? t("cast.playingHere")
              : t(layoutNow().form === "television" ? "cast.playsOnTelevision" : "cast.playsHere")}
          </span>
          <span className="cast-picker__mark" aria-hidden="true">
            ✓
          </span>
        </button>
      </li>
    </ul>
  );
}

/**
 * Playing on for a guest by link, signed in to nothing, who casts as their membership (D518), a
 * person's screens needing a sign-in (D515 §2): while a Chromecast takes their part, which it is and
 * Stop casting, the sheet staying open, as a person's taken cast; else this device, then Chromecast
 * and AirPlay where offered, as the Cast menu's last choices (BrowserCastEntry), Chromecast waiting
 * while the session is not connected; an AirPlay pick closes the sheet, a Chromecast picked says
 * itself here. While the film plays on AirPlay, AirPlay alone, one cast at a time (D523 §7).
 */
function LinkGuestsPlayingOn(
  props: LinkGuestsCast & { readonly onClose: () => void },
): JSX.Element {
  const route = useRoute();
  const isOnAirPlay = useIsOnAirPlay();
  const airPlayHere = useAirPlayHere();
  const { cast, snapshot, onClose } = props;
  if (cast.castingTo !== undefined) {
    return <LinkGuestsCastOn {...props} name={cast.castingTo} />;
  }
  const isAirPlayOffered = cast.airPlayGrants !== undefined && airPlayHere !== undefined;
  const chromecast =
    cast.isOffered && !isOnAirPlay
      ? { isStale: snapshot?.status !== "connected" || cast.isBusy, onCast: cast.start }
      : undefined;
  return (
    <>
      <ThisDevice isPlayingHere={route.screen === "play"} onPick={onClose} />
      <div className="cast-to">
        <BrowserCastEntry
          chromecast={chromecast}
          airPlay={isAirPlayOffered ? { onPressed: onClose } : undefined}
        />
      </div>
      {cast.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: cast.problem }} />
      )}
    </>
  );
}

/**
 * A guest by link's cast a Chromecast has taken: which it is, and Stop casting, asked first (D822;
 * LinkGuestsPlayingOn).
 */
function LinkGuestsCastOn(props: LinkGuestsCast & { readonly name: string }): JSX.Element {
  const { t } = useTranslation();
  const { name } = props;
  const isPlaying = (props.snapshot?.group?.fileId ?? 0) !== 0;
  return (
    <section className="cast-on" aria-labelledby="cast-on-heading">
      <h3 id="cast-on-heading">
        {isPlaying ? t("cast.playingOn", { name }) : t("cast.castingTo", { name })}
      </h3>
      <ConfirmButton
        label={t("cast.stop")}
        {...stopCastingQuestion(t, name)}
        confirmLabel={t("cast.stop")}
        onConfirm={props.cast.stop}
      />
    </section>
  );
}
