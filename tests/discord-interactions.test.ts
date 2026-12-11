import { describe, it, expect } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyDiscordSignature } from "../functions/src/discord-interactions";

/**
 * The interactions endpoint is public, and a forged "approve" would hand
 * somebody the guild. These check the one thing standing in the way.
 */
const keys = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  return { hex: raw.toString("hex"), privateKey };
};

const signed = (privateKey: Parameters<typeof sign>[2], timestamp: string, body: Buffer) =>
  sign(null, Buffer.concat([Buffer.from(timestamp), body]), privateKey).toString("hex");

describe("discord interaction signatures", () => {
  const body = Buffer.from(JSON.stringify({ type: 1 }));
  const ts = "1730000000";

  it("accepts a genuine signature", () => {
    const { hex, privateKey } = keys();
    expect(verifyDiscordSignature(hex, body, signed(privateKey, ts, body), ts)).toBe(true);
  });

  it("rejects a body that changed after signing", () => {
    const { hex, privateKey } = keys();
    const sig = signed(privateKey, ts, body);
    const tampered = Buffer.from(JSON.stringify({ type: 3, data: { custom_id: "join:approve:victim" } }));
    expect(verifyDiscordSignature(hex, tampered, sig, ts)).toBe(false);
  });

  it("rejects a replay under a different timestamp", () => {
    const { hex, privateKey } = keys();
    expect(verifyDiscordSignature(hex, body, signed(privateKey, ts, body), "1730000001")).toBe(false);
  });

  it("rejects a signature from the wrong key", () => {
    const { privateKey } = keys();
    const other = keys();
    expect(verifyDiscordSignature(other.hex, body, signed(privateKey, ts, body), ts)).toBe(false);
  });

  it("refuses rather than throws on junk input", () => {
    const { hex } = keys();
    expect(verifyDiscordSignature(hex, body, "not-hex", ts)).toBe(false);
    expect(verifyDiscordSignature("", body, "aa", ts)).toBe(false);
    expect(verifyDiscordSignature(hex, body, "", "")).toBe(false);
  });
});
