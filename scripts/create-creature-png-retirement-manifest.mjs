#!/usr/bin/env node

import { verifyBackup } from "./lib/backup.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { createCreaturePngRetirementManifest } from "./lib/creature-png-retirement.mjs";

const [backupArgument, conversionManifestArgument, outputArgument] = process.argv.slice(2);
if (!backupArgument || !conversionManifestArgument || !outputArgument) {
  console.error("Usage: node scripts/create-creature-png-retirement-manifest.mjs backup-directory conversion-manifest.json output.json");
  process.exit(1);
}

const backupDirectory = resolve(backupArgument);
const conversionManifestPath = resolve(conversionManifestArgument);
const outputPath = resolve(outputArgument);
await verifyBackup(backupDirectory);
const manifest = await createCreaturePngRetirementManifest({ backupDirectory, conversionManifestPath });
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600, flag: "wx" });
console.log(`Wrote ${manifest.totals.candidateCount} retirement candidates to ${outputPath}.`);
console.log(`Original bytes: ${manifest.totals.originalBytes}; replacement bytes: ${manifest.totals.replacementBytes}.`);
