// Writes lib/image-sizes.json: pixel size of every image in public/images,
// so pages can lay images out at their real aspect ratio without reading
// files at runtime. Runs before `dev` and `build`.
const fs = require("fs");
const path = require("path");
const sizeOf = require("image-size");

const root = path.join(__dirname, "..", "public");
const out = {};

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(jpe?g|png|gif|webp|avif)$/i.test(entry.name)) {
      try {
        const d = sizeOf(fs.readFileSync(full));
        const rotated = d.orientation !== undefined && d.orientation >= 5;
        const src = "/" + path.relative(root, full).split(path.sep).join("/");
        out[src] = rotated ? [d.height, d.width] : [d.width, d.height];
      } catch (e) {
        console.warn("image-sizes: skipped", full, e.message);
      }
    }
  }
}

walk(path.join(root, "images"));
fs.writeFileSync(path.join(__dirname, "..", "lib", "image-sizes.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`image-sizes: ${Object.keys(out).length} images`);
