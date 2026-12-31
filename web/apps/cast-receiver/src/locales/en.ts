// SPDX-License-Identifier: MPL-2.0

/**
 * The receiver's English catalogue (D895 §1): the words it draws on a TV itself, in the format of
 * the web app's (nested keys, {{name}} placeholders), as the receiver may not import the web app
 * (`app-not-to-other-app`) and the web app's whole catalogue is far more than a TV needs. An
 * episode's place and a track's name are the SDK's English instead (up-next.ts, picture-panel.ts).
 */
export const en = {
  idle: {
    // Under the wordmark, while nothing plays (D821 §1).
    waiting: "Waiting for something to play",
  },
  upNext: {
    // The caster's offer, as the web app says it (its play.offer).
    offer: "Up next: {{place}} · {{name}}",
    chooseIt: "Choose it on your phone or computer",
  },
};
