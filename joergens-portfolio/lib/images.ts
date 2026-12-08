import fs from "fs";
import path from "path";
import sizeOf from "image-size";

export interface SizedImage {
  src: string;
  width: number;
  height: number;
}

const cache = new Map<string, SizedImage>();

// Reads the pixel size of an image in /public at build time so pages can
// lay out images at their real aspect ratio. EXIF rotation is respected.
export function sized(src: string): SizedImage {
  const hit = cache.get(src);
  if (hit) return hit;
  let result: SizedImage = { src, width: 4, height: 3 };
  try {
    const file = path.join(process.cwd(), "public", decodeURI(src));
    const dim = sizeOf(fs.readFileSync(file));
    if (dim.width && dim.height) {
      const rotated = dim.orientation !== undefined && dim.orientation >= 5;
      result = rotated
        ? { src, width: dim.height, height: dim.width }
        : { src, width: dim.width, height: dim.height };
    }
  } catch {
    // fall back to 4:3
  }
  cache.set(src, result);
  return result;
}
