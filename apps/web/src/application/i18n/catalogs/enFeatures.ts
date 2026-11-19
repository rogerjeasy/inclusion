// English copy for the remote controls, Amendment Watch, trial families, Report Snap, reminders,
// the Airplane Challenge, the vault lock, the brief PDF and the Model Report Card. Part of the
// English source catalog (AGENTS.md §5). Grade 6–8 reading level; never "eligible" (invariant I7).

export const enFeatures = {
  config: {
    turnedOff: 'This is turned off for now.',
    turnedOffBody: 'Everything else in Inclusion still works. Try again later.',
    updateTitle: 'Please update Inclusion',
    updateBody:
      'This version of Inclusion is too old to use. Reload the page to get the latest version. Your facts stay on this device.',
    updateButton: 'Reload',
    updateVersion: 'This version: {current}. Needed: {minimum} or newer.',
  },
  counts: {
    title: 'Anonymous counts',
    lede: 'Two optional counts help us see how Inclusion works on real devices. Each one is a tally on our server, never a record about you.',
    usageLabel: 'Share anonymous usage counts',
    usageBody:
      'Counts which way each AI check ran (on this device, in the private cloud backup, or rules only), how long it took, and why a backup was used. Sent at most once per screening.',
    impactLabel: 'Count my screenings toward public totals',
    impactBody:
      'Adds one to the public totals of screenings run, briefs shared and "contact this study" taps. Off unless you turn it on.',
    impactDemo: 'Demo screenings are never counted toward the public totals.',
    never:
      'Never sent: your facts, your questions, which trials you looked at, or the time of day. Each send is listed in the ledger below.',
  },
  amend: {
    title: 'What changed in this study',
    updatesTitle: 'Updates to your trials',
    updatesBody: 'After the latest trial list, these studies changed for you:',
    changedOn: 'Changed its criteria on {date}.',
    changed: 'Changed its criteria.',
    sitesOne: '{count} study site changed.',
    sitesOther: '{count} study sites changed.',
    groupChanged: 'Your group: {from} → {to}.',
    groupSame: 'Your group did not change.',
    sectionChangedOn: 'This study changed its criteria on {date}.',
    sectionChanged: 'This study changed its criteria in the latest trial list.',
    kinds: {
      ADDED: 'New rule',
      REMOVED: 'Rule removed',
      CHANGED: 'Rule changed',
    },
    before: 'Before',
    after: 'Now',
    noWording: 'The registry wording for this change is not available.',
    source:
      'From the public registry. Inclusion checked your facts again on this device; only the study team can confirm.',
    chip: 'Changed {date}',
    see: 'See what changed',
  },
  family: {
    title: '{label}: {count} similar studies',
    defaultLabel: 'A family of studies',
    lede: 'These studies test the same kind of treatment for the same cancer. Each one has its own rules and sites.',
    chip: 'Similar studies',
    show: 'Show all {count}',
    hide: 'Hide them',
  },
  recheck: {
    partial:
      'Your last change was checked against {count} of {total} trials: only the ones that use what changed. The others stay as they were.',
  },
  publicBrowse: {
    noLocation:
      'Distance needs your ZIP code, which stays on your device. Try the demo or create an account to add it.',
    tryTitle: 'Check trials against your own facts',
    tryBody:
      'Browsing needs nothing from you. To see which of these studies may fit, add your facts in the demo or in your own account. They stay on this device.',
    back: 'All trials',
    cta: 'Browse every trial, no account needed',
  },
  reportCard: {
    title: 'Model Report Card',
    lede: 'How often each AI judge agreed with expert answers on the same published test questions. Unsafe errors are the ones that count most: an answer that would wrongly move a trial toward a match.',
    none: 'No results have been published yet.',
    benchmark: 'Test set: {benchmark}, {count} questions.',
    backend: 'Judge',
    agreement: 'Agreed with experts',
    unsafe: 'Unsafe errors',
    unknown: 'Said “unknown”',
    measured: 'Measured',
    n: '({count} questions)',
    notMeasured: 'Not measured yet',
    thisDevice: 'This browser',
    how: 'Measured by the open evaluation in the Inclusion repository, never estimated. An “unknown” answer is safe: the question goes to your care team.',
    backends: {
      'gemini-nano-web': 'Gemini Nano in Chrome',
      'gemini-nano-android': 'Gemini Nano on Android',
      'apple-foundation-models': 'Apple on-device model',
      'cloud-judge': 'Private cloud backup',
      'rules-only': 'Rules only (no AI)',
    },
  },
  reminder: {
    remind: 'Remind me on this date',
    on: 'Reminder on',
    ics: 'Add my reminders to my calendar',
    icsHint:
      'The calendar file only says "{title}" on each date: no study name and no medical detail.',
    notifyAsk: 'Also notify me in this browser',
    notifyOn: 'Notifications are on in this browser. They only say "{title}".',
    notifyDenied:
      'This browser blocks notifications from Inclusion. Reminders still show here when you open the app.',
    notifyUnsupported:
      'This browser can’t show notifications. Reminders still show here when you open the app.',
    inApp: 'On the web, reminders show when you open Inclusion.',
    notifyTitle: 'Inclusion has an update',
    notifyBody: 'Open Inclusion to see it.',
    arrivedTitle: 'A study you’re interested in may be possible now',
    arrivedBody:
      'This is the earliest possible date, per your records. Only the study team can confirm.',
    dismiss: 'Remove reminder',
  },
  airplane: {
    online: 'This device is online right now.',
    offline: 'This device is offline.',
    start: 'Start the challenge',
    retry: 'Try again',
    again: 'Run it again',
    stillOnline:
      'You’re still online. Turn on airplane mode (or turn off Wi-Fi), then try again. The challenge starts by itself once you’re offline.',
    noFacts: 'Add and confirm some facts first, so there is something to check.',
    noTrials:
      'The trial list isn’t on this device yet. Connect once to download it, then try again.',
    needs: 'You need confirmed facts and the trial list on this device first.',
    running: 'Offline. Checking {trials} trials on this device…',
    doneTitle: 'Done with no internet: {trials} trials checked on this device.',
    proofDeviceOne: '{count} AI check on this device',
    proofDeviceOther: '{count} AI checks on this device',
    proofPatientOne: '{count} request carrying your data',
    proofPatientOther: '{count} requests carrying your data',
    proofNetworkOne: '{count} other network request tried (it could not leave)',
    proofNetworkOther: '{count} other network requests tried (none could leave)',
    proofSource: 'Counted from the privacy ledger below, which lists every request this app makes.',
  },
  lock: {
    title: 'Lock with your fingerprint, face or PIN',
    lede: 'When the lock is on, your workspace opens only after this device checks it is you. It locks again after 5 minutes away.',
    on: 'The lock is on.',
    off: 'The lock is off.',
    turnOn: 'Turn on the lock',
    turnOff: 'Turn off the lock',
    lockNow: 'Lock now',
    passkeyName: 'Inclusion lock on this device',
    failed: 'That didn’t work. Try again.',
    unsupported:
      'This browser can’t use a fingerprint, face or PIN to lock Inclusion. Your facts are still encrypted with a key this browser can’t export. To keep others out, lock your device, or use a browser that supports passkeys.',
    noAuthenticator:
      'This device has no fingerprint, face or screen-lock PIN that the browser can use. Your facts are still encrypted with a key this browser can’t export. Set up a screen lock on this device to use this.',
    encrypted:
      'Everything Inclusion keeps here is encrypted on this device. The lock adds a check that it is you before anything is shown. No account or server is involved.',
    lockedTitle: 'Inclusion is locked',
    lockedBody: 'Use your fingerprint, face or device PIN to open your workspace.',
    unlock: 'Unlock',
  },
  briefPlus: {
    suggested: 'Most recent: suggested',
    useSuggested: 'Use the most recent',
    questionDisputed: '(your records disagree: which is right now?)',
    disputesTitle: 'Records that disagree',
    disputeCurrent: 'in use now: {value}',
    criteria: '{rules}, {open}',
    criteriaRulesOne: '{met} of {total} rule met',
    criteriaRulesOther: '{met} of {total} rules met',
    criteriaOpenOne: '{count} still open',
    criteriaOpenOther: '{count} still open',
    nearby: 'Recruiting sites nearby:',
    nothingToSend:
      'Nothing to send yet: answer at least one question with a value that fits, or write a note.',
  },
  pdf: {
    button: 'Share or save as PDF',
    shared: 'Shared from this device.',
    saved: 'Saved to this device as a PDF.',
    failed: 'The PDF could not be made. Try again, or print the page.',
    footer: 'Inclusion · made on this device · only the study team can confirm a match',
    synthetic: 'Synthetic patient (demo): not a real person.',
  },
  review: {
    needsTitle: 'A reviewer is checking this study’s rules.',
    needsBody:
      'Its checklist was compiled from the registry and is waiting for a volunteer nurse or research coordinator to check it. Ask the study team about any rule that matters to you.',
  },
  snap: {
    reading: 'Reading the photo on this device…',
    photoAlt: 'Your photo of the report, with the phrase each fact came from marked',
    caption:
      'The marked words are where the fact was read. The photo stays on this device and is not saved.',
    noDetector:
      'This browser can’t find words on a photo, so the phrases are listed below instead of marked. The photo stays on this device and is not saved.',
    found: 'Marked on the photo',
    notPlaced: 'Could not be placed on the photo: check this one yourself',
    show: 'Show on the photo',
    errors: {
      DEMO_ONLY: 'The demo uses synthetic patients only. Sign in to read your own report.',
      DISABLED: 'This is turned off for now.',
      NOT_AN_IMAGE: 'That file isn’t a photo. Choose a JPEG or PNG picture of one page.',
      TOO_LARGE: 'That photo is too large to read. Take it again, or choose a smaller picture.',
      MODEL_UNAVAILABLE:
        'Reading photos needs the AI on this device, and it isn’t ready. Check the AI on the Privacy page, or type the report in instead.',
      UNREADABLE:
        'The photo couldn’t be read. Try again with the whole page flat, in good light, one page per photo.',
      NOTHING_FOUND:
        'Nothing Inclusion looks for was found on this page. You can add facts yourself on the Facts page.',
    },
  },
};
