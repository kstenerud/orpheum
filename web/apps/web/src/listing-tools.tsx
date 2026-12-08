// SPDX-License-Identifier: MPL-2.0

import "./listing-tools.css";

import { useRef, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { SortArrowIcon, SortIcon } from "./icons.tsx";
import { ListChips } from "./list-chips.tsx";
import type { ShownCriteria } from "./list-criteria.ts";
import { clearedCriteria, criteriaSummary, isNarrowed } from "./list-filters.ts";
import { keepsOpenAttribute } from "./popover-closing.ts";
import { PopoverButton } from "./popover.tsx";
import { ActionChooser } from "./route-chooser.tsx";
import type { LibrarySort } from "./router.ts";
import {
  defaultOrderOf,
  sortChoiceLabel,
  sortChoicesOf,
  sortFieldLabel,
  type SortChoice,
} from "./sort-choices.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * A listing page's tools, at the right of its top line beside its name (the owner, 2026-10-30): its
 * Sort and filter and, on one library's page, its view and its configure; the page gives them in
 * that order left to right.
 */
export function ListingTools(props: { readonly children: ReactNode }): JSX.Element {
  return <div className="listing-tools icon-tray">{props.children}</div>;
}

/** A list's criteria's few words (criteriaSummary), the chosen genre named once its name is read. */
function useSummary(criteria: ShownCriteria): string {
  const { t } = useTranslation();
  const { genre } = criteria.shown.filters;
  const genreName = criteria.genres.find((each) => each.id === genre)?.name;
  return criteriaSummary(t, criteria.shown, genreName);
}

/**
 * A list's one button for what narrows and orders it (D417 §1; the owner, 2026-11-04: "It's all
 * criteria that filters what gets shown, and all of that including the search are additive to that
 * filter"): "Sort and filter" and, after it on its one line, what is set (criteriaSummary), opening a
 * pop-up (popover.tsx, from its top) of a field that narrows the list's posters by name, its chips
 * (list-chips.tsx) where it has them, its sort, and Clear, which clears every filter but the sort,
 * there while one is set. Each applies at once, the list changing under the pop-up (useListCriteria);
 * a choice or a press in it leaves it open (keepsOpenAttribute), for the next.
 */
export function ListCriteriaButton(props: {
  readonly criteria: ShownCriteria;
  /** The sorts the list offers, its own first (D366 §1). */
  readonly sorts: readonly LibrarySort[];
}): JSX.Element {
  const { t } = useTranslation();
  const summary = useSummary(props.criteria);
  return (
    <PopoverButton
      label={t("criteria.open")}
      opener={
        <>
          <SortIcon />
          <span className="list-criteria__open">{t("criteria.open")}</span>
          <span className="list-criteria__summary">{summary}</span>
        </>
      }
      openerClassName="list-criteria__button"
      openerNaming={{ "aria-label": `${t("criteria.open")}: ${summary}`, title: summary }}
      isFromItsTop
      onOpenChange={props.criteria.onOpenChange}
    >
      <CriteriaControls criteria={props.criteria} sorts={props.sorts} />
    </PopoverButton>
  );
}

/**
 * What a list's Sort and filter's pop-up holds, one column (ListCriteriaButton): a search landmark
 * (`<search>`), which a screen reader goes to by its list of landmarks.
 */
function CriteriaControls(props: {
  readonly criteria: ShownCriteria;
  readonly sorts: readonly LibrarySort[];
}): JSX.Element {
  const { t } = useTranslation();
  const { shown, change, chipsKind, genres } = props.criteria;
  const fieldRef = useRef<HTMLInputElement>(null);
  return (
    <search className="list-criteria" data-focus-container="" {...{ [keepsOpenAttribute]: "" }}>
      {/* A text field, not a search one: Escape in a search field with text clears it, in
          Chromium and Firefox, and does not close the pop-up (idiosyncrasies.md). */}
      <input
        ref={fieldRef}
        type="text"
        enterKeyHint="search"
        className="list-criteria__name"
        aria-label={t("criteria.name")}
        placeholder={t("criteria.name")}
        value={shown.query}
        onChange={(event) => {
          change({ ...shown, query: event.target.value });
        }}
      />
      {chipsKind === undefined ? null : (
        <ListChips
          genres={genres}
          filters={shown.filters}
          onChange={(filters) => {
            change({ ...shown, filters });
          }}
        />
      )}
      <SortChooser
        sorts={props.sorts}
        choice={shown.choice}
        onChoose={(choice) => {
          change({ ...shown, choice });
        }}
      />
      {isNarrowed(shown) ? (
        <ButtonByRole
          className="list-criteria__clear"
          onClick={() => {
            change(clearedCriteria(shown));
            // Clear goes as it clears: focus to the field, the pop-up's first control.
            focusWithTheBrowsersRing(fieldRef.current);
          }}
        >
          {t("criteria.clear")}
        </ButtonByRole>
      ) : null}
    </search>
  );
}

/** A choice's key among the sort's: its sort, and the way it runs when not the sort's own. */
function choiceValue(choice: SortChoice): string {
  return choice.order === defaultOrderOf(choice.sort)
    ? choice.sort
    : `${choice.sort}:${choice.order}`;
}

/** The order to list in: each sort the list offers, either way (D366 §2), the page keeping it. */
function SortChooser(props: {
  readonly sorts: readonly LibrarySort[];
  readonly choice: SortChoice;
  readonly onChoose: (choice: SortChoice) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const chosen = choiceValue(props.choice);
  return (
    <ActionChooser
      fieldLabel={t("browse.sort")}
      current={sortChoiceLabel(t, props.choice)}
      options={sortChoicesOf(props.sorts).map((choice) => ({
        key: choiceValue(choice),
        label: sortFieldLabel(t, choice.sort),
        mark: <SortArrowIcon isAscending={choice.order === "ascending"} />,
        spoken: sortChoiceLabel(t, choice),
        isCurrent: choiceValue(choice) === chosen,
        onChoose: () => {
          props.onChoose(choice);
        },
      }))}
    />
  );
}
