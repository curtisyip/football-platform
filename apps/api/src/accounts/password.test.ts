import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";

const WEAK = { N: 2 ** 10, r: 8, p: 1 };

describe("password hashing", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash).toMatch(/^scrypt\$131072\$8\$1\$/);
    expect(await verifyPassword("correct horse battery staple", hash)).toEqual({
      ok: true,
      needsRehash: false,
    });
    expect((await verifyPassword("correct horse battery stapler", hash)).ok).toBe(false);
  });

  it("salts each hash", async () => {
    expect(await hashPassword("same password here", WEAK)).not.toBe(
      await hashPassword("same password here", WEAK),
    );
  });

  it("flags a right password stored with weaker parameters for rehashing", async () => {
    const hash = await hashPassword("an older password hash", WEAK);
    expect(await verifyPassword("an older password hash", hash)).toEqual({
      ok: true,
      needsRehash: true,
    });
    expect(await verifyPassword("a wrong password here", hash)).toEqual({
      ok: false,
      needsRehash: false,
    });
  });

  it("treats composed and decomposed accents as the same password (NFKC)", async () => {
    const hash = await hashPassword("Te Whānau-ā-Apanui FC", WEAK);
    const decomposed = "Te Whānau-ā-Apanui FC".normalize("NFD");
    expect((await verifyPassword(decomposed, hash)).ok).toBe(true);
  });

  it("rejects malformed or oversized stored hashes without throwing", async () => {
    for (const stored of [
      "",
      "bcrypt$x",
      "scrypt$abc$8$1$c2FsdA==$a2V5",
      "scrypt$1073741824$8$1$c2FsdA==$a2V5",
    ]) {
      expect((await verifyPassword("anything at all", stored)).ok).toBe(false);
    }
  });
});
