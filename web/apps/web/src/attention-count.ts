// SPDX-License-Identifier: MPL-2.0

/**
 * How many things need the admin (D722 §8): what the navigation's Attention says in its name, and
 * shows only while it is more than none. A waiting update is one of them, the server counting it on
 * Update's page (D538 §12). The shell's read says it first, as a count (D476, D723 §5); what the
 * Needs attention page reads, under its one key (needs-attention-read.ts), says it after.
 */

import { attentionPageOrder, itemCountOf } from "./attention-pages.ts";
import { hasCopyWarning } from "./copy-warning.ts";
import { useNeedsAttention, type NeedsAttentionCounts } from "./needs-attention-read.ts";
import { useShellPart } from "./shell-read.ts";

/**
 * How many things counts says need the admin: the total the server worked out, by the rule the shell's
 * count is (D723 §7). Only a server's answer from before it carries none, and is counted here as that
 * server's own rule did: the items of every page, where it says them by page; from a server before the
 * pages, its counts, a refused copy as one more.
 */
export function attentionCountOf(counts: NeedsAttentionCounts): number {
  if (counts.attentionCount !== undefined) {
    return counts.attentionCount;
  }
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
 * How many things need the admin now: the tab's answer of what needs them where it holds one, as the
 * Needs attention page and the Admin pages' marks read it; else the count the shell's read carries,
 * which carries no lists (D723 §5), asking nothing; else, where the read carried none, its own read.
 * None until either answers, and none for someone who administers nothing, of whom nothing is asked
 * of the server: their read waits on an answer never given, which is how a resource is kept from
 * reading (useResource's given), and shows the tab's answer alone.
 */
export function useAttentionCount(isAdmin: boolean): number {
  const fromShell = useShellPart((shell) => shell.attentionCount);
  const [counts] = useNeedsAttention({
    given: isAdmin && fromShell === undefined ? undefined : "waiting",
  });
  if (!isAdmin) {
    return 0;
  }
  if (counts.state === "loaded") {
    return attentionCountOf(counts.value);
  }
  return fromShell === undefined || fromShell === "waiting" ? 0 : fromShell.value;
}
