// English copy for the Android app's own screens and system surfaces: notifications, the
// foreground screening service, the app lock, Report Snap's camera, the PDF brief, Amendment
// Watch, Remote Config states and the anonymous counters. Part of the English source catalog
// (AGENTS.md §5); generated into the Android string resources by nativeCatalogs.test.ts.
// Grade 6–8 reading level; never "eligible" (invariant I7). Lock-screen text never says anything
// about health (PRV-11).

export const enAndroid = {
  android: {
    capabilityRulesHint:
      'This phone can’t run the on-device AI right now. Rules still check every trial; some questions stay open.',
    capabilityLabel: 'Where trial questions are answered: {state}',
    off: 'This is turned off for now.',
    update: {
      title: 'Please update Inclusion',
      body: 'This version of Inclusion is too old to check trials safely. Update it from Google Play to go on. Your facts stay on this device.',
      button: 'Open Google Play',
    },
    screening: {
      preparing: 'Getting the AI on this device ready…',
      retrying: 'The AI on this device is busy. Trying again in a moment…',
      pausedBusy:
        'The AI on this device stayed busy, so checking paused. It goes on by itself in a minute. Your progress is saved.',
      pausedQuota:
        'The AI on this device reached its limit for now, so checking paused. It goes on later by itself. Your progress is saved.',
      pausedBattery:
        'Checking paused to save battery. It goes on later by itself. Your progress is saved.',
      pausedBackground:
        'Checking paused while Inclusion was in the background. It goes on when you come back.',
      resume: 'Go on checking',
      resumed: 'Picking up where checking stopped.',
    },
    notify: {
      title: 'Inclusion',
      publicText: 'Inclusion has an update',
      progress: 'Checking trials on this device: {done} of {total}',
      working: 'Checking trials on this device…',
      paused: 'Checking paused. Open Inclusion to go on.',
      stop: 'Stop',
      reminder: 'A study you’re interested in may be possible from tomorrow.',
      channelUpdates: 'Updates',
      channelUpdatesBody:
        'When something changes in the studies you follow. Never any health details.',
      channelReminders: 'Reminders',
      channelRemindersBody: 'Reminders you set for dates in Coming up.',
      channelWork: 'Checking trials',
      channelWorkBody: 'Shows progress while trials are checked on this device.',
      askTitle: 'Allow quiet notifications?',
      askBody:
        'Inclusion can tell you when something changes. The lock screen only ever says “Inclusion has an update”, never anything about your health.',
      allow: 'Allow',
      later: 'Not now',
      denied: 'Notifications are off for Inclusion. You can turn them on in your phone’s settings.',
    },
    resultsCheck: {
      connected:
        'Portal connected. A few times a day, and whenever you check, this phone asks it for new results.',
    },
    watch: {
      title: 'Amendment Watch',
      body: 'When a new trial list comes out, this phone checks your trials again, on the device. The server never knows which studies you follow. If a saved or possible study changes, you get a quiet notification.',
      label: 'Watch my trials for changes',
      changedOn: 'This study changed its criteria on {date}.',
      changedRecently: 'This study changed its criteria in the latest trial list.',
      changesTitle: 'What changed',
      ADDED: 'New rule',
      REMOVED: 'Rule taken out',
      CHANGED: 'Rule changed',
      before: 'Before',
      after: 'Now',
      sitesChanged: 'Recruiting sites added or reopened: {count}',
      groupChanged: 'Your result changed from “{from}” to “{to}”.',
      groupSame: 'Your result didn’t change: “{group}”.',
      groupNew: 'This study is new in the trial list.',
      homeTitle: 'Studies that changed their criteria',
      homeBody: 'These saved or possible studies changed in the latest trial list:',
    },
    reminder: {
      set: 'Remind me',
      on: 'Reminder set for the day before {date}',
      cancel: 'Cancel reminder',
    },
    lock: {
      title: 'Lock Inclusion',
      body: 'Ask for your fingerprint, face or screen lock when you open Inclusion, and after a minute away.',
      label: 'Lock with fingerprint or screen lock',
      unavailable: 'Set up a screen lock on this phone first.',
      lockedTitle: 'Inclusion is locked',
      lockedBody: 'Your facts are encrypted on this device.',
      unlock: 'Unlock',
      promptTitle: 'Unlock Inclusion',
      promptSubtitle: 'Your facts stay on this device.',
    },
    snap: {
      camera: 'Take a photo',
      gallery: 'Choose a photo',
      reading: 'Reading the photo on this device…',
      foundTitle: 'Found on this page',
      foundLine: '{fact}: “{quote}”',
      imageLabel: 'Your photo, with the words each fact came from marked',
      notMarked: 'Read from the page, but its exact place couldn’t be marked.',
      notSaved: 'The photo stays on this device and is deleted when you leave this screen.',
      errors: {
        IMAGE_UNREADABLE: 'This photo couldn’t be opened. Try another photo.',
        NO_TEXT:
          'We couldn’t find any text in this photo. Take it again in good light, flat and in focus.',
        MODEL_UNAVAILABLE:
          'Report Snap needs the AI on this device. Set it up on the Privacy page, or paste the report text instead.',
        MODEL_FAILED:
          'The AI on this device couldn’t read this photo. Try again, or paste the report text instead.',
        NOTHING_FOUND:
          'We read the page but found no trial facts on it. You can add facts by hand.',
        NOT_GROUNDED:
          'The AI suggested facts, but we couldn’t find its words on the photo, so nothing was added. Try a sharper photo.',
        DEMO_ONLY: 'In the demo, only synthetic patients can be used.',
      },
    },
    facts: {
      ageRecent: 'Measured in the last month.',
      ageMonths: 'Measured about {months} months ago.',
      ageExplain: 'Most studies redo these tests at screening. An old value isn’t a problem.',
      tooOld:
        'This is too old for some trial rules, so they stay open until a newer test. That never rules you out.',
      latestBiopsy: 'Most recent biopsy',
      usedForNow: 'Used for now',
      sideBySide: 'Side by side',
    },
    brief: {
      pdf: 'Share as PDF',
      pdfFailed: 'The PDF couldn’t be made. Try printing instead.',
      pdfPage: 'Page {n} of {total}',
      conflictsTitle: 'Records that disagree',
      conflictQuestion: '{fact}: my records disagree ({values}). Which result is right?',
      sites: 'Nearest recruiting site: {site}',
      criteria: 'Rules checked: {pass} · {open}',
      criteriaPassOne: '{count} fits',
      criteriaPassOther: '{count} fit',
      criteriaOpenOne: '{count} open',
      criteriaOpenOther: '{count} open',
      possibleFrom: '{id}: possible from {date}',
    },
    family: {
      row: '{label}: {n} similar studies',
      unlabeled: 'Similar studies',
      show: 'Show the {n} studies',
      hide: 'Hide them',
    },
    explain: {
      title: 'In plain words',
      inclusion: 'The study only takes people for whom this is true.',
      exclusion: 'The study doesn’t take people for whom this is true.',
      PASS: 'Your confirmed facts fit this rule.',
      FAIL: 'Your confirmed facts don’t fit this rule. That is why this study is “Not a match”.',
      OPEN: 'We can’t tell yet, so this rule stays open. An open rule never rules you out.',
      checks: 'It looks at: {facts}.',
    },
    qa: {
      unavailable:
        'This needs the AI on this device, and this phone doesn’t have it ready yet. You can still read every rule on this page.',
    },
    counts: {
      title: 'Anonymous counts',
      body: 'Help improve Inclusion without sharing anything about you. These counts never include your facts, your trials, your questions or exact times.',
      telemetry: 'Share anonymous usage counts',
      telemetryHint:
        'Which way each AI check ran (on this device, in the cloud backup, or rules only), how long it took and why it fell back. Sent at most once per check.',
      impact: 'Count my screenings toward public totals',
      impactHint:
        'Adds 1 to public totals when you check trials, share a brief or contact a study. Off unless you turn it on.',
      demo: 'The demo never adds to the public totals.',
    },
    reportCard: {
      title: 'Model Report Card',
      lede: 'How often each AI agreed with expert answers on our test set ({benchmark}, {size} questions). Measured on test cases, never on your data.',
      notMeasured: 'Not measured yet',
      agreement: 'Agreed with the experts: {value}',
      unsafe: 'Unsafe mistakes: {value}',
      unknown: 'Answered “unknown”: {value}',
      measured: 'Measured {date} on {n} questions.',
      thisDevice: 'This device',
      backends: {
        'gemini-nano-web': 'Gemini Nano in Chrome',
        'gemini-nano-android': 'Gemini Nano on Android',
        'apple-foundation-models': 'Apple Foundation Models',
        'cloud-judge': 'Cloud backup',
        'rules-only': 'Rules only',
      },
    },
    portal: {
      opening: 'Opening your portal’s sign-in…',
      inBrowser:
        'Sign in on the portal’s page, then come back here. Nothing is read until you allow it.',
      errors: {
        CANCELLED:
          'Sign-in was closed before it finished, so nothing was read. Tap the button to try again.',
        DENIED:
          'The portal didn’t share your records because access wasn’t allowed. Try again and choose Allow.',
        EXPIRED:
          'Sign-in took too long, or Inclusion was closed in the meantime. Please try again.',
        OFFLINE: 'We couldn’t reach the portal. Check your internet connection and try again.',
        NO_BROWSER:
          'This phone has no web browser to open the portal’s sign-in. Turn on or install a browser, then try again.',
        FAILED: 'We couldn’t get records from the portal. Try again in a few minutes.',
        NOTHING_FOUND:
          'The portal sent your records, but we didn’t find any trial facts in them. You can add facts by hand.',
        DEMO_ONLY: 'In the demo, only the test portal with synthetic patients can be used.',
      },
    },
    purposes: {
      PUSH_TOPIC: 'Watch for a new trial list (the same for everyone)',
      ROUTING_TELEMETRY: 'Anonymous usage counts (nothing about you)',
      IMPACT_COUNT: 'Public impact count (nothing about you)',
    },
  },
};
