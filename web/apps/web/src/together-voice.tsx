// SPDX-License-Identifier: MPL-2.0

import "./together-voice.css";

import type { TogetherVoice, VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { partnerGainMost } from "@orpheum/sdk/together-voice-gain";
import type { BrowserVoiceDevices } from "@orpheum/sdk-web";
import type { TFunction } from "i18next";
import {
  createContext,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { useIsFullScreen } from "./full-screen.ts";
import { useHasMicrophone } from "./has-microphone.ts";
import { NowPlayingBarDrawnContext } from "./now-playing-bar-drawn.ts";
import { MicrophoneIcon } from "./icons.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { useToken } from "./services.ts";
import {
  FilmUnderTheMembership,
  FilmUnderTheMembershipContext,
} from "./together-film-membership.ts";
import { useHostLeavesAsTheSessionEnds } from "./together-session-end.ts";
import { movesSoundToTheEarpiece, useTalkRing } from "./together-talk.ts";
import {
  GuestHoldContext,
  useHandsUpWhileHeld,
  type GuestClaim,
  type GuestSession,
} from "./together-voice-hold.ts";
import { useNamesShown } from "./session-store.ts";
import { SessionVoiceContext, useSessionVoice } from "./session-voice.ts";
import type { Membership } from "./together-storage.ts";
import { useVoice, type VoiceInUse } from "./use-voice.ts";
import { useReloadsForProtocolVersion, useTogether } from "./use-together.ts";
import { VolumeRange } from "./volume-range.tsx";
import { useHostVoice, HostVoiceContext } from "./together-voice-hooks.ts";

/** Whether this tab hosts a session (SessionVoiceProvider's membership), its voice handed up or not. */
const TabHostsContext = createContext(false);

/**
 * Keeps this tab's voice in its session, for every screen under it: the host's while the tab hosts
 * a session (hosting), and a signed-in guest's session while a page shows it (GuestSessionHolder).
 * The screens sit under the same elements with a session or none, so starting one remounts nothing:
 * a film playing as its host started a session from its overlay played again from its start, the
 * dialog closed (the owner, staging, 2026-11-07). The host's voice is held beside them (HostVoiceOf)
 * and handed in.
 */
export function SessionVoiceProvider(props: {
  /** The session this tab hosts; undefined while it hosts none. */
  readonly hosting: Membership | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const [held, setHeld] = useState<VoiceInUse | undefined>(undefined);
  const { hosting } = props;
  const voice = hosting === undefined ? undefined : held;
  return (
    <>
      {hosting === undefined ? null : (
        <HostVoiceOf key={hosting.sessionId} membership={hosting} onVoice={setHeld} />
      )}
      <TabHostsContext value={hosting !== undefined}>
        <HostVoiceContext value={voice}>
          <SessionVoiceContext value={voice}>
            <GuestSessionHolder>{props.children}</GuestSessionHolder>
          </SessionVoiceContext>
        </HostVoiceContext>
      </TabHostsContext>
    </>
  );
}

/**
 * Holds a guest's session while a page under it shows that session (useGuestSession), so one such
 * page replaced by the next in the same render, as a signed-in guest's Play page is by the next
 * film's, keeps the connection and the voice: the guest's other people saw them leave and join
 * again at each next episode, their voice gone a while (the owner, 2026-12-04). Released, with no
 * page showing it, the session's connection and voice close. The voice's devices are given (a guest
 * by link's page has them before its Join), or its own, closed with it.
 */
export function GuestSessionHolder(props: {
  readonly devices?: BrowserVoiceDevices | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const [claimed, setClaimed] = useState<GuestClaim | undefined>(undefined);
  const [held, setHeld] = useState<GuestSession | undefined>(undefined);
  const claim = useCallback((next: GuestClaim) => {
    setClaimed(next);
    return () => {
      setClaimed((now) => (now === next ? undefined : now));
    };
  }, []);
  const sessionId = claimed?.membership.sessionId;
  const shown = held !== undefined && held.sessionId === sessionId ? held : undefined;
  const hold = useMemo(() => ({ held: shown, claim }), [shown, claim]);
  // The guest's voice reaches every screen under it, the bar's Talk too, not their Play page's alone:
  // a guest's phone showed no microphone in its bar where the host's computer did (the owner,
  // 2026-12-21). A tab's own hosting comes first.
  const outer = useSessionVoice();
  // The film under the membership, which a Leave reports and quiets before it spends it, whichever
  // Leave under the holder it is: the session sheet's, or the ‹'s over the film.
  const [film] = useState(() => new FilmUnderTheMembership());
  return (
    <FilmUnderTheMembershipContext value={film}>
      {claimed === undefined ? null : (
        <GuestSessionOf
          key={claimed.membership.sessionId}
          membership={claimed.membership}
          hasHadATap={claimed.hasHadATap}
          devices={props.devices}
          onSession={setHeld}
        />
      )}
      <GuestHoldContext value={hold}>
        <SessionVoiceContext value={outer ?? shown?.voice}>{props.children}</SessionVoiceContext>
      </GuestHoldContext>
    </FilmUnderTheMembershipContext>
  );
}

/** A guest's session by their membership, told onSession as it changes and undefined as it goes. */
function GuestSessionOf(props: {
  readonly membership: Membership;
  readonly hasHadATap: boolean;
  readonly devices: BrowserVoiceDevices | undefined;
  readonly onSession: (session: GuestSession | undefined) => void;
}): null {
  const { membership, onSession } = props;
  // The guest's player's connection too: the group's film page plays on it (play-group.tsx). By the
  // page's token, as every other reader of the membership names it (the bar's, the panel's), so all
  // hold the page's one connection (D759): by none, a signed-in guest's Play page opened a second
  // beside the bar's, which the test's server never answered, and played the film as their own.
  const token = useToken();
  const { connection, snapshot } = useTogether({
    credential: membership.credential,
    sessionToken: token,
    role: "video",
  });
  // Everyone in the session is heard from the start, once the page's own device is welcomed and the
  // page has had its tap; Talk only opens the microphone (D281 §1).
  const inUse = useVoice(membership, token, {
    isReady: snapshot?.status === "connected" && props.hasHadATap,
    devices: props.devices,
  });
  const { voice, tap } = inUse;
  const { isWaiting, play } = tap;
  const told = useMemo(
    () => ({
      sessionId: membership.sessionId,
      connection,
      snapshot,
      voice: {
        credential: membership.credential,
        voice,
        snapshot: inUse.snapshot,
        tap: { isWaiting, play },
      },
    }),
    [
      membership.sessionId,
      membership.credential,
      connection,
      snapshot,
      voice,
      inUse.snapshot,
      isWaiting,
      play,
    ],
  );
  useHandsUpWhileHeld(told, onSession);
  return null;
}

/** The host's voice in membership's session, told onVoice as it changes and undefined as it goes. */
function HostVoiceOf(props: {
  readonly membership: Membership;
  readonly onVoice: (voice: VoiceInUse | undefined) => void;
}): null {
  const inUse = useVoice(props.membership, useToken());
  // The tab's one connection to the session on every page: refused for its version, it reloads.
  useReloadsForProtocolVersion(inUse.snapshot.isConnected, inUse.snapshot.endReason);
  useHostLeavesAsTheSessionEnds(
    props.membership.sessionId,
    inUse.snapshot.endReason,
    inUse.snapshot.endMovedTo,
  );
  const { credential, voice, snapshot, tap } = inUse;
  const { isWaiting, play } = tap;
  const told = useMemo(
    () => ({ credential, voice, snapshot, tap: { isWaiting, play } }),
    [credential, voice, snapshot, isWaiting, play],
  );
  const { onVoice } = props;
  useHandsUpWhileHeld(told, onVoice);
  return null;
}

/**
 * Where voice stands, in a line: connecting, or whom it hears (watch-together.md: What each person
 * sees); undefined with no one else there, which the panel's people already show (the owner,
 * 2026-12-19).
 */
function voiceStatusText(
  t: TFunction,
  snapshot: VoiceSnapshot,
  shown: (partner: VoiceSnapshot["partners"][number]) => string,
): string | undefined {
  if (!snapshot.isConnected) {
    return t("together.voice.connecting");
  }
  if (snapshot.partners.length === 0) {
    return undefined;
  }
  const namesIn = (state: string): string[] =>
    snapshot.partners.filter((partner) => partner.state === state).map(shown);
  const connected = namesIn("connected");
  if (connected.length > 0) {
    return t("together.voice.connectedTo", { names: connected });
  }
  // A call that fails is made again (D281 §6), so every call not connected is connecting.
  return t("together.voice.connectingTo", { names: namesIn("connecting") });
}

/**
 * Whether voice is connecting: its own connection, or a call, made for the first time or again
 * after a failure (D281 §6); the status line moves meanwhile.
 */
function isConnecting(snapshot: VoiceSnapshot): boolean {
  return (
    !snapshot.isConnected || snapshot.partners.some((partner) => partner.state !== "connected")
  );
}

/** Opens the microphone, processed as the session says, at Talk's press. */
function startTalking(props: Omit<VoiceInUse, "credential">): void {
  void props.voice.start({
    shouldCancelEcho: props.snapshot.tuning.shouldCancelMicrophoneEcho,
    shouldLevel: props.snapshot.tuning.shouldBrowserLevelMicrophone,
  });
}

/**
 * As an iPhone without headphones first talks: while its microphone is open, iOS sends the film's
 * sound to the earpiece, and only headphones carry the film and the voices together (the owner,
 * 2026-10-11; idiosyncrasies.md). The microphone is already on; OK closes the notice, and Talk
 * turns it off for whoever would rather hear the film (the owner: "just have OK").
 */
function HeadphonesWarning(props: { readonly onRead: () => void }): JSX.Element {
  const { t } = useTranslation();
  return (
    <ModalDialog
      mark="warning"
      role="alertdialog"
      label={t("together.voice.earpiece")}
      onClose={props.onRead}
      footer={
        <button type="button" onClick={props.onRead}>
          {t("together.voice.ok")}
        </button>
      }
    >
      <p>{t("together.voice.earpiece")}</p>
    </ModalDialog>
  );
}

/**
 * Talk, one toggle (D281 §7), a round microphone button, the owner's choice B: struck through
 * while off; in the status blue while on, a ring around it growing with the voice going out. A
 * press opens the microphone, from the press it needs, and the next closes it, still hearing
 * everyone. Its name is for screen readers and a pointer's hover.
 */
function TalkToggle(
  props: Omit<VoiceInUse, "credential"> & {
    /** Whether the first press warns that only headphones carry the film and voice together. */
    readonly shouldWarnFirst: boolean;
    /** Whether it is drawn over the film, among the overlay's buttons (D440 §3). */
    readonly isOverVideo?: boolean | undefined;
    /** Whether it is drawn bare, in the now-playing bar: no circle, a glow in the microphone's shape radiating as one talks. */
    readonly isBare?: boolean | undefined;
  },
): JSX.Element {
  const { voice, snapshot } = props;
  const isTalking = snapshot.status === "on";
  // Warned once a page: the person has read it, and a warning at every press would nag.
  const [warning, setWarning] = useState<"none" | "shown" | "read">("none");
  return (
    <>
      <TalkButton
        voice={voice}
        isTalking={isTalking}
        isStarting={snapshot.status === "starting"}
        isOverVideo={props.isOverVideo === true}
        isBare={props.isBare === true}
        onPress={() => {
          if (isTalking) {
            voice.stop();
          } else {
            if (props.shouldWarnFirst && warning === "none") {
              setWarning("shown");
            }
            startTalking(props);
          }
        }}
      />
      {warning === "shown" ? (
        <HeadphonesWarning
          onRead={() => {
            setWarning("read");
          }}
        />
      ) : null}
    </>
  );
}

/**
 * Talk's round button, its microphone struck through while off, its ring following the voice going
 * out while talking; disabled while the microphone starts, and, given no onPress, while there is no
 * voice yet to talk on (VoiceConnecting).
 */
function TalkButton(props: {
  readonly voice?: TogetherVoice;
  readonly isTalking: boolean;
  readonly isStarting: boolean;
  readonly isOverVideo: boolean;
  readonly isBare?: boolean;
  readonly onPress?: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  useTalkRing(ref, props.isTalking, props.voice);
  const name = props.isTalking ? t("together.voice.stopTalking") : t("together.voice.talk");
  return (
    <button
      ref={ref}
      type="button"
      className={talkClassOf(props)}
      aria-pressed={props.isTalking}
      aria-label={name}
      title={name}
      data-starting={props.isStarting ? "" : undefined}
      disabled={props.isStarting || props.onPress === undefined}
      onClick={props.onPress}
    >
      <MicrophoneIcon isOn={props.isTalking} />
      {props.isBare === true && props.isTalking ? (
        // Bare, a glow in the microphone's shape falls off from it while talking (the owner, 2026-12-20).
        <span className="together-voice__echo" aria-hidden="true">
          <MicrophoneIcon isOn />
        </span>
      ) : null}
    </button>
  );
}

/** Talk's classes: the round button's, and its look over the film or bare in the bar. */
function talkClassOf(props: { readonly isOverVideo: boolean; readonly isBare?: boolean }): string {
  if (props.isBare === true) {
    return "together-voice__talk together-voice__talk--bare";
  }
  return props.isOverVideo
    ? "together-voice__talk together-voice__talk--over-video"
    : "together-voice__talk";
}

/** How loud memberId's voice plays now, 1 as it came for one not set (D281 §4). */
function partnerGainOf(snapshot: Pick<VoiceSnapshot, "partnerGains">, memberId: number): number {
  return snapshot.partnerGains[memberId] ?? 1;
}

/**
 * Voice loudness, in another person's ⋮ (D768 §4, D867 §10): their voice's slider, from silent to
 * partnerGainMost, 1 as it came, the one way it is set, with no Reset. It is their voice for you
 * alone, on top of the Voices ↔ Film slider, which scales every voice (D768 §2).
 */
export function AdjustVolume(props: {
  readonly voice: Pick<VoiceInUse, "voice" | "snapshot">;
  readonly memberId: number;
  /** Their name as shown, which the slider's label carries. */
  readonly name: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { voice, memberId } = props;
  return (
    <section className="together-voice__adjust" aria-label={t("together.voice.voiceLoudness")}>
      <h3 className="together-voice__adjust-heading">{t("together.voice.voiceLoudness")}</h3>
      <VolumeRange
        value={partnerGainOf(voice.snapshot, memberId)}
        most={partnerGainMost}
        label={t("together.voice.personVolume", { name: props.name })}
        onChange={(value) => {
          voice.voice.setPartnerGain(memberId, value);
        }}
      />
    </section>
  );
}

/**
 * Voice in a Watch Together session, for the host and every viewer (watch-together.md, Voice;
 * D281): everyone is heard from the start; Talk, one toggle, opens the microphone and closes it
 * again; the voices against the film are the Voices ↔ Film slider's, beside it in Your sound and in
 * the player's 🔊 (D768 §1, §5), and each person's own in their ⋮ (AdjustVolume, D768 §4), not here.
 * A call that fails is said, with a button to connect again. Headphones are the supported way to keep the film out of the microphone (D63), so
 * the controls say so, and an iPhone's first Talk warns that only they carry the film and the
 * voices together: no one is asked whether theirs are on (D336 §4). A microphone that cannot open
 * says why in the tab's notice (useVoice, D758).
 */
export function VoiceControls(props: VoiceInUse): JSX.Element {
  const { t } = useTranslation();
  const { voice, snapshot } = props;
  const shown = useNamesShown(t, props.credential);
  const isTalking = snapshot.status === "on";
  const status = voiceStatusText(t, snapshot, shown);
  return (
    <section className="together-voice" aria-label={t("together.voice.label")}>
      {snapshot.isHearing && status !== undefined ? (
        <output
          className="together-voice__status"
          data-connecting={isConnecting(snapshot) ? "" : undefined}
        >
          {status}
        </output>
      ) : null}
      {snapshot.isHearing && props.tap.isWaiting ? (
        <button type="button" className="together-voice__tap" onClick={props.tap.play}>
          {t("together.voice.tapToHear")}
        </button>
      ) : null}
      <TalkToggle
        voice={voice}
        snapshot={snapshot}
        tap={props.tap}
        shouldWarnFirst={movesSoundToTheEarpiece()}
      />
      {isTalking ? (
        <output className="together-voice__talking">{t("together.voice.talking")}</output>
      ) : null}
      {snapshot.status === "starting" ? <output>{t("together.voice.starting")}</output> : null}
      <p className="together-voice__hint">{t("together.voice.headphones")}</p>
    </section>
  );
}

/**
 * The host's voice controls in a session it hosts (D281 §5): VoiceControls, and, before the voice is
 * handed up (SessionVoiceProvider hears it through an effect, a frame after the session's page is
 * drawn), the same section connecting, so the section is in the first frame and what is under it
 * is not pushed down as the voice comes (the owner, 2026-11-28). Nothing while the tab hosts none.
 */
export function HostVoiceControls(): JSX.Element | null {
  const voice = useHostVoice();
  const isHosting = use(TabHostsContext);
  if (voice !== undefined) {
    return <VoiceControls {...voice} />;
  }
  return isHosting ? <VoiceConnecting /> : null;
}

/** VoiceControls before there is a voice: connecting, Talk not yet pressable, the hint. */
function VoiceConnecting(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section className="together-voice" aria-label={t("together.voice.label")}>
      <output className="together-voice__status" data-connecting="">
        {t("together.voice.connecting")}
      </output>
      <TalkButton isTalking={false} isStarting={false} isOverVideo={false} />
      <p className="together-voice__hint">{t("together.voice.headphones")}</p>
    </section>
  );
}

/**
 * Talk among the overlay's buttons, beside 🔊, while this page is in a Watch Together session (D440
 * §3): the one toggle (D281 §7), blue with its ring following one's voice while on, grey and struck
 * through while off; that is the whole sign of its state. It shows only where the device has a
 * microphone (useHasMicrophone), so not on a television playing alone, and, while on, until it is
 * turned off. It is in the overlay, so it shows only while the overlay does (D440 §1). In the
 * now-playing bar and its menus it is the same toggle, drawn off the film (isOverVideo false).
 */
export function SessionTalk(props: {
  readonly isOverVideo: boolean;
  /** Bare in the now-playing bar, its circle too big for the bar (the owner, 2026-12-20). */
  readonly isBare?: boolean;
}): JSX.Element | null {
  const voice = useSessionVoice();
  const hasMicrophone = useHasMicrophone();
  if (voice === undefined || (!hasMicrophone && voice.snapshot.status !== "on")) {
    return null;
  }
  return (
    <TalkToggle
      voice={voice.voice}
      snapshot={voice.snapshot}
      tap={voice.tap}
      shouldWarnFirst={movesSoundToTheEarpiece()}
      isOverVideo={props.isOverVideo}
      isBare={props.isBare}
    />
  );
}

/**
 * The session's Talk over the film, the player's and the cast remote's alike, but where the shell's
 * bar of what plays is drawn under it and the film is not full screen: the bar has it then, and one
 * is enough (D782 §2). No bar is drawn on a Play page (D913 §2), so there it is the film's.
 */
export function TalkOverTheFilm(): JSX.Element | null {
  const isFullScreen = useIsFullScreen();
  const isTalkTheBars = use(NowPlayingBarDrawnContext) && !isFullScreen;
  return isTalkTheBars ? null : <SessionTalk isOverVideo />;
}
