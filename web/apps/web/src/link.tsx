// SPDX-License-Identifier: MPL-2.0

import type { JSX, MouseEvent, ReactNode, Ref } from "react";

import { entryAttribute } from "./focus-engine.ts";
import { routeHref, type Route } from "./router.ts";
import { useServices } from "./services.ts";

/** A link to a route: a real address, followed in place on a plain click. */
export function Link(props: {
  readonly to: Route;
  readonly className?: string;
  /** Its name for a screen reader and a pointer's hover, when its content is only an icon. */
  readonly label?: string | undefined;
  /** Whether it leads to the page shown now, marked for the eye and a screen reader alike. */
  readonly isCurrent?: boolean;
  /**
   * Whether following it replaces the current entry in the history rather than adding one: a view
   * of the same page, a season or a sort (D367 §9).
   */
  readonly isReplacing?: boolean;
  /**
   * What it says of a menu it opens beside its page where no button shows one: a card's "…" where a
   * remote presses (poster-card.tsx, D597 §3).
   */
  readonly menu?:
    { readonly "aria-haspopup": "dialog"; readonly "aria-keyshortcuts": string } | undefined;
  /** Whether an arrow entering its container from outside lands on it (entryAttribute). */
  readonly isEntry?: boolean;
  readonly children: ReactNode;
  /** What a plain click does too, as it follows the link: a ▶ plays as it opens (play-button.tsx). */
  readonly onFollow?: (() => void) | undefined;
  /**
   * What a plain click does in place of following it, where it can: true when it did, and the link
   * is not followed. The idle bar's ▶ opens its film in a window over the page it stays on
   * (openInItsWindow).
   */
  readonly followsInstead?: (() => boolean) | undefined;
  /** The link itself, for whatever puts focus on it. */
  readonly ref?: Ref<HTMLAnchorElement> | undefined;
}): JSX.Element {
  const { navigation } = useServices();
  const { ref, to, className, label, isCurrent, isReplacing, isEntry, menu, children } = props;
  const follow = (event: MouseEvent<HTMLAnchorElement>): void => {
    const isPlain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (isPlain) {
      event.preventDefault();
      if (props.followsInstead?.() === true) {
        return;
      }
      props.onFollow?.();
      if (isReplacing === true) {
        navigation.replace(to);
      } else {
        navigation.go(to);
      }
    }
  };
  return (
    <a
      ref={ref}
      href={routeHref(to)}
      className={className}
      aria-label={label}
      title={label}
      aria-current={isCurrent === true ? "page" : undefined}
      {...menu}
      {...(isEntry === true ? { [entryAttribute]: "" } : {})}
      onClick={follow}
    >
      {children}
    </a>
  );
}
