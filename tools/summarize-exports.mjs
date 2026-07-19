import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { summarizeExperiment } from "../src/core.js";

const inputs = process.argv.slice(2);

if (inputs.length === 0) {
  console.error("사용법: node tools/summarize-exports.mjs <export.json 또는 디렉터리> [...]");
  process.exitCode = 1;
} else {
  const files = (await Promise.all(inputs.map(collectJsonFiles))).flat();
  const payloads = await Promise.all(
    files.map(async (file) => JSON.parse(await readFile(file, "utf8"))),
  );
  const metrics = summarizeExperiment(payloads);
  const verdict = {
    sample: {
      participants: metrics.participants,
      target: 20,
      pass: metrics.participants >= 20,
    },
    firstAnswerRate: threshold(metrics.firstAnswerRate, 0.8),
    completionRate: threshold(metrics.completedRate, 0.65),
    repeatParticipantRate: threshold(metrics.repeatParticipantRate, 0.3),
    shareRate: threshold(metrics.shareRate, 0.08),
    medianCompletionSeconds: {
      value: metrics.medianCompletionSeconds,
      targetMax: 90,
      pass:
        metrics.medianCompletionSeconds !== null && metrics.medianCompletionSeconds <= 90,
    },
  };

  console.log(JSON.stringify({ files, metrics, verdict }, null, 2));
}

async function collectJsonFiles(input) {
  const resolved = path.resolve(input);
  const metadata = await stat(resolved);

  if (metadata.isFile()) {
    return resolved.endsWith(".json") ? [resolved] : [];
  }

  const entries = await readdir(resolved, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => path.join(resolved, entry.name))
    .sort();
}

function threshold(value, target) {
  return { value, target, pass: value >= target };
}
