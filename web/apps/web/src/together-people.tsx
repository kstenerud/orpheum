// SPDX-License-Identifier: MPL-2.0

import type { RosterMember } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";
import { useId, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Cluster } from "./layout.tsx";
import { ConfirmButton } from "./confirm-button.tsx";
import { TextField } from "./field.tsx";
import { missingText, useFormFields } from "./form-fields.ts";
import { submitWith } from "./form-row.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { minutesSince, useNowMs } from "./minutes-since.ts";
import { chipLetter } from "./person-chip.tsx";
import { SessionPanel, type PanelLayout, type PanelPerson } from "./session-panel.tsx";
import { StatusNote } from "./status-note.tsx";
import { useHostRequests, type HostRequests } from "./together-hosting.ts";
import { useInviteFocused } from "./together-invite-focus.ts";
import type { Issued } from "./together-inviting.ts";
import { SubmitButton } from "./submit-button.tsx";
import { AdjustVolume } from "./together-voice.tsx";
import type { SessionDetails } from "./hosted-details.ts";
import { rosterNamesShown, type SessionState } from "./session-store.ts";
import type { VoiceInUse } from "./use-voice.ts";

/** A member as the session's details list them. */
type SessionMember = NonNullable<SessionDetails["members"]>[number];

/** A session link as the host's view lists it. */
type SessionLink = NonNullable<SessionDetails["links"]>[number];

/**
 * A dialog over the session's controls (D281 §5): what is done to one person, a link made or one to
 * pass on, opened from the list and gone once done, or on a press outside it. Its heading stays at
 * its top and its foot at its bottom while its body scrolls (D538 §2): Done, where it is not told
 * another foot, and no cross. One opened from the session's dialog replaces it (D538 §5). A guest's
 * ⋮ on another's row opens one too (together-guest-panel.tsx).
 */
export function ActionDialog(props: {
  readonly heading: string;
  readonly onClose: () => void;
  /** Its foot's buttons, the main one last; Done where undefined. */
  readonly footer?: ReactNode;
  /** Said under the foot's buttons, of what pressing them does. */
  readonly footNote?: ReactNode;
  /** Whether it is drawn wide, for what lies side by side in it. */
  readonly isWide?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <ModalDialog
      label={props.heading}
      heading={props.heading}
      isWide={props.isWide === true}
      onClose={props.onClose}
      footer={props.footer ?? <DialogClose onClose={props.onClose} />}
      footNote={props.footNote}
    >
      <div className="watch-together__dialog">{props.children}</div>
    </ModalDialog>
  );
}

/**
 * Invite someone (D740's slice 5), drawn in place of what opened it, in the session sheet's Watching
 * with or Watch Together's dialog (InviteInline): who the link is for, the one field; Cancel and Make
 * link under it. A link gives no control: the host gives it to each guest once in (R24, D752 §7).
 * Making it starts the session where none is on, and it says so (willStartSession); a failure keeps
 * it and says why. Once made, the link to pass on takes its place.
 */
export function MakeLinkInline(props: {
  readonly willStartSession: boolean;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly onMake: (hostNote: string) => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const formId = useId();
  const headingId = useId();
  const partRef = useInviteFocused();
  return (
    <section className="watch-together__invite" aria-labelledby={headingId} ref={partRef}>
      <h3 id={headingId} tabIndex={-1}>
        {t("watchTogether.inviteHeading")}
      </h3>
      <MakeLink formId={formId} onMake={props.onMake} />
      {props.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: props.problem }} />
      )}
      <Cluster space="2" justify="end">
        <button type="button" onClick={props.onCancel}>
          {t("dialog.cancel")}
        </button>
        <SubmitButton label={t("watchTogether.makeLink")} isBusy={props.isBusy} form={formId} />
      </Cluster>
      {props.willStartSession ? (
        // Under the buttons it speaks of, as the boards' FlowInvite places it.
        <p className="watch-together__aside">{t("watchTogether.startsTheSession")}</p>
      ) : null}
    </section>
  );
}

/**
 * Making one person's link: the host's note of who it is for, which only the host sees; sent by the
 * button of formId under it (MakeLinkInline).
 */
function MakeLink(props: {
  readonly formId: string;
  readonly onMake: (hostNote: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [hostNote, setHostNote] = useState("");
  const fields = useFormFields(undefined, []);
  return (
    <form
      id={props.formId}
      className="watch-together__make-link"
      noValidate
      onSubmit={submitWith(() => {
        if (
          fields.check([
            ["hostNote", missingText(t, t("watchTogether.whoForName"), hostNote.trim())],
          ])
        ) {
          props.onMake(hostNote);
        }
      })}
    >
      <TextField
        {...fields.fieldOf("hostNote")}
        label={t("watchTogether.whoFor")}
        hint={t("watchTogether.noteHint")}
        maxLength={200}
        value={hostNote}
        onChange={fields.editing("hostNote", setHostNote)}
      />
    </form>
  );
}

/** What the people's list and its dialogs act with: the session, and how a change is sent and told. */
interface PeopleActions {
  readonly sessionId: number;
  readonly run: (request: (idempotencyKey: string) => Promise<void>) => void;
  readonly onChanged: () => void;
  /** Told a link to pass on: shown again (D267 §5), or new, which takes its member's place once used. */
  readonly onIssued: (issued: Issued) => void;
}

/** Sends request, then has the session read again. */
function sendThenReload(
  actions: PeopleActions,
  request: (idempotencyKey: string) => Promise<void>,
): void {
  actions.run(async (idempotencyKey) => {
    await request(idempotencyKey);
    actions.onChanged();
  });
}

/**
 * Gives member a new link for their place: someone moving to another device, not signed in, comes
 * back by one. They stay in until it is used; whoever joins by it then takes their place, with its
 * note and rights, and the devices they came in on are cut off (D311 §5, D312 §3; the owner,
 * 2026-10-19). Returns the link to pass on.
 */
async function relink(
  requests: HostRequests,
  member: SessionMember & { readonly sessionId: number },
  idempotencyKey: string,
): Promise<Issued> {
  const made = await requests.relink(
    { sessionId: member.sessionId, memberId: member.id },
    idempotencyKey,
  );
  return {
    note: member.hostNote ?? member.name,
    secret: made.secret,
    link: made.link,
    expiresAt: made.expiresAt,
  };
}

/** A new link for a member's place, which takes it over once used (D311 §5, D312 §3). */
function RelinkButton(props: PeopleActions & { readonly member: SessionMember }): JSX.Element {
  const { t } = useTranslation();
  const requests = useHostRequests();
  const { member, sessionId } = props;
  return (
    <button
      type="button"
      onClick={() => {
        props.run(async (idempotencyKey) => {
          props.onIssued(await relink(requests, { ...member, sessionId }, idempotencyKey));
          props.onChanged();
        });
      }}
    >
      {t("watchTogether.relink")}
    </button>
  );
}

/**
 * What the host does with one member, from ⋮ on their row (D281 §5): how loud their voice plays,
 * Adjust volume (D768 §4), where the session's voice is on; the link they joined by to show again,
 * which brings them back on the browser that joined (D267 §5), a new link (§4), or removing them.
 */
function PersonDialog(
  props: PeopleActions & {
    readonly member: SessionMember;
    /** The name the member is shown by (shownName). */
    readonly name: string;
    readonly joinedBy: SessionLink | undefined;
    /** The session's voice, whose gain for the member Adjust volume sets; none drawn where undefined. */
    readonly voice?: VoiceInUse | undefined;
    readonly onClose: () => void;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { eject } = useHostRequests();
  const { member, joinedBy, sessionId } = props;
  return (
    <ActionDialog heading={props.name} onClose={props.onClose}>
      {member.hostNote === undefined ? null : <p>{member.hostNote}</p>}
      {props.voice === undefined ? null : (
        <AdjustVolume voice={props.voice} memberId={member.id} name={props.name} />
      )}
      <p>{t("watchTogether.relinkExplain", { name: props.name })}</p>
      <div className="watch-together__actions">
        {joinedBy === undefined ? null : (
          <button
            type="button"
            onClick={() => {
              props.onIssued({ note: joinedBy.hostNote, secret: joinedBy.secret });
            }}
          >
            {t("watchTogether.showLink")}
          </button>
        )}
        <RelinkButton {...props} />
        <ConfirmButton
          label={t("watchTogether.eject")}
          question={t("watchTogether.ejectQuestion", { name: props.name })}
          consequence={t("watchTogether.ejectConsequence", { name: props.name })}
          confirmLabel={t("watchTogether.ejectConfirm")}
          onConfirm={() => {
            props.onClose();
            sendThenReload(props, (idempotencyKey) =>
              eject({ sessionId, memberId: member.id }, idempotencyKey),
            );
          }}
        />
      </div>
    </ActionDialog>
  );
}

/** What the host does with a link not used yet: show it again, or withdraw it. */
function LinkDialog(
  props: PeopleActions & { readonly link: SessionLink; readonly onClose: () => void },
): JSX.Element {
  const { t } = useTranslation();
  const { withdrawLink } = useHostRequests();
  const { link } = props;
  return (
    <ActionDialog
      heading={t("watchTogether.waitingLink", { note: link.hostNote })}
      onClose={props.onClose}
    >
      <div className="watch-together__actions">
        <button
          type="button"
          onClick={() => {
            props.onIssued({
              note: link.hostNote,
              secret: link.secret,
              link: link.link,
              expiresAt: link.expiresAt,
            });
          }}
        >
          {t("watchTogether.showLink")}
        </button>
        <ConfirmButton
          label={t("watchTogether.withdraw")}
          question={t("watchTogether.withdrawQuestion")}
          consequence={t("watchTogether.withdrawConsequence")}
          confirmLabel={t("watchTogether.withdrawConfirm")}
          onConfirm={() => {
            props.onClose();
            sendThenReload(props, () => withdrawLink(props.sessionId, link.id));
          }}
        />
      </div>
    </ActionDialog>
  );
}

/** Which row of the people's list has its dialog open. */
type Opened = { readonly memberId: number } | { readonly linkId: number } | undefined;

/**
 * Whether the session's roster has member with no device on the session's page: away, elsewhere in
 * the app or their page closed (D372 §9); false while the roster is not known or does not have them.
 */
function isAway(roster: readonly RosterMember[] | undefined, member: SessionMember): boolean {
  return roster?.find((each) => each.id === member.id)?.devices.length === 0;
}

/** member's place in the session's join order, as the roster gives it; undefined until it does. */
function joinOrderOf(
  roster: readonly RosterMember[] | undefined,
  member: SessionMember,
): number | undefined {
  return roster?.find((each) => each.id === member.id)?.joinOrder;
}

/** What the host's panel is told beside the session's details: as SessionPanel's, but its people. */
export type HostsPanelProps = Omit<PeopleActions, "sessionId"> & {
  readonly details: SessionDetails;
  /** The session's roster as the host's connection knows it; undefined until it does. */
  readonly roster?: readonly RosterMember[] | undefined;
  /** The session as its one store has it: who talks now (D742 §1); undefined until known. */
  readonly session?: SessionState | undefined;
  readonly layout?: PanelLayout | undefined;
  /** The session's voice, each member's in their ⋮ (Adjust volume, D768 §4); undefined while off. */
  readonly voice?: VoiceInUse | undefined;
  readonly lead?: ReactNode;
  readonly onInvite?: (() => void) | undefined;
  readonly sound?: ReactNode;
  readonly end?: ReactNode;
  readonly children?: ReactNode;
};

/** Whether the session's one store has memberId talking now (D742 §1). */
function isTalkingIn(session: SessionState | undefined, memberId: number): boolean | undefined {
  return session?.people.find((each) => each.memberId === memberId)?.isTalking;
}

/** Whether the session's one store says memberId's connection is poor (D740 §10). */
function isLinkPoorIn(session: SessionState | undefined, memberId: number): boolean | undefined {
  return session?.people.find((each) => each.memberId === memberId)?.isLinkPoor;
}

/** What the rows of the host's panel are made from, beside the panel's own props. */
interface RowsMade {
  readonly t: TFunction;
  /** The page's clock, in Unix ms, which says how long ago a link was made (useNowMs). */
  readonly nowMs: number;
  readonly props: HostsPanelProps;
  /** Each member's name as the host's list shows it (rosterNamesShown). */
  readonly shown: (member: SessionMember) => string;
  readonly open: (opened: Opened) => void;
  /** Gives member every right, or takes them all (R24, D752 §7). */
  readonly giveRights: (
    member: SessionMember,
    rights: { canPlayPause: boolean; canSeek: boolean; canNext: boolean },
  ) => void;
}

/** Where a member is: "Here · talking", "Away". */
function presenceOf(made: RowsMade, member: SessionMember): string {
  const { t, props } = made;
  return isAway(props.roster, member)
    ? t("watchTogether.panel.away")
    : t(
        isTalkingIn(props.session, member.id) === true
          ? "watchTogether.panel.hereTalking"
          : "watchTogether.panel.here",
      );
}

/**
 * Whether the roster says member may do anything to playback: the host's one switch gives or takes
 * every right at once, so any right given reads as on (R24, D752 §7). Off until the roster says.
 */
function canControl(roster: readonly RosterMember[] | undefined, member: SessionMember): boolean {
  const rights = roster?.find((each) => each.id === member.id)?.rights;
  return rights !== undefined && (rights.canPlayPause || rights.canSeek || rights.canNext);
}

/** The host's own row, first: "You", the host, their chip lit while they talk. */
function hostsRow(made: RowsMade, host: SessionMember, letters: string): PanelPerson {
  return {
    key: `member-${String(host.id)}`,
    name: made.t("watchTogether.panel.you"),
    detail: made.t("watchTogether.panel.host"),
    letters,
    joinOrder: joinOrderOf(made.props.roster, host),
    isTalking: isTalkingIn(made.props.session, host.id),
    isLinkPoor: isLinkPoorIn(made.props.session, host.id),
  };
}

/**
 * A member's name, with the host's note in brackets only where it says something the name does not:
 * a guest invited as "Anna" who joined as Anna is "Anna", never "Anna (Anna)" (the revamp's final
 * measurement, 2026-12-20), and one with no note is never "Anna ()".
 */
function namedWithNote(made: RowsMade, member: SessionMember, name: string): string {
  const note = (member.hostNote ?? "").trim();
  if (note === "" || note.toLocaleLowerCase() === member.name.trim().toLocaleLowerCase()) {
    return name;
  }
  return made.t("watchTogether.member", { name, note });
}

/**
 * A member's row: their name and the host's note, where they are, their Can control switch, which
 * gives or takes every right at once (R24, D752 §7), and ⋮, which holds their voice's volume (D768 §4).
 */
function membersRow(made: RowsMade, member: SessionMember, letters: string): PanelPerson {
  const { t } = made;
  const name = made.shown(member);
  return {
    key: `member-${String(member.id)}`,
    name: namedWithNote(made, member, name),
    detail: presenceOf(made, member),
    letters,
    joinOrder: joinOrderOf(made.props.roster, member),
    isTalking: isTalkingIn(made.props.session, member.id),
    isLinkPoor: isLinkPoorIn(made.props.session, member.id),
    control: {
      label: t("watchTogether.panel.canControl"),
      isOn: canControl(made.props.roster, member),
      onSwitch: (isOn) => {
        made.giveRights(member, { canPlayPause: isOn, canSeek: isOn, canNext: isOn });
      },
    },
    options: {
      label: t("watchTogether.panel.options", { name }),
      onOpen: () => {
        made.open({ memberId: member.id });
      },
    },
  };
}

/** A waiting link's row's words: not here yet, and how long ago its link was made. */
function madeAgo(made: RowsMade, link: SessionLink): string {
  const minutes = minutesSince(link.createdAt, made.nowMs);
  return minutes === 0
    ? made.t("watchTogether.panel.notHereYetJustMade")
    : made.t("watchTogether.panel.notHereYetMade", { minutes });
}

/** A link not used yet: who it is for, dashed, how long ago it was made (D740), and ⋮. */
function linksRow(made: RowsMade, link: SessionLink, letters: string): PanelPerson {
  const { t } = made;
  return {
    key: `link-${String(link.id)}`,
    name: link.hostNote,
    // The page's list says when it was made, as the boards do; the player's panel, narrower, not.
    detail:
      made.props.layout === "player" ? t("watchTogether.panel.notHereYet") : madeAgo(made, link),
    letters,
    joinOrder: link.joinOrder,
    isInvited: true,
    options: {
      label: t("watchTogether.panel.options", { name: link.hostNote }),
      onOpen: () => {
        made.open({ linkId: link.id });
      },
    },
  };
}

/** The session's people: who joined, the host first, and who a link waits for. */
function peopleIn(details: SessionDetails): {
  readonly host: SessionMember | undefined;
  readonly members: readonly SessionMember[];
  readonly links: readonly SessionLink[];
} {
  const everyMember = details.members ?? [];
  return {
    host: everyMember.find((member) => member.isHost),
    members: everyMember.filter((member) => !member.isHost),
    links: (details.links ?? []).filter((link) => link.usedByMemberId === undefined),
  };
}

/** The panel's rows: you first, then each member, then each link, lettered as one list. */
function rowsOf(made: RowsMade): PanelPerson[] {
  const { host, members, links } = peopleIn(made.props.details);
  const everyone = [...(host === undefined ? [] : [host]), ...members];
  const names = [...everyone.map((member) => member.name), ...links.map((link) => link.hostNote)];
  const lettersAt = (at: number): string => chipLetter(names[at] ?? "");
  return [
    ...everyone.map((member, index) =>
      member.isHost
        ? hostsRow(made, member, lettersAt(index))
        : membersRow(made, member, lettersAt(index)),
    ),
    ...links.map((link, index) => linksRow(made, link, lettersAt(everyone.length + index))),
  ];
}

/**
 * The session's panel as its host has it (SessionPanel, D740's slice 6): you, the host, first; each
 * member who joined, their chip lit while they talk (D745 §2), said away while they have no device
 * on the session's page (D372 §9); each link not used yet, its chip the dashed one of someone not
 * here yet (D740 §2); each with ⋮, which opens its own dialog (D281 §5), a member's with their voice's
 * volume (D768 §4).
 */
export function HostsSessionPanel(props: HostsPanelProps): JSX.Element {
  const { t } = useTranslation();
  const nowMs = useNowMs();
  const { giveRights } = useHostRequests();
  const [opened, setOpened] = useState<Opened>(undefined);
  const close = (): void => {
    setOpened(undefined);
  };
  // A link to pass on takes the dialog's place.
  const actions = {
    ...props,
    sessionId: props.details.sessionId,
    onIssued: (issued: Issued) => {
      close();
      props.onIssued(issued);
    },
  };
  const { host, members, links } = peopleIn(props.details);
  // The host's list: the host is this tab's person.
  const shown = rosterNamesShown(t, props.roster ?? [], host?.id);
  // The roster carries what is given to every device, this one's list too: nothing to read again.
  const people = rowsOf({
    t,
    nowMs,
    props,
    shown,
    open: setOpened,
    giveRights: (member, rights) => {
      props.run(() =>
        giveRights({ sessionId: props.details.sessionId, memberId: member.id }, rights),
      );
    },
  });
  const openMember = members.find((member) => isOpened(opened, { memberId: member.id }));
  const openLink = links.find((link) => isOpened(opened, { linkId: link.id }));
  return (
    <SessionPanel
      layout={props.layout ?? "page"}
      lead={props.lead}
      people={people}
      nobody={links.length === 0 && members.length === 0 ? t("watchTogether.nobody") : undefined}
      onInvite={props.onInvite}
      sound={props.sound}
      end={props.end}
    >
      {props.children}
      {openMember === undefined ? null : (
        <PersonDialog
          {...actions}
          member={openMember}
          name={shown(openMember)}
          joinedBy={props.details.links?.find((link) => link.usedByMemberId === openMember.id)}
          onClose={close}
        />
      )}
      {openLink === undefined ? null : <LinkDialog {...actions} link={openLink} onClose={close} />}
    </SessionPanel>
  );
}

/** Whether row is the one whose dialog is open. */
function isOpened(opened: Opened, row: NonNullable<Opened>): boolean {
  if (opened === undefined) {
    return false;
  }
  return "memberId" in opened && "memberId" in row
    ? opened.memberId === row.memberId
    : "linkId" in opened && "linkId" in row && opened.linkId === row.linkId;
}
