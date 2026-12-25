// SPDX-License-Identifier: MPL-2.0

/**
 * The video as CAF's media session is given it (caf.ts's holdMediaSession): our own video, which our
 * player fills, CAF told the film is on it without loading anything into it. A Google TV's remote
 * reaches a Cast receiver only as media commands to CAF's media session
 * (docs/contributors/idiosyncrasies.md), so CAF holds one over this, its play, pause and seek
 * working the video itself, which the cast's session follows as its person's (device.ts, D630 §1).
 */

/** The events CAF waits for after it sets a film's source, told to its listeners alone. */
const loadedEvents = [
  "durationchange",
  "loadedmetadata",
  "loadeddata",
  "canplay",
  "canplaythrough",
];

/** The video's writes CAF's loading makes, which would take our player's film off it. */
const loadingWrites = new Set<PropertyKey>(["src", "autoplay", "preload", "crossOrigin"]);

/** The video's methods CAF's loading and unloading call, which would empty it. */
const loadingMethods = new Set<PropertyKey>(["load", "setAttribute", "removeAttribute"]);

/** A listener as addEventListener takes it, its function or its object's handleEvent. */
type Listener = EventListenerOrEventListenerObject;

/** A video for CAF, and the telling of CAF's loads, a seek CAF makes during one kept off the video. */
export interface CafVideo {
  readonly element: HTMLVideoElement;
  /** Called as CAF is asked to load: its seeks are kept off the video until it has. */
  readonly loads: () => void;
  /** Called with CAF's load complete: a seek CAF makes from then on is its remote's. */
  readonly loaded: () => void;
}

/** CAF's listeners on the video, recorded so they alone can be told CAF's film is loaded. */
function cafsListenersOn(video: HTMLVideoElement): {
  readonly add: (
    type: string,
    listener: Listener | null,
    options?: AddEventListenerOptions | boolean,
  ) => void;
  readonly remove: (
    type: string,
    listener: Listener | null,
    options?: EventListenerOptions | boolean,
  ) => void;
  readonly tellLoaded: () => void;
} {
  const heard: { readonly type: string; readonly listener: Listener }[] = [];
  return {
    add: (type, listener, options) => {
      if (listener !== null) {
        heard.push({ type, listener });
        video.addEventListener(type, listener, options);
      }
    },
    remove: (type, listener, options) => {
      const at = heard.findIndex((each) => each.type === type && each.listener === listener);
      if (at >= 0) {
        heard.splice(at, 1);
      }
      if (listener !== null) {
        video.removeEventListener(type, listener, options);
      }
    },
    tellLoaded: () => {
      for (const type of loadedEvents) {
        for (const each of heard.filter((listening) => listening.type === type)) {
          const event = new Event(type);
          if (typeof each.listener === "function") {
            each.listener.call(video, event);
          } else {
            each.listener.handleEvent(event);
          }
        }
      }
    },
  };
}

/**
 * The video CAF's media session is given: video itself, but with CAF's loading of a film into it
 * kept off it, and its seek while it loads (to the position the load names, which the video is at
 * already) kept off too, as the cast's session would take it for its person's. CAF's setting of the
 * source is answered by telling CAF's own listeners the film is loaded, the video's own listeners
 * hearing nothing of it.
 */
export function cafVideoOf(video: HTMLVideoElement): CafVideo {
  const cafs = cafsListenersOn(video);
  let isLoading = false;
  const element = new Proxy(video, {
    get(target, name) {
      if (loadingMethods.has(name)) {
        return () => undefined;
      }
      if (name === "addEventListener") {
        return cafs.add;
      }
      if (name === "removeEventListener") {
        return cafs.remove;
      }
      const value: unknown = Reflect.get(target, name, target);
      if (typeof value === "function") {
        const bound: unknown = value.bind(target);
        return bound;
      }
      return value;
    },
    set(target, name, value: unknown) {
      if (name === "src") {
        // CAF waits for the film to load once it sets the source: it is loaded already.
        setTimeout(cafs.tellLoaded, 0);
        return true;
      }
      if (loadingWrites.has(name) || (name === "currentTime" && isLoading)) {
        return true;
      }
      return Reflect.set(target, name, value, target);
    },
  });
  return {
    element,
    loads: () => {
      isLoading = true;
    },
    loaded: () => {
      isLoading = false;
    },
  };
}
