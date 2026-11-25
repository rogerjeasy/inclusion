// English copy for Results Before the Call (RBC): the results inbox, calm mode, door announcements,
// the public test explainer and the report glossary. Part of the English source catalog (AGENTS.md
// §5). Grade 6–8 reading level; never interprets a result, never "eligible" (invariant I7).
// Test and term explanations follow NCI's public dictionaries (cancer.gov) and MedlinePlus.

export const enInbox = {
  inbox: {
    nav: 'New results',
    eyebrow: 'Results before the call',
    title: 'Your new results',
    lede: 'New lab values and reports, read on this device. Inclusion explains the words and gets your questions ready. It never says what a result means for you: your care team does.',
    portalLabel: 'Patient portal',
    check: 'Check for new results',
    checkDemo: 'Check the synthetic portal',
    outcome: {
      new: 'New results arrived. They are below.',
      nothingNew: 'Nothing new since last time.',
      backfillOne: 'Nothing new. 1 older value was added to your history.',
      backfillOther: 'Nothing new. {count} older values were added to your history.',
      noSource: 'Connect your patient portal first, or import a file.',
      reconnect: 'Your portal sign-in has ended. Connect again to check for new results.',
      notFhir:
        'This file isn’t a FHIR health record. Export your records as FHIR (JSON) and try again.',
      demoOnly: 'The demo uses synthetic results only. Sign in to add your own.',
      disabled: 'Reading photos is turned off right now. Please try again later.',
      notImage: 'Choose a photo in JPEG or PNG format.',
      tooLarge: 'This photo is too large. Try a smaller one.',
      modelUnavailable:
        'Reading a photo needs the on-device model. You can get it on the Privacy page.',
      unreadable:
        'Inclusion couldn’t read this photo. Try again in good light, one page at a time.',
      failed: 'Inclusion couldn’t reach your portal. Check your connection and try again.',
    },
    sources: {
      title: 'Where new results come from',
      body: 'Your portal sends them straight to this device. A FHIR file or a photo of a paper report works too.',
      connect: 'Connect my portal',
      connected: 'Portal connected. Inclusion asks it for new results when you check.',
      file: 'Import a FHIR file',
      photo: 'Photo of a paper report',
      photoBody: 'Read on this device only. The photo is never saved or sent.',
      photoNeedsModel: 'Reading a photo needs the on-device model.',
      demo: 'In the demo, a synthetic portal sends new results each time you check.',
    },
    calm: {
      title: 'How do you want to see new results?',
      body: 'Some people like to see results right away. Others prefer to hear them from their care team first. You can change this at any time.',
      afterCall: 'Show me results only after my team has called',
      afterCallHint: 'New results wait here. Inclusion reminds you after {days} days.',
      explain: 'Show me results with explanations',
      explainHint: 'New results appear at once, with plain words and questions for your team.',
      current: 'Your choice: {choice}',
      change: 'Change',
    },
    today: {
      none: 'Nothing new since you last looked.',
      newOne: '1 new result to read.',
      newOther: '{count} new results to read.',
      open: 'Open new results',
    },
    held: {
      title: 'Results are waiting for you',
      bodyOne: '1 new result is waiting. You chose to see results after your team has called.',
      bodyOther:
        '{count} new results are waiting. You chose to see results after your team has called.',
      called: 'My team has called: show them',
      later: 'Remind me later',
      reminder: 'It’s been a few days. Has your team called you?',
    },
    notify: {
      title: 'Inclusion',
      body: 'Something is waiting for you in Inclusion.',
    },
    empty: {
      title: 'No new results yet',
      body: 'When your portal has a new result, check here. Inclusion shows only what is new since last time.',
    },
    delivery: {
      from: 'From {source}, {date}',
      statusNew: 'New',
      statusSeen: 'Opened',
      statusAdded: 'Added to your facts',
      backfillOne: '1 older value was also added to your history.',
      backfillOther: '{count} older values were also added to your history.',
      droppedOne: '1 line on the photo couldn’t be checked and was left out.',
      droppedOther: '{count} lines on the photo couldn’t be checked and were left out.',
    },
    labs: {
      title: 'Lab values',
      flag: {
        LOW: 'Below the lab’s range',
        HIGH: 'Above the lab’s range',
        IN_RANGE: 'Inside the lab’s range',
        NO_RANGE: 'No range sent by the lab',
      },
      range: 'Lab range: {low} to {high}',
      rangeLow: 'Lab range: {low} or more',
      rangeHigh: 'Lab range: up to {high}',
      change: {
        FIRST: 'This is the first value in your history.',
        UP: 'Up from {from} on {date}.',
        DOWN: 'Down from {from} on {date}.',
        SAME: 'The same as on {date}.',
        back: 'Back inside the lab’s range.',
        out: 'Now outside the lab’s range.',
      },
      trendLabel: '{test}: your values over time',
      date: 'Date',
      value: 'Value',
    },
    reports: {
      title: 'Reports',
      badge: 'Read on this device only',
      changedTitle: 'What changed since last time',
      changedHint: 'Copied word for word from your report.',
      impression: 'Impression',
      comparison: 'Compared with',
      fullReport: 'Show the full report',
      noReading:
        'Inclusion couldn’t find the summary sentences in this report. The full report is below.',
      droppedOne: '1 sentence was left out because it wasn’t in the report word for word.',
      droppedOther:
        '{count} sentences were left out because they weren’t in the report word for word.',
    },
    questions: {
      title: 'Questions for your care team',
      hint: 'Ready for your next call or visit.',
      titleFor: 'Questions for {name}',
    },
    doorNews: {
      one: '1 trial changed with your new results',
      other: '{count} trials changed with your new results',
    },
    notMeaning: 'Inclusion doesn’t say what this means for you. Your care team will.',
    add: 'Add these values to my facts',
    addHint: 'Your trial matches update at once, on this device.',
    addedNone: 'Values added. No trial rules changed with them.',
    addedNoTrials: 'Values added. Check trials to see how they affect your matches.',
    doors: {
      leadBack: 'Your {test} is back to {value}.',
      leadNow: 'Your {test} is {value} now.',
      passOne: '1 trial’s {group} rules now pass.',
      passOther: '{count} trials’ {group} rules now pass.',
      failOne: '1 trial’s {group} rules no longer pass.',
      failOther: '{count} trials’ {group} rules no longer pass.',
      openedTitle: 'Trials that moved closer',
      closedTitle: 'Trials that moved away',
      viewTrials: 'See your trials',
      groups: {
        BLOOD_COUNT: 'blood-count',
        KIDNEY: 'kidney',
        LIVER: 'liver',
        HEART: 'heart',
        TUMOR_MARKER: 'tumor-marker',
        IMAGING: 'imaging',
        PATHOLOGY: 'pathology',
      },
    },
    explain: {
      ask: 'About the {test} test',
      title: 'About this test',
      cloud: 'Public question, answered in the cloud',
      device: 'Answered on this device',
      glossary: 'From the built-in glossary',
      hint: 'Only the test’s name is asked. None of your results are sent.',
      loading: 'Looking it up…',
      disclaimer: 'General information, not about your result.',
    },
    q: {
      whatChanged: 'My report says “{quote}” Can you explain what this means for me?',
      compareLast: 'How does this report compare with my last one?',
      term: 'What does “{term}” mean in my report?',
      nextSteps: 'Does this report change my treatment plan or when my next scan is?',
      trials: 'Could this report change which clinical trials I could join?',
      labOutside:
        'My {test} is outside the lab’s range. What does that mean for my next treatment?',
      labChange: 'My {test} went from {from} to {to}. How do you read that change?',
      labTrials: 'Do my new results change which clinical trials I could join?',
    },
    agenda: {
      held: 'Ask your care team about your new results ({count}) that you chose to hear from them first.',
      unread: 'Ask about your report from {date}: Inclusion couldn’t find its summary.',
      doorsClosed: 'Ask how your new results affect trials: {count} moved away.',
      doorsOpened: 'Ask about the trials your new results moved closer: {count}.',
    },
  },
  resultsTests: {
    anc: {
      name: 'Absolute neutrophil count (ANC)',
      body: 'Neutrophils are white blood cells that fight infection. The ANC counts how many are in your blood. Some cancer treatments lower it for a while, so care teams check it before each treatment.',
    },
    platelets: {
      name: 'Platelet count',
      body: 'Platelets are small blood cells that help blood clot and stop bleeding. Some cancer treatments lower the count for a while, so it is checked often.',
    },
    hemoglobin: {
      name: 'Hemoglobin',
      body: 'Hemoglobin is the protein in red blood cells that carries oxygen around your body. A low level is called anemia and can make you feel tired.',
    },
    wbc: {
      name: 'White blood cell count (WBC)',
      body: 'White blood cells help your body fight infection. This test counts all of them together. The ANC counts one kind, the neutrophils.',
    },
    creatinine_clearance: {
      name: 'Creatinine clearance',
      body: 'This test shows how well your kidneys clean a waste product called creatinine out of your blood. Care teams use it to choose safe doses of some medicines.',
    },
    egfr_kidney: {
      name: 'Estimated glomerular filtration rate (eGFR)',
      body: 'The eGFR estimates how well your kidneys filter your blood. It is worked out from a blood test for creatinine, with your age and sex.',
    },
    creatinine: {
      name: 'Serum creatinine',
      body: 'Creatinine is a waste product from your muscles that your kidneys remove. Its level in the blood helps show how well the kidneys work.',
    },
    bilirubin: {
      name: 'Total bilirubin',
      body: 'Bilirubin is a yellow substance made when old red blood cells break down. The liver clears it, so this test helps show how well the liver works.',
    },
    ast: {
      name: 'AST (aspartate aminotransferase)',
      body: 'AST is an enzyme found mostly in the liver. When liver cells are irritated, more of it gets into the blood. It is part of the usual liver tests.',
    },
    alt: {
      name: 'ALT (alanine aminotransferase)',
      body: 'ALT is an enzyme found mostly in the liver. When liver cells are irritated, more of it gets into the blood. It is part of the usual liver tests.',
    },
    lvef: {
      name: 'Left ventricular ejection fraction (LVEF)',
      body: 'LVEF is the share of blood your heart’s main pumping chamber pushes out with each beat. It is measured with a heart ultrasound or a scan, often before and during some treatments.',
    },
    cea: {
      name: 'CEA (carcinoembryonic antigen)',
      body: 'CEA is a protein that some cancers make. Care teams may measure it in the blood over time to help follow some cancers. A single value says little on its own, and other things can change it.',
    },
    ca153: {
      name: 'CA 15-3',
      body: 'CA 15-3 is a protein that some breast cancers make. Care teams may measure it over time, together with scans and exams. Other things can change it too.',
    },
    ca2729: {
      name: 'CA 27.29',
      body: 'CA 27.29 is a protein that some breast cancers make. Like CA 15-3, care teams may follow it over time with scans and exams.',
    },
    ct: {
      name: 'CT scan',
      body: 'A CT scan uses x-rays and a computer to make detailed pictures of the inside of the body. A radiologist reads the pictures and writes the report.',
    },
    mri: {
      name: 'MRI scan',
      body: 'An MRI uses a strong magnet and radio waves, not x-rays, to make detailed pictures, often of the brain, spine or liver.',
    },
    pet: {
      name: 'PET scan',
      body: 'A PET scan uses a small amount of a radioactive sugar to show where cells are very active. It is often done together with a CT scan.',
    },
    pathology: {
      name: 'Pathology report',
      body: 'A pathologist looks at tissue from a biopsy or surgery under a microscope. The report describes the cells and the results of special tests.',
    },
  },
  resultsGlossary: {
    terms: {
      nodule: {
        name: 'Nodule',
        body: 'A small, rounded spot or lump seen on a scan. Nodules have many causes, and many are not cancer. The care team decides what to do about one.',
      },
      lesion: {
        name: 'Lesion',
        body: 'Any area of tissue that looks different from normal on a scan or under a microscope. The word alone does not say what it is.',
      },
      mass: {
        name: 'Mass',
        body: 'A lump or growth seen on a scan, usually larger than a nodule.',
      },
      lymphNode: {
        name: 'Lymph node',
        body: 'Small bean-shaped organs that are part of the immune system. Reports often say whether they look enlarged.',
      },
      effusion: {
        name: 'Effusion',
        body: 'Extra fluid in a space in the body, for example around the lungs (pleural effusion).',
      },
      sclerotic: {
        name: 'Sclerotic',
        body: 'Describes an area of bone that looks denser or whiter than usual on a scan.',
      },
      lytic: {
        name: 'Lytic',
        body: 'Describes an area of bone that looks thinner or darker than usual on a scan.',
      },
      enhancing: {
        name: 'Enhancing',
        body: 'An area that looks brighter after a contrast dye is given during the scan.',
      },
      opacity: {
        name: 'Opacity',
        body: 'A hazy or white area on a lung scan. It has many possible causes.',
      },
      characterize: {
        name: 'Too small to characterize',
        body: 'The spot is too small for the radiologist to tell what it is from this scan.',
      },
      impression: {
        name: 'Impression',
        body: 'The radiologist’s summary at the end of a report: the main points.',
      },
      comparison: {
        name: 'Comparison',
        body: 'The earlier scan the radiologist looked at, to see what changed.',
      },
      intracranial: {
        name: 'Intracranial',
        body: 'Inside the skull, in or around the brain.',
      },
      lobe: {
        name: 'Lobe',
        body: 'A section of an organ. The right lung has three lobes and the left lung has two.',
      },
    },
  },
};
