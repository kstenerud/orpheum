// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "./problem.ts";
import {
  stopTracks,
  type MicrophoneProcessing,
  type VoiceDevices,
  type VoiceMicrophone,
} from "./together-voice-call.ts";

/** What the talking microphone tells of its openings (TalkingMicrophone). */
export interface MicrophoneOpenings<Microphone extends VoiceMicrophone> {
  /** It opened again, in place of the one whose device went: to be sent on every call. */
  readonly reopened: (microphone: Microphone) => void;
  /**
   * An opening, the first or again, failed with the browser's error (microphoneFailureOf reads
   * it), no close having come since it began.
   */
  readonly failed: (error: unknown) => void;
}

/**
 * The microphone voice sends while its person talks: opened, muted, closed, and opened again, as
 * processed before and muted as it was, once a track of it ends while it is open. The browser ends
 * a track whose device went, a headset unplugged, and the calls sent the dead track: the others
 * heard nothing for minutes while the page said its person talked (production, 2026-12-27). A close
 * wins over an opening still under way.
 */
export class TalkingMicrophone<Microphone extends VoiceMicrophone> {
  readonly #devices: VoiceDevices<Microphone>;
  readonly #openings: MicrophoneOpenings<Microphone>;
  /** Which opening is the current one: a microphone that opens after a close is closed at once. */
  #generation = 0;
  #microphone: Microphone | undefined;
  #isMuted = false;

  constructor(devices: VoiceDevices<Microphone>, openings: MicrophoneOpenings<Microphone>) {
    this.#devices = devices;
    this.#openings = openings;
  }

  /** The microphone open now; undefined while none is. */
  get current(): Microphone | undefined {
    return this.#microphone;
  }

  /**
   * Opens the microphone as processing says, in place of any open: undefined where it failed, told
   * as failed unless a close came first, or where a close came first, the microphone closed at once.
   */
  async open(processing: MicrophoneProcessing): Promise<Microphone | undefined> {
    this.#generation += 1;
    const generation = this.#generation;
    let microphone: Microphone;
    try {
      microphone = await this.#devices.openMicrophone(processing);
    } catch (error) {
      if (generation === this.#generation) {
        this.#openings.failed(error);
      }
      return undefined;
    }
    if (generation !== this.#generation) {
      stopTracks(microphone);
      return undefined;
    }
    const before = this.#microphone;
    this.#microphone = microphone;
    if (before !== undefined) {
      stopTracks(before);
    }
    this.setMuted(this.#isMuted);
    for (const track of microphone.getAudioTracks()) {
      track.addEventListener("ended", () => {
        if (this.#microphone === microphone) {
          void this.#reopen(processing);
        }
      });
    }
    return microphone;
  }

  async #reopen(processing: MicrophoneProcessing): Promise<void> {
    reportFailure(new Error("the microphone's track ended"), "Orpheum: the microphone went", {
      whatFailed: "voice: the microphone's track ended, opening it again",
    });
    const microphone = await this.open(processing);
    if (microphone !== undefined) {
      this.#openings.reopened(microphone);
    }
  }

  /** Switches the open microphone's tracks off while isMuted, and on again. */
  setMuted(isMuted: boolean): void {
    this.#isMuted = isMuted;
    for (const track of this.#microphone?.getAudioTracks() ?? []) {
      track.enabled = !isMuted;
    }
  }

  /** Stops the microphone, and an opening under way; the devices undo what they did for it. */
  close(): void {
    this.#generation += 1;
    this.#isMuted = false;
    if (this.#microphone === undefined) {
      return;
    }
    stopTracks(this.#microphone);
    this.#microphone = undefined;
    this.#devices.microphoneClosed();
  }
}
