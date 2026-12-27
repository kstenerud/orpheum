// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { dateTimeText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { useMyDevices } from "./my-devices.ts";
import type { DevicePlaying } from "./my-playing.ts";
import { FilmLine } from "./now-playing-idle.tsx";
import { StatusNote } from "./status-note.tsx";
import "./take-over-words.ts";
import { useTakeOver, type TakingOver } from "./take-over.ts";

/**
 * The sheet's Playing (D872 §1): this device first, then each other device of the person's with a
 * film open, playing or paused, each named with where it plays, its film drawn as the bar draws it;
 * another's press opens its facts and Take over (TakeOverDialog). Nothing where none has a film open.
 */
export function PlayingList(props: {
  readonly playing: readonly DevicePlaying[];
  readonly onPick: (deviceId: number) => void;
}): JSX.Element {
  const here = props.playing.filter((each) => each.isThisDevice);
  const others = props.playing.filter((each) => !each.isThisDevice);
  return (
    <ul className="session-playing">
      {[...here, ...others].map((each) => (
        <li key={each.deviceId}>
          {each.isThisDevice ? (
            <div className="session-playing__row">
              <PlayingRow playing={each} />
            </div>
          ) : (
            <button
              type="button"
              className="session-playing__row"
              onClick={() => {
                props.onPick(each.deviceId);
              }}
            >
              <PlayingRow playing={each} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function PlayingRow(props: { readonly playing: DevicePlaying }): JSX.Element {
  const { playing } = props;
  return (
    <>
      <span className="session-playing__device">
        <DeviceOn playing={playing} />
      </span>
      <span className="session-playing__film">
        <FilmLine
          posterSha256={playing.posterSha256}
          stillSha256={playing.stillSha256}
          title={playing.filmName}
          positionMs={playing.positionMs}
          durationMs={playing.durationMs}
        />
      </span>
    </>
  );
}

/** A device named with where it plays: "‹device› on ‹receiver›", or "‹device›" on its own screen. */
function DeviceOn(props: { readonly playing: DevicePlaying }): string {
  const { t } = useTranslation();
  const { playing } = props;
  const device = playing.isThisDevice ? t("takeOver.device.thisDevice") : playing.deviceName;
  const { receiver } = playing;
  if (receiver === undefined) {
    return device;
  }
  return t("takeOver.device.on", { device, receiver: receiverName(t, receiver) });
}

function receiverName(
  t: ReturnType<typeof useTranslation>["t"],
  receiver: NonNullable<DevicePlaying["receiver"]>,
): string {
  return receiver.kind === "airPlay" || receiver.name === undefined || receiver.name === ""
    ? t("takeOver.device.airPlay")
    : receiver.name;
}

/**
 * Another device's facts and Take over (D872 §2–§4), in the sheet's place: its film, where it stands,
 * paused or playing, where it plays and when it was last seen; Take over resumes it here, warning
 * first where this device cannot reach its receiver.
 */
export function TakeOverDialog(props: {
  readonly playing: DevicePlaying;
  readonly onBack: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const taking = useTakeOver(playing, props.onClose);
  return (
    <ModalDialog
      label={playing.deviceName}
      heading={playing.deviceName}
      isSheet
      onClose={props.onClose}
      onBack={() => {
        props.onBack();
        return true;
      }}
      {...(taking.step === "warned" ? { mark: "warning" } : {})}
      footer={
        <TakeOverButtons
          taking={taking}
          receiver={receiverNameOf(t, playing)}
          onBack={props.onBack}
        />
      }
    >
      <Facts playing={playing} />
      <TakeOverNotes taking={taking} playing={playing} />
    </ModalDialog>
  );
}

/** What Take over says beside its buttons: the warning, and its failure. */
function TakeOverNotes(props: {
  readonly taking: TakingOver;
  readonly playing: DevicePlaying;
}): JSX.Element {
  const { t } = useTranslation();
  const { taking } = props;
  const receiver = receiverNameOf(t, props.playing);
  return (
    <>
      {taking.step === "warned" ? <p>{t("takeOver.unreachable", { receiver })}</p> : null}
      {taking.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: taking.problem }} />
      )}
    </>
  );
}

function receiverNameOf(t: ReturnType<typeof useTranslation>["t"], playing: DevicePlaying): string {
  return playing.receiver === undefined ? "" : receiverName(t, playing.receiver);
}

/** A device's film, paused or playing, where it plays and when the device was last seen (D872 §2). */
function Facts(props: { readonly playing: DevicePlaying }): JSX.Element {
  const { t, i18n } = useTranslation();
  const { playing } = props;
  const [devices] = useMyDevices({ isKeptThroughFailure: true });
  const device =
    devices.state === "loaded"
      ? devices.value.find((each) => each.id === playing.deviceId)
      : undefined;
  return (
    <>
      <p className="session-playing__film">
        <FilmLine
          posterSha256={playing.posterSha256}
          stillSha256={playing.stillSha256}
          title={playing.filmName}
          positionMs={playing.positionMs}
          durationMs={playing.durationMs}
        />
      </p>
      <dl className="session-playing__facts">
        <dt>{t("takeOver.state")}</dt>
        <dd>{t(playing.isPlaying ? "takeOver.isPlaying" : "takeOver.isPaused")}</dd>
        <dt>{t("takeOver.where")}</dt>
        <dd>
          {playing.receiver === undefined ? t("takeOver.ownScreen") : receiverNameOf(t, playing)}
        </dd>
        {device === undefined ? null : (
          <>
            <dt>{t("takeOver.lastSeen")}</dt>
            <dd>{dateTimeText(device.lastUsedAtMs, i18n.language)}</dd>
          </>
        )}
      </dl>
    </>
  );
}

/**
 * Take over's buttons at each step: Back and Take over, or, where both devices cast, Back and
 * Continue on each receiver, the other device's first (D874 §7); or the warning's Cancel and Play
 * here instead.
 */
function TakeOverButtons(props: {
  readonly taking: TakingOver;
  /** The other device's receiver, which Continue on names. */
  readonly receiver: string;
  readonly onBack: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { taking } = props;
  if (taking.step === "asking" && taking.ownReceiver !== undefined) {
    return (
      <>
        <button type="button" onClick={props.onBack}>
          {t("takeOver.back")}
        </button>
        <button
          type="button"
          disabled={taking.isBusy}
          onClick={() => {
            taking.keep("theirs");
          }}
          {...arrivalMark}
        >
          {t("takeOver.continueOn", { receiver: props.receiver })}
        </button>
        <button
          type="button"
          disabled={taking.isBusy}
          onClick={() => {
            taking.keep("mine");
          }}
        >
          {t("takeOver.continueOn", { receiver: taking.ownReceiver })}
        </button>
      </>
    );
  }
  if (taking.step === "warned") {
    return (
      <>
        <button type="button" onClick={taking.cancel}>
          {t("takeOver.cancel")}
        </button>
        <button type="button" disabled={taking.isBusy} onClick={taking.playHere} {...arrivalMark}>
          {t("takeOver.playHereInstead")}
        </button>
      </>
    );
  }
  return (
    <>
      <button type="button" onClick={props.onBack}>
        {t("takeOver.back")}
      </button>
      <button type="button" disabled={taking.isBusy} onClick={taking.takeOver} {...arrivalMark}>
        {t("takeOver.takeOver")}
      </button>
    </>
  );
}

/**
 * Said on the device whose film another device of the person's took over (D872 §5), home by then:
 * which device took it over, with OK and Take back, which is the same take over the other way, of
 * what that device now plays (taken; OK alone until the list has it).
 */
export function TakenOverDialog(props: {
  readonly deviceName: string | undefined;
  readonly taken: DevicePlaying | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const words = useTakenOverWords(props.deviceName ?? props.taken?.deviceName);
  if (props.taken !== undefined) {
    return <TakeBackDialog words={words} taken={props.taken} onClose={props.onClose} />;
  }
  return (
    <ModalDialog
      label={words}
      heading={words}
      onClose={props.onClose}
      footer={
        <button type="button" onClick={props.onClose} {...arrivalMark}>
          {t("takeOver.takenOver.ok")}
        </button>
      }
    >
      <p>{t("takeOver.takenOver.explained")}</p>
    </ModalDialog>
  );
}

function useTakenOverWords(device: string | undefined): string {
  const { t } = useTranslation();
  return device === undefined || device === ""
    ? t("takeOver.takenOver.byAnother")
    : t("takeOver.takenOver.by", { device });
}

function TakeBackDialog(props: {
  readonly words: string;
  readonly taken: DevicePlaying;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const taking = useTakeOver(props.taken, props.onClose);
  return (
    <ModalDialog
      label={props.words}
      heading={props.words}
      onClose={props.onClose}
      {...(taking.step === "warned" ? { mark: "warning" } : {})}
      footer={
        taking.step === "asking" ? (
          <>
            <button type="button" onClick={props.onClose}>
              {t("takeOver.takenOver.ok")}
            </button>
            <button
              type="button"
              disabled={taking.isBusy}
              onClick={taking.takeOver}
              {...arrivalMark}
            >
              {t("takeOver.takenOver.takeBack")}
            </button>
          </>
        ) : (
          <TakeOverButtons
            taking={taking}
            receiver={receiverNameOf(t, props.taken)}
            onBack={props.onClose}
          />
        )
      }
    >
      <p>{t("takeOver.takenOver.explained")}</p>
      <TakeOverNotes taking={taking} playing={props.taken} />
    </ModalDialog>
  );
}
