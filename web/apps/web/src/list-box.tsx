// SPDX-License-Identifier: MPL-2.0

import "./list-box.css";

import {
  createContext,
  use,
  useId,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { Link } from "./link.tsx";
import {
  useBackReturnsFromPicker,
  useCurrentEntryFocused,
  useFocusedEntryShown,
  usePickerScreenFocused,
  useSubmenuEntryRefocused,
} from "./list-box-focus.ts";
import { keepsOpenAttribute } from "./popover-closing.ts";
import type { Route } from "./router.ts";

/**
 * Which submenu (ListSubmenu) holds its list's place, by its id, undefined for none, and the way to
 * open one or return from it: each list's own, and each open submenu's for its entries.
 */
interface SubmenuShown {
  readonly openId: string | undefined;
  readonly setOpenId: (id: string | undefined) => void;
}

const SubmenuShownContext = createContext<SubmenuShown>({
  openId: undefined,
  setOpenId: () => undefined,
});

/**
 * Whether an entry is hidden, a submenu of its list holding the list's place (ListSubmenu, D490):
 * hidden, not taken away, so a stepper's or a switch's state stays as it was when the list returns.
 */
function useIsUnderASubmenu(): boolean {
  return use(SubmenuShownContext).openId !== undefined;
}

/**
 * Whether entries are a picker screen's (PickerScreen), a submenu's open list: a menu has at most
 * one level of them (D538), so a submenu inside one is refused.
 */
const IsOnAPickerScreenContext = createContext(false);

/**
 * Whether entries are a menu's (ListBox's isMenu): each choice is then a menu's item for a screen
 * reader, and its row no list item's.
 */
const IsMenuContext = createContext(false);

/** What an entry's row carries in a menu, where the row itself is nothing a screen reader counts. */
function useRowRole(): { readonly role?: "none" } {
  return use(IsMenuContext) ? { role: "none" } : {};
}

/** The entries (children) of a list or of an open submenu, one of whose submenus may hold their place. */
function SubmenuScope(props: { readonly children: ReactNode }): JSX.Element {
  const [openId, setOpenId] = useState<string | undefined>(undefined);
  const shown = useMemo(() => ({ openId, setOpenId }), [openId]);
  return <SubmenuShownContext value={shown}>{props.children}</SubmenuShownContext>;
}

/**
 * A list of entries in one column, a pop-up's (popover.tsx) as a chooser's and a menu's: it opens on
 * its current entry, else its first, with at least an entry above and below it in view where it has
 * them, and keeps an entry either side of the one focused as the arrows move (D408 §3: the owner,
 * 2026-11-03, "showing the current value under the highlight, and at least 1 entry below and 1 entry
 * above"), scrolling within itself where it is taller than the room it is given. Its entries are
 * ListOption, a choice drawn as one; ListEntry, which holds a control of its own; ListNote, a line
 * that only informs; and ListSubmenu, an entry whose list takes the list's place (D490). It styles
 * nothing else inside them.
 */
export function ListBox(props: {
  /** Whether it opens on its first entry, a menu's, which has no current choice. */
  readonly isFromItsTop: boolean;
  /**
   * Whether it is a menu, told to a screen reader as one, its choices its items: the Account menu
   * (D722 §10). A chooser's list and the menus before it are a dialog's plain list.
   */
  readonly isMenu?: boolean | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const ref = useRef<HTMLUListElement>(null);
  useFocusedEntryShown(ref);
  useCurrentEntryFocused(ref, props.isFromItsTop);
  const isMenu = props.isMenu === true;
  return (
    <ul ref={ref} className="list-box" role={isMenu ? "menu" : undefined}>
      <IsMenuContext value={isMenu}>
        <SubmenuScope>{props.children}</SubmenuScope>
      </IsMenuContext>
    </ul>
  );
}

/** What a choice of a list is told beside what it does. */
interface ListOptionTold {
  /** Whether it is the current choice, marked for the eye and a screen reader alike. */
  readonly isCurrent?: boolean;
  /** Its name for a screen reader, where what it shows says only part of it: "Name, A–Z". */
  readonly spoken?: string | undefined;
  readonly children: ReactNode;
}

/**
 * A choice of a list (ListBox), drawn as one, the width of the list: a link to a route (`to`, its
 * history's entry replaced where isReplacing, D367 §9), a link to a page elsewhere (`outside`),
 * opened in a tab of its own and told nothing of this one, or a button that does something
 * (`onChoose`), a button by role (ButtonByRole), as a pop-up of a long list's page holds them.
 * Choosing it closes the pop-up it is in (popover.tsx).
 */
export function ListOption(props: ListOptionTold & ListOptionDoes): JSX.Element {
  const isHidden = useIsUnderASubmenu();
  return (
    <li className="list-box__entry" hidden={isHidden} {...useRowRole()}>
      <ListOptionControl {...props} />
    </li>
  );
}

/** What a choice of a list does: goes to a route, to a page elsewhere, or does something. */
type ListOptionDoes =
  | { readonly to: Route; readonly isReplacing?: boolean }
  | { readonly outside: string }
  | { readonly onChoose: () => void };

/** A choice's control: its link or its button (ListOption). */
function ListOptionControl(props: ListOptionTold & ListOptionDoes): JSX.Element {
  const isMenuItem = use(IsMenuContext);
  if ("outside" in props) {
    return (
      <a
        href={props.outside}
        className="list-box__option"
        target="_blank"
        rel="noreferrer noopener"
        aria-label={props.spoken}
        role={isMenuItem ? "menuitem" : undefined}
      >
        {props.children}
      </a>
    );
  }
  if ("to" in props) {
    return (
      <Link
        to={props.to}
        className="list-box__option"
        isCurrent={props.isCurrent === true}
        isReplacing={props.isReplacing === true}
        isMenuItem={isMenuItem}
        {...(props.spoken === undefined ? {} : { label: props.spoken })}
      >
        {props.children}
      </Link>
    );
  }
  return (
    <ButtonByRole
      className="list-box__option"
      aria-current={props.isCurrent === true ? "true" : undefined}
      aria-label={props.spoken}
      isMenuItem={isMenuItem}
      onClick={props.onChoose}
    >
      {props.children}
    </ButtonByRole>
  );
}

/**
 * An entry of a list (ListBox) that holds a control of its own, drawn as that control draws itself:
 * a stepper, a switch, a line of text. Where isKeptOpen, pressing its buttons keeps the pop-up open,
 * for the next press, as a stepper's do (popover-closing.ts's keepsOpenAttribute). Where isInsetAsChoices,
 * what it holds is set in from the list's sides as a choice's text is, so a stepper's text lines up
 * with the choices' (⁝'s, player-menus.tsx). It takes no class from its user: a look a list needs
 * is a variant of its own (the 2026-10-05 architecture research's R5).
 */
export function ListEntry(props: {
  readonly isKeptOpen?: boolean;
  readonly isInsetAsChoices?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const isHidden = useIsUnderASubmenu();
  const classes =
    props.isInsetAsChoices === true ? "list-box__entry list-box__entry--inset" : "list-box__entry";
  return (
    <li
      className={classes}
      hidden={isHidden}
      {...(props.isKeptOpen === true ? { [keepsOpenAttribute]: "" } : {})}
    >
      {props.children}
    </li>
  );
}

/**
 * A line of a list (ListBox) that only informs, as who is signed in where heads the banner's menu.
 * It wraps to the width the list's choices and controls set and never widens the list for itself:
 * what informs may wrap, what acts wraps only where nothing else will do (the owner, 2026-11-03).
 * Its look beyond that is its user's, on an element of its own inside it (app-shell.tsx's who).
 */
export function ListNote(props: {
  /**
   * Whether it is one line that sets the list's width rather than wrapping to it: ⁝'s How it plays
   * (the owner, 2026-11-23: "The gear menu should be wider so that the status text will fit in 1
   * line").
   */
  readonly isOneLine?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const isHidden = useIsUnderASubmenu();
  return (
    <li
      className={
        props.isOneLine === true ? "list-box__note list-box__note--one-line" : "list-box__note"
      }
      hidden={isHidden}
      {...useRowRole()}
    >
      {props.children}
    </li>
  );
}

/** What a press that keeps the pop-up open carries: a submenu's entry's and its back row's (popover.tsx). */
const keepsOpen = { [keepsOpenAttribute]: "" } as const;

/**
 * An entry of a list (ListBox) whose own list takes the list's place (D490; the owner, 2026-11-15:
 * "Putting everything at the top level is a time bomb"): it shows what it sets and its value now,
 * "Data use: 0.6 GB per hour ›", and opens at a press, OK or a click, or at Right. Its list's first
 * row is a back row, "‹ Data use", which returns, as Left and Back do, the remote's and the
 * browser's (OpenSubmenu), focus back on the entry. Its list opens on its current choice, else on
 * its back row, as a chooser's does (D408 §3). Opening and returning keep the pop-up open, laid at
 * its button again (popover-placing.ts's tellPopoverContentChanged); a choice in it closes the pop-up, as
 * any choice does. Its entries are the list's own kinds, but a submenu: a menu has at most one level
 * of them (D538), and one inside a submenu throws.
 */
export function ListSubmenu(props: {
  /** What it sets, in the person's words: "Data use". */
  readonly name: string;
  /** Its value now, as its list's current choice says it: "0.6 GB per hour". */
  readonly value: string;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const id = useId();
  if (use(IsOnAPickerScreenContext)) {
    throw new Error(`a submenu inside a submenu (${props.name}): a menu has one level (D538)`);
  }
  const { openId, setOpenId } = use(SubmenuShownContext);
  const isOpen = openId === id;
  const entryRef = useRef<HTMLDivElement>(null);
  useSubmenuEntryRefocused(entryRef, isOpen);
  useCommands(entryRef, (detail, event) => {
    if (detail.command === "right") {
      event.preventDefault();
      setOpenId(id);
    }
  });
  return (
    <li className="list-box__entry" hidden={openId !== undefined && !isOpen}>
      <ButtonByRole
        ref={entryRef}
        className="list-box__option list-box__submenu-entry"
        hidden={isOpen}
        {...keepsOpen}
        onClick={() => {
          setOpenId(id);
        }}
      >
        <span>{t("listBox.submenu.entry", { name: props.name, value: props.value })}</span>
        <span className="list-box__submenu-mark" aria-hidden="true">
          ›
        </span>
      </ButtonByRole>
      {isOpen ? (
        <PickerScreen
          name={props.name}
          onBack={() => {
            setOpenId(undefined);
          }}
        >
          {props.children}
        </PickerScreen>
      ) : null}
    </li>
  );
}

/**
 * A picker screen (D538), a submenu's list in its menu's place (ListSubmenu): its Back, "‹ Data use",
 * kept at its top while its entries scroll under it, then its entries, focused on its current choice
 * as it opens, else on Back. Left, but in a text field, where it is the
 * caret's, and Back return from it, a remote's Back and the browser's alike: an entry held in the
 * history while it is open, as a dialog's is (modal-layer.ts), takes the browser's Back, which Silk
 * on a Fire TV sends for its remote's.
 */
export function PickerScreen(props: {
  /** What it picks, in the person's words, which its Back names: "Data use". */
  readonly name: string;
  readonly onBack: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const ref = useRef<HTMLUListElement>(null);
  const onBackRef = useLatest(props.onBack);
  usePickerScreenFocused(ref);
  useBackReturnsFromPicker(ref, onBackRef);
  return (
    <ul ref={ref} className="list-box__submenu" aria-label={props.name}>
      <IsOnAPickerScreenContext value={true}>
        <SubmenuScope>
          <li className="list-box__entry list-box__submenu-head">
            <ButtonByRole
              className="list-box__option list-box__submenu-back"
              aria-label={t("listBox.submenu.back", { name: props.name })}
              {...keepsOpen}
              onClick={props.onBack}
            >
              <span className="list-box__submenu-mark" aria-hidden="true">
                ‹
              </span>
              <span>{props.name}</span>
            </ButtonByRole>
          </li>
          {props.children}
        </SubmenuScope>
      </IsOnAPickerScreenContext>
    </ul>
  );
}
