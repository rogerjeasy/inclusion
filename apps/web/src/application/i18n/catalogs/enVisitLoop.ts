// English copy for Visit Loop: visits, the pre-visit agenda, the
// After-Visit Summary and the proactive Door Check. Part of the English source catalog
// (AGENTS.md §5). Grade 6–8 reading level; never "eligible" (invariant I7); never advice.

export const enVisitLoop = {
  visitLoop: {
    nav: 'Visits',
    eyebrow: 'Visit Loop',
    title: 'Your visits',
    lede: 'Walk in with the right questions. Walk out with your trial options updated. Everything stays on this device.',
    careTeamDecides: 'These are questions to ask, not advice. Your care team decides.',
    summaryTitle: 'After-Visit Summary',
    // visits
    upcomingTitle: 'Upcoming visits',
    noVisits: 'No visit planned yet. Add your next appointment to get your questions ready.',
    addTitle: 'Add a visit',
    editTitle: 'Change this visit',
    date: 'Date',
    time: 'Time (optional)',
    clinician: 'Who you will see (optional)',
    clinicianHint: 'For example, Dr. Patel',
    place: 'Where (optional)',
    placeHint: 'Clinic or hospital',
    save: 'Save visit',
    cancel: 'Cancel',
    edit: 'Change',
    delete: 'Delete',
    addSample: 'Add a synthetic visit for today',
    today: 'Today',
    visitAt: '{date} at {time}',
    errors: {
      DATE_INVALID: 'Enter the date of the visit.',
      TIME_INVALID: 'Enter a time like 09:30, or leave it empty.',
      TOO_LONG: 'Shorten the names (up to 120 characters), or delete an old visit.',
    },
    reminderNote:
      'On the morning of each visit, Inclusion reminds you. The reminder never says what it is about.',
    ics: 'Add my visits to my calendar',
    notifyTitle: 'Inclusion: a reminder for today',
    notifyBody: 'Open Inclusion to see it.',
    notifyAsk: 'Remind me with a notification',
    todayTitle: 'Your visit is today',
    todayBody:
      'Your questions are ready below. Take them with you, or share them with your care team.',
    // the agenda
    agendaTitle: 'Questions for your visit',
    agendaFor: 'For your visit on {date}',
    agendaLede:
      'Put in order on this device: anything urgent first, then the questions that settle the most trials, then results to talk about.',
    agendaEmpty:
      'No questions yet. Check trials first: Inclusion then finds the facts that would settle the most trials.',
    print: 'Print',
    share: 'Share with my care team',
    shared: 'Encrypted link ready. Only someone with this link can open it, until {date}.',
    copy: 'Copy link',
    copied: 'Link copied',
    shareFailed: 'The link could not be created. Check your connection and try again.',
    answersHint: 'When your care team answers, you approve each answer one by one in the brief.',
    openBrief: 'Open the brief',
    urgency: {
      '3': 'Call now',
      '2': 'Raise at this visit',
      '1': 'Ask',
      '0': 'Good to know',
    },
    agenda: {
      openIn: 'Ask for your {fact} result. It comes up in {count} trials that need a conversation.',
      openInOne:
        'Ask for your {fact} result. It comes up in {count} trial that needs a conversation.',
      unknown: 'Ask for your {fact} result. It decides {settles} trials.',
      unknownOne: 'Ask for your {fact} result. It decides {settles} trial.',
      doorAlert:
        'Starting {drug} would close {count} trials that are open to you today. Ask about them before the first dose.',
      doorAlertOne:
        'Starting {drug} would close {count} trial that is open to you today. Ask about it before the first dose.',
      calendar: '{nctId} may open on {date}. Ask whether the timing of your treatment matters.',
      nearRetest: 'One rule about {fact} keeps {nctId} closed. Ask whether a new test is due.',
      nearTime: 'One time limit about {fact} keeps {nctId} closed. Ask when it could open.',
    },
    // after the visit
    afterTitle: 'After your visit',
    afterLede:
      'Take a photo of the printed After-Visit Summary, or type your notes. It is read on this device only, and nothing is saved until you confirm each item.',
    photo: 'Photo of the summary',
    photoHint: 'JPEG or PNG. Read by the on-device model; the photo never leaves this device.',
    notes: 'Or type your notes',
    notesHint: 'For example: Echo: LVEF 58%. Plan: start capecitabine.',
    read: 'Read on this device',
    useSample: 'Use the synthetic After-Visit Summary',
    sampleNote: 'Demo: this After-Visit Summary is synthetic.',
    readErrors: {
      DEMO_ONLY: 'The demo reads only its synthetic summary. Sign in to read your own.',
      DISABLED: 'Reading photos is turned off right now. Type your notes instead.',
      EMPTY: 'Add a photo or type your notes first.',
      NOT_AN_IMAGE: 'Choose a JPEG or PNG photo.',
      TOO_LARGE: 'This photo is too large. Take a smaller one.',
      MODEL_UNAVAILABLE:
        'Reading a photo needs the on-device model. Type your notes instead, or get the model in Privacy.',
      NOTHING_FOUND: 'Nothing to save was found. You can add facts yourself in Your facts.',
    },
    reviewTitle: 'Check what was found',
    reviewLede: 'Confirm each item that matches your summary. Only confirmed items are saved.',
    groupAnswers: 'Answers to your open questions',
    groupMeds: 'New or planned medicines',
    groupPlans: 'Planned tests and next visit',
    confirm: 'Confirm',
    confirmed: 'Confirmed',
    quoteChecked: 'Found word for word in the summary.',
    quoteUnchecked: 'Could not be checked against the photo. Compare it with your paper.',
    fromModel: 'Read by the on-device model',
    answersAgenda: 'Answers a question on your list',
    status: {
      PLANNED: 'Planned',
      NEW: 'Started',
      CURRENT: 'Continuing',
      STOPPED: 'Stopped',
    },
    procedures: {
      ECHO: 'Heart scan (echo)',
      CT: 'CT scan',
      MRI: 'MRI scan',
      PET: 'PET scan',
      BONE_SCAN: 'Bone scan',
      BIOPSY: 'Biopsy',
      SURGERY: 'Surgery',
      RADIATION: 'Radiation',
      BLOOD_TEST: 'Blood test',
      OTHER: 'Other',
    },
    nextVisitLine: 'Next visit: {date}',
    nextVisitAdds: 'Confirming adds it to your visits.',
    saveConfirmed: 'Save confirmed items',
    nothingConfirmed: 'Confirm at least one item to save.',
    discard: 'Start over',
    saved: 'Saved. Trials re-screened: {rescreened}. Now a possible match: {possible}.',
    medsSaved:
      'Medicines noted: {count}. They are not added to your treatment history until you start them.',
    // the proactive Door Check
    alertTitle: 'Before the first dose',
    alertBody: 'Starting {drug} would close {count} trials that are open to you today.',
    alertBodyOne: 'Starting {drug} would close {count} trial that is open to you today.',
    alertAsk:
      'Consider asking your oncologist about these trials before the first dose. Your care team decides.',
    alertUntil: 'Shown until {date}. The question is on your list.',
    dismiss: 'Dismiss',
    openDoorCheck: 'Open Door Check',
    alertBodyNear:
      'Starting {drug} would close {count} trials that are open to you today, including one {km} km away.',
    alertBodyOneNear:
      'Starting {drug} would close {count} trial that is open to you today, {km} km away.',
    drugAsk: 'What is {drug}?',
    drugTitle: 'About {drug}',
    drugHint:
      'Only the medicine’s public name is asked. Nothing about you or your treatment is sent.',
    drugDisclaimer: 'General information, not about your treatment.',
    drugGlossaryNone:
      'There is no built-in entry for this medicine yet. Your care team can explain what it is and why it was chosen.',
    polish: 'Polish the wording on this device',
    polished:
      'Wording polished by the on-device model. The questions and their order are the same.',
    polishOriginal: 'Show the original wording',
    polishShow: 'Show the polished wording',
    polishUnavailable:
      'Polishing needs the AI on this device, and it is not ready here. The questions are complete as they are.',
    polishNothing:
      'The on-device model could not improve the wording safely, so it stays as it is.',
    polishShareNote:
      'The link for your care team keeps the standard wording, in their own language.',
    drugGlossary: {
      ADC_OTHER:
        'An antibody–drug conjugate: an antibody that finds a marker on cancer cells and carries a strong cancer medicine straight to them.',
      ADC_TOPO1:
        'An antibody–drug conjugate that carries a topoisomerase I inhibitor, a medicine that stops cancer cells from copying their DNA, straight to the cells it targets.',
      ALK_TKI:
        'A targeted pill that blocks the ALK protein, which drives some lung cancers with an ALK change.',
      ANTHRACYCLINE:
        'A type of chemotherapy that damages the DNA of fast-growing cells. Care teams often check heart function before and during it.',
      ANTIMETABOLITE:
        'A type of chemotherapy that looks like the building blocks cells use to make DNA, so fast-growing cancer cells cannot copy themselves.',
      ANTI_HER2_ANTIBODY:
        'An antibody that attaches to the HER2 protein on cancer cells and blocks the growth signals it sends.',
      ANTI_HER2_TKI:
        'A targeted pill that blocks the HER2 growth signal from inside the cancer cell.',
      ANTI_VEGF: 'A medicine that blocks VEGF, a signal tumors use to grow new blood vessels.',
      AROMATASE_INHIBITOR:
        'A hormone therapy pill that lowers estrogen in the body by blocking the enzyme aromatase. It is used for hormone receptor–positive breast cancer.',
      CDK46_INHIBITOR:
        'A targeted pill that blocks CDK4 and CDK6, proteins that help cancer cells divide. It is usually given with hormone therapy.',
      CHEMOTHERAPY:
        'A medicine that kills fast-growing cells, such as cancer cells, or stops them from dividing.',
      CTLA4_INHIBITOR:
        'An immunotherapy that releases a brake on the immune system called CTLA-4, so it can attack cancer cells.',
      EGFR_TKI:
        'A targeted pill that blocks EGFR, a growth signal that drives some lung cancers with an EGFR change.',
      ENDOCRINE:
        'A hormone therapy that lowers hormones such as estrogen, or blocks their effect on cancer cells that need them to grow.',
      KRAS_G12C_INHIBITOR:
        'A targeted pill that blocks one specific change in the KRAS protein, called G12C, found in some cancers.',
      MET_INHIBITOR:
        'A targeted pill that blocks the MET protein, which drives some cancers with a MET change.',
      OTHER_TARGETED:
        'A targeted therapy: a medicine that blocks a specific protein or signal that helps some cancers grow.',
      PARP_INHIBITOR:
        'A targeted pill that blocks PARP, a protein cells use to repair their DNA. It is used most often for cancers with a BRCA change.',
      PD1_PDL1_INHIBITOR:
        'An immunotherapy that blocks the PD-1 or PD-L1 checkpoint, so the immune system can recognize and attack cancer cells.',
      PI3K_AKT_MTOR_INHIBITOR:
        'A targeted pill that blocks the PI3K, AKT or mTOR pathway, a growth signal that is overactive in some cancers.',
      PLATINUM:
        'A type of chemotherapy made with platinum. It binds to DNA so cancer cells cannot divide.',
      RET_INHIBITOR:
        'A targeted pill that blocks the RET protein, which drives some cancers with a RET change.',
      SERD: 'A hormone therapy that attaches to the estrogen receptor and breaks it down, so estrogen cannot fuel the cancer cells.',
      TAXANE: 'A type of chemotherapy that stops cancer cells from splitting into two cells.',
    },
    // the dashboard card
    nextTitle: 'Next visit',
    nextNone: 'No visit planned.',
    openVisits: 'Open visits',
    nextQuestions: 'Questions ready: {count}',
    // in the brief (the care team reads this)
    briefAgendaTitle: 'Agenda for the visit',
    briefVisitOn: 'Visit on {date}',
  },
};
