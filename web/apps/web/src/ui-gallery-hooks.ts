// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of ui-gallery.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./gallery-words.ts";
import { startingTuning } from "@orpheum/sdk/together";
import type { TogetherVoice } from "@orpheum/sdk/together-voice";
import type { VoicePartner } from "@orpheum/sdk/together-voice-call";
import { useState } from "react";
import { useGallerySession } from "./ui-gallery-session.ts";
import type { VoiceInUse } from "./use-voice.ts";

/**
 * The player's full-screen overlay's three rows (D407 §1), the real ones (OverlayRows), all shown,
 * over a film's ground, as a computer draws them: its Up, the end time, the scrub bar and the buttons
 * with 🔊, Subtitles, Sound track and ⚙, each opening its own pop-up. The overlay's showing, hiding
 * and presses are PlayerOverlay's, not drawn here.
 */
/** The others in the gallery's Watch Together session, two of whose names start alike (D440 §2). */
const galleryPartners: readonly VoicePartner[] = [
  { deviceId: 11, memberId: 2, name: "Gran", state: "connected" },
  { deviceId: 12, memberId: 3, name: "Gail", state: "connected" },
  { deviceId: 13, memberId: 4, name: "Dan", state: "connected" },
];

/**
 * A Watch Together session's voice for the gallery's overlay: its people, whose voices its 🔊 row's
 * Voices ↔ Film slider scales here alone (D768 §5), heard by no one; voice off, so Talk shows where the device has a microphone.
 */
export function useGalleryVoice(): VoiceInUse {
  const [partnerGains, setPartnerGains] = useState<Readonly<Record<number, number>>>({});
  const credential = useGallerySession();
  const snapshot = {
    status: "off" as const,
    failure: undefined,
    isHearing: true,
    isMuted: false,
    partnerGains,
    isConnected: true,
    partners: galleryPartners,
    tuning: startingTuning,
  };
  const nothing = (): void => undefined;
  const voice: TogetherVoice = {
    snapshot: () => snapshot,
    subscribe: () => nothing,
    hear: nothing,
    start: () => Promise.resolve(),
    stop: nothing,
    leave: nothing,
    setMuted: nothing,
    setPartnerGain: (memberId, gain) => {
      setPartnerGains((gains) => ({ ...gains, [memberId]: gain }));
    },
    readMicrophoneLevel: () => 0,
    readHeardLevels: () => Promise.resolve(new Map()),
    readUnheard: () => Promise.resolve(new Set()),
  };
  return {
    credential,
    voice,
    snapshot,
    tap: { isWaiting: false, play: nothing },
  };
}
