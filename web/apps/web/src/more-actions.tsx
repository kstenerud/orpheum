// SPDX-License-Identifier: MPL-2.0

import "./more-actions.css";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { DropDown } from "./drop-down.tsx";
import { MoreIcon } from "./icons.tsx";
import { ListOption, ListSubmenu } from "./list-box.tsx";
import type { MoreAction, MoreSubmenu } from "./more-actions-model.ts";

/**
 * A page's rarely used actions behind a vertical "…" (the owner, 2026-10-29: "these
 * unlikely-to-be-used UI items should be under a vertical '…' selector so that they don't clutter
 * the UI"): the one drop-down (drop-down.tsx) with no chevron, as the banner's menu is, each place
 * opening its own dialog, which takes the list's place rather than stacking over it, so one press
 * outside it is back on the page (the owner, 2026-10-29), or doing what it does at once. Nothing
 * where the page has none for this person. label names it where a page has more than one: a card's,
 * by the card's name.
 */
export function MoreActions(props: {
  readonly actions: readonly MoreAction[];
  readonly label?: string;
  readonly className?: string;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [openKey, setOpenKey] = useState<string | undefined>(undefined);
  if (props.actions.length === 0) {
    return null;
  }
  const label = props.label ?? t("moreActions.label");
  const opened = props.actions.find((action) => action.key === openKey);
  return (
    <>
      <DropDown
        label={label}
        opener={<MoreIcon />}
        openerClassName={
          props.className === undefined
            ? "more-actions__button"
            : `more-actions__button ${props.className}`
        }
        openerNaming={{ "aria-label": label, title: label }}
        isFromItsTop
      >
        {props.actions.map((action) =>
          "submenu" in action ? (
            <MoreList key={action.key} name={action.label} submenu={action.submenu} />
          ) : (
            <ListOption
              key={action.key}
              onChoose={() => {
                if ("onChoose" in action) {
                  action.onChoose();
                } else {
                  setOpenKey(action.key);
                }
              }}
            >
              {action.label}
            </ListOption>
          ),
        )}
      </DropDown>
      {opened === undefined || !("dialog" in opened)
        ? null
        : opened.dialog(() => {
            setOpenKey(undefined);
          })}
    </>
  );
}

/** A MoreSubmenu's list, in the "…"'s place at its opener (ListSubmenu). */
function MoreList(props: { readonly name: string; readonly submenu: MoreSubmenu }): JSX.Element {
  return (
    <ListSubmenu name={props.name} value={props.submenu.value}>
      {props.submenu.choices.map((choice) => (
        <ListOption
          key={choice.key}
          {...("to" in choice ? { to: choice.to } : { onChoose: choice.onChoose })}
          isCurrent={choice.isCurrent === true}
        >
          {choice.label}
        </ListOption>
      ))}
    </ListSubmenu>
  );
}
