import { decodeQR } from "qr/decode.js";

const SCAN_INTERVAL = 100;

// Shows the camera in `video` and reports every QR code it sees, repeats
// included. Returns a function that turns the camera off.
export async function startScan(
  video: HTMLVideoElement,
  onRead: (text: string) => void,
): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Exports are dense codes, so ask for more than the usual 640x480.
    video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  const stop = () => {
    clearInterval(timer);
    for (const track of stream.getTracks()) {
      track.stop();
    }
    video.srcObject = null;
  };

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const timer = setInterval(() => {
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0);
    let text: string;
    try {
      text = decodeQR(context.getImageData(0, 0, canvas.width, canvas.height));
    } catch {
      return; // No readable code in this frame.
    }
    onRead(text);
  }, SCAN_INTERVAL);

  // A camera facing the user is easier to aim at when it acts like a mirror.
  const facing = stream.getVideoTracks()[0]?.getSettings().facingMode;
  video.classList.toggle("mirrored", facing !== "environment");
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}
