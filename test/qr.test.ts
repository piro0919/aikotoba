import { encodeQR } from "qr";
import { decodeQR } from "qr/decode.js";
import { describe, expect, it } from "vitest";
import { parseQr } from "../src/qr";

const text = (value: string) => [...new TextEncoder().encode(value)];
const field = (number: number, bytes: number[]) => [(number << 3) | 2, bytes.length, ...bytes];
const int = (number: number, value: number) => [number << 3, value];
const SECRET = [0x66, 0x6f, 0x6f, 0x62, 0x61, 0x72];

function entry({ name = "me", issuer = "", algorithm = 1, digits = 1, type = 2 }) {
  return field(1, [
    ...field(1, SECRET),
    ...field(2, text(name)),
    ...field(3, text(issuer)),
    ...int(4, algorithm),
    ...int(5, digits),
    ...int(6, type),
  ]);
}

function migration(bytes: number[], escape: (value: string) => string = encodeURIComponent) {
  return `otpauth-migration://offline?data=${escape(btoa(String.fromCharCode(...bytes)))}`;
}

const base = { secretHex: "666f6f626172", digits: 6, period: 30, algorithm: "SHA-1" };

describe("parseQr", () => {
  it("reads a Google Authenticator export", () => {
    const result = parseQr(
      migration([
        ...entry({ name: "GitHub:me@example.com", issuer: "GitHub" }),
        ...entry({ name: "Slack: me" }),
        ...entry({ name: "あ", issuer: "日本語", algorithm: 2, digits: 2 }),
        ...entry({ type: 1 }),
        ...entry({ algorithm: 4 }),
        ...int(2, 1),
        ...int(3, 2),
        ...int(4, 1),
        // A negative int32 batch id takes ten bytes.
        ...[5 << 3, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01],
      ]),
    );
    expect(result?.accounts).toEqual([
      { ...base, issuer: "GitHub", account: "me@example.com" },
      { ...base, issuer: "Slack", account: "me" },
      { ...base, issuer: "日本語", account: "あ", digits: 8, algorithm: "SHA-256" },
    ]);
    expect(result?.skipped).toBe(2);
    expect(result?.batch).toMatchObject({ index: 1, size: 2 });
  });

  it("accepts Base64 with an unescaped plus", () => {
    const url = migration(entry({ name: "~~~>>>~~~" }), (value) => value);
    expect(url).toContain("+");
    expect(parseQr(url)?.accounts[0]?.account).toBe("~~~>>>~~~");
  });

  it("reads a site's setup code", () => {
    const result = parseQr("otpauth://totp/GitHub:me?secret=MZXW6YTBOI&issuer=GitHub");
    expect(result?.accounts).toEqual([{ ...base, issuer: "GitHub", account: "me" }]);
    expect(result?.batch.size).toBe(1);
  });

  it("returns null for anything else", () => {
    expect(parseQr("https://example.com")).toBeNull();
    expect(parseQr("otpauth-migration://offline?data=CgU")).toBeNull();
    expect(parseQr("otpauth-migration://offline?data=%%%")).toBeNull();
  });

  it("survives a round trip through a dense QR image", () => {
    const url = migration(Array.from({ length: 10 }, (_, i) => entry({ name: `user${i}@example.com`, issuer: "Example" })).flat());
    const rows = encodeQR(url, "raw", { scale: 4, border: 4 });
    const size = rows.length;
    const data = new Uint8Array(size * size * 4).fill(255);
    rows.forEach((row, y) => row.forEach((dark, x) => dark && data.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3)));
    expect(parseQr(decodeQR({ width: size, height: size, data }, { timeLimit: 1000 }))?.accounts).toHaveLength(10);
  });
});
