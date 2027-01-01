// SPDX-License-Identifier: MPL-2.0

import "./local-devices.css";
import "./cast-words.ts";
import "./take-over-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { BrowserCastEntry } from "./browser-cast-entry.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { AskingNow, chromecastOf, unansweredOf } from "./cast-to.tsx";
import { CastKindMark } from "./cast-kind.tsx";
import { AirPlayIcon, ThisDeviceIcon } from "./icons.tsx";
import { layoutNow } from "./layout-decision.ts";
import { isPressable, type DeviceKind, type DeviceRow } from "./local-devices.ts";
import type { LocalDevicesShown } from "./local-devices-sheet.ts";
import { rowNameOf, stateLineOf, type StateLine } from "./local-devices-words.ts";
import { Poster } from "./poster.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * The session sheet's Local devices for a person signed in (D875; plans/local-devices.md §1): a cast
 * being asked, then the rows, each a button with › where its details offer something, then the
 * search buttons, Find Chromecast… and Find AirPlay… (BrowserCastEntry, §1.3), none while this
 * device plays on AirPlay (§3.1). With no other device, a line says how one shows up (§1.4). While
 * the connection to the core is down, it says it is reconnecting and the rows cannot be pressed;
 * after reconnectingSaidForMs, that the server could not be reached (§1.5).
 */
export function LocalDevicesList(props: {
  readonly shown: LocalDevicesShown;
  /** Told as AirPlay's picker is asked for: the sheet closes. */
  readonly onAirPlayPressed: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { shown } = props;
  const { casting, here } = shown;
  const isAsking =
    casting.asking !== undefined ||
    unansweredOf(casting.sending, casting.settledCastId) !== undefined;
  return (
    <BusyGroup isBusy={casting.isBusy}>
      {isAsking ? (
        <AskingNow
          asking={casting.asking}
          sending={casting.sending}
          settledCastId={casting.settledCastId}
          onSettled={casting.settled}
        />
      ) : null}
      {shown.isReconnecting ? <output>{t("cast.reconnecting")}</output> : null}
      {shown.isUnreached ? (
        <StatusNote told={{ kind: "problem", text: t("problem.unreachable") }} />
      ) : null}
      <ul className="local-devices">
        {shown.rows.map((row) => (
          <li key={row.key}>
            <RowShown row={row} shown={shown} />
          </li>
        ))}
      </ul>
      {shown.rows.length === 1 ? <p>{t("localDevices.none")}</p> : null}
      {here.isOnAirPlay ? null : (
        <SearchButtons shown={shown} onAirPlayPressed={props.onAirPlayPressed} />
      )}
      {casting.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: casting.problem }} />
      )}
      {casting.answered === undefined ? null : <output>{casting.answered}</output>}
    </BusyGroup>
  );
}

/** Find Chromecast… and Find AirPlay… (§1.3). */
function SearchButtons(props: {
  readonly shown: LocalDevicesShown;
  readonly onAirPlayPressed: () => void;
}): JSX.Element {
  const { casting, here, isReconnecting } = props.shown;
  return (
    // On the rows' ground, as the rows are (§10).
    <div className="local-devices__search">
      <BrowserCastEntry
        chromecast={chromecastOf(casting.guestCast, isReconnecting, casting.castToChromecast)}
        // One cast at a time (D523 §7): no AirPlay while a device plays this one's cast.
        airPlay={
          here.sending?.isAccepted === true ? undefined : { onPressed: props.onAirPlayPressed }
        }
      />
    </div>
  );
}

/** A row: a button with › where its details offer something, else plain (§1). */
function RowShown(props: {
  readonly row: DeviceRow;
  readonly shown: LocalDevicesShown;
}): JSX.Element {
  const { row, shown } = props;
  // This device's row stands apart from the others, in either form (§10).
  const className = row.isThisDevice
    ? "local-devices__row local-devices__row--this-device"
    : "local-devices__row";
  if (!isPressable(row, shown.here, shown.listed)) {
    return (
      <div className={className}>
        <RowParts row={row} />
      </div>
    );
  }
  return (
    <button
      type="button"
      className={className}
      disabled={shown.isReconnecting}
      onClick={() => {
        shown.pick(row.key);
      }}
    >
      <RowParts row={row} />
      <span className="local-devices__more" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** A row's picture, icon and name, film and State line (§1). */
function RowParts(props: { readonly row: DeviceRow }): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  const line = stateLineOf(t, row);
  return (
    <>
      <FilmPicture row={row} />
      <span className="local-devices__words">
        <DeviceName row={row} />
        {row.film === undefined ? null : (
          <span className="local-devices__title">{row.film.title}</span>
        )}
        <StateShown line={line} />
      </span>
    </>
  );
}

/** A State line, its on or from in the status blue (§1). */
export function StateShown(props: { readonly line: StateLine }): JSX.Element {
  const { line } = props;
  return (
    <span className="local-devices__state">
      {line.state}
      {line.link === undefined ? null : (
        <>
          {" "}
          <span className="local-devices__link">{line.link}</span>
        </>
      )}
    </span>
  );
}

/** A device's film's poster; for an idle device, a screen (§1). */
export function FilmPicture(props: { readonly row: DeviceRow }): JSX.Element {
  const { film } = props.row;
  return (
    <span className="local-devices__picture">
      {film === undefined ? (
        <ThisDeviceIcon />
      ) : (
        <Poster sourceSha256={film.posterSha256} stillSha256={film.stillSha256} isTile />
      )}
    </span>
  );
}

/** A device's kind's icon, its accessible name said to a screen reader alone, then its name (§1.1). */
export function DeviceName(props: { readonly row: DeviceRow }): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  return (
    <span className="local-devices__name">
      <span className="local-devices__kind">
        <KindIcon kind={row.kind} />
        <span className="local-devices__kind-name">{t(`localDevices.kind.${row.kind}`)}</span>
      </span>
      {rowNameOf(t, row, layoutNow().form === "television")}
    </span>
  );
}

function KindIcon(props: { readonly kind: DeviceKind }): JSX.Element {
  switch (props.kind) {
    case "orpheum":
      return <CastKindMark kind="orpheum" />;
    case "googleCast":
      return <CastKindMark kind="chromecast" />;
    case "airPlay":
      return <AirPlayIcon />;
  }
}
