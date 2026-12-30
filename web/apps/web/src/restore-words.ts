// SPDX-License-Identifier: MPL-2.0

/**
 * The restore's words, added as the first of its modules loads, never with the first page (i18n.ts's
 * addWords). Every module that asks for a `restore.` word imports this.
 */

import { addWords } from "./i18n.ts";
import { enRestore } from "./locales/en-restore.ts";

addWords(enRestore);
