// Code generation: one JSON Schema source -> TypeScript declarations and the Kotlin and Swift
// fact catalogs (architecture §18.1).
// All three engines derive their fact catalog from facts-onc-1, so fact IDs and enums
// cannot drift between platforms.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, type JSONSchema } from 'json-schema-to-typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const schemasDir = join(root, 'schemas');
const outDir = join(root, 'generated', 'ts');

type Node = { [k: string]: unknown };
const files = (await readdir(schemasDir)).filter((f) => f.endsWith('.schema.json')).sort();
const sources = new Map<string, Node>();
for (const f of files)
  sources.set(f, JSON.parse(await readFile(join(schemasDir, f), 'utf8')) as Node);

const prefixOf = (file: string): string =>
  file.replace('.schema.json', '').replace(/[^a-z0-9]+/gi, '_');

/**
 * Inlines cross-file refs (`predicates-1.schema.json#/$defs/x`) as local `$defs` entries named
 * `<file>_<def>`, following refs inside imported definitions against their own file, and drops
 * `$id`, because the ref parser cannot resolve the unserved https `$id` URLs.
 */
function bundle(file: string): Node {
  const imported = new Map<string, Node>();
  const rewrite = (node: unknown, owner: string): unknown => {
    if (Array.isArray(node)) return node.map((n) => rewrite(n, owner));
    if (typeof node !== 'object' || node === null) return node;
    const out: Node = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === '$ref' && typeof v === 'string') {
        const [target, pointer = ''] = v.split('#');
        const targetFile = target === '' ? owner : (target as string);
        const name = pointer.replace(/^\/\$defs\//, '');
        if (targetFile === file) {
          out[k] = `#${pointer}`;
        } else {
          const key = `${prefixOf(targetFile)}_${name}`;
          if (!imported.has(key)) {
            const defs = (sources.get(targetFile)?.$defs ?? {}) as Node;
            imported.set(key, {});
            imported.set(key, rewrite(defs[name], targetFile) as Node);
          }
          out[k] = `#/$defs/${key}`;
        }
      } else if (k !== '$id') {
        out[k] = rewrite(v, owner);
      }
    }
    return out;
  };
  const schema = rewrite(sources.get(file), file) as Node;
  const defs = { ...((schema.$defs as Node | undefined) ?? {}), ...Object.fromEntries(imported) };
  return { ...schema, $defs: defs };
}

await mkdir(outDir, { recursive: true });
for (const file of files) {
  const schema = bundle(file);
  const ts = await compile(schema as JSONSchema, (schema.title as string | undefined) ?? file, {
    cwd: schemasDir,
    bannerComment: '/* generated from packages/schema/schemas: do not edit */',
    additionalProperties: false,
    unreachableDefinitions: false,
  });
  await writeFile(join(outDir, file.replace('.schema.json', '.d.ts')), ts);
  console.log('ts    ', file);
}

// ---------- Fact catalog for the Kotlin and Swift engines ----------
// The same derivation as apps/web/src/domain/engine/catalog.ts, emitted as native source so
// no engine keeps its own copy of facts-onc-1.

interface CatalogEntry {
  id: string;
  n: number;
  area: string;
  kind: 'integer' | 'number' | 'enum' | 'boolean' | 'date' | 'set';
  domain: string[];
  minimum: number | null;
  maximum: number | null;
  unit: string | null;
  step: number;
  maxAgeMonths: number | null;
  deidName: string | null;
  implies: [string, string[]][];
  qualifiers: string[];
}

function catalog(): CatalogEntry[] {
  const facts = sources.get('facts-onc-1.schema.json') as {
    properties: Record<
      string,
      { 'x-fact': Node; properties: { value: Node; qualifier?: { enum: string[] } } }
    >;
  };
  const out = Object.entries(facts.properties).map(([id, p]): CatalogEntry => {
    const x = p['x-fact'] as {
      n: number;
      area: string;
      unit?: string;
      step?: number;
      maxAgeMonths?: number;
      deidName?: string;
      implies?: Record<string, string[]>;
    };
    const v = p.properties.value as {
      type?: string;
      format?: string;
      enum?: string[];
      minimum?: number;
      maximum?: number;
      items?: { enum?: string[] };
    };
    const kind =
      v.type === 'array'
        ? 'set'
        : v.type === 'integer'
          ? 'integer'
          : v.type === 'number'
            ? 'number'
            : v.type === 'boolean'
              ? 'boolean'
              : v.type === 'string' && v.format === 'date'
                ? 'date'
                : 'enum';
    return {
      id,
      n: x.n,
      area: x.area,
      kind,
      domain: kind === 'set' ? (v.items?.enum ?? []) : (v.enum ?? []),
      minimum: v.minimum ?? null,
      maximum: v.maximum ?? null,
      unit: x.unit ?? null,
      step: x.step ?? 1,
      maxAgeMonths: x.maxAgeMonths ?? null,
      deidName: x.deidName ?? null,
      implies: Object.entries(x.implies ?? {}),
      qualifiers: p.properties.qualifier?.enum ?? [],
    };
  });
  return out.sort((a, b) => a.n - b.n);
}

const q = (s: string): string => JSON.stringify(s);
const num = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

function kotlinSource(entries: CatalogEntry[]): string {
  const opt = (v: string | null): string => (v === null ? 'null' : q(v));
  const optNum = (v: number | null): string => (v === null ? 'null' : num(v));
  const list = (xs: string[]): string => `listOf(${xs.map(q).join(', ')})`;
  const rows = entries.map(
    (e) =>
      `        FactDef(${q(e.id)}, ${e.n}, ${q(e.area)}, FactKind.${e.kind.toUpperCase()}, ${list(e.domain)}, ` +
      `${optNum(e.minimum)}, ${optNum(e.maximum)}, ${opt(e.unit)}, ${num(e.step)}, ${e.maxAgeMonths ?? 'null'}, ` +
      `${opt(e.deidName)}, mapOf(${e.implies.map(([k, v]) => `${q(k)} to ${list(v)}`).join(', ')}), ${list(e.qualifiers)}),`,
  );
  return `// generated from packages/schema/schemas/facts-onc-1.schema.json by \`pnpm schema:generate\`: do not edit
package app.inclusion.domain.generated

enum class FactKind { INTEGER, NUMBER, ENUM, BOOLEAN, DATE, SET }

/** One facts-onc-1 fact. See apps/web/src/domain/engine/catalog.ts for each field's meaning. */
data class FactDef(
    val id: String,
    val n: Int,
    val area: String,
    val kind: FactKind,
    val domain: List<String>,
    val minimum: Double?,
    val maximum: Double?,
    val unit: String?,
    val step: Double,
    val maxAgeMonths: Int?,
    val deidName: String?,
    val implies: Map<String, List<String>>,
    val qualifiers: List<String>,
)

/** Every fact of facts-onc-1, in summary-line order. */
object FactsOnc1 {
    val facts: List<FactDef> = listOf(
${rows.join('\n')}
    )
}
`;
}

function swiftSource(entries: CatalogEntry[]): string {
  const opt = (v: string | null): string => (v === null ? 'nil' : q(v));
  const optNum = (v: number | null): string => (v === null ? 'nil' : num(v));
  const list = (xs: string[]): string => `[${xs.map(q).join(', ')}]`;
  const map = (xs: [string, string[]][]): string =>
    xs.length === 0 ? '[:]' : `[${xs.map(([k, v]) => `${q(k)}: ${list(v)}`).join(', ')}]`;
  const rows = entries.map(
    (e) =>
      `    FactDef(id: ${q(e.id)}, n: ${e.n}, area: ${q(e.area)}, kind: .${e.kind}, domain: ${list(e.domain)}, ` +
      `minimum: ${optNum(e.minimum)}, maximum: ${optNum(e.maximum)}, unit: ${opt(e.unit)}, step: ${num(e.step)}, ` +
      `maxAgeMonths: ${e.maxAgeMonths ?? 'nil'}, deidName: ${opt(e.deidName)}, implies: ${map(e.implies)}, qualifiers: ${list(e.qualifiers)}),`,
  );
  return `// generated from packages/schema/schemas/facts-onc-1.schema.json by \`pnpm schema:generate\`: do not edit

public enum FactKind: String, Sendable { case integer, number, \`enum\`, boolean, date, set }

/// One facts-onc-1 fact. See apps/web/src/domain/engine/catalog.ts for each field's meaning.
public struct FactDef: Sendable, Equatable {
    public let id: String
    public let n: Int
    public let area: String
    public let kind: FactKind
    public let domain: [String]
    public let minimum: Double?
    public let maximum: Double?
    public let unit: String?
    public let step: Double
    public let maxAgeMonths: Int?
    public let deidName: String?
    public let implies: [String: [String]]
    public let qualifiers: [String]
}

/// Every fact of facts-onc-1, in summary-line order.
public let factsOnc1: [FactDef] = [
${rows.join('\n')}
]
`;
}

const entries = catalog();
const kotlinOut = join(
  root,
  '..',
  '..',
  'apps',
  'android',
  'domain',
  'src',
  'main',
  'kotlin',
  'app',
  'inclusion',
  'domain',
  'generated',
);
const swiftOut = join(
  root,
  '..',
  '..',
  'apps',
  'ios',
  'InclusionDomain',
  'Sources',
  'InclusionDomain',
  'Generated',
);
await mkdir(kotlinOut, { recursive: true });
await mkdir(swiftOut, { recursive: true });
await writeFile(join(kotlinOut, 'FactsOnc1.kt'), kotlinSource(entries));
await writeFile(join(swiftOut, 'FactsOnc1.swift'), swiftSource(entries));
console.log('kotlin FactsOnc1.kt');
console.log('swift  FactsOnc1.swift');
