// Does a built bundle carry any betting marker? Reads src/betting/markers.json (the same list scripts/flag-parity.mjs uses) and scans every
// file under the directory given. Prints each marker found and exits 1 if there is any; exits 0 (and says how many it checked) if none.
// app/scripts/stage_link.sh runs this on the bundle it has just built, and refuses to serve the bundle if it finds one.
//
//   node scripts/check-bundle-markers.mjs <build directory>
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dir = process.argv[2];
if (dir === undefined || !existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error("check-bundle-markers: give an existing build directory");
  process.exit(2);
}
const { markers } = JSON.parse(readFileSync(join(root, "src", "betting", "markers.json"), "utf8"));
if (!Array.isArray(markers) || markers.length === 0 || !markers.every((m) => typeof m === "string" && m.length > 0)) {
  console.error("check-bundle-markers: src/betting/markers.json has no usable markers");
  process.exit(2);
}
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const all = files(dir).filter((f) => /\.(js|css|html|json|map|webmanifest)$/.test(f));
if (all.length === 0) {
  console.error(`check-bundle-markers: no built files under ${dir}`);
  process.exit(2);
}
const text = all.map((f) => readFileSync(f, "utf8")).join("\n");
const found = markers.filter((m) => text.includes(m));
if (found.length > 0) {
  console.error(`check-bundle-markers: ${found.length.toString()} of ${markers.length.toString()} betting markers are in ${dir}:`);
  for (const m of found) console.error(`  ${JSON.stringify(m)}`);
  process.exit(1);
}
console.log(`check-bundle-markers: 0 of ${markers.length.toString()} betting markers in ${dir} (${all.length.toString()} files)`);
