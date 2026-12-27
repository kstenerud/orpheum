// SPDX-License-Identifier: MPL-2.0

/**
 * The words of the sheet's Playing and Take over (locales/en-take-over.ts), added as the sheet's
 * code loads, never with the first page (i18n.ts's addWords), as the casting pages' are
 * (cast-words.ts). Every module that asks for a `takeOver.` word imports this.
 */

import { addWords } from "./i18n.ts";
import { enTakeOver } from "./locales/en-take-over.ts";

addWords(enTakeOver);
