// @vitest-environment happy-dom
import { encodeQR } from "qr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readPageQr } from "../src/page-qr";
import { savePendingQr, takePendingQr } from "../src/storage";

const SETUP = "otpauth://totp/GitHub:me?secret=MZXW6YTBOI&issuer=GitHub";
const STORE = "https://apps.apple.com/app/id388497605";

interface Code {
  text: string;
  x: number;
  y: number;
  scale: number;
}

// Stands in for the captured tab and a canvas: a dark page with QR codes on it.
function showPage(codes: Code[], width = 1440, height = 900) {
  const canvas = { width: 0, height: 0 };
  let data = new Uint8ClampedArray();
  const fill = (x: number, y: number, w: number, h: number, value: number) => {
    for (let row = Math.max(0, Math.floor(y)); row < Math.min(canvas.height, y + h); row++) {
      const start = row * canvas.width + Math.max(0, Math.floor(x));
      const end = row * canvas.width + Math.min(canvas.width, Math.ceil(x + w));
      for (let i = start; i < end; i++) {
        data.fill(value, i * 4, i * 4 + 3);
      }
    }
  };
  vi.stubGlobal("browser", { tabs: { captureVisibleTab: async () => "data:image/png;base64," } });
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      naturalWidth = width;
      naturalHeight = height;
      async decode() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return {
      drawImage: (_image: unknown, _x: number, _y: number, w: number, h: number) => {
        canvas.width = this.width;
        canvas.height = this.height;
        data = new Uint8ClampedArray(this.width * this.height * 4).fill(20);
        for (const { text, x, y, scale } of codes) {
          const px = (scale * w) / width;
          const py = (scale * h) / height;
          encodeQR(text, "raw", { border: 2 }).forEach((row, j) =>
            row.forEach((dark, i) =>
              fill((x * w) / width + i * px, (y * h) / height + j * py, px, py, dark ? 0 : 255),
            ),
          );
        }
      },
      fillRect: (x: number, y: number, w: number, h: number) => fill(x, y, w, h, 0),
      getImageData: () => ({ ...canvas, data }),
    } as unknown as RenderingContext;
  } as never);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("readPageQr", () => {
  it("finds a setup code on the page", async () => {
    showPage([{ text: SETUP, x: 300, y: 600, scale: 4 }]);
    expect(await readPageQr()).toBe(SETUP);
  });

  it("finds it among other QR codes, wherever they are", async () => {
    const spots = [
      { x: 100, y: 100, scale: 8 },
      { x: 600, y: 400, scale: 4 },
      { x: 1000, y: 600, scale: 6 },
    ];
    for (const spot of spots) {
      showPage(spots.map((other) => ({ ...other, text: other === spot ? SETUP : STORE })));
      expect(await readPageQr()).toBe(SETUP);
    }
  });

  it("reads a window larger than the decoder accepts", async () => {
    showPage([{ text: SETUP, x: 3000, y: 1500, scale: 8 }], 5120, 2700);
    expect(await readPageQr()).toBe(SETUP);
  });

  it("ignores pages without a setup code", async () => {
    showPage([{ text: STORE, x: 300, y: 600, scale: 4 }]);
    expect(await readPageQr()).toBeNull();
    showPage([]);
    expect(await readPageQr()).toBeNull();
  });

  it("returns null when the tab can't be captured", async () => {
    vi.stubGlobal("browser", { tabs: { captureVisibleTab: () => Promise.reject(new Error("denied")) } });
    expect(await readPageQr()).toBeNull();
  });
});

describe("takePendingQr", () => {
  it("hands the code over once", async () => {
    const session = new Map<string, unknown>();
    vi.stubGlobal("browser", {
      storage: {
        session: {
          set: async (items: object) => Object.entries(items).forEach(([k, v]) => session.set(k, v)),
          get: async (key: string) => ({ [key]: session.get(key) }),
          remove: async (key: string) => void session.delete(key),
        },
      },
    });
    await savePendingQr(SETUP);
    expect(await takePendingQr()).toBe(SETUP);
    expect(await takePendingQr()).toBeNull();
  });
});
