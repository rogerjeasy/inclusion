// Report Snap word positions (REC-08) with the browser's Shape Detection API (`TextDetector`): the
// operating system's own text recognition, on this device, with no download and no network. Where
// the browser has no text detector the app still shows each quote, just not marked on the photo.
import type { PhotoWords, TextLocatorPort } from '../../application';
import { splitLine } from '../../records/notes/locate';

interface DetectedText {
  readonly rawValue: string;
  readonly boundingBox: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}
type TextDetectorCtor = new () => { detect(source: ImageBitmapSource): Promise<DetectedText[]> };

export function createTextLocator(): TextLocatorPort {
  return {
    async read(image): Promise<PhotoWords | null> {
      const Detector = (globalThis as { TextDetector?: TextDetectorCtor }).TextDetector;
      if (!Detector || typeof createImageBitmap !== 'function') return null;
      try {
        const bitmap = await createImageBitmap(image);
        const found = await new Detector().detect(bitmap);
        const words = found.flatMap((d) =>
          splitLine(d.rawValue, {
            x: d.boundingBox.x,
            y: d.boundingBox.y,
            w: d.boundingBox.width,
            h: d.boundingBox.height,
          }),
        );
        const size = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return { ...size, words };
      } catch {
        return null; // detector not usable on this device (e.g. no OS text recognition)
      }
    },
  };
}
