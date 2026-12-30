import { decodeQR, type FinderPoints } from "qr/decode.js";
import { parseQr } from "./qr";

// The library gives up after one 60-FPS frame by default. A single screenshot
// can take longer than a camera frame.
const TIME_LIMIT = 500;

// The library throws on anything larger, which a maximized 5K window is.
const MAX_SIDE = 4096;

// The library reads one code at a time, and a page may also show others, such
// as a link to an app store.
const MAX_CODES = 5;

// Reads a setup QR code shown in the active tab. Returns null when there is
// none, or when the tab can't be captured.
export async function readPageQr(): Promise<string | null> {
  try {
    const image = new Image();
    image.src = await browser.tabs.captureVisibleTab();
    await image.decode();

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.floor(image.naturalWidth * scale);
    canvas.height = Math.floor(image.naturalHeight * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    for (let i = 0; i < MAX_CODES; i++) {
      let box: FinderPoints["boundingBox"] | undefined;
      // Throws once no code is left.
      const text = decodeQR(context.getImageData(0, 0, canvas.width, canvas.height), {
        timeLimit: TIME_LIMIT,
        pointsOnDetect: (points) => {
          box = points.boundingBox;
        },
      });
      if (parseQr(text)) {
        return text;
      }
      if (!box) {
        return null;
      }
      // Paint over the unrelated code and look for another.
      context.fillRect(box.x, box.y, box.width, box.height);
    }
    return null;
  } catch {
    return null;
  }
}
