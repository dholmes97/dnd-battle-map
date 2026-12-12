import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { fileURLToPath } from "node:url";

export async function sha256File(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function verifyBackup(path) {
  const verifier = fileURLToPath(new URL("../verify-production-backup.mjs", import.meta.url));
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [verifier, path], { stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolvePromise() : reject(new Error(`Backup verification failed with exit code ${code}.`)));
  });
}
