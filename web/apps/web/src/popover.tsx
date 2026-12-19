// SPDX-License-Identifier: MPL-2.0

import "./popover.css";

import {
  createContext,
  useMemo,
  useRef,
  type Context,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

import { ButtonByRole } from "./button-by-role.tsx";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { useModalLayer, type ModalLayerTold } from "./modal-layer.ts";
import {
  isTakenInPopUp,
  useChoiceCloses,
  useCloseMarked,
  useFullScreenChangeCloses,
  useStuckArrowTold,
  type OneControl,
} from "./popover-closing.ts";
import { useHoverLeaveCloses, usePopUpOpen } from "./popover-open.ts";
import {
  useGrownTabCloses,
  usePlacedAtOpener,
  type GrownFrom,
  type Placing,
} from "./popover-placing.ts";

/** What names the opening button for a screen reader and a pointer's hover, where its content does not. */
export interface OpenerNaming {
  readonly "aria-label"?: string;
  readonly "aria-describedby"?: string;
  readonly title?: string;
}

/** What a pop-up is told. */
/** A Popover's placing: grown out of its button where it is given a tab, which says what it shows. */
interface PopoverProps extends Omit<Placing, "isGrownFromOpener"> {
  /** Its name for a screen reader. */
  readonly label: string;
  /** The button that opened it, which it is laid at. */
  readonly openerRef: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  /** Where it is one control, how Up and Down step it (OneControl); undefined for a column. */
  readonly oneControl?: OneControl | undefined;
  /**
   * Where it grows out of its button (Placing's isGrownFromOpener), what its tab shows: what the
   * button shows. Undefined for none.
   */
  readonly tab?: ReactNode;
  /** Whether a mouse resting on its button opened it, so it closes as the mouse leaves (R53). */
  readonly isHoverOpened?: boolean | undefined;
  readonly children: ReactNode;
}

/**
 * The button a modal dialog opened under it grows out of (modal-dialog.tsx): Watch Together's and
 * Cast's over the film, in the buttons row with the menus (the owner, 2026-11-23). The dialog takes
 * it from here and gives what it holds none, so a dialog opened from it is drawn as dialogs are.
 */
export const GrownFromContext: Context<GrownFrom | undefined> = createContext<
  GrownFrom | undefined
>(undefined);

/**
 * A dialog opened from openerRef's button grown out of it, its tab showing tab (GrownFromContext);
 * drawn as dialogs are where openerRef is undefined (a sign not over the film).
 */
export function GrownFromOpener(props: {
  readonly openerRef: RefObject<HTMLElement | null> | undefined;
  readonly tab: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  const { openerRef, tab } = props;
  const grownFrom = useMemo(
    () => (openerRef === undefined ? undefined : { openerRef, tab }),
    [openerRef, tab],
  );
  return <GrownFromContext value={grownFrom}>{props.children}</GrownFromContext>;
}

/**
 * The parts of a pop-up or dialog grown out of its button (popover.css): its panel, holding what it
 * shows (children), and its tab, laid on the button and showing what the button shows. panelClass
 * names the panel's own look beside the menus' (the dialog's).
 */
export function GrownParts(props: {
  readonly tab: ReactNode;
  readonly panelClass?: string | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <>
      <div
        className={
          props.panelClass === undefined ? "popover__panel" : `popover__panel ${props.panelClass}`
        }
      >
        {props.children}
      </div>
      <div className="popover__tab" aria-hidden="true">
        {props.tab}
      </div>
    </>
  );
}

/** A pop-up's classes: one control's, one grown out of its button (its tab), or the plain one. */
function popoverClassOf(oneControl: OneControl | undefined, isGrown: boolean): string {
  if (isGrown) {
    return "popover popover--grown";
  }
  return oneControl === undefined ? "popover" : "popover popover--one-control";
}

/**
 * A pop-up, a quick control at the button that opened it (D408 §2): the modal layer
 * (modal-layer.ts), so it closes at Escape, Back, the browser's Back and a press outside, which
 * presses nothing else, focus going back to its button; laid at its button (layAtOpener); as big as
 * what it holds within the screen, no minimum width and no Close (the owner, 2026-11-03: "For quick
 * control popups this doesn't make sense, especially since selecting within them closes the
 * widget"). It closes too when a link or a button in it is pressed (useChoiceCloses), at Left or
 * Right, what it holds being one column whose Up and Down move within it (the owner, 2026-10-28:
 * "moving left/right while in a chooser or menu closes it"), the press closing it alone, and as full
 * screen changes. One that is one control (OneControl) takes Up, Down and OK itself. Neither its opening nor its closing moves the page under it (the owner, 2026-10-28,
 * on a Fire TV: the season picker "shifted the page up before displaying it").
 */
export function Popover(props: PopoverProps): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { onClose, isClosingRef } = useCloseMarked(props.onClose);
  const toldRef = useLatest<ModalLayerTold>({ onClose });
  useModalLayer(ref, toldRef);
  useChoiceCloses(ref, onClose);
  useFullScreenChangeCloses(onClose);
  const isGrown = props.tab !== undefined;
  usePlacedAtOpener(ref, props.openerRef, {
    isFromItsTop: props.isFromItsTop,
    partOverOpener: props.partOverOpener,
    isGrownFromOpener: isGrown,
  });
  useGrownTabCloses(ref, isGrown, onClose);
  useHoverLeaveCloses(
    { popUpRef: ref, openerRef: props.openerRef },
    props.isHoverOpened === true,
    onClose,
  );
  useStuckArrowTold(contentRef, isClosingRef);
  const content = (
    <div ref={contentRef} className="popover__content">
      {props.children}
    </div>
  );
  useCommands(contentRef, (detail, event) => {
    if (isTakenInPopUp(detail.command, props.oneControl, onClose)) {
      event.preventDefault();
    }
  });
  return (
    <dialog
      ref={ref}
      className={popoverClassOf(props.oneControl, isGrown)}
      aria-label={props.label}
    >
      {isGrown ? <GrownParts tab={props.tab}>{content}</GrownParts> : content}
      <div className="popover__room" aria-hidden="true" />
    </dialog>
  );
}

/**
 * A button that opens a pop-up (Popover) of what it holds, and closes it when pressed again: the
 * player's 🔈, which a mouse resting on it opens too (isOpenedOnHover, R53), and every drop-down
 * (drop-down.tsx). It says whether the pop-up is open
 * (aria-expanded), and tells onOpenChange each time it opens or closes, as the player's overlay holds
 * its time (D407 §6). It is a button by role (ButtonByRole), not a <button>: the banner's Libraries
 * and menu and a list's Sort and filter are on the page of a long list, where Silk on a Fire TV lays
 * the page out each time a key focuses a <button> (idiosyncrasies.md).
 */
export function PopoverButton(props: {
  /** The pop-up's name for a screen reader. */
  readonly label: string;
  /** What the button shows. */
  readonly opener: ReactNode;
  readonly openerClassName: string;
  readonly openerNaming: OpenerNaming;
  /** Whether the pop-up opens from its top (Popover's isFromItsTop). */
  readonly isFromItsTop: boolean;
  /** A selector of its part laid over the button (Popover's partOverOpener). */
  readonly partOverOpener?: string | undefined;
  /** Where the pop-up is one control, how Up and Down step it (Popover's oneControl). */
  readonly oneControl?: OneControl | undefined;
  /** Whether the pop-up grows out of the button, its tab showing what the button shows (Popover's tab). */
  readonly isGrownFromOpener?: boolean | undefined;
  /**
   * Whether a mouse resting on the button opens it, closing as the mouse leaves, and a press keeping
   * it open: the speaker's slider on a computer (R53). A finger's touch and a remote press as ever.
   */
  readonly isOpenedOnHover?: boolean | undefined;
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const { isOpen, isHoverOpened, close, press, hover } = usePopUpOpen(props.onOpenChange);
  const isOpenedOnHover = props.isOpenedOnHover === true;
  const openerRef = useRef<HTMLDivElement>(null);
  return (
    <>
      <ButtonByRole
        ref={openerRef}
        className={props.openerClassName}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        {...props.openerNaming}
        onClick={press}
        onPointerEnter={
          isOpenedOnHover
            ? (event) => {
                hover(event.pointerType);
              }
            : undefined
        }
      >
        {props.opener}
      </ButtonByRole>
      {isOpen ? (
        <Popover
          label={props.label}
          openerRef={openerRef}
          isFromItsTop={props.isFromItsTop}
          partOverOpener={props.partOverOpener}
          oneControl={props.oneControl}
          tab={props.isGrownFromOpener === true ? props.opener : undefined}
          isHoverOpened={isHoverOpened}
          onClose={close}
        >
          {props.children}
        </Popover>
      ) : null}
    </>
  );
}
