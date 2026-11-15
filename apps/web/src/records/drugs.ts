// Drug → therapy-class lookup (RxNorm ingredient names, architecture §9.5 and MAT-08). Bundled and
// deterministic: used by the FHIR mapper to fill prior_therapy_classes, by the Treatment Line
// Reconstructor (REC-09) to group regimens, and by Door Check to turn a drug name the oncologist
// suggested into the class the engine reasons about. No model, no network.

export interface DrugEntry {
  /** RxNorm ingredient name, lower case. */
  readonly name: string;
  /** RxNorm ingredient RxCUI, when known. */
  readonly rxcui?: string;
  /** Brand names and common spellings, lower case. */
  readonly aliases: readonly string[];
  /** prior_therapy_classes members (implications such as PLATINUM → CHEMOTHERAPY are applied by the engine). */
  readonly classes: readonly string[];
}

const d = (
  name: string,
  classes: readonly string[],
  aliases: readonly string[] = [],
  rxcui?: string,
): DrugEntry => ({ name, classes, aliases, ...(rxcui !== undefined && { rxcui }) });

export const DRUGS: readonly DrugEntry[] = [
  // Chemotherapy
  d('carboplatin', ['PLATINUM', 'CHEMOTHERAPY'], ['paraplatin'], '40048'),
  d('cisplatin', ['PLATINUM', 'CHEMOTHERAPY'], ['platinol'], '2555'),
  d('oxaliplatin', ['PLATINUM', 'CHEMOTHERAPY'], ['eloxatin'], '32592'),
  d('paclitaxel', ['TAXANE', 'CHEMOTHERAPY'], ['taxol'], '56946'),
  d('nab-paclitaxel', ['TAXANE', 'CHEMOTHERAPY'], ['abraxane', 'paclitaxel protein-bound']),
  d('docetaxel', ['TAXANE', 'CHEMOTHERAPY'], ['taxotere'], '72962'),
  d('doxorubicin', ['ANTHRACYCLINE', 'CHEMOTHERAPY'], ['adriamycin'], '3639'),
  d('epirubicin', ['ANTHRACYCLINE', 'CHEMOTHERAPY'], ['ellence'], '3995'),
  d('liposomal doxorubicin', ['ANTHRACYCLINE', 'CHEMOTHERAPY'], ['doxil', 'caelyx']),
  d('cyclophosphamide', ['CHEMOTHERAPY'], ['cytoxan'], '3002'),
  d('capecitabine', ['ANTIMETABOLITE', 'CHEMOTHERAPY'], ['xeloda'], '194000'),
  d('fluorouracil', ['ANTIMETABOLITE', 'CHEMOTHERAPY'], ['5-fu', '5fu'], '4492'),
  d('gemcitabine', ['ANTIMETABOLITE', 'CHEMOTHERAPY'], ['gemzar'], '12574'),
  d('pemetrexed', ['ANTIMETABOLITE', 'CHEMOTHERAPY'], ['alimta'], '68446'),
  d('methotrexate', ['ANTIMETABOLITE', 'CHEMOTHERAPY'], [], '6851'),
  d('eribulin', ['CHEMOTHERAPY'], ['halaven'], '1045453'),
  d('vinorelbine', ['CHEMOTHERAPY'], ['navelbine'], '39541'),
  d('etoposide', ['CHEMOTHERAPY'], ['vepesid'], '4179'),
  d('ixabepilone', ['CHEMOTHERAPY'], ['ixempra']),
  // Endocrine
  d('tamoxifen', ['ENDOCRINE'], ['nolvadex', 'soltamox'], '10324'),
  d('letrozole', ['AROMATASE_INHIBITOR', 'ENDOCRINE'], ['femara'], '72965'),
  d('anastrozole', ['AROMATASE_INHIBITOR', 'ENDOCRINE'], ['arimidex'], '84857'),
  d('exemestane', ['AROMATASE_INHIBITOR', 'ENDOCRINE'], ['aromasin'], '258494'),
  d('fulvestrant', ['SERD', 'ENDOCRINE'], ['faslodex'], '282357'),
  d('elacestrant', ['SERD', 'ENDOCRINE'], ['orserdu']),
  d('camizestrant', ['SERD', 'ENDOCRINE']),
  d('imlunestrant', ['SERD', 'ENDOCRINE']),
  d('goserelin', ['ENDOCRINE'], ['zoladex']),
  d('leuprolide', ['ENDOCRINE'], ['lupron']),
  // CDK4/6
  d('palbociclib', ['CDK46_INHIBITOR'], ['ibrance'], '1601374'),
  d('ribociclib', ['CDK46_INHIBITOR'], ['kisqali'], '1873916'),
  d('abemaciclib', ['CDK46_INHIBITOR'], ['verzenio'], '1946825'),
  // PI3K / AKT / mTOR
  d('alpelisib', ['PI3K_AKT_MTOR_INHIBITOR'], ['piqray']),
  d('inavolisib', ['PI3K_AKT_MTOR_INHIBITOR'], ['itovebi']),
  d('capivasertib', ['PI3K_AKT_MTOR_INHIBITOR'], ['truqap']),
  d('everolimus', ['PI3K_AKT_MTOR_INHIBITOR'], ['afinitor'], '141704'),
  // Anti-HER2
  d(
    'trastuzumab',
    ['ANTI_HER2_ANTIBODY', 'ANTI_HER2'],
    ['herceptin', 'herzuma', 'ogivri', 'kanjinti'],
    '224905',
  ),
  d('pertuzumab', ['ANTI_HER2_ANTIBODY', 'ANTI_HER2'], ['perjeta'], '1298944'),
  d('margetuximab', ['ANTI_HER2_ANTIBODY', 'ANTI_HER2'], ['margenza']),
  d('lapatinib', ['ANTI_HER2_TKI', 'ANTI_HER2'], ['tykerb'], '480167'),
  d('neratinib', ['ANTI_HER2_TKI', 'ANTI_HER2'], ['nerlynx']),
  d('tucatinib', ['ANTI_HER2_TKI', 'ANTI_HER2'], ['tukysa']),
  // Antibody–drug conjugates
  d(
    'trastuzumab deruxtecan',
    ['ADC_TOPO1', 'ADC', 'ANTI_HER2'],
    ['enhertu', 't-dxd', 'fam-trastuzumab deruxtecan-nxki'],
  ),
  d('sacituzumab govitecan', ['ADC_TOPO1', 'ADC'], ['trodelvy']),
  d('datopotamab deruxtecan', ['ADC_TOPO1', 'ADC'], ['datroway', 'dato-dxd']),
  d('patritumab deruxtecan', ['ADC_TOPO1', 'ADC'], ['her3-dxd']),
  d(
    'trastuzumab emtansine',
    ['ADC_OTHER', 'ADC', 'ANTI_HER2'],
    ['kadcyla', 't-dm1', 'ado-trastuzumab emtansine'],
  ),
  d('telisotuzumab vedotin', ['ADC_OTHER', 'ADC'], ['emrelis']),
  // Immunotherapy
  d('pembrolizumab', ['PD1_PDL1_INHIBITOR'], ['keytruda'], '1547545'),
  d('nivolumab', ['PD1_PDL1_INHIBITOR'], ['opdivo'], '1597876'),
  d('atezolizumab', ['PD1_PDL1_INHIBITOR'], ['tecentriq'], '1792776'),
  d('durvalumab', ['PD1_PDL1_INHIBITOR'], ['imfinzi'], '1919503'),
  d('cemiplimab', ['PD1_PDL1_INHIBITOR'], ['libtayo']),
  d('dostarlimab', ['PD1_PDL1_INHIBITOR'], ['jemperli']),
  d('ipilimumab', ['CTLA4_INHIBITOR'], ['yervoy'], '1094833'),
  d('tremelimumab', ['CTLA4_INHIBITOR'], ['imjudo']),
  // Lung targeted
  d('osimertinib', ['EGFR_TKI'], ['tagrisso'], '1721560'),
  d('erlotinib', ['EGFR_TKI'], ['tarceva'], '337525'),
  d('gefitinib', ['EGFR_TKI'], ['iressa'], '328134'),
  d('afatinib', ['EGFR_TKI'], ['gilotrif'], '1430438'),
  d('dacomitinib', ['EGFR_TKI'], ['vizimpro']),
  d('lazertinib', ['EGFR_TKI'], ['lazcluze']),
  d('amivantamab', ['OTHER_TARGETED'], ['rybrevant']),
  d('alectinib', ['ALK_TKI'], ['alecensa'], '1727455'),
  d('brigatinib', ['ALK_TKI'], ['alunbrig']),
  d('lorlatinib', ['ALK_TKI'], ['lorbrena']),
  d('crizotinib', ['ALK_TKI', 'MET_INHIBITOR'], ['xalkori'], '1148495'),
  d('ceritinib', ['ALK_TKI'], ['zykadia']),
  d('sotorasib', ['KRAS_G12C_INHIBITOR'], ['lumakras']),
  d('adagrasib', ['KRAS_G12C_INHIBITOR'], ['krazati']),
  d('capmatinib', ['MET_INHIBITOR'], ['tabrecta']),
  d('tepotinib', ['MET_INHIBITOR'], ['tepmetko']),
  d('selpercatinib', ['RET_INHIBITOR'], ['retevmo']),
  d('pralsetinib', ['RET_INHIBITOR'], ['gavreto']),
  d('dabrafenib', ['OTHER_TARGETED'], ['tafinlar']),
  d('trametinib', ['OTHER_TARGETED'], ['mekinist']),
  d('larotrectinib', ['OTHER_TARGETED'], ['vitrakvi']),
  d('entrectinib', ['OTHER_TARGETED'], ['rozlytrek']),
  // PARP
  d('olaparib', ['PARP_INHIBITOR'], ['lynparza'], '1597582'),
  d('talazoparib', ['PARP_INHIBITOR'], ['talzenna']),
  // Anti-angiogenic
  d('bevacizumab', ['ANTI_VEGF'], ['avastin', 'mvasi', 'zirabev'], '253337'),
  d('ramucirumab', ['ANTI_VEGF'], ['cyramza']),
];

const norm = (s: string): string =>
  s.toLowerCase().replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();

const BY_KEY: ReadonlyMap<string, DrugEntry> = (() => {
  const m = new Map<string, DrugEntry>();
  for (const e of DRUGS) {
    m.set(e.name, e);
    for (const a of e.aliases) m.set(a, e);
    if (e.rxcui) m.set(`rxcui:${e.rxcui}`, e);
  }
  return m;
})();

/** Longest names first, so "trastuzumab deruxtecan" wins over "trastuzumab". */
const KEYS_BY_LENGTH = [...BY_KEY.keys()]
  .filter((k) => !k.startsWith('rxcui:'))
  .sort((a, b) => b.length - a.length);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Finds the drug a free-text medication name refers to ("Enhertu 5.4 mg/kg IV"), by exact name,
 * alias or RxCUI, else by the longest whole-word name it contains. Undefined when unsure.
 */
export function findDrug(text: string, rxcui?: string): DrugEntry | undefined {
  if (rxcui) {
    const byCode = BY_KEY.get(`rxcui:${rxcui}`);
    if (byCode) return byCode;
  }
  const t = norm(text);
  if (t.length === 0) return undefined;
  const exact = BY_KEY.get(t);
  if (exact) return exact;
  for (const k of KEYS_BY_LENGTH) {
    if (new RegExp(`(^|[^a-z0-9])${escape(k)}([^a-z0-9]|$)`).test(t)) return BY_KEY.get(k);
  }
  return undefined;
}

/** Suggestions for a Door Check search box: drug names and aliases that start with the text. */
export function searchDrugs(text: string, limit = 8): DrugEntry[] {
  const t = norm(text);
  if (t.length < 2) return [];
  const out: DrugEntry[] = [];
  for (const e of DRUGS) {
    if ([e.name, ...e.aliases].some((n) => n.startsWith(t) || n.includes(` ${t}`))) out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

/** The most specific class of a drug, for Door Check (ADC_TOPO1 rather than ADC). */
export function primaryClass(e: DrugEntry): string {
  return e.classes[0] as string;
}

const CHEMO = new Set(['CHEMOTHERAPY', 'PLATINUM', 'TAXANE', 'ANTHRACYCLINE', 'ANTIMETABOLITE']);
export const isChemotherapy = (e: DrugEntry): boolean => e.classes.some((c) => CHEMO.has(c));

/** Endocrine therapy alone is often not counted as a line in trial criteria; we still show it. */
export const isEndocrineOnly = (e: DrugEntry): boolean =>
  e.classes.every((c) => c === 'ENDOCRINE' || c === 'AROMATASE_INHIBITOR' || c === 'SERD');
