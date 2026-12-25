// SPDX-License-Identifier: MPL-2.0

// First, before anything that calls what it fills.
import "./old-engine.ts";

import { reportUncaught } from "@orpheum/sdk/uncaught";

import { holdMediaSession, startReceiver } from "./caf.ts";
import { castNamespace } from "./guest.ts";
import { closesWhenIdle } from "./idle.ts";
import { idleScreen } from "./idle-screen.ts";
import { memoryEveryMs, ReceiverLog } from "./log.ts";
import { RegularCasts } from "./regular-cast.ts";
import { SenderNotes } from "./sender-notes.ts";

/**
 * The cast receiver's entry point: CAF's receiver, started never to close for being idle by CAF,
 * which cannot see our own player in place of CAF's, so it closes itself by its video (idle.ts),
 * listening on the cast's namespace for a regular cast under a grant (D465 §2, D555 §3), its log
 * kept from the start and shown once a sender asks (log.ts), its idle screen over the video while
 * nothing is on it (idle-screen.ts, D821), CAF holding a media session over its video for the
 * device's remote (caf.ts's holdMediaSession).
 */
function start(): void {
  const video = document.createElement("video");
  video.className = "receiver__video";
  const screen = document.createElement("pre");
  screen.className = "receiver__log";
  document.body.append(video, idleScreen(video), screen);
  const log = new ReceiverLog(screen, video);
  const casts = new RegularCasts(video, log);
  let receiver: ReturnType<typeof startReceiver>;
  // Each answer notes for the core's log the senders it could reach (VQ482).
  const senderNotes = new SenderNotes(() => receiver?.senders() ?? []);
  try {
    receiver = startReceiver(
      {
        [castNamespace]: (message) => {
          casts.heard(
            message,
            (answer) => {
              senderNotes.answered(answer);
              receiver?.broadcast(castNamespace, answer);
            },
            // A Watch Together guest's part ended (D518 §2), or the sender of its cast is done
            // with it (D661): the TV goes back to its own screen. RegularCasts notes which in the log.
            () => {
              receiver?.stop();
            },
          );
        },
      },
      (what, sender) => {
        log.note(what);
        senderNotes.heard(what, sender);
      },
    );
    log.note(receiver === undefined ? "not on a Cast device: CAF did not load" : "CAF started");
    if (receiver !== undefined) {
      // A Google TV's remote works the film only through CAF's media session; its Stop, and the
      // platform's, end the cast at once (D851 §2).
      const mediaSession = holdMediaSession(
        video,
        (line) => {
          log.note(line);
        },
        () => {
          casts.stopped(() => {
            receiver?.stop();
          });
        },
      );
      casts.tellsMediaSession(mediaSession);
    }
  } catch (cause) {
    log.note(`CAF did not start: ${cause instanceof Error ? cause.message : "failed"}`);
  }
  // What the receiver does not catch reaches the core's log, as a page's does (D590 §2, §4).
  reportUncaught(window);
  log.note(navigator.userAgent);
  closesWhenIdle(video, () => {
    log.note("idle for too long: closing");
    receiver?.stop();
  });
  setInterval(() => {
    log.noteMemory();
  }, memoryEveryMs);
}

start();
