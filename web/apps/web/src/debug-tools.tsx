// SPDX-License-Identifier: MPL-2.0

import { createContext, use, type Context, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useDebugToolsChange } from "./debug-tools-choice.ts";
import { problemText } from "./problem.ts";

/**
 * The signed-in person's Show debug tools, as the page last read it (GET /me's showsDebugTools), and
 * how to have it read again once changed. Off for anyone not signed in, and until read.
 */
export interface DebugToolsChoice {
  readonly isShown: boolean;
  /** Reads the person's choice again: called once a change of it is kept. */
  readonly onChanged: () => void;
}

/**
 * The person's Show debug tools, given by the page that read who they are: the signed-in shell, and
 * a signed-in guest's Watch Together page (app.tsx). Hidden where nothing gives it.
 */
export const DebugToolsContext: Context<DebugToolsChoice> = createContext<DebugToolsChoice>({
  isShown: false,
  onChanged: () => undefined,
});

/**
 * Whether the signed-in person shows debug tools: their own setting, off until they turn it on, kept
 * on the server so it follows them to every device (the owner, 2026-10-29).
 */
export function useShowsDebugTools(): boolean {
  return use(DebugToolsContext).isShown;
}

/**
 * Marks its children a debug tool, the one way a screen marks one (the owner, 2026-10-29: "a Show
 * debug tools option that shows every control on any screen marked as a debug tool"): they render
 * only while the signed-in person's Show debug tools is on.
 */
export function DebugTool(props: { readonly children: ReactNode }): ReactNode {
  return useShowsDebugTools() ? props.children : null;
}

/**
 * The person's own Show debug tools on their account, with what it does: a change is kept on the
 * server at once (PUT /me/preferences), read again for every screen, and a refusal said beside it.
 */
export function DebugToolsSetting(): JSX.Element {
  const { t } = useTranslation();
  const { isShown, onChanged } = use(DebugToolsContext);
  const { choose, refusal } = useDebugToolsChange(onChanged);
  return (
    <section aria-labelledby="debug-tools-heading">
      <h2 id="debug-tools-heading">{t("debugTools.heading")}</h2>
      <p>{t("debugTools.hint")}</p>
      <label>
        <input
          type="checkbox"
          checked={isShown}
          onChange={(event) => {
            choose(event.target.checked);
          }}
        />{" "}
        {t("debugTools.show")}
      </label>
      {refusal === undefined ? null : <output>{problemText(t, refusal)}</output>}
    </section>
  );
}
