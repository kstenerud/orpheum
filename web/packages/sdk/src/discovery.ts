// SPDX-License-Identifier: MPL-2.0

/**
 * The client's side of the discovery protocol (docs/contributors/design/discovery-protocol.md §2.5,
 * §3): the hashes a discovery finds a core by, an offer's proof, and the core's signed answer, its
 * key taken when its fingerprint is the one held, or, for an offer by a link, when the link's HMAC
 * proves it (keyProofOf, isProvenByLink) and then pinned on that first contact (KeyPins; D776 §11,
 * §12). Reading a link is link.ts's. Each derivation is the Go one in discovery/link and
 * discovery/proof, byte for byte; the tests hold vectors the Go code made.
 */

import { discoveryPrefix } from "./discovery-message.ts";
import { isEd25519SignatureOf } from "./ed25519.ts";
import { NotTheServersOwn, Refusal } from "./failure-verdict.ts";
import { ed25519KeyOf } from "./key-encoding.ts";
import type { Description, Signaller } from "./rtc-connect.ts";
import { offerThroughDiscovery } from "./relayed-offer.ts";
import { isOrBehind, reaching, RefusedForGood } from "./rtc-reopen.ts";
import { waitMs } from "./wait-ms.ts";
import { locatedOf, type Located } from "./discovery-located.ts";

export { locatedOf, type Families, type Located } from "./discovery-located.ts";

/** Bytes as unpadded base64url. */
export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

/** Unpadded base64url, or the standard base64 Go's JSON gives []byte, as bytes. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const standard = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.codePointAt(0) ?? 0);
}

const encoder = new TextEncoder();

async function sha256(text: string | Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = typeof text === "string" ? encoder.encode(text) : text;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

/** The hash a discovery finds a core by for a device's locator: link.LocatorHash. */
export async function locatorHash(locator: string): Promise<string> {
  return base64url(await sha256(`orpheum-locator${locator}`));
}

/** The key an offer made by a signed-in client is proven under: proof.SessionOfferKey. */
export function sessionOfferKey(token: string): Promise<Uint8Array<ArrayBuffer>> {
  return sha256(token);
}

/**
 * The key a client origin proves its offers under while it holds only a hand-off's code, before it
 * has a session: proof.HandOffOfferKey (D308 §4).
 */
export function handOffOfferKey(code: string): Promise<Uint8Array<ArrayBuffer>> {
  return sha256(`${discoveryPrefix}handoff-offer\n${code}`);
}

/**
 * The key a Google Cast device proves its first offers under while it holds only a grant for one
 * cast, before it has traded it for a session: proof.GuestGrantOfferKey (D465 §2).
 */
export function guestGrantOfferKey(grant: string): Promise<Uint8Array<ArrayBuffer>> {
  return sha256(`${discoveryPrefix}guest-grant-offer\n${grant}`);
}

/** HMAC-SHA256 of message under key. */
export async function hmacSha256(
  key: Uint8Array<ArrayBuffer>,
  message: string | Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const bytes = typeof message === "string" ? encoder.encode(message) : message;
  return new Uint8Array(await crypto.subtle.sign("HMAC", hmac, bytes));
}

/** An offer's proof, an HMAC over its DTLS fingerprint under key: proof.Offer. */
export async function offerProof(
  key: Uint8Array<ArrayBuffer>,
  fingerprint: string,
): Promise<string> {
  return base64url(await hmacSha256(key, `${discoveryPrefix}offer\n${fingerprint}`));
}

/** Each a=fingerprint value an SDP carries, in its order. */
function fingerprintsOf(sdp: string): string[] {
  const mark = "a=fingerprint:";
  return sdp
    .replaceAll("\r\n", "\n")
    .split("\n")
    .filter((line) => line.startsWith(mark))
    .map((line) => line.slice(mark.length));
}

/** The DTLS fingerprint an SDP carries, its first a=fingerprint value: rtcapi.FingerprintOf. */
export function fingerprintOf(sdp: string): string {
  return fingerprintsOf(sdp)[0] ?? "";
}

/** Whether sdp carries one DTLS fingerprint, and that one SHA-256's (D776 §12). */
export function hasOneSha256Fingerprint(sdp: string): boolean {
  const fingerprints = fingerprintsOf(sdp);
  return fingerprints.length === 1 && /^sha-256 /iu.test(fingerprints[0] ?? "");
}

/** An identity key's fingerprint, its encoding's SHA-256 in base64url: proof.Fingerprint (D617). */
export async function keyFingerprint(publicKey: Uint8Array<ArrayBuffer>): Promise<string> {
  return base64url(await sha256(publicKey));
}

/** A WebRTC answer as the core signs it: proof.Answer. */
export interface SignedAnswer {
  readonly coreId: string;
  readonly offerId: string;
  readonly offerFingerprint: string;
  readonly sdp: string;
}

/** What the core's signature over an answer signs: proof.Answer's Message. */
export function answerMessage(answer: SignedAnswer): string {
  return `${discoveryPrefix}answer\n${answer.coreId}\n${answer.offerId}\n${answer.offerFingerprint}\n${answer.sdp}`;
}

/**
 * The link's proof of the core's key, publicKey its encoding, over an answer's message, under the
 * link's answer key (link.ts linkAnswerKey): LinkRoot.KeyProof (D776 §12).
 */
export async function keyProofOf(
  answerKey: Uint8Array<ArrayBuffer>,
  publicKey: Uint8Array<ArrayBuffer>,
  message: string | Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = typeof message === "string" ? encoder.encode(message) : message;
  const label = encoder.encode(`${discoveryPrefix}answer-key\n${base64url(publicKey)}\n`);
  const whole = new Uint8Array(label.length + bytes.length);
  whole.set(label);
  whole.set(bytes, label.length);
  return await hmacSha256(answerKey, whole);
}

/**
 * The core's keys this device took, by coreId, each pinned on its first contact by a link and never
 * replaced by one (D776 §11): only the core's chain of key changes moves on from it (D617).
 */
export interface KeyPins {
  /** The fingerprint pinned for coreId; "" while none is. */
  readonly of: (coreId: string) => string;
  /** Pins fingerprint for coreId, unless one is pinned for it already. */
  readonly pin: (coreId: string, fingerprint: string) => void;
}

/** Pins, the core this device kept, where it kept one, pinned already by its fingerprint. */
export function keyPins(kept?: { readonly coreId: string; readonly fingerprint: string }): KeyPins {
  const pinned = new Map<string, string>();
  if (kept !== undefined && kept.fingerprint !== "") {
    pinned.set(kept.coreId, kept.fingerprint);
  }
  return {
    of: (coreId) => pinned.get(coreId) ?? "",
    pin: (coreId, fingerprint) => {
      if (!pinned.has(coreId) && fingerprint !== "") {
        pinned.set(coreId, fingerprint);
      }
    },
  };
}

/**
 * What an offer proven by a link checks its answer by in place of a fingerprint the link no longer
 * carries (D776 §4, §12): the link's answer key, which proves the core's key, and the pins that key
 * is taken by.
 */
export interface ByLink {
  readonly answerKey: Uint8Array<ArrayBuffer>;
  readonly pins: KeyPins;
}

/**
 * Whether a client holding one fingerprint may take a key whose fingerprint is another: the follow
 * of a core's change of key (rekey-chain.ts's followingKey, D618 §4).
 */
export interface KeyFollowing {
  readonly follows: (held: string, shown: string) => Promise<boolean>;
  /** The fingerprint a chain last proved held changed to; held itself when none has. */
  readonly followedFrom: (held: string) => string;
}

/** A signed answer to check: the core's key as the answer carried it, and the fingerprint held. */
export interface AnswerToCheck {
  readonly publicKey: Uint8Array<ArrayBuffer>;
  /** The fingerprint the client holds: the key it pinned or remembers. */
  readonly fingerprint: string;
  readonly answer: SignedAnswer;
  readonly signature: Uint8Array<ArrayBuffer>;
  /** How a key that is not the one held is followed to, when it is the core's next (D618 §4). */
  readonly follow?: KeyFollowing | undefined;
}

/**
 * Whether the signature is the core's over the answer, by the key it carried, which is taken only
 * when its fingerprint is the one the client holds (the protocol's §2.5 item 4; A7, A9).
 */
export async function verifyAnswer(checked: AnswerToCheck): Promise<boolean> {
  return await isSignedByHeldKey(checked, encoder.encode(answerMessage(checked.answer)));
}

/**
 * Whether signature is publicKey's over message, publicKey taken only when it reads as an Ed25519 key
 * and its fingerprint is the one held, or one the core's chain of key changes proves it changed to
 * (follow, D618 §4): the one check of every signature a core makes (D617 §3).
 */
export async function isSignedByHeldKey(
  signed: {
    readonly publicKey: Uint8Array<ArrayBuffer>;
    readonly fingerprint: string;
    readonly signature: Uint8Array<ArrayBuffer>;
    readonly follow?: KeyFollowing | undefined;
  },
  message: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const { publicKey, fingerprint, signature, follow } = signed;
  const key = ed25519KeyOf(publicKey);
  if (key === undefined || !(await isEd25519SignatureOf(key, signature, message))) {
    return false;
  }
  const shown = await keyFingerprint(publicKey);
  return shown === fingerprint || ((await follow?.follows(fingerprint, shown)) ?? false);
}

/** What a device holds that a discovery finds its core by: its locator, or a bootstrap token. */
export type Held = { readonly locator: string } | { readonly bootstrapToken: string };

/** What an offer is sent and proven with: what the device holds, and the key its proof is under. */
export interface Proving {
  readonly held: Held;
  readonly key: Uint8Array<ArrayBuffer>;
}

/** The first answer the discovery's JSON carries, as far as it is an answer; undefined when not. */
interface OfferAnswer {
  readonly offerId: string;
  readonly sdp: string;
  readonly signature: string;
  readonly publicKey: string;
  /** The link's proof of the key, on the answer to an offer the link proved (D776 §12). */
  readonly keyProof: string | undefined;
}

/** The first item of a discovery's offer response's answers, whatever it is. */
function firstOf(body: unknown): unknown {
  const answers: unknown =
    typeof body === "object" && body !== null ? Reflect.get(body, "answers") : undefined;
  return Array.isArray(answers) ? answers[0] : undefined;
}

/**
 * The refusal a discovery gives an offer for a core not connected to it: the text of discovery/single's
 * ErrCoreNotConnected, which the discovery passes on as the offer's refusal. A core restarting, off,
 * or without internet.
 */
const coreNotConnectedRefusal = "the core is not connected to its discovery";

/**
 * A core its discovery cannot reach now, as while it restarts: the page says so and tries again, not
 * that the device's network failed (the owner's Fire TV, 2026-10-25: a deploy's restart read as
 * "can't be reached from this network").
 */
export class CoreOffline extends Error {
  constructor() {
    super("the server is not connected to its discovery: restarting, off, or without internet");
    this.name = "CoreOffline";
  }
}

/** Whether problem, or any cause or alternative behind it, is a core its discovery cannot reach. */
export function isCoreOffline(problem: unknown): boolean {
  return isOrBehind(problem, CoreOffline);
}

/**
 * The reason a core gives an offer whose proof does not hold under the key it keeps for the offer's
 * hash (internal/core/discovery's answerOffer), at the end of the refusal its discovery passes on,
 * which discovery/single's ErrRefused heads: "the core refused the offer: the offer's proof does not
 * hold".
 */
export const proofRefusal = "the offer's proof does not hold";

/**
 * A core that refused the key this device's offer was proven by: it keeps none for the offer's hash
 * any more, as once the device was removed, its locator with it, or keeps another. The device was
 * reached, and its network is not to blame: what it holds for the core is spent, and its person signs
 * in again (the owner's Fire TV, 2026-10-28, told to change networks after its device was removed).
 */
export class KeyRefused extends RefusedForGood {
  constructor(readonly refusal: string) {
    super(`the server refused the key this device proved its offer by: ${refusal}`);
    this.name = "KeyRefused";
  }
}

/** Whether problem, or any cause or alternative behind it, is a core refusing this device's key. */
export function isKeyRefused(problem: unknown): boolean {
  return isOrBehind(problem, KeyRefused);
}

/**
 * A discovery that answered an offer 404: it finds no core by what proved it, a bootstrap token
 * ended (it lives five minutes, and not past the discovery's restart) or a locator withdrawn. No
 * later try under the same mends it, and the client gives up at a 404 (D778 §3) once what else the
 * device holds is answered so too. Taken for a passing failure, a signed-in phone's page whose offers
 * went under its hand-off's ended token tried for good, its waiting request spinning (the owner's
 * Android phone, staging, 2026-12-23).
 */
export class OfferNotFound extends RefusedForGood {
  constructor(reason: string) {
    super(`the discovery finds no server by what proved the offer${reason}`);
    this.name = "OfferNotFound";
  }
}

/** The first answer in a discovery's offer response, or why there is none. */
function firstAnswer(body: unknown): OfferAnswer | string {
  const first = firstOf(body);
  if (typeof first !== "object" || first === null) {
    return "no answer";
  }
  const field = (name: string): string | undefined => {
    const value: unknown = Reflect.get(first, name);
    return typeof value === "string" ? value : undefined;
  };
  const [offerId, sdp, signature, publicKey] = ["offerId", "sdp", "signature", "publicKey"].map(
    field,
  );
  if (
    offerId === undefined ||
    sdp === undefined ||
    signature === undefined ||
    publicKey === undefined
  ) {
    return field("refusal") ?? "no answer";
  }
  return { offerId, sdp, signature, publicKey, keyProof: field("keyProof") };
}

/** Where a signaller posts its offers, and how it proves and checks them. */
export interface DiscoverySignalling {
  /** The discovery's client API, `<base>/client/v1`. */
  readonly clientApi: string;
  readonly coreId: string;
  /**
   * The identity key's fingerprint the client holds: the key it remembers, its hand-off's or its
   * device code's. A link's offers take byLink's pin of coreId in its place.
   */
  readonly fingerprint: string;
  /**
   * Where the offers are a link's: its answer key, which an answer to the offer proven under key
   * proves the core's key by, and the pins that key is taken by, pinned on first contact (D776 §11).
   */
  readonly byLink?: ByLink | undefined;
  /** How an answer by another key is followed to, when the core's chain proves it its next (D618 §4). */
  readonly follow?: KeyFollowing | undefined;
  readonly held: Held;
  /** The key the offers are proven under: the link's offer key, or the session's. */
  readonly key: Uint8Array<ArrayBuffer>;
  /**
   * What the device holds now, asked at each offer, when it holds more than it began with: a link's
   * key proves only the offer that spends it, so once its person joined or signed in, the
   * connections opened after, and any that replace one gone, are proven by the membership or session
   * the core gave them. Undefined, or answering undefined, keeps held and key.
   */
  readonly latest?: (() => Promise<Proving | undefined>) | undefined;
  /**
   * What the device holds now, asked afresh once the core refuses an offer's proof: the offer is sent
   * once more under it, or under held and key when it is what was refused, and what is answered then
   * proves the offers after. A second refusal is the device's key refused (KeyRefused). A Watch
   * Together guest signed in before joining held the same session once they joined, so latest kept
   * the spent link's key, and every connection after it was refused, for good (the owner's Firefox,
   * staging, 2026-10-29).
   */
  readonly fallback?: (() => Promise<Proving | undefined>) | undefined;
  /**
   * When held, a bootstrap token, ends, on nowMs's clock, as the discovery said and counted from the
   * asking (Located.bootstrapEndsAtMs): past it no offer is sent under held (D806 §3). Undefined for
   * a locator, which does not end so.
   */
  readonly heldEndsAtMs?: number | undefined;
  /** How the signaller posts: the browser's fetch, unless a test gives another. */
  readonly fetch?: typeof fetch | undefined;
  /** The clock heldEndsAtMs is on (DiscoveryClient.nowMs). */
  readonly nowMs?: (() => number) | undefined;
}

/** The protocol version every call carries (discoveryproto.ProtocolVersion). */
export const protocolVersion = "1.0";

/** Whether two provings are the same: the same holding, under the same key. */
function isSameProving(one: Proving, other: Proving): boolean {
  return JSON.stringify(one.held) === JSON.stringify(other.held) && isSameBytes(one.key, other.key);
}

/**
 * The proving an offer refused under proving is sent again with: the device's fallback when it holds
 * another, else the signaller's own when proving was not it; undefined when it holds nothing else.
 */
async function otherThan(
  proving: Proving,
  signalling: DiscoverySignalling,
): Promise<Proving | undefined> {
  const candidates = [await signalling.fallback?.(), signalling];
  return candidates.find(
    (each) => each !== undefined && !isSameProving(each, proving) && !hasEnded(each, signalling),
  );
}

/** Whether proving is the signaller's own bootstrap token, past the end the discovery said it has. */
function hasEnded(proving: Proving, signalling: DiscoverySignalling): boolean {
  const ends = signalling.heldEndsAtMs;
  return ends !== undefined && isSameProving(proving, signalling) && nowOn(signalling) >= ends;
}

/**
 * proving, unless it is the signaller's own bootstrap token past its end: then what else the device
 * holds (fallback), without first sending one the discovery would refuse; holding nothing else,
 * OfferNotFound, as its refusal would have been (D806 §3).
 */
async function stillLive(proving: Proving, signalling: DiscoverySignalling): Promise<Proving> {
  if (!hasEnded(proving, signalling)) {
    return proving;
  }
  const other = await signalling.fallback?.();
  if (other === undefined || hasEnded(other, signalling)) {
    throw new OfferNotFound(": its bootstrap token ended, as the discovery said it would");
  }
  return other;
}

/**
 * A signaller that passes each offer to the core through its discovery, proven under the key, and
 * takes only an answer the core signed, by the key whose fingerprint the client holds; any other is
 * refused, so a discovery that relays the offer cannot answer it itself (the protocol's §2.5). An
 * offer whose proof the core refuses, or by whose proof the discovery finds no core (OfferNotFound),
 * is sent once more under what else the device holds (fallback), and what is answered then proves
 * the offers after.
 */
export function discoverySignaller(signalling: DiscoverySignalling): Signaller {
  let answeredAfterRefusal: Proving | undefined;
  return async (offer: Description, signal?: AbortSignal): Promise<Description> => {
    const first = await stillLive(
      answeredAfterRefusal ?? (await signalling.latest?.()) ?? (signalling satisfies Proving),
      signalling,
    );
    try {
      return await offerUnder(signalling, first, { offer, signal });
    } catch (problem: unknown) {
      if (!(problem instanceof KeyRefused || problem instanceof OfferNotFound)) {
        throw problem;
      }
      answeredAfterRefusal = undefined;
      const other = await otherThan(first, signalling);
      if (other === undefined) {
        throw problem;
      }
      const answer = await offerUnder(signalling, other, { offer, signal });
      answeredAfterRefusal = other;
      return answer;
    }
  };
}

/** Passes the offer sent to the core through the discovery, proven by proving, and checks its answer. */
async function offerUnder(
  signalling: DiscoverySignalling,
  proving: Proving,
  sent: { readonly offer: Description; readonly signal: AbortSignal | undefined },
): Promise<Description> {
  const { offer, signal } = sent;
  const post = signalling.fetch ?? fetch;
  const { held, key } = proving;
  const fingerprint = fingerprintOf(offer.sdp);
  const proof = await offerProof(key, fingerprint);
  const response = await reaching(
    post(`${signalling.clientApi}/cores/${signalling.coreId}/offer`, {
      method: "POST",
      signal: signal ?? null,
      headers: {
        "Content-Type": "application/json",
        "Orpheum-Discovery-Protocol": protocolVersion,
      },
      body: JSON.stringify({
        ...held,
        offers: [{ sdp: offerThroughDiscovery(offer.sdp), proof }],
      }),
    }),
  );
  const answered = await answeredBy(response);
  const answer = {
    coreId: signalling.coreId,
    offerId: answered.offerId,
    offerFingerprint: fingerprint,
    sdp: answered.sdp,
  };
  const whose = await whoseAnswer(signalling, proving, { answered, answer });
  if (whose === "notTheLinks") {
    // A key the link does not prove, or not the one pinned, is a link this core cannot be reached
    // by, told as one the discovery finds no core by (the owner, 2026-12-21; D778 §3).
    throw new NotFound();
  }
  if (whose === "notTheCores") {
    throw new NotTheServersOwn(
      "the answer is not the server's own: its key or signature does not match its link",
    );
  }
  return { type: "answer", sdp: answered.sdp };
}

/** The core's answer in the discovery's response to an offer, or the refusal it is, thrown. */
async function answeredBy(response: Response): Promise<OfferAnswer> {
  if (response.status === 404) {
    throw new OfferNotFound(await reasonOf(response));
  }
  if (!response.ok) {
    throw new Error(`the discovery answered ${String(response.status)}${await reasonOf(response)}`);
  }
  const answered = firstAnswer(await response.json());
  if (answered === coreNotConnectedRefusal) {
    throw new CoreOffline();
  }
  if (typeof answered === "string" && answered.endsWith(proofRefusal)) {
    throw new KeyRefused(answered);
  }
  if (typeof answered === "string") {
    throw new Error(`the server refused the offer: ${answered}`);
  }
  return answered;
}

/**
 * Whose the answer to an offer proven by proving is: the core's when its SDP carries one SHA-256
 * fingerprint, whatever proved the offer (D776 §12), and the link proves its key when the link proved
 * the offer, else the key the link's core is pinned to or held by signed it. An answer the link
 * proved the offer of whose key it does not prove is notTheLinks; any other not the core's,
 * notTheCores.
 */
async function whoseAnswer(
  signalling: DiscoverySignalling,
  proving: Proving,
  checked: { readonly answered: OfferAnswer; readonly answer: SignedAnswer },
): Promise<"theCores" | "notTheLinks" | "notTheCores"> {
  const { answered, answer } = checked;
  if (!hasOneSha256Fingerprint(answer.sdp)) {
    return "notTheCores";
  }
  if (signalling.byLink !== undefined && isSameProving(proving, signalling)) {
    return (await isProvenByLink(signalling, signalling.byLink, checked))
      ? "theCores"
      : "notTheLinks";
  }
  const isSigned = await verifyAnswer({
    publicKey: fromBase64(answered.publicKey),
    fingerprint: signalling.byLink?.pins.of(signalling.coreId) ?? signalling.fingerprint,
    follow: signalling.follow,
    answer,
    signature: fromBase64(answered.signature),
  });
  return isSigned ? "theCores" : "notTheCores";
}

/**
 * Whether an answer to an offer the link proved is the core's (D776 §12): its signature holds under
 * the key it carries, and the link's proof of that key holds;
 * then the key is the core's pinned one, or one its chain proves it changed to, or, with none pinned,
 * is pinned as the core's.
 */
async function isProvenByLink(
  signalling: DiscoverySignalling,
  byLink: ByLink,
  checked: { readonly answered: OfferAnswer; readonly answer: SignedAnswer },
): Promise<boolean> {
  const { answered, answer } = checked;
  if (answered.keyProof === undefined) {
    return false;
  }
  const publicKey = fromBase64(answered.publicKey);
  const message = encoder.encode(answerMessage(answer));
  const key = ed25519KeyOf(publicKey);
  const signature = fromBase64(answered.signature);
  const proven = await keyProofOf(byLink.answerKey, publicKey, message);
  if (
    key === undefined ||
    !(await isEd25519SignatureOf(key, signature, message)) ||
    !isSameBytes(proven, fromBase64(answered.keyProof))
  ) {
    return false;
  }
  const pinned = byLink.pins.of(signalling.coreId);
  const shown = await keyFingerprint(publicKey);
  if (pinned === "") {
    byLink.pins.pin(signalling.coreId, shown);
    return true;
  }
  return shown === pinned || ((await signalling.follow?.follows(pinned, shown)) ?? false);
}

/** Whether two byte strings are the same. */
function isSameBytes(one: Uint8Array, other: Uint8Array): boolean {
  return one.length === other.length && one.every((byte, index) => byte === other[index]);
}

/** The discovery finds no core by what the device holds: never registered, used up or ended. */
export class NotFound extends Refusal {
  constructor() {
    super("the discovery finds no server by this");
    this.name = "NotFound";
  }
}

/** The discovery refusing a request as one too many, with the refusal's code: slowDown, tooManyCodes. */
export class TooMany extends Refusal {
  readonly code: string;
  constructor(code: string) {
    super(`the discovery refused one request too many (${code})`);
    this.name = "TooMany";
    this.code = code;
  }
}

/** The most of a refusal's own words an error carries. */
const reasonMost = 200;

/**
 * The discovery's own words for an offer it refused, as ": <words>" on one line, or "" where it
 * said none: which of its rules refused the offer is in no other place a device's report reaches
 * (a Chromecast away from home, production, 2026-11-27: "the discovery answered 400", no more).
 */
async function reasonOf(response: Response): Promise<string> {
  try {
    const words = (await response.text()).replaceAll(/\s+/gu, " ").trim().slice(0, reasonMost);
    return words === "" ? "" : `: ${words}`;
  } catch {
    return "";
  }
}

/** The code a refusal's body names, or "" when it names none. */
async function refusalCodeOf(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const code: unknown =
      typeof body === "object" && body !== null ? Reflect.get(body, "code") : "";
    return typeof code === "string" ? code : "";
  } catch {
    return "";
  }
}

/** A call to a discovery's client API: where, what, and how to post. */
export interface ClientCall {
  readonly clientApi: string;
  readonly path: string;
  readonly body: unknown;
  readonly fetch?: typeof fetch | undefined;
}

/**
 * How long a call to a discovery's client API waits for its answer (D551): a justified constant, not a
 * setting. An answer takes one round trip past its connection's own, and the worst link that still
 * works in the slow-link war game answers in well under it (see client-floor.ts's discoveryWaitMs); a request the
 * browser holds and never answers (uBlock Origin on Firefox for Android, 2026-11-25) must end, so the
 * page can wait out the path and try again rather than say "Connecting" forever.
 */
export const discoveryAnswerMs = 15_000;

/**
 * A call to the discovery not answered within discoveryAnswerMs (D551): the path's loss, as far as the
 * page can tell, which a new try may get through.
 */
export class DiscoveryUnanswered extends Error {
  constructor() {
    super(`the discovery did not answer within ${String(discoveryAnswerMs / 1000)} s`);
    this.name = "DiscoveryUnanswered";
  }
}

/**
 * Posts a call's body and returns its answer's JSON; NotFound when the discovery finds no core, and
 * DiscoveryUnanswered when it has not answered within discoveryAnswerMs (D551). The wait is raced, not
 * left to the request's abort alone: a request held where its abort is not heard still ends.
 */
export async function postToDiscovery(call: ClientCall): Promise<unknown> {
  return await withinAnswerTime((signal) => answerOf(call, "POST", signal));
}

/** Reads what the discovery serves at path, bound and answered as postToDiscovery's calls are. */
export async function getFromDiscovery(client: DiscoveryClient, path: string): Promise<unknown> {
  return await withinAnswerTime((signal) =>
    answerOf({ ...client, path, body: undefined }, "GET", signal),
  );
}

/** What ask answers, unless discoveryAnswerMs passes first: then DiscoveryUnanswered, ask aborted. */
async function withinAnswerTime(ask: (signal: AbortSignal) => Promise<unknown>): Promise<unknown> {
  const asked = new AbortController();
  let isSettled = false;
  const unanswered = waitMs(discoveryAnswerMs).then((): never => {
    const problem = new DiscoveryUnanswered();
    if (!isSettled) {
      asked.abort(problem);
    }
    throw problem;
  });
  try {
    return await Promise.race([ask(asked.signal), unanswered]);
  } finally {
    isSettled = true;
  }
}

/** The answer to call, asked under signal by method: a call's, without its bound. */
async function answerOf(
  call: ClientCall,
  method: "GET" | "POST",
  signal: AbortSignal,
): Promise<unknown> {
  const send = call.fetch ?? fetch;
  const protocol = { "Orpheum-Discovery-Protocol": protocolVersion };
  const response = await send(`${call.clientApi}${call.path}`, {
    method,
    signal,
    ...(method === "GET"
      ? { headers: protocol }
      : {
          headers: { "Content-Type": "application/json", ...protocol },
          body: JSON.stringify(call.body),
        }),
  });
  if (response.status === 404) {
    throw new NotFound();
  }
  if (response.status === 429) {
    throw new TooMany(await refusalCodeOf(response));
  }
  if (!response.ok) {
    throw new Error(`the discovery answered ${String(response.status)}`);
  }
  if (response.status === 204) {
    return undefined;
  }
  const answer: unknown = await response.json();
  return answer;
}

/** Where to ask, and how: a discovery's client API, and the fetch to post with (the browser's). */
export interface DiscoveryClient {
  readonly clientApi: string;
  readonly fetch?: typeof fetch | undefined;
  /**
   * The monotonic clock a bootstrap token's end is counted on, in milliseconds: performance.now,
   * unless a test gives another (D806 §2).
   */
  readonly nowMs?: (() => number) | undefined;
}

/** The time now on the client's monotonic clock (DiscoveryClient.nowMs). */
export function nowOn(client: { readonly nowMs?: (() => number) | undefined }): number {
  return client.nowMs === undefined ? performance.now() : client.nowMs();
}

/** Locates the core by a link's locate hash (link.ts linkLocateHash), spending a use of the link (the protocol's §3.1). */
export async function locate(client: DiscoveryClient, hash: string): Promise<Located> {
  const askedAtMs = nowOn(client);
  const answer = await postToDiscovery({ ...client, path: "/locate", body: { hash } });
  return locatedOf(answer, askedAtMs);
}

/** The core's paths, by what the device holds. */
export async function pathsOf(client: DiscoveryClient, held: Held): Promise<Located> {
  const askedAtMs = nowOn(client);
  return locatedOf(await postToDiscovery({ ...client, path: "/paths", body: held }), askedAtMs);
}
