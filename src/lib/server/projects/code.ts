import { randomInt } from "node:crypto";

/** Letters and digits that can't be mistaken for each other (no 0/o, 1/l/i). */
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const LENGTH = 10;

/** Short random code used in project URLs (/p/k7m2x9qahd). ~8e14 possibilities, so codes can't be guessed. */
export function newProjectCode(): string {
  let s = "";
  for (let i = 0; i < LENGTH; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Shape check before touching the database. Older projects were backfilled with hex codes. */
export const PROJECT_CODE = /^[0-9a-z]{8,16}$/;
