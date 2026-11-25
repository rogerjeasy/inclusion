// Writes the E3 tasks a native on-device runner answers (inclusion-device-tasks-1, harness/deviceTasks.ts):
// every judge batch of the app's pipeline and, for every question, the audit task it may need.
//   pnpm --filter @inclusion/eval exec tsx scripts/export-device-tasks.ts --out <tasks.json> [--backend apple-foundation-models]
// The iOS runner (apps/ios/InclusionInfra, DeviceRunE3) reads the file and writes an
// inclusion-device-run-1 file for run-eval.ts --backend device --import. Synthetic patients only.
import { writeFileSync } from 'node:fs';
import { E3_BENCHMARK } from '../harness/benchmarks.ts';
import { DEVICE_BACKENDS, type DeviceBackendId } from '../harness/device.ts';
import { deviceTasks } from '../harness/deviceTasks.ts';

const args = process.argv.slice(2);
const value = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const out = value('--out');
const backend = (value('--backend') ?? 'apple-foundation-models') as DeviceBackendId;
if (!out || !DEVICE_BACKENDS.includes(backend)) {
  console.error(
    `usage: export-device-tasks.ts --out <tasks.json> [--backend ${DEVICE_BACKENDS.join('|')}]`,
  );
  process.exit(2);
}
const tasks = deviceTasks(E3_BENCHMARK, backend);
writeFileSync(out, `${JSON.stringify(tasks, null, 2)}\n`);
const audits = tasks.batches.reduce((n, b) => n + b.audits.length, 0);
console.log(
  `${tasks.benchmark} for ${backend}: ${tasks.batches.length} judge batches, ${audits} possible audits -> ${out}`,
);
