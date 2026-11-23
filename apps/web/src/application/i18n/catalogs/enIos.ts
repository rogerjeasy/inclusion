// English copy used only by the iOS app (part of the English source catalog, AGENTS.md §5; the
// iOS string catalog is generated from it by nativeCatalogs.test.ts). Grade 6–8 reading level;
// never "eligible" (invariant I7). Lock-screen text never names a trial or a condition (PRV-11).

export const enIos = {
  ios: {
    capability: {
      rulesHint:
        'This device can’t run the on-device AI right now. Rules still check every trial; some questions stay open.',
      open: 'See where the AI runs',
    },
    model: {
      title: 'AI on this device',
      lede: 'Inclusion answers trial questions with Apple Intelligence, on this device. Here is what it needs.',
      available: 'Ready. Trial questions and reports are read on this device.',
      downloading:
        'Apple Intelligence is downloading its model. Keep this device on Wi-Fi and charging. This can take a while.',
      notEnabled:
        'Apple Intelligence is turned off. Turn it on in Settings, under Apple Intelligence & Siri, then come back.',
      notEligible:
        'This device can’t run Apple Intelligence. Rules still check every trial, and some questions stay open for your care team.',
      unavailable: 'The AI on this device isn’t ready right now. Try again later.',
      requirements: 'What on-device AI needs',
      reqDevice:
        'A device that supports Apple Intelligence: iPhone 15 Pro or later, or an iPad or Mac with an M1 chip or later',
      reqEnabled: 'Apple Intelligence turned on in Settings',
      reqModel: 'The Apple Intelligence model downloaded (it downloads by itself on Wi-Fi)',
      met: 'Done',
      notMet: 'Not yet',
      unknown: 'Not known yet',
      openSettings: 'Open Settings',
      checking: 'Checking again every few seconds…',
      warmUp: 'Get the AI ready now',
      warming: 'Getting the AI ready…',
      warm: 'The AI is ready to answer.',
      cloudNote:
        'If this device can’t run the AI, you can turn on the private cloud backup in “Where the AI runs”.',
    },
    airplane: {
      title: 'Airplane Challenge',
      lede: 'See it for yourself: Inclusion checks trials with no internet at all, because screening happens on this device.',
      start: 'Start the Airplane Challenge',
      step1: 'Turn on airplane mode. Open Control Center and tap the airplane.',
      online: 'This device is still online.',
      offline: 'This device is offline.',
      step2: 'Now check trials, with no internet.',
      run: 'Check trials offline',
      needOffline: 'Turn on airplane mode first.',
      needFacts: 'Confirm your facts first, so there is something to check.',
      running: 'Checking trials on this device…',
      proofTitle: 'The proof, from the privacy ledger',
      proof:
        'During the challenge: {onDevice} AI checks on this device · {requests} network requests · {patient} carrying your data.',
      done: 'Done. Inclusion checked {trials} trials with no internet.',
      doneBody: 'You can turn airplane mode off again.',
    },
    lock: {
      title: 'Lock Inclusion',
      body: 'Ask for Face ID, Touch ID or your passcode to open Inclusion. Your facts are always encrypted on this device.',
      toggle: 'Lock with {method}',
      faceID: 'Face ID',
      touchID: 'Touch ID',
      opticID: 'Optic ID',
      passcode: 'your passcode',
      after: 'Lock after leaving Inclusion for',
      immediately: 'Right away',
      minute: '1 minute',
      minutes: '{minutes} minutes',
      unavailable: 'Set a passcode on this device to use the lock.',
      locked: 'Inclusion is locked',
      lockedBody: 'Unlock to see your facts and results.',
      unlock: 'Unlock',
      reason: 'Unlock Inclusion to see your health facts.',
    },
    notify: {
      quiet: 'Inclusion has an update',
      reminder: 'A study you’re interested in may be possible from tomorrow.',
      remind: 'Remind me the day before',
      reminderSet: 'Reminder set for {date}. It won’t show any medical details.',
      reminderCancel: 'Cancel the reminder',
      reminderDenied: 'Notifications are off for Inclusion. You can turn them on in Settings.',
      reminderFailed: 'The reminder couldn’t be set. Try again.',
      watchTitle: 'Amendment Watch',
      watchBody:
        'When a study changes its rules, Inclusion checks it again on this device. You get a notice only if a study you saved or could fit changed group. The notice only says “Inclusion has an update”.',
      watchToggle: 'Tell me when a study I follow changes',
      lockScreen: 'Notices never show medical details on the lock screen.',
      allow: 'Allow notifications',
      denied: 'Notifications are off for Inclusion in Settings.',
    },
    amend: {
      changedOn: 'This study changed its criteria on {date}.',
      changed: 'This study changed its criteria.',
      added: 'New rule',
      removed: 'Rule removed',
      changedRule: 'Rule changed',
      before: 'Before: “{text}”',
      after: 'Now: “{text}”',
      groupChanged: 'Your group changed: {from} → {to}.',
      groupSame: 'Your group stayed the same: {group}.',
      groupNew: 'New for you: {group}.',
      sites: '{count} recruiting sites were added or reopened.',
      homeTitle: 'Studies you follow changed',
      homeBody: 'After the latest trial list, these studies changed group for you:',
      gone: 'No longer listed',
      shift: '{from} → {to}',
    },
    families: {
      row: '{label}: {count} similar studies',
      unnamed: '{count} similar studies',
      show: 'Show the similar studies',
      hide: 'Hide the similar studies',
    },
    trial: {
      sitesClosed: '{count} other sites are not recruiting yet or have closed.',
    },
    config: {
      off: 'This is turned off for now.',
      updateTitle: 'Please update Inclusion',
      updateBody:
        'This version can’t be used any more. Update Inclusion from the App Store to keep checking trials safely.',
      updateButton: 'Open the App Store',
    },
    telemetry: {
      title: 'Anonymous counts',
      usage: 'Share anonymous usage counts',
      usageBody:
        'Counts which way each AI check went (this device, cloud backup or rules only), how long it took, and why. Never your facts, questions, trials or location.',
      impact: 'Count my screenings toward public totals',
      impactBody:
        'Adds one to public counters: checks run, briefs shared and study contacts. No condition, no trial and no place.',
      demo: 'The demo never adds to public totals.',
    },
    reportCard: {
      nav: 'Model Report Card',
      title: 'How well the AI agrees with experts',
      lede: 'Measured on {size} expert-labeled questions ({benchmark}). Only published results are shown.',
      notMeasured: 'Not measured yet',
      agreement: 'Agreed with experts: {value}',
      unsafe: 'Wrong in a way that could mislead: {value}',
      unknownRate: 'Left the question open: {value}',
      measured: 'Measured on {n} questions, {date}.',
      thisDevice: 'This device',
      missing: 'The report card isn’t in this version.',
      backends: {
        'apple-foundation-models': 'Apple Intelligence (iPhone, iPad, Mac)',
        'gemini-nano-android': 'Gemini Nano (Android)',
        'gemini-nano-web': 'Gemini Nano (Chrome)',
        'cloud-judge': 'Private cloud backup (Gemini)',
        'rules-only': 'Rules only, no AI',
      },
    },
    pdf: {
      share: 'Share the brief as a PDF',
      failed: 'The PDF couldn’t be made. Try again.',
      page: 'Page {n} of {total}',
      rules: 'Rules: {pass} fit · {open} unknown · {fail} don’t fit',
      site: 'Nearest recruiting site: {site}',
      sites: 'Recruiting sites: {count}',
      disagree: 'Records that disagree',
      calendarLine: '{title} ({id}): possible from {date}',
      stale: 'Listing last updated {date}: call before you travel.',
    },
    export: {
      title: 'Import an Apple Health export',
      body: 'In the Health app, tap your picture, then “Export All Health Data”. Choose the export.zip here, or the clinical-records folder inside it. Only the clinical records are read, on this device.',
      zip: 'Choose export.zip',
      folder: 'Choose a folder',
      NOT_EXPORT:
        'This isn’t an Apple Health export. Choose the export.zip file or its clinical-records folder.',
      TOO_LARGE: 'This export is too large to read on this device.',
    },
    contradiction: {
      question: 'My records disagree on {fact}: which result is right?',
      suggested: 'Most recent biopsy: suggested',
      newest: 'Most recent',
      line: '{source}, {date}',
    },
    night: {
      theme: 'Night (low light)',
      body: 'Dark, soft colours and no motion, for late-night reading.',
    },
    resume: {
      paused: 'The check paused. It picks up where it stopped when you come back.',
    },
    qa: {
      unavailable:
        'This needs the AI on this device, and it isn’t ready yet. You can still read every rule on this page.',
    },
    purposes: {
      ROUTING_TELEMETRY: 'Anonymous usage counts (no personal data)',
      IMPACT_COUNT: 'Public totals: one more (no personal data)',
      PUSH_REGISTRATION: 'Trial-list alerts (same for everyone)',
    },
    infoPlist: {
      NSCameraUsageDescription:
        'Inclusion uses the camera to read a medical report on this device. The photo is never saved or sent.',
        'Inclusion uses the camera to scan a family circle pairing code. Nothing it sees is uploaded.',
      NSFaceIDUsageDescription: 'Inclusion uses Face ID to lock your health facts on this device.',
      NSHealthShareUsageDescription:
        'Inclusion reads your health records on this device to check which clinical trials may fit you. Nothing is uploaded.',
      NSHealthClinicalHealthRecordsShareUsageDescription:
        'Inclusion reads your health records on this device to check which clinical trials may fit you. Nothing is uploaded.',
    },
  },
};
