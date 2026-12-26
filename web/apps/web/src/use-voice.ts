// SPDX-License-Identifier: MPL-2.0

import {
  createTogetherVoice,
  type TogetherVoice,
  type VoiceSnapshot,
} from "@orpheum/sdk/together-voice";
import { heldRelayCredentials } from "@orpheum/sdk/together-voice-relay";
import type { BrowserVoiceDevices } from "@orpheum/sdk-web";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { connectionOf } from "./data-cap.ts";
import { browserFamily } from "./path-choice.ts";
import { useServices } from "./services.ts";
import { useIceServersFetch } from "./together-ice.ts";
import type { Membership } from "./together-storage.ts";
import { holdConnection, monotonicMs } from "./session-connection.ts";
import { noteTalking } from "./session-store.ts";
import { showNotice } from "./notice.ts";
import { useConnectionOf } from "./use-together.ts";
import { useOthersTalkingNoted } from "./voice-talking.ts";
import { useUnheardNoted } from "./voice-unheard.ts";
import { balancedVoicesGain } from "./voices-balance.ts";

// A person's voice in their Watch Together session (D281), made, heard and left by the page that
// shows it: the behaviour together-voice.tsx's controls draw.

/** A person's voice, and what it knows now. */
export interface VoiceInUse {
  /** The membership's credential, by which the one store of its session is read (session-store.ts). */
  readonly credential: string;
  readonly voice: TogetherVoice;
  readonly snapshot: VoiceSnapshot;
  /**
   * Whether the others' voices wait for a tap, the browser having refused to play them, and the
   * tap's play (the owner's test, 2026-10-11, where an iPhone heard no one until it tapped).
   */
  readonly tap: { readonly isWaiting: boolean; readonly play: () => void };
}

/**
 * This person's voice in their session, by their membership: hearing everyone from the start
 * (D281 §1), once isReady, and left as the component goes. Made again only for another membership.
 * Its devices are its own, closed with it, unless the page gives those it keeps: a guest's page has
 * them before its Join, whose tap readies them (useViewerVoiceDevices).
 */
export function useVoice(
  membership: Membership,
  sessionToken: string | undefined,
  page: {
    readonly isReady?: boolean;
    readonly devices?: BrowserVoiceDevices | undefined;
  } = {},
): VoiceInUse {
  const { isReady = true, devices: pageDevices } = page;
  const { voiceDevices } = useServices();
  const devices = useMemo(() => pageDevices ?? voiceDevices(), [pageDevices, voiceDevices]);
  const { sessionId, credential } = membership;
  const fetchIceServers = useIceServersFetch(sessionId, credential);
  const of = useConnectionOf(credential, sessionToken);
  const voice = useMemo(
    () =>
      createTogetherVoice({
        // The page's one connection of the membership, which takes calls while the voice holds it:
        // voice is no device of its own (session-connection.ts, D759).
        holdConnection: () => holdConnection(of, { isPlayer: false, isVoice: true }),
        monotonicMs,
        fetchIceServers,
        devices,
        // A call not connected directly asks the household's relay, and says why (D727 §2, §5).
        relay: {
          credentials: heldRelayCredentials,
          browser: browserFamily(navigator.userAgent),
          network: () => connectionOf(navigator),
        },
        // Every voice scaled by the device's Voices ↔ Film balance, the film untouched (D768 §2).
        voicesGain: balancedVoicesGain,
      }),
    [fetchIceServers, of, devices],
  );
  useEffect(
    () => () => {
      voice.leave();
      if (pageDevices === undefined) {
        devices.close();
      }
    },
    [voice, devices, pageDevices],
  );
  useEffect(() => {
    if (isReady) {
      voice.hear();
    }
  }, [voice, isReady]);
  const snapshot = useSyncExternalStore(voice.subscribe, voice.snapshot);
  useFailureShown(snapshot);
  useTalkingNoted(credential, snapshot.status === "on");
  useOthersTalkingNoted(credential, voice);
  useUnheardNoted(credential, voice);
  const isWaiting = useSyncExternalStore(
    devices.subscribeToTapWaiting,
    devices.isWaitingForATap,
    devices.isWaitingForATap,
  );
  return { credential, voice, snapshot, tap: { isWaiting, play: devices.playAtTap } };
}

/**
 * Notes whether the person of the membership of credential talks in the one store of the session
 * (session-store.ts), until their voice goes.
 */
function useTalkingNoted(credential: string, isTalking: boolean): void {
  useEffect(() => {
    noteTalking(credential, isTalking);
  }, [credential, isTalking]);
  useEffect(
    () => () => {
      noteTalking(credential, undefined);
    },
    [credential],
  );
}

/**
 * Says a microphone that did not open in the tab's notice, dismissed with OK or a press outside
 * (D758): what should work and did not, said once as it happens, never a warning that takes the
 * panel's room or a Talk greyed with no reason given. The browser's own words go to the log (the
 * SDK's reportFailure), not the person's screen.
 */
function useFailureShown(snapshot: VoiceSnapshot): void {
  const { t } = useTranslation();
  const { failure } = snapshot;
  useEffect(() => {
    if (failure !== undefined) {
      showNotice(t(`together.voice.failure.${failure}`));
    }
  }, [failure, t]);
}
