// SPDX-License-Identifier: MPL-2.0

import type { TogetherVoice } from "@orpheum/sdk/together-voice";
import { useEffect, type RefObject } from "react";

// Talk's behaviour (D281 §7): its button's ring following the voice going out, and whether this
// device's first Talk warns that only headphones carry the film and the voices together.

/** How often the Talk button's ring follows the voice going out, in ms. */
export const talkRingEveryMs = 100;

/**
 * How far the Talk button's ring reaches for a voice's level, from 0 to 1: a speaking voice
 * (voiceTargetLevel, 0.1) fills it, and a quiet one still shows, the scale a square root's.
 */
export function talkRingOf(level: number): number {
  return Math.min(1, Math.sqrt(Math.max(0, level) / 0.1));
}

/** Has the Talk button's ring follow the voice going out, every talkRingEveryMs while talking. */
export function useTalkRing(
  ref: RefObject<HTMLButtonElement | null>,
  isTalking: boolean,
  voice: TogetherVoice | undefined,
): void {
  useEffect(() => {
    const button = ref.current;
    if (!isTalking || button === null || voice === undefined) {
      return undefined;
    }
    const follow = setInterval(() => {
      button.style.setProperty("--level", String(talkRingOf(voice.readMicrophoneLevel())));
    }, talkRingEveryMs);
    return () => {
      clearInterval(follow);
      button.style.removeProperty("--level");
    };
  }, [ref, isTalking, voice]);
}

/**
 * Whether this browser's sound goes to the earpiece while its microphone is open: an iPhone's or an
 * iPad's, told by a touch screen and Safari's audio session (feature, never the User-Agent). Its
 * film went silent for a guest on the phone's speaker who turned voice on, until some 20 s after he
 * turned it off (the owner's test, 2026-10-08; WebKit 230902, 236219; idiosyncrasies.md).
 */
export function movesSoundToTheEarpiece(
  browser: { readonly maxTouchPoints: number; readonly audioSession?: unknown } = navigator,
): boolean {
  return browser.maxTouchPoints > 0 && "audioSession" in browser;
}
