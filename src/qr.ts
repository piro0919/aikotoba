import type { Account } from "./account";
import { parseOtpauthLines, toAccount, type ParseResult } from "./backup";

export interface QrResult extends ParseResult {
  // Google Authenticator splits a large export over several codes.
  batch: { id: string; index: number; size: number };
}

const MIGRATION_ALGORITHMS: Record<number, string> = { 0: "SHA1", 1: "SHA1", 2: "SHA256", 3: "SHA512" };
const MIGRATION_DIGITS: Record<number, number> = { 0: 6, 1: 6, 2: 8 };
const MIGRATION_TYPE_TOTP = 2;

type Field = { number: number; value: bigint | Uint8Array };

// Just enough protobuf for the export: varints and length-delimited fields.
function readFields(bytes: Uint8Array): Field[] {
  const fields: Field[] = [];
  let position = 0;

  const varint = (): bigint => {
    let value = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      const byte = bytes[position++];
      if (byte === undefined) {
        break;
      }
      value |= BigInt(byte & 0x7f) << shift;
      if (byte < 0x80) {
        return value;
      }
    }
    throw new Error("Invalid varint");
  };

  while (position < bytes.length) {
    const tag = Number(varint());
    const wireType = tag & 7;
    if (wireType === 0) {
      fields.push({ number: tag >>> 3, value: varint() });
    } else if (wireType === 2) {
      const end = Number(varint()) + position;
      if (end > bytes.length) {
        throw new Error("Truncated field");
      }
      fields.push({ number: tag >>> 3, value: bytes.subarray(position, end) });
      position = end;
    } else {
      throw new Error(`Unsupported wire type: ${wireType}`);
    }
  }
  return fields;
}

function pick(fields: Field[]) {
  const find = (number: number) => fields.find((field) => field.number === number)?.value;
  return {
    int: (number: number, fallback = 0): number => {
      const value = find(number);
      return typeof value === "bigint" ? Number(value) : fallback;
    },
    bytes: (number: number): Uint8Array => {
      const value = find(number);
      return value instanceof Uint8Array ? value : new Uint8Array();
    },
  };
}

function parseMigrationEntry(bytes: Uint8Array): Omit<Account, "id"> | null {
  const entry = pick(readFields(bytes));
  if (entry.int(6) !== MIGRATION_TYPE_TOTP) {
    return null;
  }
  const algorithm = MIGRATION_ALGORITHMS[entry.int(4)];
  const digits = MIGRATION_DIGITS[entry.int(5)];
  if (!algorithm || !digits) {
    return null;
  }

  const decoder = new TextDecoder();
  let account = decoder.decode(entry.bytes(2));
  let issuer = decoder.decode(entry.bytes(3));
  // The name may repeat the issuer as "Issuer:account".
  const separator = account.indexOf(":");
  if (separator !== -1) {
    const prefix = account.slice(0, separator).trim();
    if (issuer === "" || issuer === prefix) {
      issuer = prefix;
      account = account.slice(separator + 1).trim();
    }
  }

  const secret = Array.from(entry.bytes(1), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return toAccount("hex", secret, { issuer, account, digits, algorithm });
}

function parseMigration(text: string): QrResult {
  // An unescaped "+" in the Base64 comes back from searchParams as a space.
  const data = new URL(text).searchParams.get("data")?.replace(/ /g, "+") ?? "";
  const fields = readFields(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)));
  const payload = pick(fields);

  const accounts: Omit<Account, "id">[] = [];
  let skipped = 0;
  for (const { number, value } of fields) {
    if (number !== 1 || !(value instanceof Uint8Array)) {
      continue;
    }
    const account = parseMigrationEntry(value);
    if (account) {
      accounts.push(account);
    } else {
      skipped++;
    }
  }
  return {
    accounts,
    skipped,
    batch: { id: String(payload.int(5)), index: payload.int(4), size: Math.max(1, payload.int(3, 1)) },
  };
}

// Reads a site's setup code or a Google Authenticator export. Returns null for
// any other QR code.
export function parseQr(text: string): QrResult | null {
  if (text.startsWith("otpauth://")) {
    return { ...parseOtpauthLines(text), batch: { id: text, index: 0, size: 1 } };
  }
  if (text.startsWith("otpauth-migration://")) {
    try {
      return parseMigration(text);
    } catch {
      return null;
    }
  }
  return null;
}
