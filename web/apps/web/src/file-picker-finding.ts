// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's search as the person uses it (file-picker.md §6): the machines' folders found by
 * a walk of each, begun when search is first turned on and kept until the picker closes, and the
 * search text matched against them (file-picker-search.ts), in rows that never move under a finger.
 * On a television nothing is matched while its keyboard is up: what is typed is matched at Done, at
 * the field's leaving, or at the next arrow.
 */

import { useEffect, useMemo, useState } from "react";

import type { PickerPlace } from "./file-picker-path.ts";
import {
  matchedPlaces,
  readSearchText,
  shownResultsMost,
  withNewFinds,
} from "./file-picker-search.ts";
import type { FoundFolders, PickerHost } from "./file-picker-state.ts";
import { layoutNow } from "./layout-decision.ts";
import { useLatest } from "./latest.ts";

/**
 * What search reads of a machine: its name, whether it answers and its walk. The picker's machines
 * are these; Browse's one is its library (library-folders-search.ts).
 */
export type SearchedHost = Pick<PickerHost, "name" | "isAnswering" | "folders">;

/** The most folders a machine's walk looks at; past them the search says it stopped (§6). */
export const foldersLookedAtMost = 100_000;

/** What a machine's walk has found so far, and how it stands. */
export interface HostFinding {
  readonly hostName: string;
  readonly paths: readonly string[];
  /** The folders the walk could not read, never searched. */
  readonly unreadCount: number;
  /**
   * looking: the walk goes on; done: every folder looked at; cut: it stopped at foldersLookedAtMost;
   * notAnswering: the machine did not answer, or failed the walk, so it was not searched.
   */
  readonly state: "looking" | "done" | "cut" | "notAnswering";
}

/**
 * The folders each machine that has them gives, walked from the first time isStarted is true and
 * kept until the picker closes, which aborts every walk; in the order of hosts. A machine not
 * answering then is not walked.
 */
export function useFoldersFound(
  hosts: readonly SearchedHost[],
  isStarted: boolean,
): readonly HostFinding[] {
  const [isBegun, setBegun] = useState(false);
  const [found, setFound] = useState<ReadonlyMap<string, HostFinding>>(new Map());
  if (isStarted && !isBegun) {
    setBegun(true);
  }
  const hostsRef = useLatest(hosts);
  useEffect(() => {
    if (!isBegun) {
      return undefined;
    }
    const controller = new AbortController();
    const report = (finding: HostFinding): void => {
      if (!controller.signal.aborted) {
        setFound((before) => new Map(before).set(finding.hostName, finding));
      }
    };
    for (const host of hostsRef.current) {
      void walkHost(host, controller.signal, report);
    }
    return () => {
      controller.abort();
    };
  }, [isBegun, hostsRef]);
  // The same list while nothing new is found, so the results drawn from it are not drawn afresh at
  // each drawing: drawn on a server, that would never end (the gallery's Browse).
  return useMemo(
    () =>
      hosts.flatMap((host) => {
        const finding = found.get(host.name);
        return finding === undefined ? [] : [finding];
      }),
    [hosts, found],
  );
}

/**
 * host's folders, reported as each page comes: none where it gives no folders to search; not
 * answering where it is not, or where its walk fails.
 */
async function walkHost(
  host: SearchedHost,
  signal: AbortSignal,
  report: (finding: HostFinding) => void,
): Promise<void> {
  if (host.folders === undefined) {
    return;
  }
  let finding: Omit<HostFinding, "state"> = { hostName: host.name, paths: [], unreadCount: 0 };
  if (!host.isAnswering) {
    report({ ...finding, state: "notAnswering" });
    return;
  }
  report({ ...finding, state: "looking" });
  try {
    for await (const page of host.folders(signal)) {
      const added = foldersAdded(finding, page);
      finding = added.finding;
      report({ ...finding, state: added.state });
      if (added.state !== "looking") {
        return;
      }
    }
    report({ ...finding, state: "done" });
  } catch {
    report({ ...finding, state: "notAnswering" });
  }
}

/** A walk's finds with page added, cut at foldersLookedAtMost, and how the walk then stands. */
function foldersAdded(
  before: Omit<HostFinding, "state">,
  page: FoundFolders,
): { readonly finding: Omit<HostFinding, "state">; readonly state: HostFinding["state"] } {
  const paths = [...before.paths, ...page.paths];
  const unreadCount = before.unreadCount + page.unreadCount;
  if (paths.length >= foldersLookedAtMost) {
    return {
      finding: { ...before, paths: paths.slice(0, foldersLookedAtMost), unreadCount },
      state: "cut",
    };
  }
  return { finding: { ...before, paths, unreadCount }, state: page.isDone ? "done" : "looking" };
}

/** The search as the view draws it and the person moves it. */
export interface FolderSearch {
  readonly isOn: boolean;
  /** What the search field holds: it is kept when search is turned off, and shown again, selected. */
  readonly text: string;
  readonly edit: (text: string) => void;
  /** What is typed matched: on a television, at Done, the field's leaving or the next arrow. */
  readonly match: () => void;
  readonly toggle: () => void;
  readonly close: () => void;
  /** The results drawn, the first shownResultsMost, a row never moving under a finger. */
  readonly results: readonly PickerPlace[];
  /** How many more the text finds than are drawn. */
  readonly restCount: number;
  /** Whether what is matched is too short to list anything: fewer than two letters. */
  readonly isTooShort: boolean;
  readonly findings: readonly HostFinding[];
}

/** The search: its text, the folders found and the results drawn (§6). */
export function useFolderSearch(hosts: readonly SearchedHost[]): FolderSearch {
  const [isOn, setOn] = useState(false);
  const [text, setText] = useState("");
  const [matched, setMatched] = useState("");
  const findings = useFoldersFound(hosts, isOn);
  const hostNames = useMemo(() => hosts.map((host) => host.name), [hosts]);
  const search = useMemo(() => readSearchText(matched, hostNames), [matched, hostNames]);
  const places = useMemo(() => placesOf(findings), [findings]);
  const found = useMemo(
    () => (search === undefined ? [] : matchedPlaces(places, search)),
    [places, search],
  );
  const results = useDrawnResults(matched, found);
  return {
    isOn,
    text,
    edit: (edited) => {
      setText(edited);
      if (layoutNow().form !== "television") {
        setMatched(edited);
      }
    },
    match: () => {
      setMatched(text);
    },
    toggle: () => {
      setOn(!isOn);
    },
    close: () => {
      setOn(false);
    },
    results,
    restCount: found.length - results.length,
    isTooShort: search === undefined,
    findings,
  };
}

/** Every folder found, as places. */
function placesOf(findings: readonly HostFinding[]): PickerPlace[] {
  return findings.flatMap(({ hostName, paths }) => paths.map((path) => ({ hostName, path })));
}

/**
 * The results drawn for text: those drawn keep their rows as more is found, and new finds go below,
 * up to shownResultsMost; a changed text orders afresh (§6).
 */
function useDrawnResults(text: string, found: readonly PickerPlace[]): readonly PickerPlace[] {
  const [drawn, setDrawn] = useState<{
    readonly text: string;
    readonly found: readonly PickerPlace[];
    readonly places: readonly PickerPlace[];
  }>({ text: "", found: [], places: [] });
  if (drawn.text === text && drawn.found === found) {
    return drawn.places;
  }
  const kept = drawn.text === text ? drawn.places : [];
  const places = withNewFinds(kept, found).slice(0, shownResultsMost);
  setDrawn({ text, found, places });
  return places;
}
