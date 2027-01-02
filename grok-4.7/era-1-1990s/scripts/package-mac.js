import {
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  cpSync,
  chmodSync,
} from "fs";
import { pipeline } from "stream/promises";
import { execSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import https from "https";
import http from "http";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const electronVersion = JSON.parse(readFileSync(path.join(root, "node_modules", "electron", "package.json"), "utf8")).version;
const appName = "Tank Wars Evolution (1990s)";
const zipName = "TankWarsEvolution-1990s-mac-arm64.zip";
const dist = path.join(root, "dist-mac");
const work = path.join(root, ".pack-mac");
const cacheZip = path.join(work, `electron-v${electronVersion}-darwin-arm64.zip`);

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(dest);
    const get = (u) => {
      const lib = u.startsWith("https") ? https : http;
      lib
        .get(u, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            get(res.headers.location);
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`Download failed ${res.statusCode} ${u}`));
            return;
          }
          res.pipe(file);
          file.on("finish", () => file.close(resolve));
        })
        .on("error", reject);
    };
    get(url);
  });
}

function walkEntries(dir, visit) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = lstatSync(full);
    visit(full, st);
    if (st.isDirectory()) walkEntries(full, visit);
  }
}

function rewriteAbsoluteSymlinks(appPath) {
  const root = path.resolve(appPath);
  walkEntries(root, (full, st) => {
    if (!st.isSymbolicLink()) return;
    const target = readlinkSync(full);
    if (!path.isAbsolute(target)) return;
    const resolved = path.resolve(target);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) {
      throw new Error(`Symlink escapes app bundle: ${full} -> ${target}`);
    }
    const relative = path.relative(path.dirname(full), resolved);
    rmSync(full);
    symlinkSync(relative, full);
  });
}

function assertPortableSymlinks(appPath) {
  const bad = [];
  walkEntries(appPath, (full, st) => {
    if (!st.isSymbolicLink()) return;
    const target = readlinkSync(full);
    if (path.isAbsolute(target) || target.includes("/workspace/") || target.includes(".pack-mac")) {
      bad.push(`${full} -> ${target}`);
    }
  });
  if (bad.length) {
    throw new Error(`App still has non-portable symlinks:\n${bad.join("\n")}`);
  }
}

function slimMacApp(appPath) {
  const fwRes = path.join(appPath, "Contents", "Frameworks", "Electron Framework.framework", "Versions", "A", "Resources");
  const appRes = path.join(appPath, "Contents", "Resources");
  for (const dir of [fwRes, appRes]) {
    if (!existsSync(dir)) continue;
    for (const name of execSync(`ls "${dir}"`).toString().split("\n")) {
      if (name.endsWith(".lproj") && name !== "en.lproj") {
        rmSync(path.join(dir, name), { recursive: true, force: true });
      }
    }
  }
  const libs = path.join(appPath, "Contents", "Frameworks", "Electron Framework.framework", "Versions", "A", "Libraries");
  rmSync(path.join(libs, "libvk_swiftshader.dylib"), { force: true });
  rmSync(path.join(libs, "vk_swiftshader_icd.json"), { force: true });
}

function patchPlist(plistPath) {
  let xml = readFileSync(plistPath, "utf8");
  xml = xml.replace(/<key>CFBundleDisplayName<\/key>\s*<string>[^<]*<\/string>/, `<key>CFBundleDisplayName</key>\n\t<string>${appName}</string>`);
  xml = xml.replace(/<key>CFBundleName<\/key>\s*<string>[^<]*<\/string>/, `<key>CFBundleName</key>\n\t<string>${appName}</string>`);
  xml = xml.replace(/<key>CFBundleIdentifier<\/key>\s*<string>[^<]*<\/string>/, `<key>CFBundleIdentifier</key>\n\t<string>com.tankwars.evolution.era1</string>`);
  if (!xml.includes("CFBundleDisplayName")) {
    xml = xml.replace("</dict>", `\t<key>CFBundleDisplayName</key>\n\t<string>${appName}</string>\n</dict>`);
  }
  xml = xml.replace(/<key>LSMinimumSystemVersion<\/key>\s*<string>[^<]*<\/string>/, `<key>LSMinimumSystemVersion</key>\n\t<string>12.0</string>`);
  writeFileSync(plistPath, xml);
}

async function main() {
  mkdirSync(work, { recursive: true });
  mkdirSync(dist, { recursive: true });
  if (!existsSync(cacheZip)) {
    const url = `https://github.com/electron/electron/releases/download/v${electronVersion}/electron-v${electronVersion}-darwin-arm64.zip`;
    console.log("Downloading", url);
    await download(url, cacheZip);
  }
  const extract = path.join(work, "electron");
  rmSync(extract, { recursive: true, force: true });
  mkdirSync(extract, { recursive: true });
  execSync(`unzip -q -o "${cacheZip}" -d "${extract}"`);
  const srcApp = path.join(extract, "Electron.app");
  const destApp = path.join(dist, `${appName}.app`);
  rmSync(destApp, { recursive: true, force: true });
  // cp -a keeps the relative framework symlinks that macOS dyld needs.
  // Node cpSync rewrites those links to absolute Linux pack paths.
  execSync(`cp -a "${srcApp}" "${destApp}"`);
  const resources = path.join(destApp, "Contents", "Resources");
  const appDir = path.join(resources, "app");
  rmSync(path.join(resources, "default_app.asar"), { force: true });
  mkdirSync(appDir, { recursive: true });
  cpSync(path.join(root, "src"), path.join(appDir, "src"), { recursive: true });
  cpSync(path.join(root, "electron"), path.join(appDir, "electron"), { recursive: true });
  writeFileSync(
    path.join(appDir, "package.json"),
    JSON.stringify({ name: "tank-wars-evolution-1990s", version: "1.0.0", main: "electron/main.js" }, null, 2),
  );
  patchPlist(path.join(destApp, "Contents", "Info.plist"));
  const macBin = path.join(destApp, "Contents", "MacOS", "Electron");
  if (existsSync(macBin)) chmodSync(macBin, 0o755);
  slimMacApp(destApp);
  rewriteAbsoluteSymlinks(destApp);
  assertPortableSymlinks(destApp);
  const zipPath = path.join(dist, zipName);
  rmSync(zipPath, { force: true });
  execSync(`cd "${dist}" && zip -9qry "${zipName}" "${appName}.app"`);
  const stat = execSync(`stat -c %s "${zipPath}"`).toString().trim();
  console.log("Wrote", destApp);
  console.log("Wrote", zipPath, "bytes", stat);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
