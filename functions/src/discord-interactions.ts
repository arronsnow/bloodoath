/**
 * Verifying that an interaction really came from Discord.
 *
 * Discord signs every request to an Interactions Endpoint with Ed25519 and
 * sends the signature and timestamp as headers. The endpoint is a public URL,
 * so without this check anyone who found it could POST a fabricated "approve"
 * and hand themselves the guild.
 *
 * Node 22 verifies Ed25519 natively, but `crypto.createPublicKey` wants a key
 * in DER/SPKI form and Discord gives 32 raw bytes, so the fixed SPKI prefix
 * for Ed25519 is prepended. That saves a dependency for what is nine bytes of
 * boilerplate.
 */
import { createPublicKey, verify } from "node:crypto";

const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function verifyDiscordSignature(
  publicKeyHex: string,
  rawBody: Buffer,
  signatureHex: string,
  timestamp: string,
): boolean {
  if (!publicKeyHex || !signatureHex || !timestamp) return false;
  try {
    const key = createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKeyHex, "hex")]),
      format: "der",
      type: "spki",
    });
    return verify(
      null,
      Buffer.concat([Buffer.from(timestamp, "utf8"), rawBody]),
      key,
      Buffer.from(signatureHex, "hex"),
    );
  } catch {
    // A malformed key, signature or timestamp is a failed verification, not a
    // crash: this runs on a public endpoint and anyone can send nonsense.
    return false;
  }
}

/** Interaction types we care about. */
export const PING = 1;
export const MESSAGE_COMPONENT = 3;

/** Response types. */
export const PONG = 1;
export const UPDATE_MESSAGE = 7;

/** Response type for a fresh (ephemeral) reply. */
export const CHANNEL_MESSAGE = 4;
/**
 * Acknowledge now, edit the message later.
 *
 * Discord gives an interaction three seconds to answer, which is not enough
 * for a cold start plus a Firestore read, an Auth lookup, a claim write and a
 * token revocation. This says "got it" without changing anything on screen;
 * the real update goes back afterwards through the follow-up webhook.
 */
export const DEFERRED_UPDATE = 6;
/** Message flag: only the person who clicked sees it. */
export const EPHEMERAL = 64;
