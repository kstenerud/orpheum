// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { Cluster } from "./layout.tsx";
import { Checkbox } from "./checkbox.tsx";
import { ChangeConfirm } from "./change-confirm.tsx";
import { libraryWords } from "./library-draft.ts";
import { useFolderOffers, useOfferedLibrariesMade, type Offer } from "./library-create.ts";
import { holdsTwoKinds, offerRows, type OfferKind, type OfferRow } from "./library-offer-kinds.ts";
import { Loaded } from "./loaded.tsx";
import { placeText } from "./file-picker-path.ts";
import { onlyMachineName, useNodesRead, type LibraryNode } from "./nodes-read.ts";
import { fieldProblemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { ValueChooser } from "./route-chooser.tsx";
import type { TFunction } from "i18next";

/** The kinds a folder may be offered as, each by its name, for its pop-up chooser. */
function offerKinds(
  t: TFunction,
): readonly { readonly value: OfferKind; readonly label: string }[] {
  return [
    { value: "film", label: t("libraries.kindMovies") },
    { value: "series", label: t("libraries.kindShows") },
    { value: "other", label: t("libraries.kindOther") },
  ];
}

/**
 * The offer of a library for each folder inside each media folder of each connected node (D527 §3):
 * "Your media folder holds these folders. Make a library of each?" Each row has a tick, the folder's
 * name and a kind guessed from it, which can be changed; one press makes each ticked library, and
 * one the server refuses is named with why, the others made. Nothing shows where there are no
 * folders to offer. onMade is told once every ticked library was made.
 */
export function LibraryOffer(props: { readonly onMade: () => void }): JSX.Element {
  // The one read of the nodes, the create-library form's beside it (useNodesRead).
  const nodes = useNodesRead();
  return (
    <Loaded
      resource={nodes}
      render={(found) => <FolderOffers nodes={found} onMade={props.onMade} />}
    />
  );
}

/** The offers of the media folders of the nodes connected, each folder's listing read. */
function FolderOffers(props: {
  readonly nodes: readonly LibraryNode[];
  readonly onMade: () => void;
}): JSX.Element {
  const roots = props.nodes
    .filter((each) => each.isConnected)
    .flatMap((node) => (node.rootPaths ?? []).map((root) => ({ nodeName: node.name, root })));
  const offers = useFolderOffers(roots, (at, folders) => offerRows(at.nodeName, at.root, folders));
  return (
    <Loaded
      resource={offers}
      render={(found) => (
        <OfferView
          offers={found}
          onMade={props.onMade}
          onlyMachineName={onlyMachineName(props.nodes)}
        />
      )}
    />
  );
}

/** The offered rows, their ticks and kinds, the press that makes the ticked ones, and what it said. */
function OfferView(props: {
  readonly offers: readonly Offer[];
  readonly onMade: () => void;
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName: string | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [rows, setRows] = useState<readonly OfferRow[]>(() =>
    props.offers.flatMap((offer) => offer.rows),
  );
  const change = (path: string, changed: Partial<OfferRow>): void => {
    setRows((held) => held.map((row) => (row.path === path ? { ...row, ...changed } : row)));
  };
  const { made, problems, ticked, make, isBusy, held, dismiss } = useOfferedLibrariesMade(rows, {
    onMade: props.onMade,
    describe: (cause) => fieldProblemText(t, cause, libraryWords(t)),
  });
  if (props.offers.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="library-offer-heading">
      <h2 id="library-offer-heading">{t("libraries.offerHeading")}</h2>
      {props.offers.map((offer) => (
        <OfferGroup
          key={`${offer.nodeName}:${offer.root}`}
          offer={offer}
          rows={rows.filter(
            (row) => row.path.startsWith(offer.root) && row.nodeName === offer.nodeName,
          )}
          made={made}
          problems={problems}
          onChange={change}
          isOneMachine={offer.nodeName === props.onlyMachineName}
        />
      ))}
      <button type="button" disabled={ticked.length === 0 || isBusy} onClick={make}>
        {t("libraries.offerMake")}
      </button>
      {held === undefined ? null : <ChangeConfirm change={held} onClose={dismiss} />}
    </section>
  );
}

/** One media folder's rows, and the warning when taking it whole would mix two kinds. */
function OfferGroup(props: {
  readonly offer: Offer;
  readonly rows: readonly OfferRow[];
  readonly made: ReadonlySet<string>;
  readonly problems: ReadonlyMap<string, string>;
  readonly onChange: (path: string, changed: Partial<OfferRow>) => void;
  /** Whether its node is the one machine there is, so its folder is written as its path alone. */
  readonly isOneMachine: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { offer } = props;
  return (
    <div>
      <p>
        <code>{placeText(offer.nodeName, offer.root, props.isOneMachine)}</code>
      </p>
      <ul>
        {props.rows.map((row) => (
          <OfferRowView
            key={row.path}
            row={row}
            isMade={props.made.has(row.path)}
            problem={props.problems.get(row.path)}
            onChange={props.onChange}
          />
        ))}
      </ul>
      {holdsTwoKinds(offer.rows) ? (
        <p role="note">{t("libraries.offerTwoKinds", { path: offer.root })}</p>
      ) : null}
    </div>
  );
}

/** One offered folder: its tick, its name, its kind to change, and whether it was made or refused. */
function OfferRowView(props: {
  readonly row: OfferRow;
  readonly isMade: boolean;
  readonly problem: string | undefined;
  readonly onChange: (path: string, changed: Partial<OfferRow>) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  return (
    <li>
      <Cluster space="3">
        <Checkbox
          label={row.name}
          isChecked={row.isTicked || props.isMade}
          isDisabled={props.isMade}
          onChange={(isTicked) => {
            props.onChange(row.path, { isTicked });
          }}
        />
        {props.isMade ? (
          <span>{offerKinds(t).find((kind) => kind.value === row.kind)?.label}</span>
        ) : (
          <ValueChooser
            fieldLabel={t("libraries.offerKindOf", { name: row.name })}
            isFieldLabelShown={false}
            choices={offerKinds(t)}
            current={row.kind}
            onChoose={(kind) => {
              props.onChange(row.path, { kind });
            }}
          />
        )}
        {props.isMade ? <output>{t("libraries.offerMade")}</output> : null}
      </Cluster>
      {props.problem === undefined ? null : (
        <StatusNote
          told={{
            kind: "problem",
            text: t("libraries.offerRefused", { name: row.name, problem: props.problem }),
          }}
        />
      )}
    </li>
  );
}
