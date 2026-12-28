// SPDX-License-Identifier: MPL-2.0

import "./local-devices.css";
import "./take-over-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { clockText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { useDetails, type DetailsShown } from "./local-device-presses.ts";
import { DeviceName, FilmPicture } from "./local-devices-list.tsx";
import type { Action, DeviceRow, ShownFilm } from "./local-devices.ts";
import type { LocalDevicesShown } from "./local-devices-sheet.ts";
import { buttonWordsOf, rowNameOf } from "./local-devices-words.ts";
import { isOnTelevision } from "./input-mode.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * A device's details, in the sheet's place (D875; plans/local-devices.md §2): its icon and name, then
 * What that device plays, with the buttons that act on its film, and On this device, with what this
 * device plays and Cast to; live, as the list is. A press that asks shows its question in details'
 * place, Cancel going back to them (§5).
 *
 * A departure from ui.md rule 6, the owner's (plans/local-devices.md §10): the main actions are in
 * the body at full width, on a computer too, and only Back is in the foot, since there can be four
 * of them, each with a line of its own under it.
 */
export function LocalDeviceDetails(props: {
  readonly row: DeviceRow;
  readonly shown: LocalDevicesShown;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { row, shown } = props;
  const details = useDetails(row, shown, props.onClose);
  const name = rowNameOf(t, row, isOnTelevision());
  const back = (): void => {
    shown.pick(undefined);
  };
  if (details.asked !== undefined) {
    const { question } = details.asked;
    return <ConfirmDialog {...question} onConfirm={details.confirm} onClose={details.cancel} />;
  }
  const itsOwn = details.actions.filter((each) => each !== "castTo");
  return (
    <ModalDialog
      label={name}
      isSheet
      onClose={props.onClose}
      onBack={() => {
        back();
        return true;
      }}
      footer={
        <button type="button" onClick={back}>
          {t("localDevices.back")}
        </button>
      }
    >
      <h2 className="local-details__heading">
        <DeviceName row={row} />
      </h2>
      <section className="local-details__group" aria-label={t("localDevices.whatItPlays")}>
        <h3>{t("localDevices.whatItPlays")}</h3>
        <FilmShown row={row} />
        <Buttons actions={itsOwn} details={details} />
      </section>
      {row.isThisDevice ? null : (
        <section className="local-details__group" aria-label={t("localDevices.onThisDevice")}>
          <h3>{t("localDevices.onThisDevice")}</h3>
          <p>{shown.here.film?.title ?? t("localDevices.nothingPlaying")}</p>
          <Buttons
            actions={details.actions.filter((each) => each === "castTo")}
            details={details}
          />
        </section>
      )}
      {details.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: details.problem }} />
      )}
    </ModalDialog>
  );
}

/** The device's film, where it stands and whether it plays; Idle and ready, for none (§1, §2). */
function FilmShown(props: { readonly row: DeviceRow }): JSX.Element {
  const { t } = useTranslation();
  const { film } = props.row;
  if (film === undefined) {
    return (
      <p className="local-details__film">
        <FilmPicture row={props.row} />
        <span className="local-devices__words">
          <span>{t("localDevices.idle")}</span>
          <span>{t("localDevices.readyToBeCastTo")}</span>
        </span>
      </p>
    );
  }
  return (
    <p className="local-details__film">
      <FilmPicture row={props.row} />
      <span className="local-devices__words">
        <span className="local-devices__title">{film.title}</span>
        <span className="local-devices__state">
          <TimesLine film={film} />
        </span>
      </span>
    </p>
  );
}

/** `3:40 / 12:14 · Playing`, the state alone where the length is not known (§1). */
function TimesLine(props: { readonly film: ShownFilm }): string {
  const { t, i18n } = useTranslation();
  const { film } = props;
  const state = t(film.isPlaying ? "localDevices.playing" : "localDevices.paused");
  if (film.durationMs <= 0) {
    return state;
  }
  return t("localDevices.times", {
    at: clockText(film.positionMs, i18n.language),
    length: clockText(film.durationMs, i18n.language),
    state,
  });
}

/** Details' buttons, each at full width with its lines under it (§2). */
function Buttons(props: {
  readonly actions: readonly Action[];
  readonly details: DetailsShown;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { details } = props;
  if (props.actions.length === 0) {
    return null;
  }
  return (
    <ul className="local-details__buttons">
      {props.actions.map((action, index) => {
        const words = buttonWordsOf(t, action, details.pressed);
        return (
          <li key={action}>
            <button
              type="button"
              className="local-details__button"
              disabled={details.isBusy}
              onClick={() => {
                details.press(action);
              }}
              {...(index === 0 ? arrivalMark : {})}
            >
              <span className="local-details__label">{words.label}</span>
              {words.lines.map((line) => (
                <span key={line} className="local-details__line">
                  {line}
                </span>
              ))}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
