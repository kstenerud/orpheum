// SPDX-License-Identifier: MPL-2.0

/**
 * How many things need the admin (D722 §8): what the navigation's Attention says in its name, and
 * shows only while it is more than none. A waiting update is one of them, the server counting it on
 * Update's page (D538 §12). It reads what the Needs attention page does, under its one key
 * (needs-attention-read.ts), which the shell's read says first (D476).
 */

import { attentionPageOrder, itemCountOf } from "./attention-pages.ts";
import { hasCopyWarning } from "./copy-warning.ts";
import { useNeedsAttention, type NeedsAttentionCounts } from "./needs-attention-read.ts";
import { useShellPart } from "./shell-read.ts";

/**
 * How many things counts says need the admin: the items of every page, where the server says them by
 * page; from a server before the pages, its counts, a refused copy as one more.
 */
function attentionCountOf(counts: NeedsAttentionCounts): number {
  const { pages } = counts;
  if (pages !== undefined) {
    return attentionPageOrder.reduce((sum, page) => sum + itemCountOf(pages, page), 0);
  }
  return (
    counts.rootCount +
    counts.diskCount +
    counts.waitingRootCount +
    counts.unreadCount +
    counts.matchCount +
    counts.seriesReadWronglyCount +
    counts.filmsWithoutSoundCount +
    (counts.rescansGivenUp?.length ?? 0) +
    counts.unknownFailureAlertCount +
    (hasCopyWarning(counts) ? 1 : 0)
  );
}

/**
 * How many things need the admin now; none until it is read, and none for someone who administers
 * nothing, of whom nothing is asked of the server: their read waits on an answer never given, which
 * is how a resource is kept from reading (useResource's given).
 */
export function useAttentionCount(isAdmin: boolean): number {
  const given = useShellPart((shell) => shell.needsAttention);
  const [counts] = useNeedsAttention({ given: isAdmin ? given : "waiting" });
  return counts.state === "loaded" ? attentionCountOf(counts.value) : 0;
}
