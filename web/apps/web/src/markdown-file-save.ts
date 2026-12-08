// SPDX-License-Identifier: MPL-2.0

/** Text saved by the browser as a Markdown file, as a problem report's whole text is (system-problem-reports.tsx). */

/**
 * Has the browser save text as a Markdown file named name: an address made for it, a link to it
 * pressed, and the address let go once the browser has taken it.
 */
export function saveAsMarkdownFile(text: string, name: string): void {
  const href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(href);
  }, 0);
}
