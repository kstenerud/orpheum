// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk";
import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Device } from "./accounts.ts";
import { useDevicesOpen } from "./cast-devices-open.ts";
import { useIsOnAirPlay } from "./airplay-here.ts";
import { AirPlayEntry } from "./airplay-entry.tsx";
import { BrowserCastEntry } from "./browser-cast-entry.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { castKindOf, CastKindMark } from "./cast-kind.tsx";
import type { CastFilm } from "./cast.ts";
import { useSettlesTheAsking } from "./cast-asking.ts";
import { useCastEnding } from "./cast-ending.ts";
import { useStartsCasts, type Asking } from "./cast-starts.ts";
import { endCastSessionOf, useGuestCast, type GuestCastWays } from "./google-cast.ts";
import type { Resource } from "./use-resource.ts";
import { StatusNote } from "./status-note.tsx";
import { Loaded } from "./loaded.tsx";
import { useLive } from "./page-live.ts";
import { useHasWaited } from "./has-waited.ts";

/** The film a cast moves, and what is told as AirPlay or its controls are pressed in the menu, to close it. */
interface CastTargetsProps {
  readonly film: () => CastFilm | undefined;
  readonly onAirPlayPressed?: (() => void) | undefined;
  /**
   * Told as a Google Cast device is picked in Chrome's picker: the film's page under says its
   * connect from then, with Cancel (D570 §2), which Cast's dialog over it leaves to it, closed.
   */
  readonly onChromecastPicked?: (() => void) | undefined;
  /** What the picker shows before the devices, its This device (cast-dialog.tsx, D740 §1). */
  readonly here?: ReactNode;
  /** What it shows after them, its Watch together (cast-dialog.tsx, D740 §1). */
  readonly also?: ReactNode;
}

/**
 * Setting a cast up (D364 §1, §2; D337 §2): the person's other devices that can take a cast now,
 * each by its kind and name alone, read again as that set changes; one chosen starts a session with it, playing
 * film, the video this device played as the person came here, if any (film), from where it stood.
 * The device takes it at once, asking nothing (D468 §1), and this page says it is asking until it
 * has: its taking makes the session the server's and the live connection says so (useLive's
 * sending); a cast ended first, never taken, is said in a line. A cast this device sends unanswered that
 * this page is not waiting on, the dialog closed while it asked, shows asking too, to be cancelled
 * (AskingWithCancel). A device with no Orpheum tab in front, or receiving a cast, is not listed,
 * and a cast to it, raced, is refused with what to do (D338 §2) or its name (D386 §1). The device casting to this one is not listed, and a cast
 * back to one casting here through others is refused with its name (casting_here; the owner's 11-20
 * batch, finding 6). After them, the browser's own list, Chromecast… or AirPlay… (BrowserCastEntry, D740 §1). One
 * cast at a time (D523 §7): while the film plays on AirPlay, AirPlay alone is shown, no device and no
 * Chromecast; while a cast to a device is on, the dialog shows it instead of this (cast-dialog.tsx).
 */
export function CastTargets(props: CastTargetsProps): JSX.Element {
  return useIsOnAirPlay() ? <OnAirPlayAlone {...props} /> : <CastTargetsOffered {...props} />;
}

/**
 * How long Cast's menu says it is reconnecting to the server, the devices it listed kept, before it
 * says the server could not be reached, whether or not a read of them failed (D564 §4, amended by
 * the owner, 2026-11-27: the clock alone): a page whose network changed makes new connections
 * for some seconds (the owner's phone, production, 2026-11-26, where it said the server could not
 * be reached while it did). A justified constant.
 */
export const reconnectingSaidForMs = 30_000;

/** Chrome's picker as BrowserCastEntry takes it, where this page offers it (ways); none where not. */
function chromecastOf(
  ways: GuestCastWays | undefined,
  isStale: boolean,
  cast: (ways: GuestCastWays, showsLog: boolean) => void,
): { readonly isStale: boolean; readonly onCast: (showsLog: boolean) => void } | undefined {
  if (ways === undefined) {
    return undefined;
  }
  return {
    isStale,
    onCast: (showsLog) => {
      cast(ways, showsLog);
    },
  };
}

/**
 * Cast's menu with no AirPlay on: what it is given before them (here), the devices, Chromecast or
 * AirPlay… (BrowserCastEntry), and what it is given after them (also), neither while a cast is asked. While the live
 * connection is down it says it is reconnecting, offering nothing; for reconnectingSaidForMs of it
 * the devices it listed last stay in place, though a read of them fails meanwhile, and after it,
 * in their place, that the server could not be reached (D564 §4).
 */
function CastTargetsOffered(props: CastTargetsProps): JSX.Element {
  const { t } = useTranslation();
  const { isConnected, connectedDeviceIds, inFrontDeviceIds, receivingDeviceIds, sending } =
    useLive();
  const guest = useGuestCast();
  const isUnreachedLong = useHasWaited(!isConnected, reconnectingSaidForMs);
  const isReconnecting = !isConnected && !isUnreachedLong;
  const devices = useDevicesOpen(connectedDeviceIds, isReconnecting);
  const { asking, setAsking, answered, setAnswered, settledCastId, settled } = useAskingState();
  const { isBusy, problem, castTo, castToChromecast } = useStartsCasts(props.film, {
    onAsking: setAsking,
    onStarting: () => {
      setAnswered(undefined);
    },
    onChromecastPicked: props.onChromecastPicked,
  });
  if (asking !== undefined || unansweredOf(sending, settledCastId) !== undefined) {
    return (
      <AskingNow
        asking={asking}
        sending={sending}
        settledCastId={settledCastId}
        onSettled={settled}
      />
    );
  }
  return (
    <>
      {props.here}
      <section className="cast-to" aria-labelledby="cast-to-heading">
        <h2 id="cast-to-heading">{t("cast.heading")}</h2>
        <BusyGroup isBusy={isBusy}>
          {isConnected ? null : <output>{t("cast.reconnecting")}</output>}
          <Targets
            devices={devices}
            isStale={!isConnected}
            isUnreached={isUnreachedLong}
            states={{ inFrontDeviceIds, receivingDeviceIds }}
            onCast={castTo}
          />
          <BrowserCastEntry
            chromecast={chromecastOf(guest, !isConnected, castToChromecast)}
            airPlay={{ onPressed: props.onAirPlayPressed }}
          />
          {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
          {answered === undefined ? null : <output>{answered}</output>}
        </BusyGroup>
      </section>
      {props.also}
    </>
  );
}

/**
 * The cast Cast's menu asks its receiver to take (asking), what was said of the last one not taken
 * (answered) and its castId (settledCastId); settled says one not taken, its Cast session ended.
 */
function useAskingState(): {
  readonly asking: Asking | undefined;
  readonly setAsking: (asking: Asking | undefined) => void;
  readonly answered: string | undefined;
  readonly setAnswered: (said: string | undefined) => void;
  readonly settledCastId: number | undefined;
  readonly settled: (castId: number, said: string) => void;
} {
  const [asking, setAsking] = useState<Asking | undefined>(undefined);
  const [answered, setAnswered] = useState<string | undefined>(undefined);
  const [settledCastId, setSettledCastId] = useState<number | undefined>(undefined);
  const settled = (castId: number, said: string): void => {
    endCastSessionOf(castId); // a Google Cast device's, which did not take it
    setSettledCastId(castId);
    setAsking(undefined);
    setAnswered(said);
  };
  return { asking, setAsking, answered, setAnswered, settledCastId, settled };
}

/** Cast's menu while the film plays on AirPlay: AirPlay alone, one cast at a time (D523 §7). */
function OnAirPlayAlone(props: CastTargetsProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <section className="cast-to" aria-labelledby="cast-to-heading">
      <h2 id="cast-to-heading">{t("cast.heading")}</h2>
      <AirPlayEntry onPressed={props.onAirPlayPressed} />
    </section>
  );
}

/**
 * The cast this device is asking a receiver about: the one this page started (asking), or else one the
 * live connection says it sends unanswered and this page has not settled (settledCastId); onSettled
 * says which ended, and how it is said.
 */
function AskingNow(props: {
  readonly asking: Asking | undefined;
  readonly sending: CastSending | undefined;
  readonly settledCastId: number | undefined;
  readonly onSettled: (castId: number, said: string) => void;
}): JSX.Element | null {
  const { asking, onSettled } = props;
  if (asking !== undefined) {
    return (
      <AwaitingAnswer
        key={asking.cast.castId}
        asking={asking}
        sending={props.sending}
        onNotTaken={(said) => {
          onSettled(asking.cast.castId, said);
        }}
      />
    );
  }
  const unanswered = unansweredOf(props.sending, props.settledCastId);
  return unanswered === undefined ? null : (
    <AskingWithCancel
      key={unanswered.castId}
      castId={unanswered.castId}
      name={unanswered.receiverName}
      onCancelled={(said) => {
        onSettled(unanswered.castId, said);
      }}
    />
  );
}

/**
 * The sender waiting for its receiver to take the cast, which it does at once, asking nothing (D468
 * §1, §3): its taking is said by the live connection (sending, accepted), after which the casting
 * page shows the session's remote, the sender's playback handed off. A cast ended before, by a
 * receiver built before D468 whose person said Not now or nothing (D358 §3, §4), is said in a line
 * (onNotTaken). A receiver that never takes it, its page gone, is given up on after
 * castTakenWithinMs. Cancel casting request ends
 * it while it is asked, and a cast the live connection said this device sends, then no longer, is
 * over at once: the server lost it (a restart), and no answer will come (the owner, 2026-11-03: the
 * phone stayed asking).
 */
function AwaitingAnswer(props: {
  readonly asking: Asking;
  readonly sending: CastSending | undefined;
  readonly onNotTaken: (said: string) => void;
}): JSX.Element {
  const { cast, name } = props.asking;
  const settle = useSettlesTheAsking(props.asking, props.sending, props.onNotTaken);
  return (
    <AskingWithCancel
      castId={cast.castId}
      name={name}
      onCancelled={(said) => {
        settle(said);
      }}
    />
  );
}

/**
 * The cast this device sends whose receiver has not taken it, unless this page has settled it
 * (settledCastId): the live connection keeps saying it until the server ends it.
 */
function unansweredOf(
  sending: CastSending | undefined,
  settledCastId: number | undefined,
): CastSending | undefined {
  return sending !== undefined && !sending.isAccepted && sending.castId !== settledCastId
    ? sending
    : undefined;
}

/**
 * "Asking ‹name›…" and Cancel casting request, which ends the cast, tried once more where the first
 * try fails (principles §28), and says a failure of both; a cast already gone is cancelled as well.
 * Shown for the cast this page started (AwaitingAnswer) and for one it did not start or no longer
 * waits on, which the live connection says this device sends unanswered: Cast's dialog closed while
 * it asked and opened again, or the page loaded again (the owner, 2026-11-03: the phone stayed
 * asking, its dialog closed, with no way to cancel).
 */
function AskingWithCancel(props: {
  readonly castId: number;
  readonly name: string;
  readonly onCancelled: (said: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { castId, name, onCancelled } = props;
  const {
    isBusy,
    problem,
    end: cancel,
  } = useCastEnding(castId, "stopped", () => {
    onCancelled(t("cast.answered.stopped", { name }));
  });
  return (
    <div className="cast-to">
      <output>{t("cast.asking", { name })}</output>{" "}
      <button type="button" disabled={isBusy} onClick={cancel}>
        {t("cast.cancelRequest")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </div>
  );
}

/** Which of the person's devices have an Orpheum tab in front, and which receive a cast now. */
interface TargetStates {
  readonly inFrontDeviceIds: readonly number[];
  readonly receivingDeviceIds: readonly number[];
}

/**
 * The devices to cast to as they are read: Loaded's words while loading or failed. Only a device
 * that can take a cast now is listed (the owner, 2026-11-23: "Just show the name and type of
 * anything currently reachable"): one with an Orpheum tab in front (D338 §2) showing no other cast
 * (D386 §1). The device casting to this one, if any, is not listed either: a cast back would close
 * a loop.
 */
function Targets(props: {
  readonly devices: Resource<Device[]>;
  readonly states: TargetStates;
  /** The live connection is down, so the devices are as last told: none is offered. */
  readonly isStale: boolean;
  /** It has been down reconnectingSaidForMs: the server could not be reached, read or not (D564 §4). */
  readonly isUnreached: boolean;
  readonly onCast: (device: Device) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const castingHereId = useLive().receiving?.fromDeviceId;
  const { inFrontDeviceIds, receivingDeviceIds } = props.states;
  if (props.isUnreached) {
    return <StatusNote told={{ kind: "problem", text: t("problem.unreachable") }} />;
  }
  return (
    <Loaded
      resource={props.devices}
      render={(devices) => {
        const targets = devices.filter(
          (device) =>
            device.id !== castingHereId &&
            inFrontDeviceIds.includes(device.id) &&
            !receivingDeviceIds.includes(device.id),
        );
        return targets.length === 0 ? (
          <p>{t("cast.none")}</p>
        ) : (
          <TargetList devices={targets} isStale={props.isStale} onCast={props.onCast} />
        );
      }}
    />
  );
}

/**
 * The devices to cast to: each a button with the mark of the kind of cast it takes (D465 §3: the
 * laurel, or the Cast icon for a paired Chromecast) and its name, nothing more.
 */
function TargetList(props: {
  readonly devices: readonly Device[];
  readonly isStale: boolean;
  readonly onCast: (device: Device) => void;
}): JSX.Element {
  return (
    <ul className="cast-to__devices">
      {props.devices.map((device) => (
        <li key={device.id}>
          <button
            type="button"
            disabled={props.isStale}
            onClick={() => {
              props.onCast(device);
            }}
          >
            <CastKindMark kind={castKindOf(device.platform)} />
            {device.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
