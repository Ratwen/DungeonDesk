import { execFileSync } from "node:child_process";
import {
  cpSync,
  readdirSync,
  mkdirSync,
  copyFileSync,
  mkdtempSync,
  readFileSync,
} from "node:fs";
import { relative, resolve, join } from "node:path";
const env = process.env,
  sdk = env.ANDROID_HOME || "",
  tools = env.DD_TOOLS || resolve(sdk, "build-tools/35.0.0"),
  platform = resolve(
    env.DD_PLATFORM || resolve(sdk, "platforms/android-35"),
    "android.jar",
  );
if (!env.DD_KEYSTORE || !env.DD_PASSWORD)
  throw Error("Set DD_KEYSTORE and DD_PASSWORD");
const bin = (name) => name + (process.platform === "win32" ? ".exe" : "");
const run = (exe, args, cwd) =>
  execFileSync(exe, args, { cwd, stdio: "inherit" });
const java = (name, ...args) =>
  run(env.JAVA_HOME ? join(env.JAVA_HOME, "bin", bin(name)) : bin(name), args);
mkdirSync("android/build", { recursive: true });
const root = mkdtempSync(resolve("android/build/tmp-")),
  path = (name) => join(root, name);
for (const name of ["classes", "dex", "res/drawable"])
  mkdirSync(path(name), { recursive: true });
const apk = resolve("android/build/DungeonDesk.apk"),
  unsigned = path("unsigned.apk");
copyFileSync("public/icon-192.png", path("res/drawable/icon.png"));
const tool = (name) => join(tools, bin(name));
const manifest = readFileSync("android/AndroidManifest.xml", "utf8");
if (
  !manifest.includes(
    'android:versionName="' +
      JSON.parse(readFileSync("package.json")).version +
      '"',
  ) ||
  manifest.includes("uses-permission")
)
  throw Error("Review version and permissions");
run(tool("aapt2"), ["compile", "--dir", path("res"), "-o", path("res.zip")]);
run(tool("aapt2"), [
  "link",
  "-o",
  unsigned,
  "-I",
  platform,
  "--manifest",
  resolve("android/AndroidManifest.xml"),
  path("res.zip"),
]);
// Keep portable ZIP separators even when building nested assets on Windows.
cpSync("dist", path("assets"), { recursive: true });
java("jar", "uf", unsigned, "-C", root, "assets");
java(
  "javac",
  "-encoding",
  "UTF-8",
  "--release",
  "8",
  "-cp",
  platform,
  "-d",
  path("classes"),
  "android/Desk.java",
);
java("jar", "cf", path("classes.jar"), "-C", path("classes"), ".");
java(
  "java",
  "-cp",
  join(tools, "lib/d8.jar"),
  "com.android.tools.r8.D8",
  "--min-api",
  "28",
  "--lib",
  platform,
  "--output",
  path("dex"),
  path("classes.jar"),
);
run(tool("aapt"), ["add", unsigned, "classes.dex"], path("dex"));
run(tool("zipalign"), ["-f", "4", unsigned, path("aligned.apk")]);
const sign = (...args) =>
  java("java", "-jar", join(tools, "lib/apksigner.jar"), ...args);
sign(
  "sign",
  "--ks",
  env.DD_KEYSTORE,
  "--ks-pass",
  "env:DD_PASSWORD",
  "--out",
  apk,
  path("aligned.apk"),
);
sign("verify", "--verbose", "--print-certs", apk);
run(tool("aapt"), ["dump", "permissions", apk]);
const entries = execFileSync(tool("aapt"), ["list", apk], {
  encoding: "utf8",
}).split(/\r?\n/);
for (const file of readdirSync("dist", {
  recursive: true,
  withFileTypes: true,
})) {
  if (file.isFile()) {
    const key =
      "assets/" +
      relative(resolve("dist"), resolve(file.parentPath, file.name)).replaceAll(
        "\\",
        "/",
      );
    if (!entries.includes(key)) throw Error("Missing packaged asset " + key);
  }
}
console.log(entries.join("\n"));
