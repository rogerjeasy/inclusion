/* generated from packages/schema/schemas: do not edit */

export type SymptomId =
  | "mouth_sores"
  | "decreased_appetite"
  | "nausea"
  | "vomiting"
  | "diarrhea"
  | "constipation"
  | "shortness_of_breath"
  | "fatigue"
  | "pain"
  | "numbness_tingling"
  | "chills";
export type Attribute = "frequency" | "severity" | "interference";
export type Level = "RED" | "AMBER";
export type Condition = TemperatureAtLeast | ScoreAtLeast | Sustained | AnyOf | AllOf;
/**
 * A closed list of advice lines, translated in the apps' catalogs (pulse.rule.<message>).
 */
export type Message =
  | "fever"
  | "chills"
  | "chillsMild"
  | "breathSevere"
  | "breath"
  | "diarrheaSevere"
  | "diarrhea"
  | "diarrheaLasting"
  | "vomitingSevere"
  | "vomiting"
  | "nausea"
  | "mouthEating"
  | "mouthSore"
  | "pain";

/**
 * triage-program-1: the Daily Pulse red/amber/green rules (Daily Pulse, GRAND-PRIZE §4.1). Compiled once in the cloud from public-domain US-government guidance (NCI PRO-CTCAE, CDC, NCI patient pages), checked by deterministic gates and shipped in the bundle. Each rule cites verbatim spans of its source text (gate T3). The engine on the device evaluates the rules; no model ever triages. Symptom scores use the PRO-CTCAE five-point scales, 0 (none, never, not at all) to 4 (very severe, almost constantly, very much).
 */
export interface TriageProgram1 {
  programVersion: "triage-program-1";
  /**
   * Increases with every published program; the newest valid revision wins on the device.
   */
  revision: number;
  /**
   * `hand-curated-1` for the initial program, otherwise the console compiler's version.
   */
  compilerVersion: string;
  compiledAt: string;
  /**
   * Where the symptom terms and their 0-4 attribute scales come from.
   */
  scale: {
    name: "PRO-CTCAE";
    cite: Cite;
  };
  /**
   * The tap-scale symptoms and the PRO-CTCAE attributes each one is rated on.
   *
   * @minItems 1
   * @maxItems 20
   */
  symptoms:
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ]
    | [
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        },
        {
          id: SymptomId;
          /**
           * The PRO-CTCAE term, in English.
           */
          term: string;
          /**
           * @minItems 1
           */
          attributes: [Attribute, ...Attribute[]];
        }
      ];
  /**
   * @minItems 1
   * @maxItems 30
   */
  sources: [Source, ...Source[]];
  /**
   * @minItems 1
   * @maxItems 60
   */
  rules: [Rule, ...Rule[]];
  /**
   * What the patient sees when no rule fires. Never "you're fine".
   */
  green: {
    message: "keepLogging";
  };
}
export interface Cite {
  source: string;
  /**
   * A verbatim substring of the source's text (gate T3).
   */
  span: string;
}
export interface Source {
  id: string;
  publisher: "CDC" | "NCI";
  title: string;
  /**
   * Public-domain US-government pages only (gate T2).
   */
  url: string;
  retrievedOn: string;
  license: "US_GOVERNMENT_PUBLIC_DOMAIN";
  /**
   * Verbatim excerpts of the page, one per line. Every cited span is a substring of this text.
   */
  text: string;
}
export interface Rule {
  id: string;
  level: Level;
  when: Condition;
  message: Message;
  /**
   * @minItems 1
   * @maxItems 4
   */
  cites: [Cite] | [Cite, Cite] | [Cite, Cite, Cite] | [Cite, Cite, Cite, Cite];
}
/**
 * Today's temperature, in degrees Celsius to one decimal, is at least this.
 */
export interface TemperatureAtLeast {
  op: "temperatureAtLeast";
  celsius: number;
}
/**
 * Today's rating of one symptom attribute is at least this (1-4). Not rated means 0.
 */
export interface ScoreAtLeast {
  op: "scoreAtLeast";
  symptom: SymptomId;
  attribute: Attribute;
  value: number;
}
/**
 * The condition held on each of the last `days` calendar days, today included, with a check-in on every one of them.
 */
export interface Sustained {
  op: "sustained";
  days: number;
  when: Condition;
}
export interface AnyOf {
  op: "any";
  /**
   * @minItems 1
   * @maxItems 8
   */
  args:
    | [Condition]
    | [Condition, Condition]
    | [Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition, Condition, Condition, Condition];
}
export interface AllOf {
  op: "all";
  /**
   * @minItems 1
   * @maxItems 8
   */
  args:
    | [Condition]
    | [Condition, Condition]
    | [Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition, Condition, Condition]
    | [Condition, Condition, Condition, Condition, Condition, Condition, Condition, Condition];
}
