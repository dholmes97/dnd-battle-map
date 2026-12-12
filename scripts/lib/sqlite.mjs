import { spawn } from "node:child_process";

export function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export function sqlite(args, input = null) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("sqlite3", args, { stdio: [input === null ? "ignore" : "pipe", "pipe", "pipe"] });
    const stdout = [];
    const stderr = [];
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", reject);
    if (input !== null) child.stdin.end(input);
    child.on("close", (code) => {
      if (code === 0) resolvePromise(Buffer.concat(stdout).toString("utf8"));
      else reject(new Error(`sqlite3 failed (${code}): ${Buffer.concat(stderr).toString("utf8").trim()}`));
    });
  });
}
