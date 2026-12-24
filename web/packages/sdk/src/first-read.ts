// SPDX-License-Identifier: MPL-2.0

/**
 * The reading of the first read a page's start hands its client (D723 §1, §2): who is signed in with
 * the shell, the screen's data and what plays elsewhere, as the core's StartFirstReadBody writes them,
 * which the loader hands on unread. Read as a socket's message is (socket-message.ts): by a Valibot
 * schema, and refused whole where it does not fit, never half used; a refusal says where, never a
 * value, which can carry a credential or a film's name (D194). The schema checks the read's own shape
 * and, of each part, what the client keys it by and decides by; the rest of a part is the core's
 * answer as its own endpoint's is, which the client reads by the API's types and does not check.
 */

import {
  array,
  boolean,
  check,
  custom,
  is,
  literal,
  looseObject,
  nullable,
  number,
  object,
  optional,
  pipe,
  safeParse,
  string,
  unknown,
  variant,
  type GenericSchema,
} from "valibot";

import type { components } from "./gen/api.ts";
import type { CastSending } from "./live-connection.ts";
import { sendingSchema } from "./live-messages.ts";
import { faultOf } from "./socket-message.ts";

type UserBody = components["schemas"]["UserBody"];
type HomeOutputBody = components["schemas"]["HomeOutputBody"];
type ItemBody = components["schemas"]["ItemBody"];
type SeriesBody = components["schemas"]["SeriesBody"];
type MyTogetherBody = components["schemas"]["MyTogetherBody"];

/** The screen the page's address opens, as the core named it, with its data (D723 §3). */
export type FirstScreen =
  | { readonly name: "home"; readonly home: HomeOutputBody }
  | { readonly name: "title"; readonly id: number; readonly item: ItemBody }
  | {
      readonly name: "series-page";
      readonly id: number;
      /** The season the address names; undefined for the server's choice. */
      readonly season?: number | undefined;
      readonly item: SeriesBody;
    };

/** What plays elsewhere as the page starts (D723 §6). */
interface PlaysElsewhere {
  /** The cast this device sends, as the live connection's first message says it; none undefined. */
  readonly sending?: CastSending | undefined;
  /** The person's Watch Together sessions, as GET /me/together answers them. */
  readonly together: { readonly sessions: readonly MyTogetherBody[] | null };
}

/** A first read, checked: its parts the core left out undefined. */
export interface FirstRead {
  /** Who is signed in, with the shell, as GET /me?shell=true answers. */
  readonly me: UserBody;
  readonly screen?: FirstScreen | undefined;
  readonly playsElsewhere?: PlaysElsewhere | undefined;
}

/** A first read as read: checked, or refused whole, with where. */
export type FirstReadOutcome =
  | { readonly outcome: "read"; readonly read: FirstRead }
  | { readonly outcome: "refused"; readonly why: string };

/** A part the client reads by the API's types, once what it is keyed and decided by is there. */
function partOf<T>(keyedBy: GenericSchema): GenericSchema<unknown, T> {
  return custom<T>((input) => is(keyedBy, input));
}

const rowSchema = nullable(array(unknown()));

const meSchema = partOf<UserBody>(
  looseObject({
    id: number(),
    name: string(),
    role: string(),
    isAdmin: boolean(),
    isGuestReceiver: optional(boolean()),
    shell: optional(looseObject({})),
  }),
);

const homeSchema = partOf<HomeOutputBody>(
  looseObject({
    continueWatching: rowSchema,
    nextUp: rowSchema,
    newestFilms: rowSchema,
    newestSeries: rowSchema,
  }),
);

/** A title's detail: any kind but a series'. */
const titleSchema = partOf<ItemBody>(
  pipe(
    looseObject({ id: number(), kind: string() }),
    check((item) => item.kind !== "series"),
  ),
);

const seriesSchema = partOf<SeriesBody>(looseObject({ id: number(), kind: literal("series") }));

/** Each screen, its item the one its id names. */
const screenSchema: GenericSchema<unknown, FirstScreen> = variant("name", [
  object({ name: literal("home"), home: homeSchema }),
  pipe(
    object({ name: literal("title"), id: number(), item: titleSchema }),
    check((screen) => screen.item.id === screen.id),
  ),
  pipe(
    object({
      name: literal("series-page"),
      id: number(),
      season: optional(number()),
      item: seriesSchema,
    }),
    check((screen) => screen.item.id === screen.id),
  ),
]);

const togetherSchema = partOf<MyTogetherBody>(
  looseObject({ sessionId: number(), isHost: boolean(), memberId: number() }),
);

const firstReadSchema: GenericSchema<unknown, FirstRead> = object({
  me: meSchema,
  screen: optional(screenSchema),
  playsElsewhere: optional(
    object({
      sending: optional(sendingSchema),
      together: object({ sessions: nullable(array(togetherSchema)) }),
    }),
  ),
});

/** The first read text says, checked (FirstReadOutcome). */
export function readFirstRead(text: string): FirstReadOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { outcome: "refused", why: "not JSON" };
  }
  const result = safeParse(firstReadSchema, parsed);
  if (result.success) {
    return { outcome: "read", read: result.output };
  }
  const [issue] = result.issues;
  return { outcome: "refused", why: faultOf(issue) };
}
