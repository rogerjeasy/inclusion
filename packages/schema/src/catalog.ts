// The facts-onc-1 catalog, read from the shared JSON Schema (the single source of truth, G8).
// Shared by every TypeScript consumer: the web engine and the compiler console.
// Value types, enum domains and bounds come from each fact's `value` schema; engine metadata
// (line number, unit, step, freshness, de-identified name, implications) from `x-fact`.
import factsSchema from '../schemas/facts-onc-1.schema.json' with { type: 'json' };

export type FactKind = 'integer' | 'number' | 'enum' | 'boolean' | 'date' | 'set';

export interface FactDef {
  readonly id: string;
  /** Stable line number in the de-identified summary (`F{n}`). */
  readonly n: number;
  readonly area: string;
  readonly kind: FactKind;
  /** Enum values, or the members of a set fact, in schema order. */
  readonly domain: readonly string[];
  readonly minimum: number | null;
  readonly maximum: number | null;
  readonly unit: string | null;
  /** One unit of the fact, used by One Fact Away to probe either side of a threshold. */
  readonly step: number;
  /** Values older than this evaluate as unknown. */
  readonly maxAgeMonths: number | null;
  /** Date facts appear in the summary only as whole months since the date, under this name. */
  readonly deidName: string | null;
  /** Set facts: members that imply others (PLATINUM implies CHEMOTHERAPY). */
  readonly implies: Readonly<Record<string, readonly string[]>>;
  /** The closed list of qualifiers the summary may show (for example `IHC 1+`). */
  readonly qualifiers: readonly string[];
}

interface ValueSchema {
  readonly type?: string;
  readonly format?: string;
  readonly enum?: readonly string[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly items?: { readonly enum?: readonly string[] };
}

interface XFact {
  readonly n: number;
  readonly area: string;
  readonly unit?: string;
  readonly step?: number;
  readonly maxAgeMonths?: number;
  readonly deidName?: string;
  readonly implies?: Readonly<Record<string, readonly string[]>>;
}

interface PropertySchema {
  readonly 'x-fact': XFact;
  readonly properties: {
    readonly value: ValueSchema;
    readonly qualifier?: { readonly enum?: readonly string[] };
  };
}

function kindOf(id: string, v: ValueSchema): FactKind {
  if (v.type === 'array') return 'set';
  if (v.type === 'integer') return 'integer';
  if (v.type === 'number') return 'number';
  if (v.type === 'boolean') return 'boolean';
  if (v.type === 'string' && v.format === 'date') return 'date';
  if (v.enum) return 'enum';
  throw new Error(`facts-onc-1: cannot determine the kind of ${id}`);
}

function buildCatalog(): ReadonlyMap<string, FactDef> {
  const props = factsSchema.properties as unknown as Readonly<Record<string, PropertySchema>>;
  const defs: FactDef[] = Object.entries(props).map(([id, p]) => {
    const x = p['x-fact'];
    const v = p.properties.value;
    const kind = kindOf(id, v);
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
      implies: x.implies ?? {},
      qualifiers: p.properties.qualifier?.enum ?? [],
    };
  });
  defs.sort((a, b) => a.n - b.n);
  return new Map(defs.map((d) => [d.id, d]));
}

/** All facts of facts-onc-1, keyed by ID, iterated in summary-line order. */
export const FACTS: ReadonlyMap<string, FactDef> = buildCatalog();

export function factDef(id: string): FactDef | undefined {
  return FACTS.get(id);
}

/** Therapy classes whose start also resets the last-chemotherapy date (Door Check). */
export function isChemotherapyClass(member: string): boolean {
  return expandSet('prior_therapy_classes', [member]).includes('CHEMOTHERAPY');
}

/** The closure of a set fact's members under `implies`, in schema order. */
export function expandSet(id: string, members: readonly string[]): readonly string[] {
  const def = FACTS.get(id);
  if (!def) return members;
  const out = new Set<string>();
  const stack = [...members];
  while (stack.length > 0) {
    const m = stack.pop() as string;
    if (out.has(m)) continue;
    out.add(m);
    for (const implied of def.implies[m] ?? []) stack.push(implied);
  }
  return def.domain.filter((m) => out.has(m));
}
