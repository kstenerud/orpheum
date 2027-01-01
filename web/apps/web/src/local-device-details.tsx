// SPDX-License-Identifier: MPL-2.0

import "./local-devices.css";
import "./take-over-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { useDetails, type DetailsShown } from "./local-device-presses.ts";
import { DeviceName, FilmPicture, StateShown } from "./local-devices-list.tsx";
import type { Action, DeviceRow } from "./local-devices.ts";
import type { LocalDevicesShown } from "./local-devices-sheet.ts";
import { buttonWordsOf, rowNameOf, timedStateLineOf } from "./local-devices-words.ts";
import { layoutNow } from "./layout-decision.ts";
import { Stack } from "./layout.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * A device's details, in the sheet's place (D875; plans/local-devices.md §2): a card for the device,
 * with the buttons that act on its film, then one for this device, with Cast to; in this device's own
 * details, its card alone. Each card's head says what its row says, with the time; live, as the list
 * is. A press that asks shows its question in details' place, Cancel going back to them (§5).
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
  const name = rowNameOf(t, row, layoutNow().form === "television");
  const back = (): void => {
    shown.pick(undefined);
  };
  if (details.asked !== undefined) {
    const { question } = details.asked;
    return <ConfirmDialog {...question} onConfirm={details.confirm} onClose={details.cancel} />;
  }
  const own = row.isThisDevice ? undefined : shown.rows.find((each) => each.isThisDevice);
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
      <Stack space="4">
        <DeviceCard row={row} isOpened>
          <Buttons
            actions={details.actions.filter((each) => each !== "castTo")}
            details={details}
          />
        </DeviceCard>
        {own === undefined ? null : (
          <DeviceCard row={own} isOpened={false}>
            <Buttons
              actions={details.actions.filter((each) => each === "castTo")}
              details={details}
            />
          </DeviceCard>
        )}
      </Stack>
      {details.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: details.problem }} />
      )}
    </ModalDialog>
  );
}

/**
 * A device's card, named by its device (§2, §10): its head laid out as its row, the device opened's
 * name the dialog's heading and this device's below it, then its buttons.
 */
function DeviceCard(props: {
  readonly row: DeviceRow;
  readonly isOpened: boolean;
  readonly children: JSX.Element | null;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { row } = props;
  const Heading = props.isOpened ? "h2" : "h3";
  const className = row.isThisDevice
    ? "local-details__card local-details__card--this-device"
    : "local-details__card";
  return (
    <section
      className={className}
      aria-label={rowNameOf(t, row, layoutNow().form === "television")}
    >
      <div className="local-details__head">
        <FilmPicture row={row} />
        <div className="local-devices__words">
          <Heading>
            <DeviceName row={row} />
          </Heading>
          {row.film === undefined ? null : (
            <span className="local-devices__title">{row.film.title}</span>
          )}
          <StateShown line={timedStateLineOf(t, row, i18n.language)} />
        </div>
      </div>
      {props.children}
    </section>
  );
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
