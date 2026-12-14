// SPDX-License-Identifier: MPL-2.0

import { defineConfig, devices, type PlaywrightTestConfig } from "@playwright/test";

import { chromiumArguments, firefoxUserPrefs } from "./browsers.ts";
import { oneBrowserTag, testsOfThisPass } from "./only-these-tests.ts";
import { isCrossReleaseRun } from "./released-builds.ts";

/**
 * The browser tier's second pass (`make browser-tier` runs both): only the tests tagged as timed,
 * one at a time, the machine theirs alone; the first runs every other test side by side.
 */
const isTimingPass = process.env["ORPHEUM_E2E_TIMING"] === "1";

/** This pass's tests, ORPHEUM_E2E_ONLY's narrowing kept. */
const pass = testsOfThisPass(
  process.env["ORPHEUM_E2E_ONLY"],
  isTimingPass,
  // CI's nightly run (`make check-everything`) takes the tests tagged nightlyTag too.
  process.env["ORPHEUM_E2E_NIGHTLY"] === "1",
);

/**
 * The first pass's workers, ORPHEUM_E2E_WORKERS to measure another number by. Three (2026-11-28, the
 * whole tier with its build, three rounds each, every test passing): two took 156 s, three 128 s and
 * four 117 s; four is left until three has run clean for a while under agents' load. On 2026-10-18
 * the tier took 305 s with two, and three and four failed tests, each server making the same films'
 * chunks beside the others.
 */
const sideBySide = Number(process.env["ORPHEUM_E2E_WORKERS"] ?? "3");

/**
 * The cross-release test alone (D586 §2), when ORPHEUM_CROSS_RELEASES names releases: as a release is
 * prepared, never in the tier's own run (the owner, 2026-11-29). Each of its tests starts a core and a
 * discovery of its own, so they run side by side.
 */
const isCrossRelease = isCrossReleaseRun();
const crossReleaseSpec = "cross-release.spec.ts";

/** The browser tier: real browsers against a real server (D217 §4). `make test-browser` runs it. */
const config: PlaywrightTestConfig = defineConfig({
  testDir: ".",
  // Browser specs alone: a *.test.ts beside them is a unit test of a helper, vitest's to run.
  testMatch: isCrossRelease ? crossReleaseSpec : "*.spec.ts",
  // M4's acceptance runs for two and a half hours, at a milestone's end (D252 §2); the cross-release
  // test as a release is prepared, against the releases it names (isCrossRelease).
  testIgnore: isCrossRelease ? [] : ["acceptance.spec.ts", crossReleaseSpec],
  // A failed test's screenshots, one of each page it had open, beside the dev loop's state and
  // ignored by git; CI keeps them (.github/actions/keep-failures). A test that passes pays nothing.
  // The timed pass keeps its own beside the first's: a run empties its folder as it starts, and the
  // timed pass, run whatever the first's result, emptied the first's.
  outputDir: isTimingPass ? "../../.dev/browser-results-timed" : "../../.dev/browser-results",
  use: { screenshot: "only-on-failure" },
  // The repository's test lock first, taken however the run was started (test-lock.ts); then the
  // films, or the cross-release run's released clients (server.ts).
  globalSetup: ["./test-lock.ts", "./server.ts"],
  // Workers side by side, each with a server of its own (browser-map.ts), a spec's tests in turn on
  // one; a timed test's pass, one, as a time measured beside other work measures the work.
  workers: isTimingPass ? 1 : sideBySide,
  fullyParallel: isCrossRelease,
  forbidOnly: true,
  ...pass,
  retries: 0,
  // The list as it runs, and every test's and step's timings kept (timings.ts).
  reporter: [["list"], ["./timings.ts"]],
  timeout: 120_000,
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { args: chromiumArguments },
      },
    },
    {
      name: "firefox",
      use: {
        ...devices["Desktop Firefox"],
        launchOptions: { firefoxUserPrefs },
      },
      // Voice between two Firefoxes is check-pr's slowest browser test; Firefox's voice is held by
      // the home acceptance check-pr runs, whose guest is Firefox (agent-failures A24). A test whose
      // claim is the app's runs in Chromium alone (oneBrowserTag). A project's grepInvert replaces
      // the config's, so the pass's goes with it.
      grepInvert: [
        ...(pass.grepInvert ?? []),
        /voice between two fake microphones/u,
        new RegExp(`(?:^|\\s)${oneBrowserTag}(?:\\s|$)`, "u"),
      ],
    },
  ],
});

export default config;
