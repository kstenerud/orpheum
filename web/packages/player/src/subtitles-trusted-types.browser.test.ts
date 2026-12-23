// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { drawSubtitles } from "./subtitles.ts";

/** A styled subtitle, drawn by JASSUB in Full. */
const styledSubtitle = [
  "[Script Info]",
  "ScriptType: v4.00+",
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  String.raw`Dialogue: 0,0:00:00.00,0:00:10.00,Default,,0,0,0,,{\an8}Up here`,
  "",
].join("\n");

/**
 * Starts a worker from a plain address, which the enforced policy refuses: its violation, fired
 * after any the page's own work has fired before it, says that every earlier one has been heard.
 */
function refuseAPlainWorker(): void {
  expect(() => new Worker("data:text/javascript,")).toThrow(TypeError);
}

describe("styled subtitles under an enforced Trusted Types policy, in a real browser", () => {
  it("start JASSUB's worker with nothing refused", async () => {
    // Staging, 2026-12-12 to 12-18: JASSUB started its worker from a plain URL, which the client's
    // report-only `require-trusted-types-for 'script'` noted each time; enforced, it would refuse it
    // and no styled subtitle would draw. The policy is enforced here, as the owner means to.
    const violations: string[] = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      violations.push(`${event.violatedDirective}: ${event.sample}`);
    });
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = "require-trusted-types-for 'script'";
    document.head.append(policy);
    // The policy holds: a plain address is refused.
    refuseAPlainWorker();
    await expect.poll(() => violations.length).toBe(1);
    violations.length = 0;
    const video = document.createElement("video");
    document.body.append(video);

    const layer = drawSubtitles(
      video,
      {
        assText: styledSubtitle,
        captions: { vttUrl: "data:text/vtt,WEBVTT", language: "en", label: "English" },
        captionClass: "caption",
        style: "full",
      },
      0,
    );
    refuseAPlainWorker();
    await expect.poll(() => violations.length).toBeGreaterThan(0);

    // The plain worker's alone: JASSUB's own was refused nothing.
    expect(violations).toHaveLength(1);
    expect(video.nextElementSibling?.className).toBe("JASSUB");
    layer.destroy();
    video.remove();
  });
});
