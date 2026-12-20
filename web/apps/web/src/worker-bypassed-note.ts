// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "@orpheum/sdk/problem";
import { isPageWorkerBypassed } from "@orpheum/sdk-web";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { BannerNotice } from "./banner-notice.ts";
import { pageWorkerOf, type PageWorker } from "./screen-code-load.ts";

/**
 * The page's probe of its worker: a page under a discovery's loader that a worker controls asks it
 * for an address only the worker answers (isPageWorkerBypassed); answered by the network, or not at
 * all, the worker is bypassed, as DevTools' "Bypass for network" does, and the core's log is told,
 * once. It probes as the note is first shown, and again each time the page's art fails to load
 * (suspectWorker): a box ticked after the page loaded found nothing at the first probe, and its
 * posters 404'd with nothing said (agent-failures A51; the owner, 2026-10-30). Elsewhere there is
 * nothing to ask: at a core's own origin media goes to the network anyway, and a page no worker
 * controls has none to bypass (screen-load.tsx says so).
 */
let probing: Promise<boolean> | undefined;
let isReported = false;
const suspicionListeners = new Set<() => void>();

/** Whether this page's worker is bypassed: one probe at a time, its answer shared by every ask. */
function isThisPageWorkerBypassed(): Promise<boolean> {
  probing ??= probeWorker(pageWorkerOf(window), isPageWorkerBypassed).finally(() => {
    probing = undefined;
  });
  return probing;
}

/**
 * Says the page's art failed to load, so the note probes its worker again: the many posters of a page
 * failing at once share the one probe made for the first.
 */
export function suspectWorker(): void {
  for (const listener of suspicionListeners) {
    listener();
  }
}

/** Calls listener each time the page's art fails to load, until the returned stop. */
function onWorkerSuspected(listener: () => void): () => void {
  suspicionListeners.add(listener);
  return () => {
    suspicionListeners.delete(listener);
  };
}

/**
 * Whether worker, the page's, is bypassed, by isBypassed's probe, asked only under a loader of a
 * page a worker controls; the core's log told when it is. A probe the network answered first asks
 * the browser for a newer worker (isNewerWorkerComing): one that is coming is not yet a bypass, as
 * the worker in control may be a release's before, which does not know the probe, and the note asks
 * again as the newer one takes over (its controllerchange). Firefox looks for a newer worker only at
 * a page load, so a page loaded while a deploy restarted the server kept the old one for every move
 * after, and the note said the worker was bypassed while media played (the owner's Mac, 2026-10-31;
 * agent-failures A53).
 */
export async function probeWorker(
  worker: PageWorker,
  isBypassed: () => Promise<boolean>,
  isNewerWorkerComing: () => Promise<boolean> = isNewerPageWorkerComing,
): Promise<boolean> {
  if (!worker.isUnderLoader || !worker.isControlled) {
    return false;
  }
  const isWorkerBypassedNow = (await isBypassed()) && !(await isNewerWorkerComing());
  if (isWorkerBypassedNow && !isReported) {
    isReported = true;
    reportFailure(
      new Error(
        "developer tools bypass the page's service worker: its probe was answered by the network, or not at all, so its posters and films do not load (DevTools' Bypass for network)",
      ),
    );
  }
  return isWorkerBypassedNow;
}

/**
 * The line above every screen while developer tools bypass the page's worker, asked again each time
 * the page's art fails to load: posters and films 404 at a client origin with nothing said, and an afternoon went on the worker before the box was found
 * ticked (idiosyncrasies.md, the Bypass entry; agent-failures A51). Asked again too as a new worker
 * takes the page over: the first visit after a deploy loads under the last release's worker, which
 * does not know the probe and sends it to the network, and the note said the worker was bypassed
 * while media played (the owner's Mac, Firefox, production, 2026-10-31). probe and workers (the
 * page's service worker container, whose controllerchange says so) are the page's own unless a test
 * gives them. A warning Banner "For testers", said as it comes and put away by nothing: it goes as
 * the bypass ends (D538 §1).
 */
export function useWorkerBypassedNotice(
  given: { readonly probe?: () => Promise<boolean>; readonly workers?: EventTarget } = {},
): BannerNotice | undefined {
  const { t } = useTranslation();
  const [isBypassed, setIsBypassed] = useState(false);
  const probe = given.probe ?? isThisPageWorkerBypassed;
  const workers = given.workers ?? pageWorkers();
  useEffect(() => {
    let isShown = true;
    const ask = (): void => {
      probe().then(
        (isWorkerBypassedNow) => {
          if (isShown) {
            setIsBypassed(isWorkerBypassedNow);
          }
        },
        () => undefined, // a probe that cannot run says nothing: the page goes on as it was
      );
    };
    ask();
    const stop = onWorkerSuspected(ask);
    workers?.addEventListener("controllerchange", ask);
    return () => {
      isShown = false;
      stop();
      workers?.removeEventListener("controllerchange", ask);
    };
  }, [probe, workers]);
  return isBypassed
    ? {
        key: "worker bypassed",
        tone: "warning",
        isAnnounced: true,
        text: t("discovery.workerBypassed"),
        putAway: { kind: "none" },
      }
    : undefined;
}

/**
 * Whether the browser, asked for a newer worker than the page's (registration.update()), found one
 * that is installing or waiting to take over; false where it cannot ask, or the asking fails.
 */
async function isNewerPageWorkerComing(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration === undefined) {
      return false;
    }
    await registration.update();
    return registration.installing !== null || registration.waiting !== null;
  } catch {
    return false;
  }
}

/** The page's service worker container, or undefined where the browser has none. */
function pageWorkers(): EventTarget | undefined {
  return "serviceWorker" in navigator ? navigator.serviceWorker : undefined;
}
