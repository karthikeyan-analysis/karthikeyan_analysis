import * as crypto from "crypto";

const SCRYPT_PREFIX = "scrypt";
const KEY_LEN = 64;
const SALT_BYTES = 16;

/** Hash a plaintext password with Node scrypt + random salt. */
export function hashPassword(password: string): string {
  const clean = password.trim();
  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
  const derived = crypto.scryptSync(clean, salt, KEY_LEN).toString("hex");
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

export function isHashedPassword(value?: string | null): boolean {
  return typeof value === "string" && value.startsWith(`${SCRYPT_PREFIX}$`);
}

/** Constant-time password verification supporting scrypt hashes and legacy plaintext fallback. */
export function verifyPassword(
  password: string,
  storedHash?: string | null,
  legacyPlaintext?: string | null,
): boolean {
  const candidate = password.trim();
  if (!candidate) return false;

  if (storedHash && isHashedPassword(storedHash)) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const expected = Buffer.from(expectedHex, "hex");
      const actual = crypto.scryptSync(candidate, salt, expected.length);
      if (actual.length !== expected.length) return false;
      return crypto.timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  // Fallback for unmigrated legacy records until migration script is run.
  if (legacyPlaintext) {
    const a = Buffer.from(candidate, "utf8");
    const b = Buffer.from(legacyPlaintext.trim(), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  return false;
}
