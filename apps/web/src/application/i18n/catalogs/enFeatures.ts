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
};
