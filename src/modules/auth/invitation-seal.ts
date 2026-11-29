import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type SealedInvitationToken = {
  version: 1;
  iv: string;
  tag: string;
  ciphertext: string;
};

function keyFromEnvironment() {
  const encoded = process.env.AUTH_TOKEN_ENCRYPTION_KEY;
  if (!encoded) throw new Error("AUTH_TOKEN_ENCRYPTION_KEY is not configured");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error("AUTH_TOKEN_ENCRYPTION_KEY must decode to 32 bytes");
  }
  return key;
}

export function invitationEncryptionConfigured() {
  try {
    keyFromEnvironment();
    return true;
  } catch {
    return false;
  }
}

export function sealInvitationToken(token: string): SealedInvitationToken {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromEnvironment(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return {
    version: 1,
    iv: iv.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
  };
}

export function openInvitationToken(sealed: SealedInvitationToken) {
  if (sealed.version !== 1) {
    throw new Error("Unsupported invitation token version");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFromEnvironment(),
    Buffer.from(sealed.iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(sealed.tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(sealed.ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
