// SPDX-License-Identifier: MPL-2.0

/**
 * The Cast Application Framework's receiver context, as the receiver uses it: on the cast's
 * namespace, for a cast under a grant (D465 §2). index.html loads CAF from Google; it comes with no
 * types this tree may add (AGENTS.md rule 3), so it is reached through this narrow adapter.
 * Undefined off a Cast device, where the page still runs, for a desktop browser to try.
 */

import type { PlaybackDecision } from "@orpheum/sdk/playback-request";
import { noteForTheLog, reportFailure } from "@orpheum/sdk/problem";

import { cafVideoOf } from "./caf-video.ts";

/** The value at path under holder, or undefined where any step is missing. */
function at(holder: unknown, ...path: readonly string[]): unknown {
  let value = holder;
  for (const name of path) {
    if ((typeof value !== "object" && typeof value !== "function") || value === null) {
      return undefined;
    }
    value = Reflect.get(value, name);
  }
  return value;
}

/** Calls holder's method name with methodArguments; throws where it has none. */
function call(holder: unknown, name: string, ...methodArguments: readonly unknown[]): unknown {
  const method = at(holder, name);
  if (typeof method !== "function") {
    throw new TypeError(`CAF has no ${name}`);
  }
  return Reflect.apply(method, holder, methodArguments);
}

/**
 * A started receiver: its sending, on one of its namespaces, to every sender; and its stop, which
 * closes the receiver, ending the cast, the device going back to its own home screen.
 */
export interface Receiver {
  readonly broadcast: (namespace: string, message: Readonly<Record<string, unknown>>) => void;
  readonly stop: () => void;
  /** The senders CAF says are connected now (its getSenders), none where it says none. */
  readonly senders: () => readonly SenderSeen[];
}

/** A sender as CAF names it: its id on the device's channel, and its browser's user agent. */
export interface SenderSeen {
  readonly id: string;
  readonly userAgent: string;
}

/** A sender as CAF gives it, in its list (id) or an event (senderId); undefined where it names none. */
function senderSeenOf(sender: unknown): SenderSeen | undefined {
  const id = at(sender, "id") ?? at(sender, "senderId");
  const userAgent = at(sender, "userAgent");
  return typeof id === "string"
    ? { id, userAgent: typeof userAgent === "string" ? userAgent : "" }
    : undefined;
}

/**
 * Starts CAF's receiver on each namespace heard names: never closed by CAF for being idle, since our
 * own player replaces CAF's and CAF would see a receiver playing nothing (casting-review-2026-10-25.md
 * §4), with CAF's players not loaded; the receiver times its idle close itself (idle.ts). Tells each namespace's listener the messages on it, and
 * onEvent the senders' coming and going, with the sender where CAF names one. Undefined where the
 * page is not on a Cast device.
 */
export function startReceiver(
  heard: Readonly<Record<string, (message: unknown) => void>>,
  onEvent: (what: string, sender: SenderSeen | undefined) => void,
): Receiver | undefined {
  const framework = at(globalThis, "cast", "framework");
  const Options = at(framework, "CastReceiverOptions");
  if (framework === undefined || typeof Options !== "function") {
    return undefined;
  }
  const context = call(at(framework, "CastReceiverContext"), "getInstance");
  const options: unknown = Reflect.construct(Options, []);
  if (typeof options !== "object" || options === null) {
    return undefined;
  }
  Reflect.set(options, "disableIdleTimeout", true);
  Reflect.set(options, "skipPlayersLoad", true);
  const json = at(framework, "system", "MessageType", "JSON");
  Reflect.set(
    options,
    "customNamespaces",
    Object.fromEntries(Object.keys(heard).map((namespace) => [namespace, json])),
  );
  for (const [namespace, onMessage] of Object.entries(heard)) {
    call(context, "addCustomMessageListener", namespace, (event: unknown) => {
      onMessage(at(event, "data"));
    });
  }
  for (const type of ["SENDER_CONNECTED", "SENDER_DISCONNECTED", "SHUTDOWN"]) {
    const eventType = at(framework, "system", "EventType", type);
    if (eventType !== undefined) {
      call(context, "addEventListener", eventType, (event: unknown) => {
        onEvent(type, senderSeenOf(event));
      });
    }
  }
  call(context, "start", options);
  return {
    broadcast: (namespace, message) => {
      call(context, "sendCustomMessage", namespace, undefined, message);
    },
    stop: () => {
      call(context, "stop");
    },
    senders: () => {
      const senders =
        typeof at(context, "getSenders") === "function" ? call(context, "getSenders") : [];
      return Array.isArray(senders)
        ? senders.flatMap((sender: unknown) => senderSeenOf(sender) ?? [])
        : [];
    },
  };
}

/** The mark on the media session's own load, which CAF's loads asked by anyone else lack. */
const ownLoad = "orpheumOwnLoad";

/**
 * The remote's commands CAF's media session works, each noted on the screen as it comes and for the
 * core's log the first time a page load hears it: whether a tester's remote reaches the receiver at
 * all, within the page's few lines (problem.ts's reportsSentMost).
 */
const remoteCommands = ["PLAY", "PAUSE", "SEEK"] as const;

/**
 * Refuses the loads CAF is asked by anyone else (the receiver plays only what its cast hands it),
 * hands its stop to onStop, CAF itself unloading nothing (D851 §2), and notes the remote's commands,
 * letting each through to CAF.
 */
function interceptRequests(
  player: unknown,
  messages: unknown,
  parts: { readonly note: (line: string) => void; readonly onStop: () => void },
): void {
  call(player, "setMessageInterceptor", at(messages, "MessageType", "LOAD"), (load: unknown) =>
    at(load, "customData", ownLoad) === true ? load : null,
  );
  call(player, "setMessageInterceptor", at(messages, "MessageType", "STOP"), () => {
    noteForTheLog("the Cast platform's Stop reached CAF's media session (D851 §2)", "info");
    parts.onStop();
    return null;
  });
  const heard = new Set<string>();
  for (const type of remoteCommands) {
    const messageType = at(messages, "MessageType", type);
    if (messageType === undefined) {
      continue;
    }
    call(player, "setMessageInterceptor", messageType, (request: unknown) => {
      parts.note(`the remote: ${type}`);
      if (!heard.has(type)) {
        heard.add(type);
        noteForTheLog(
          `the TV's remote reached CAF's media session: ${type}, its first this page load`,
          "info",
        );
      }
      return request;
    });
  }
}

/**
 * The film's metadata as the Cast platform shows it, on its notification and the Google Home app
 * (D851 §3): an episode's name with its series, season and number, or a film's name; under the name,
 * an episode's series or a film's year, empty for none, never the stream's address Android falls back
 * to (D855); undefined where the core named none, or CAF has no metadata of that kind.
 */
function metadataOf(film: PlaybackDecision | undefined, messages: unknown): object | undefined {
  const name = film?.titleName ?? "";
  const episode = film?.plays?.episode;
  const metadata =
    name === ""
      ? undefined
      : made(at(messages, episode === undefined ? "MovieMediaMetadata" : "TvShowMediaMetadata"));
  if (metadata === undefined) {
    return undefined;
  }
  Reflect.set(metadata, "title", name);
  Reflect.set(metadata, "subtitle", underTheName(film));
  if (episode !== undefined) {
    placeEpisode(metadata, episode);
  }
  return metadata;
}

/** What the Cast platform shows under film's name: an episode's series, a film's year, else nothing (D855). */
function underTheName(film: PlaybackDecision | undefined): string {
  const series = film?.plays?.episode?.seriesName;
  if (series !== undefined) {
    return series;
  }
  const year = film?.titleYear ?? 0;
  return year > 0 ? String(year) : "";
}

/** An object made by CAF's class maker, undefined where CAF has no such class. */
function made(maker: unknown): object | undefined {
  if (typeof maker !== "function") {
    return undefined;
  }
  const value: unknown = Reflect.construct(maker, []);
  return typeof value === "object" && value !== null ? value : undefined;
}

/** Sets an episode's series, season and number on CAF's TvShowMediaMetadata. */
function placeEpisode(
  metadata: object,
  episode: NonNullable<NonNullable<PlaybackDecision["plays"]>["episode"]>,
): void {
  Reflect.set(metadata, "seriesTitle", episode.seriesName);
  Reflect.set(metadata, "season", episode.seasonNumber);
  Reflect.set(metadata, "episode", episode.episodeNumber);
}

/**
 * The media session's own load of film at positionS, named as metadataOf says, autoplaying nothing;
 * undefined off CAF.
 */
function ownLoadAt(
  positionS: number,
  film: PlaybackDecision | undefined,
  messages: unknown,
): object | undefined {
  const LoadRequest = at(messages, "LoadRequestData");
  const MediaInformation = at(messages, "MediaInformation");
  if (typeof LoadRequest !== "function" || typeof MediaInformation !== "function") {
    return undefined;
  }
  const media: unknown = Reflect.construct(MediaInformation, []);
  const load: unknown = Reflect.construct(LoadRequest, []);
  if (typeof media !== "object" || media === null || typeof load !== "object" || load === null) {
    return undefined;
  }
  Reflect.set(media, "contentId", "orpheum");
  Reflect.set(media, "contentType", "video/mp4");
  Reflect.set(media, "streamType", at(messages, "StreamType", "BUFFERED"));
  const metadata = metadataOf(film, messages);
  if (metadata !== undefined) {
    Reflect.set(media, "metadata", metadata);
  }
  Reflect.set(load, "media", media);
  Reflect.set(load, "currentTime", positionS);
  Reflect.set(load, "autoplay", false);
  Reflect.set(load, "customData", { [ownLoad]: true });
  return load;
}

/** Names the film put on the video next, for CAF's media session to show it (D851 §3). */
export type NamesFilm = (film: PlaybackDecision) => void;

/**
 * Has CAF hold a media session over video (caf-video.ts) for each film put on it, so that a Google
 * TV's remote, and any control the Cast platform gives (Android's cast notification, the Assistant),
 * works the film: the platform sends them only as media commands to CAF's session
 * (docs/contributors/idiosyncrasies.md). Each film is told to CAF as it loads, at the position the
 * video is at, named as the returned naming last said (D851 §3), playing nothing into the video;
 * CAF's play, pause and seek then work the video, which the cast's session follows as its person's.
 * A load asked by anything else is refused: the receiver plays only what its cast hands it. A stop is
 * the cast's, handed to onStop, which ends it at once as every Cast app's Stop does (D851 §2); CAF
 * itself unloads nothing. Each playback it holds, and a load that failed, goes to the core's log, for
 * a tester's remote to be diagnosed from it. Does nothing where the page is not on a Cast device.
 */
export function holdMediaSession(
  video: HTMLVideoElement,
  note: (line: string) => void,
  onStop: () => void,
): NamesFilm {
  const framework = at(globalThis, "cast", "framework");
  const messages = at(framework, "messages");
  if (ownLoadAt(0, undefined, messages) === undefined) {
    return () => undefined;
  }
  const player = call(
    call(at(framework, "CastReceiverContext"), "getInstance"),
    "getPlayerManager",
  );
  const caf = cafVideoOf(video);
  call(player, "setMediaElement", caf.element);
  const command = (name: string): number => {
    const value = at(messages, "Command", name);
    return typeof value === "number" ? value : 0;
  };
  // PAUSE carries PLAY with it.
  call(player, "setSupportedMediaCommands", command("PAUSE") | command("SEEK"), true);
  interceptRequests(player, messages, { note, onStop });
  call(
    player,
    "addEventListener",
    at(framework, "events", "EventType", "PLAYER_LOAD_COMPLETE"),
    () => {
      caf.loaded();
    },
  );
  let film: PlaybackDecision | undefined;
  // The playbacks whose hold the core's log was told, each told once however often it reloads.
  const told = new Set<number>();
  video.addEventListener("loadedmetadata", () => {
    if (!Number.isFinite(video.duration)) {
      return;
    }
    const load = ownLoadAt(video.currentTime, film, messages);
    if (load !== undefined) {
      caf.loads();
      loadInto(player, load, { film, caf, note, told });
    }
  });
  return (named) => {
    film = named;
  };
}

/**
 * Has CAF's media session load load, telling the core's log the playback it holds, once (told), and a load
 * that failed, which leaves the TV's remote working nothing.
 */
function loadInto(
  player: unknown,
  load: object,
  parts: {
    readonly film: PlaybackDecision | undefined;
    readonly caf: { readonly loaded: () => void };
    readonly note: (line: string) => void;
    readonly told: Set<number>;
  },
): void {
  const { film, caf, note, told } = parts;
  const playbackId = film?.playbackId;
  Promise.resolve(call(player, "sendLocalMediaRequest", load))
    .then(() => {
      if (playbackId !== undefined && !told.has(playbackId)) {
        told.add(playbackId);
        const naming = at(load, "media", "metadata") === undefined ? "unnamed" : "named";
        const kind = film?.plays?.kind ?? "of no kind said";
        noteForTheLog(
          `CAF's media session holds playback ${String(playbackId)}, ${naming}, ${kind}`,
          "info",
        );
      }
    })
    .catch((cause: unknown) => {
      caf.loaded();
      note(
        `CAF's media session did not load: ${cause instanceof Error ? cause.message : "failed"}`,
      );
      reportFailure(cause, "Orpheum: CAF's media session did not load", {
        playbackId,
        whatFailed: "CAF's media session's load: the TV's remote works nothing",
      });
    });
}

/** A Cast device's own volume as CAF says it: its level from 0 to 1, and whether it is muted. */
interface SystemVolumeLevel {
  readonly level: number;
  readonly isMuted: boolean;
}

/**
 * The Cast device's own volume, which the TV's remote changes too: CAF's system volume
 * (CastReceiverContext's getSystemVolume, setSystemVolumeLevel and setSystemVolumeMuted, each
 * change told by SYSTEM_VOLUME_CHANGED with its SystemVolumeData). The sender's own Cast SDK could
 * set it too, but Chrome on Android keeps a Cast session that no longer sends once the phone's
 * network has dropped and come back (docs/contributors/idiosyncrasies.md), so the remote sets it
 * here, through the cast's session, as it works every other control.
 */
export interface SystemVolume {
  /** The volume now, undefined before CAF has said one. */
  readonly read: () => SystemVolumeLevel | undefined;
  readonly setLevel: (level: number) => void;
  readonly setMuted: (isMuted: boolean) => void;
  /** Calls listener at each change of the volume, however made; returns the stopping. */
  readonly onChange: (listener: () => void) => () => void;
}

/** A volume as CAF's SystemVolumeData says it, or undefined where it says none. */
function volumeIn(data: unknown): SystemVolumeLevel | undefined {
  const level = at(data, "level");
  return typeof level === "number" && level >= 0 && level <= 1
    ? { level, isMuted: at(data, "muted") === true }
    : undefined;
}

/**
 * The Cast device's own volume (SystemVolume), undefined where the page is not on a Cast device or
 * its CAF has no system volume.
 */
export function systemVolumeOf(): SystemVolume | undefined {
  const framework = at(globalThis, "cast", "framework");
  const changed = at(framework, "system", "EventType", "SYSTEM_VOLUME_CHANGED");
  if (
    changed === undefined ||
    typeof at(framework, "CastReceiverContext", "getInstance") !== "function"
  ) {
    return undefined;
  }
  const context = call(at(framework, "CastReceiverContext"), "getInstance");
  if (typeof at(context, "getSystemVolume") !== "function") {
    return undefined;
  }
  // As the last change told it, which CAF's own reading may not be yet while the change is heard.
  let heard: SystemVolumeLevel | undefined;
  return {
    read: () => heard ?? volumeIn(call(context, "getSystemVolume")),
    setLevel: (level) => {
      // CAF throws on a level outside 0 to 1.
      call(context, "setSystemVolumeLevel", Math.min(1, Math.max(0, level)));
    },
    setMuted: (isMuted) => {
      call(context, "setSystemVolumeMuted", isMuted);
    },
    onChange: (listener) => {
      const handler = (event: unknown): void => {
        heard = volumeIn(at(event, "data")) ?? heard;
        listener();
      };
      call(context, "addEventListener", changed, handler);
      return () => {
        call(context, "removeEventListener", changed, handler);
      };
    },
  };
}
