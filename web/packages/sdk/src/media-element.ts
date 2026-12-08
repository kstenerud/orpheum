// SPDX-License-Identifier: MPL-2.0

/**
 * The SDK's own shape of a page's video or audio element: the members its players and Watch
 * Together read and call. A browser's HTMLMediaElement has them all, so a page hands its element in
 * as it is; the SDK names no DOM type (README.md).
 */

/** The parts of a film an element has loaded, as its buffered tells them. */
export interface MediaRanges {
  readonly length: number;
  start(index: number): number;
  end(index: number): number;
}

/** A video or audio element, as the SDK uses one. */
export interface MediaElement {
  /* eslint-disable @typescript-eslint/naming-convention -- HTMLMediaElement's own names, which this stands in for */
  currentTime: number;
  muted: boolean;
  autoplay: boolean;
  playbackRate: number;
  preservesPitch: boolean;
  volume: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly seeking: boolean;
  /* eslint-enable @typescript-eslint/naming-convention -- the rest follow the convention */
  readonly readyState: number;
  readonly networkState: number;
  readonly buffered: MediaRanges;
  readonly duration: number;
  readonly error: object | null;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  dispatchEvent(event: Event): boolean;
}
