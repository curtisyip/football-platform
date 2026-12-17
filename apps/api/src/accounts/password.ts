import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

/**
 * Password hashing with Node's built-in scrypt (decision 0004 §2).
 * Stored format: scrypt$N$r$p$<salt base64>$<key base64>, so parameters can be raised
 * later and old hashes upgraded at the next sign-in (`needsRehash`).
 */
export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

/** OWASP Password Storage Cheat Sheet minimum for scrypt. */
export const CURRENT_SCRYPT_PARAMS: ScryptParams = { N: 2 ** 17, r: 8, p: 1 };
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
/** Refuse stored parameters far beyond what we write, so a bad row cannot exhaust memory. */
const MAX_N = 2 ** 20;

function deriveKey(password: string, salt: Buffer, keyLength: number, params: ScryptParams) {
  return new Promise<Buffer>((resolve, reject) => {
    // scrypt needs about 128 * N * r bytes; Node's default limit (32 MiB) is too small for N = 2^17.
    const maxmem = 256 * params.N * params.r;
    scryptCallback(
      password.normalize("NFKC"),
      salt,
      keyLength,
      { ...params, maxmem },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(
  password: string,
  params: ScryptParams = CURRENT_SCRYPT_PARAMS,
): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt, KEY_LENGTH, params);
  return [
    "scrypt",
    params.N,
    params.r,
    params.p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

export interface VerifyResult {
  ok: boolean;
  /** True when the password is right but the hash uses weaker parameters than today's. */
  needsRehash: boolean;
}

export async function verifyPassword(password: string, stored: string): Promise<VerifyResult> {
  const parsed = parseHash(stored);
  if (!parsed) return { ok: false, needsRehash: false };
  const key = await deriveKey(password, parsed.salt, parsed.key.length, parsed.params);
  const ok = timingSafeEqual(key, parsed.key);
  const current = CURRENT_SCRYPT_PARAMS;
  const weaker =
    parsed.params.N < current.N || parsed.params.r < current.r || parsed.params.p < current.p;
  return { ok, needsRehash: ok && weaker };
}

function parseHash(stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return undefined;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (!N || !r || !p || N > MAX_N || !Number.isInteger(Math.log2(N))) return undefined;
  const salt = Buffer.from(parts[4] ?? "", "base64");
  const key = Buffer.from(parts[5] ?? "", "base64");
  if (salt.length === 0 || key.length === 0) return undefined;
  return { params: { N, r, p }, salt, key };
}

let dummyHash: Promise<string> | undefined;

/**
 * A hash of a random password, checked when the email is unknown so the response
 * takes as long as a real wrong password and does not reveal whether the account exists.
 */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex"));
  return dummyHash;
}
