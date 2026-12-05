// SPDX-License-Identifier: MPL-2.0

/**
 * The privacy page's parts, which the page draws through the catalogue (privacy.tsx) and the build
 * writes as plain text beside the client's files from the English catalogue (vite.config.ts), so a
 * reader running no script, Trakt's review among them (trakt.md), finds it at /privacy.md as the
 * core and the loader serve the client's other files. Imports nothing, so the build can read it.
 */

/** Where the built client has the page as plain text: `/privacy.md`. */
export const privacyTextFile = "privacy.md";

/** The public repository's issue tracker, where the page sends questions. */
export const issueTrackerOnGitHub = "https://github.com/kstenerud/orpheum/issues";

/** The privacy page's words in the catalogue, by their keys under `privacy`. */
export interface PrivacyWords {
  readonly heading: string;
  readonly intro: string;
  readonly sendsHeading: string;
  readonly sendsTmdb: string;
  readonly sendsOpenSubtitles: string;
  readonly sendsCertificate: string;
  readonly sendsDiscovery: string;
  readonly sendsRelay: string;
  readonly traktHeading: string;
  readonly traktOff: string;
  readonly traktSends: string;
  readonly traktToken: string;
  readonly traktKept: string;
  readonly traktAdmin: string;
  readonly traktPolicy: string;
  readonly questionsHeading: string;
  /** The question line, its link to the issue tracker between `<issues>` and `</issues>`. */
  readonly questions: string;
}

/** A section of the page: its heading's key, then its points', each a list item. */
export interface PrivacySection {
  readonly heading: keyof PrivacyWords;
  readonly points: readonly (keyof PrivacyWords)[];
}

/** The page's sections under its introduction, in order, the questions line after them. */
export const privacySections: readonly PrivacySection[] = [
  {
    heading: "sendsHeading",
    points: ["sendsTmdb", "sendsOpenSubtitles", "sendsCertificate", "sendsDiscovery", "sendsRelay"],
  },
  {
    heading: "traktHeading",
    points: ["traktOff", "traktSends", "traktToken", "traktKept", "traktAdmin", "traktPolicy"],
  },
];

/** The question line's link, as the catalogue marks it, made a Markdown link to the tracker. */
const issuesLink = /<issues>(.*?)<\/issues>/gu;

/** The page as Markdown, from words: what the build writes at /privacy.md. */
export function privacyMarkdown(words: PrivacyWords): string {
  const sections = privacySections.map(
    (section) =>
      `## ${words[section.heading]}\n\n${section.points.map((point) => `- ${words[point]}`).join("\n")}\n`,
  );
  const questions = words.questions.replaceAll(issuesLink, `[$1](${issueTrackerOnGitHub})`);
  return [
    `# ${words.heading}\n`,
    `${words.intro}\n`,
    ...sections,
    `## ${words.questionsHeading}\n`,
    `${questions}\n`,
  ].join("\n");
}
