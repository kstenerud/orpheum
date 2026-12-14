// SPDX-License-Identifier: MPL-2.0

/**
 * The words of the bar of what plays elsewhere and its session card (locales/en-now-playing.ts),
 * added as the bar's code loads, never with the first page (i18n.ts's addWords), as the casting
 * pages' are (cast-words.ts). Every module that asks for a `nowPlaying.` word imports this.
 */

import { addWords } from "./i18n.ts";
import { enNowPlaying } from "./locales/en-now-playing.ts";

addWords(enNowPlaying);
