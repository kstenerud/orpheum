// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { en } from "./locales/en.ts";
import { Privacy } from "./privacy.tsx";
import { issueTrackerOnGitHub, privacyMarkdown, privacySections } from "./privacy-text.ts";

describe("Privacy", () => {
  it("is headed by the page's one h1, then what a server sends, Trakt and where questions go", () => {
    const markup = renderToStaticMarkup(<Privacy />);
    expect(markup.match(/<h1[ >]/g)).toHaveLength(1);
    expect(markup).toContain('<h1 id="privacy-heading">Privacy</h1>');
    expect(markup).toContain("<h2>What a server sends, and to whom</h2>");
    expect(markup).toContain("<h2>Trakt</h2>");
    expect(markup).toContain("<h2>Questions</h2>");
    expect(markup).toContain("Orpheum is software you run on your own machine.");
    expect(markup).toContain("The Movie Database (TMDB)");
    expect(markup).toContain("An administrator can turn Trakt off for the whole server.");
    const points = privacySections.flatMap((section) => section.points);
    expect(markup.match(/<li>/g)).toHaveLength(points.length);
    expect(markup).toContain(
      `<a href="${issueTrackerOnGitHub}" rel="noreferrer noopener" target="_blank">the project&#x27;s issue tracker</a>`,
    );
  });

  it("is written as plain text from the same words, its questions linking the tracker", () => {
    const text = privacyMarkdown(en.privacy);
    expect(text.startsWith("# Privacy\n\nOrpheum is software you run on your own machine.")).toBe(
      true,
    );
    expect(text).toContain("\n## What a server sends, and to whom\n\n- To find posters");
    expect(text).toContain("\n## Trakt\n\n- Trakt is off unless");
    expect(text).toContain(
      `\n## Questions\n\nQuestions go to [the project's issue tracker](${issueTrackerOnGitHub}).\n`,
    );
    expect(text).not.toContain("<issues>");
  });

  it("says why Trakt's data is used, how long it is kept and how it is deleted (Trakt's API policy)", () => {
    const text = privacyMarkdown(en.privacy);
    expect(text).toContain("is the same here and at Trakt, and for nothing else");
    expect(text).toContain(
      "kept on your server until that person unlinks or their account on this server is removed",
    );
    expect(text).toContain("nothing to ask the project to delete");
  });

  it("says an unlink keeps, with each viewing sent, the time Trakt holds for it (D677 §3)", () => {
    const text = privacyMarkdown(en.privacy);
    expect(text).toContain(
      "each viewing that was sent with the time Trakt holds for it, so that linking again sends none of them twice",
    );
  });
});
