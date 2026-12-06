// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { CastSending, TogetherEndReason } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Device } from "./accounts.ts";
import { useDevicesOpen } from "./cast-devices-open.ts";
import { useIsOnAirPlay } from "./airplay-here.ts";
import { AirPlayEntry } from "./airplay-entry.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { castKindOf, CastKindMark } from "./cast-kind.tsx";
import { castTakenWithinMs, endCastRetrying, startCast, type Cast, type CastFilm } from "./cast.ts";
import { ChromecastEntry, startsCastsToChromecast, useGuestCast } from "./chromecast-entry.tsx";
import { endCastSessionOf, GuestCastFailure, type GuestCastWays } from "./google-cast.ts";
import { useLatest } from "./latest.ts";
import { useLive } from "./live.tsx";
import { problemText } from "./problem.ts";
import { useServices, useToken } from "./services.tsx";
import { useRequest } from "./use-request.ts";
import type { Resource } from "./use-resource.ts";
import { useTogether } from "./use-together.ts";
import { StatusNote } from "./status-note.tsx";
import { Loaded } from "./loaded.tsx";

/** The film a cast moves, and what is told as AirPlay or its controls are pressed in the menu, to close it. */
interface CastTargetsProps {
  readonly film: () => CastFilm | undefined;
  readonly onAirPlayPressed?: (() => void) | undefined;
  /**
   * Told as a Google Cast device is picked in Chrome's picker: the film's page under says its
   * connect from then, with Cancel (D570 §2), which Cast's dialog over it leaves to it, closed.
   */
  readonly onChromecastPicked?: (() => void) | undefined;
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
 * batch, finding 6). After Chromecast, AirPlay, where this tab offers it (AirPlayEntry, D473). One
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

/**
 * Cast's menu with no AirPlay on: the devices, Chromecast and AirPlay (CastTargets). While the live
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
        {guest === undefined ? null : (
          <ChromecastEntry
            isStale={!isConnected}
            onCast={(showsLog) => {
              castToChromecast(guest, showsLog);
            }}
          />
        )}
        <AirPlayEntry onPressed={props.onAirPlayPressed} />
        {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
        {answered === undefined ? null : <output>{answered}</output>}
      </BusyGroup>
    </section>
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
 * Starting a cast from Cast's menu: to one of the person's devices (castTo), or to the Google Cast
 * device the person picks in Chrome's picker (castToChromecast, D465 §3, chromecast-entry.tsx's
 * startsCastsToChromecast), its failure said in a line; onStarting is told as one starts, and
 * onAsking once its receiver is asked.
 */
function useStartsCasts(
  film: () => CastFilm | undefined,
  told: {
    readonly onAsking: (asking: Asking) => void;
    readonly onStarting: () => void;
    readonly onChromecastPicked?: (() => void) | undefined;
  },
): {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly castTo: (device: Device) => void;
  readonly castToChromecast: (ways: GuestCastWays, showsLog: boolean) => void;
} {
  const { t } = useTranslation();
  const services = useServices();
  const { api } = services;
  const chosenNameRef = useRef("");
  const failedText = (cause: unknown): string =>
    cause instanceof GuestCastFailure
      ? t("cast.chromecastFailed")
      : problemText(t, cause, {
          conflict: t("cast.notInFront", { name: chosenNameRef.current }),
          receivingACast: t("cast.receivingAnother", { name: chosenNameRef.current }),
          castingHere: t("cast.castingHere", { name: chosenNameRef.current }),
        });
  const { isBusy, problem, runRequest } = useRequest(failedText);
  const castTo = (device: Device): void => {
    chosenNameRef.current = device.name;
    told.onStarting();
    runRequest(async () => {
      const cast = await startCast(api, device.id, film());
      told.onAsking({ cast, name: device.name });
    });
  };
  const castToChromecast = (ways: GuestCastWays, showsLog: boolean): void => {
    const onPicked = (name: string): void => {
      chosenNameRef.current = name;
    };
    const starts = { api, locator: () => services.session.locator(), film, runRequest, failedText };
    startsCastsToChromecast({ ...starts, told: { ...told, onPicked } })(ways, showsLog);
  };
  return { isBusy, problem, castTo, castToChromecast };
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

/** A cast started, its receiver about to take it (D468 §1), and the name it is cast to. */
interface Asking {
  readonly cast: Cast;
  readonly name: string;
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
  const { t } = useTranslation();
  const { api } = useServices();
  const token = useToken();
  const { cast, name } = props.asking;
  const { snapshot } = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    role: "panel",
  });
  const isSent = props.sending?.castId === cast.castId;
  const isTaken = isSent && props.sending.isAccepted;
  const endReason = snapshot?.status === "ended" ? snapshot.endReason : undefined;
  const settle = useSettlesOnce(props.onNotTaken);
  const isLost = useIsLost(isSent);
  useEffect(() => {
    if (isTaken) {
      settle(undefined); // the casting page shows the session from now on
    } else if (endReason !== undefined) {
      settle(notTakenText(t, endReason, name));
    } else if (isLost) {
      settle(t("cast.over.lost"));
    }
  }, [isTaken, endReason, isLost, name, t, settle]);
  const unansweredText = t("cast.answered.unanswered", { name });
  const unansweredRef = useLatest(unansweredText);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (settle(unansweredRef.current)) {
        // Failing twice, the core ends it itself once it is unanswered past live.UnansweredAfter.
        endCastRetrying(api, cast.castId, "unanswered").catch(() => undefined);
      }
    }, castTakenWithinMs);
    return () => {
      clearTimeout(timer);
    };
  }, [api, cast.castId, settle, unansweredRef]);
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
  const { api } = useServices();
  const { castId, name, onCancelled } = props;
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const cancel = (): void => {
    runRequest(async () => {
      await endCastRetrying(api, castId, "stopped");
      onCancelled(t("cast.answered.stopped", { name }));
    });
  };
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

/**
 * Settles a cast's asking once: what it is given then says why it was not taken (onNotTaken), or
 * undefined for taken, which says nothing; true the first time, false after.
 */
function useSettlesOnce(onNotTaken: (said: string) => void): (said: string | undefined) => boolean {
  const toldRef = useLatest(onNotTaken);
  const isSettledRef = useRef(false);
  return useCallback(
    (said: string | undefined) => {
      if (isSettledRef.current) {
        return false;
      }
      isSettledRef.current = true;
      if (said !== undefined) {
        toldRef.current(said);
      }
      return true;
    },
    [toldRef],
  );
}

/** Whether a cast the live connection said this device sends (isSent) no longer is. */
function useIsLost(isSent: boolean): boolean {
  const [wasSent, setWasSent] = useState(false);
  if (isSent && !wasSent) {
    setWasSent(true);
  }
  return wasSent && !isSent;
}

/** What a sender says of a cast that ended before its receiver took it. */
function notTakenText(t: TFunction, reason: TogetherEndReason, name: string): string {
  if (reason === "declined") {
    return t("cast.answered.declined", { name });
  }
  return reason === "unanswered"
    ? t("cast.answered.unanswered", { name })
    : t("cast.answered.ended", { name });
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

/** Whether isWaiting has held for waitMs, until it no longer does. */
export function useHasWaited(isWaiting: boolean, waitMs: number): boolean {
  const [hasWaited, setHasWaited] = useState(false);
  if (!isWaiting && hasWaited) {
    setHasWaited(false);
  }
  useEffect(() => {
    if (!isWaiting) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setHasWaited(true);
    }, waitMs);
    return () => {
      clearTimeout(timer);
    };
  }, [isWaiting, waitMs]);
  return isWaiting && hasWaited;
}
