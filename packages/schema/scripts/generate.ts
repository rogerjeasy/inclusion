// Code generation: one JSON Schema source -> types for TypeScript, Kotlin and Swift,
// so fact IDs and enums cannot drift between platforms (architecture §18.1).
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'json-schema-to-typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const schemasDir = join(root, 'schemas');
const outDir = join(root, 'generated', 'ts');

await mkdir(outDir, { recursive: true });
for (const file of (await readdir(schemasDir)).filter((f) => f.endsWith('.schema.json'))) {
  const schema = JSON.parse(await readFile(join(schemasDir, file), 'utf8'));
  const ts = await compile(schema, schema.title ?? file, {
    cwd: schemasDir,
    bannerComment: '/* generated: do not edit */',
  });
  await writeFile(join(outDir, file.replace('.schema.json', '.d.ts')), ts);
  console.log('ts    ', file);
}
// TODO: Kotlin generator -> apps/android/domain/src/main/kotlin/.../generated
// TODO: Swift generator  -> apps/ios/InclusionDomain/Sources/InclusionDomain/Generated
