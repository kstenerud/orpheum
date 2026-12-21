// SPDX-License-Identifier: MPL-2.0

import { useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { alongsideAttribute } from "./focus-alongside.ts";
import { railLetters } from "./rail-letters.ts";
import { useRovingTabStop } from "./roving-tab-stop.ts";

/**
 * A list's alphabet beside its grid, by name only, to jump to a letter (the owner, 2026-10-25): a
 * letter moves the list to its first title, # to the first of all, those beginning with a digit or
 * a mark, a focus container of its own. Given letters (D349 §9.1), only those shown: the ones some
 * title in the list is under, as its entries say (lettersOf); none, undefined, for a list not read
 * yet, the rail's room drawn empty: drawn whole and then respaced, every letter moved as the list
 * arrived (the late-redraws audit, 2026-11-28). A list Z to A lists its letters Z to A, # last
 * (D366 §4).
 * It is one Tab stop, as a poster grid is (useRovingTabStop; the owner, 2026-11-11): Tab enters it at
 * the focused poster's letter (useRailStand, D775 §5) and leaves it with the next, the arrows moving
 * from letter to letter.
 * Its letters are buttons by role (ButtonByRole), not <button>s: Silk on a Fire TV lays the whole
 * page out each time a key focuses a <button>, and a move onto the rail took 300 ms, the first 5 s.
 */
export function AlphabetRail(props: {
  readonly onLetter: (letter: string) => void;
  /** The rail, for the list beside it to stand it at its focused poster's letter (useRailStand). */
  readonly railRef?: RefObject<HTMLOListElement | null> | undefined;
  readonly letters?: readonly string[] | undefined;
  readonly isZToA?: boolean | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const given = railLetters.filter((letter) => props.letters?.includes(letter) === true);
  const shown = props.isZToA === true ? [...given].reverse() : given;
  const ownRef = useRef<HTMLOListElement>(null);
  const railRef = props.railRef ?? ownRef;
  useRovingTabStop(railRef);
  return (
    <ol
      ref={railRef}
      className="alphabet-rail"
      aria-label={t("browse.alphabet")}
      data-focus-container=""
      {...{ [alongsideAttribute]: "left" }}
    >
      {shown.map((letter) => (
        <li key={letter}>
          <ButtonByRole
            className="alphabet-rail__letter"
            onClick={() => {
              props.onLetter(letter);
            }}
          >
            {letter}
          </ButtonByRole>
        </li>
      ))}
    </ol>
  );
}
