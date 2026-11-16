// English plain-language glossary (UX-03). Short, grade 6–8, and never advice: each entry says what
// a word means, not what a person should do. Part of the English source catalog (AGENTS.md §5).

export const enGlossary = {
  glossary: {
    nav: 'Glossary',
    eyebrow: 'Plain words',
    title: 'Glossary',
    lede: 'Short explanations of words that trial listings use. Tap an underlined word anywhere in the app to see its meaning.',
    search: 'Find a word',
    searchHint: 'For example: ECOG, washout, HER2',
    none: 'No word matches “{query}”.',
    count: 'Words found: {count}',
    open: 'What “{term}” means',
    more: 'See all words',
    note: 'These explanations are general. Your care team can tell you what they mean for you.',
    terms: {
      ecog: {
        name: 'ECOG performance status',
        body: 'A score from 0 to 5 for how much your illness affects daily life. 0 means fully active; higher numbers mean you need more rest or help. Many trials ask for 0 or 1.',
      },
      karnofsky: {
        name: 'Karnofsky score (KPS)',
        body: 'Another way to score how well you manage daily activities, from 100 (no symptoms) down. Many trials ask for 70 or more.',
      },
      recist: {
        name: 'RECIST',
        body: 'Shared rules doctors use to measure tumors on scans and decide if they shrank, grew or stayed the same.',
      },
      measurable: {
        name: 'Measurable disease',
        body: 'Cancer that can be measured on a scan, usually a tumor at least 1 cm across. Trials use it to see if a treatment works.',
      },
      ihc: {
        name: 'IHC (immunohistochemistry)',
        body: 'A lab test that stains a tissue sample to see which proteins the cancer cells make. HER2 results are often written as IHC 0, 1+, 2+ or 3+.',
      },
      ish: {
        name: 'ISH or FISH',
        body: 'A lab test that counts copies of a gene, such as HER2, in cancer cells. It is often done when IHC gives an unclear result (2+).',
      },
      her2: {
        name: 'HER2',
        body: 'A protein on some cancer cells that can help them grow. Cancers are often called HER2-positive or HER2-negative, and some medicines target it.',
      },
      her2Low: {
        name: 'HER2-low',
        body: 'Cancer with a small amount of HER2: IHC 1+, or IHC 2+ with a negative ISH test. It was often reported as HER2-negative before, but some newer medicines work for it.',
      },
      hormoneReceptor: {
        name: 'Hormone receptor (ER, PR)',
        body: 'Proteins that let estrogen (ER) or progesterone (PR) feed some breast cancers. “HR-positive” means the cancer has them.',
      },
      tripleNegative: {
        name: 'Triple-negative',
        body: 'Breast cancer that has no estrogen receptors, no progesterone receptors and little or no HER2.',
      },
      pdl1: {
        name: 'PD-L1',
        body: 'A protein that can help cancer hide from the immune system. A PD-L1 test score can help show if immunotherapy may help.',
      },
      checkpoint: {
        name: 'Immunotherapy (checkpoint inhibitor)',
        body: 'Medicines that help your immune system find and attack cancer, such as PD-1 or PD-L1 blockers.',
      },
      egfr: {
        name: 'EGFR',
        body: 'A gene that can change (mutate) in some lung cancers. Some pills target cancers with an EGFR mutation.',
      },
      alk: {
        name: 'ALK',
        body: 'A gene that can join with another gene in some lung cancers. Some pills target ALK-positive cancers.',
      },
      kras: {
        name: 'KRAS',
        body: 'A gene that often changes in lung, colon and other cancers. Some newer medicines target one change, called G12C.',
      },
      brca: {
        name: 'BRCA1 and BRCA2',
        body: 'Genes that help repair damaged DNA. An inherited change in one of them raises cancer risk and can matter for some treatments.',
      },
      mutation: {
        name: 'Mutation',
        body: 'A change in a gene. Some changes in cancer cells can be targeted by specific medicines.',
      },
      ctdna: {
        name: 'Liquid biopsy (ctDNA)',
        body: 'A blood test that looks for small pieces of tumor DNA in the blood, instead of taking tissue.',
      },
      metastatic: {
        name: 'Metastatic',
        body: 'Cancer that has spread from where it started to other parts of the body.',
      },
      brainMets: {
        name: 'Brain metastases',
        body: 'Cancer that has spread to the brain. Trials often ask if they are present, treated and stable.',
      },
      lineOfTherapy: {
        name: 'Line of therapy',
        body: 'Each separate treatment plan you have had for the cancer, counted in order. A new line usually starts when a treatment is changed because the cancer grew.',
      },
      adc: {
        name: 'Antibody–drug conjugate (ADC)',
        body: 'A medicine that joins an antibody to a strong cancer drug, to carry the drug to cancer cells.',
      },
      tki: {
        name: 'Tyrosine kinase inhibitor (TKI)',
        body: 'A type of targeted pill that blocks signals cancer cells use to grow, for example for EGFR or ALK.',
      },
      cdk46: {
        name: 'CDK4/6 inhibitor',
        body: 'A type of pill often given with hormone therapy for hormone receptor-positive breast cancer.',
      },
      endocrine: {
        name: 'Hormone (endocrine) therapy',
        body: 'Medicines that lower or block hormones that feed some cancers, such as aromatase inhibitors or tamoxifen.',
      },
      adjuvant: {
        name: 'Adjuvant',
        body: 'Treatment given after surgery to lower the chance that the cancer comes back.',
      },
      neoadjuvant: {
        name: 'Neoadjuvant',
        body: 'Treatment given before surgery, often to shrink the tumor first.',
      },
      washout: {
        name: 'Washout period',
        body: 'A set time without certain treatments before a trial starts, so earlier medicines don’t affect the results.',
      },
      histology: {
        name: 'Histologically confirmed',
        body: 'Confirmed by looking at a tissue sample under a microscope.',
      },
      biopsy: {
        name: 'Biopsy',
        body: 'Taking a small piece of tissue to test it in a lab. Some trials ask for a new biopsy before you start.',
      },
      lvef: {
        name: 'LVEF (ejection fraction)',
        body: 'How much blood your heart pumps out with each beat, shown as a percent. It is measured with a heart scan.',
      },
      qtc: {
        name: 'QTc',
        body: 'A timing measure on a heart tracing (ECG). Some medicines can lengthen it, so trials set a limit.',
      },
      anc: {
        name: 'Neutrophils (ANC)',
        body: 'White blood cells that fight infection. Trials check the count to make sure treatment is safe.',
      },
      platelets: {
        name: 'Platelets',
        body: 'Blood cells that help blood clot. Trials check the count before treatment.',
      },
      hemoglobin: {
        name: 'Hemoglobin',
        body: 'The protein in red blood cells that carries oxygen. A low level is called anemia.',
      },
      kidney: {
        name: 'Kidney tests (creatinine, eGFR)',
        body: 'Blood tests that show how well your kidneys filter waste. Trials check them before treatment.',
      },
      liver: {
        name: 'Liver tests (AST, ALT)',
        body: 'Blood tests that show how well your liver is working. Trials often set an upper limit.',
      },
      bilirubin: {
        name: 'Bilirubin',
        body: 'A substance the liver clears from the blood. A high level can mean the liver is under strain.',
      },
      uln: {
        name: 'ULN (upper limit of normal)',
        body: 'The highest value of a lab test that is still normal at your lab. “2 × ULN” means up to twice that value.',
      },
      randomized: {
        name: 'Randomized',
        body: 'People are put into groups by chance, like a coin toss, so the groups can be compared fairly.',
      },
      placebo: {
        name: 'Placebo',
        body: 'Something that looks like the study medicine but has no medicine in it. In cancer trials it is usually given alongside standard care, not instead of it.',
      },
      consent: {
        name: 'Informed consent',
        body: 'The process where the study team explains the trial and you decide, in writing, whether to join. You can leave at any time.',
      },
    },
  },
};
