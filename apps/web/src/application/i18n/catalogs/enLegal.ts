// English copy for the privacy policy (/privacy-policy) and the terms of use (/terms). Plain words
// (grade 6–8), and accurate to what the app does: change this copy whenever a data flow changes,
// and update LEGAL_UPDATED in application/legal/operator.ts. The operator's details are not here:
// they come from LEGAL_OPERATOR in that same file.

export const enLegal = {
  legal: {
    updated: 'Last updated: {date}',
    draftTitle: 'Draft: some details are missing',
    draftBody:
      'The name, address and contact email of the people who run Inclusion are not filled in yet. The owner of this site must add them before this page is final.',
    notSet: 'Not filled in yet',
    operatorTitle: 'Who runs Inclusion',
    operatorName: 'Operator',
    operatorAddress: 'Address',
    operatorEmail: 'Contact email',
    operatorLaw: 'Governing law',
    contentsLabel: 'On this page',
    linksLabel: 'Legal',
    privacyLink: 'Privacy policy',
    termsLink: 'Terms of use',
    agree:
      'By signing in or trying the demo, you agree to the terms of use and the privacy policy.',
    privacy: {
      eyebrow: 'Privacy policy',
      title: 'Your health data stays on your device',
      lede: 'What Inclusion keeps on your device, what it ever sends, who helps us run it, and how to erase it all.',
      summary: {
        title: 'The short version',
        li1: 'Your records, facts and results are read and checked on your device. They are not sent to us.',
        li2: 'What you save is locked (encrypted) on your device, with a key that never leaves it.',
        li3: 'A few features use the internet. Each one is listed below, and the Privacy Ledger in the app lists every request the app makes.',
        li4: 'Health details go to a cloud AI model only if you turn that on, and only as a short summary with no name or other identifiers.',
        li5: 'We never sell your data. There are no ads and no ad trackers.',
        li6: 'You can erase everything on your device at any time with Erase everything (Panic Wipe).',
      },
      device: {
        title: 'What stays on your device',
        p1: 'Inclusion does its main work on your phone or computer: it reads your records, finds the facts, and checks them against the trial list there.',
        li1: 'Records you import or photograph, the facts you confirm, your notes and check-ins, your results and your saved trials.',
        li2: 'All of this is kept in an encrypted vault on your device. On the web, the lock key can’t be copied out of the browser.',
        li3: 'AI that runs on your device (Gemini Nano in Chrome or on Android, or Apple’s on-device model on iPhone) reads your records there. That text does not leave the device.',
        li4: 'Your language, theme and other settings are stored only on your device too.',
      },
      sent: {
        title: 'What leaves your device, and when',
        p1: 'The app needs the internet for a few things. None of them send your records.',
        li1: 'Trial list: the app downloads the same public trial list everyone gets. Nothing about you is sent to get it.',
        li2: 'Sign-in: if you make an account, Firebase Authentication (by Google) keeps your email address, phone number, or Google or Apple account ID, so you can sign in.',
        li3: 'Security check: to block abuse, the app proves it is the real app (reCAPTCHA Enterprise on the web, Play Integrity on Android, App Attest on iPhone). These checks use device and browser signals, never your health data.',
        li4: 'App settings: the app downloads on and off switches and limits from Firebase Remote Config. This uses a random ID for the app install.',
        li5: 'Lab test explanations: when you ask what a test means, only the public name of the test goes to Google’s cloud AI model, never your result.',
        li6: 'Report a problem: if you report a mistake in a trial listing, we get the trial ID, the kind of problem and any comment you write. Please don’t put personal details in the comment.',
        li7: 'Patient portal: if you connect a patient portal, your records come straight from the portal to your device. They don’t pass through our servers.',
        li8: 'Website visits: like any website, our hosting (Google) sees your internet address and browser type when pages load.',
      },
      cloud: {
        title: 'Cloud AI backup: only if you turn it on',
        p1: 'If your device can’t run AI itself, you can choose “Device first, private cloud backup” in Privacy. Only then may the app send a short summary to Google’s Gemini model, through Firebase AI Logic and the Gemini Developer API.',
        p2: 'The summary has no name, birth date, address, ZIP code, record number, notes, quotes or exact dates. It holds the facts the trial rules need (such as cancer type or a lab value) and the rules to check. The Privacy Ledger shows the exact summary each time.',
        p3: 'You can turn this off at any time. We switched off Firebase AI monitoring logs for these calls. Google handles each request under the Gemini API terms.',
      },
      brief: {
        title: 'Sharing a brief with your care team',
        p1: 'When you share a brief, it is locked on your device first. Our server stores only the locked copy. The key is in the part of the link after the # sign, which browsers never send to a server.',
        p2: 'Anyone with the full link can open the brief, so share it only with your care team. A link works for up to 7 days. Then it stops working and the stored copy is deleted.',
        p3: 'Your care team’s answers are locked with the same key. You choose which answers to keep.',
      },
      hearth: {
        title: 'Family circle (Hearth)',
        p1: 'If you start a family circle, its devices share facts, results and alerts with each other. Everything is locked on a device before it is sent, with keys that only circle members have. Our server holds locked mailboxes it can’t read, and it doesn’t know who is in the circle.',
        p2: 'Each mailbox item has an end date of at most 30 days. When two members are online at the same time, data can go straight between their devices. To connect, the devices ask Google’s public STUN server, which sees their internet addresses.',
        p3: 'If a family device answers your trial questions, it uses its own on-device AI, never the cloud.',
      },
      push: {
        title: 'Notifications',
        p1: 'If you turn on circle alerts, your device’s push token (from Firebase Cloud Messaging) is saved under a random slot for the circle, with no name or account. The token stops being used after 30 days unless the app renews it.',
        p2: 'A notice only says “Inclusion has an update”. It never says what happened or who it is about. The Android and iPhone apps may also get an empty message when a new trial list is ready.',
      },
      pressure: {
        title: 'Criteria Pressure Map: only if you join',
        p1: 'If you choose to help, once a week your device picks one kind of trial rule that kept you out. It adds random noise on your device before sending (a method called randomized response), so no single answer says anything certain about you.',
        p2: 'The server keeps only totals. You can stop at any time.',
      },
      counts: {
        title: 'Usage counts: only if you turn them on',
        p1: 'You can choose to send counts that help us improve the app: where the AI ran (on the device, in the cloud, or rules only), about how long it took, and whether it had to fall back. You can also choose to add to public counts, such as screenings run.',
        p2: 'Counts are added to daily totals. They hold no health data, no trial IDs and no exact times. Demo use never counts. To stop abuse, the server counts how often each account sends counts that day, and deletes that count after two days.',
      },
      demo: {
        title: 'The demo',
        p1: 'Try the demo signs you in as a new anonymous user, with no account. It shows synthetic (made-up) patients only. Please don’t enter real health data in the demo.',
        p2: 'Ending the demo deletes that anonymous user. Any demo user left over is deleted after 30 days.',
      },
      processors: {
        title: 'Who helps us run Inclusion',
        p1: 'We use Google services: Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting, Remote Config, App Check, Cloud Messaging and AI Logic), Google Cloud, reCAPTCHA Enterprise and the Gemini Developer API. Google processes data for us under its own terms. Our servers are in the United States.',
        p2: 'On phones, Apple and Google also deliver the app, its updates and push notices.',
      },
      sale: {
        title: 'We don’t sell your data',
        p1: 'We never sell or rent your data, and we don’t use it for ads. We share data only with the services above, or when the law requires it.',
      },
      keep: {
        title: 'How long we keep things',
        li1: 'Data on your device: until you erase it, or until auto-erase runs, if you set it.',
        li2: 'Shared briefs: up to 7 days.',
        li3: 'Family circle items and push tokens: up to 30 days each.',
        li4: 'Demo users: deleted when the demo ends, or after 30 days.',
        li5: 'Your account: until you ask us to delete it.',
        li6: 'Problem reports: as long as we need them to fix the trial listing.',
      },
      erase: {
        title: 'How to delete everything',
        li1: 'On your device: open Privacy and tap Erase everything (Panic Wipe). The key is deleted first, so nothing readable is left. You can also set it to erase on its own after some days without use.',
        li2: 'The demo: sign out, or start a new demo. Either one deletes the demo user.',
        li3: 'Your account: email us at the contact address on this page and ask us to delete it. We delete it within 30 days. Your health data was never on our servers, so there is nothing else to remove.',
      },
      rights: {
        title: 'Your rights',
        p1: 'Depending on where you live (for example, the GDPR in Europe or the CCPA in California), you may have the right to see, correct, delete or move your data, and to object to how it is used.',
        p2: 'Most of your data is only on your device, where you control it. For anything else, contact us. You can also complain to your local data protection authority.',
      },
      children: {
        title: 'Children',
        p1: 'Inclusion is for adults 18 and older, and for caregivers who help a patient. It is not meant for children to use on their own.',
      },
      changes: {
        title: 'Changes to this policy',
        p1: 'If we change this policy, we update the date at the top. If a change is important, we also tell you in the app.',
      },
      contact: {
        title: 'Contact',
        p1: 'Questions about your privacy, or want your account deleted? Write to the contact email below.',
      },
    },
    terms: {
      eyebrow: 'Terms of use',
      title: 'The rules for using Inclusion',
      lede: 'What Inclusion is, what it is not, and what we ask of you. Please read them before you use the app.',
      accept: {
        title: 'Agreeing to these terms',
        p1: 'These terms are an agreement between you and the operator named on this page. By using Inclusion, including the demo, you agree to them. If you don’t agree, please don’t use it.',
      },
      advice: {
        title: 'Not medical advice',
        p1: 'Inclusion helps you get ready to talk with your care team about clinical trials. It does not give medical advice, a diagnosis or treatment.',
        p2: 'Always talk to your doctor before you make a health decision. In an emergency, call your local emergency number.',
      },
      device: {
        title: 'Not a medical device',
        p1: 'Inclusion is not a medical device. No health authority (such as the FDA) has cleared or approved it. Don’t use it to diagnose, treat or watch over any illness.',
      },
      results: {
        title: 'What a result means',
        p1: '“Possible match” means none of the trial rules we could check ruled you out. It is not a promise: only the study team can confirm if you can join a trial.',
        p2: 'Trial details come from ClinicalTrials.gov and can be out of date or wrong. AI can make mistakes, so always check the trial’s own wording with the study team.',
      },
      who: {
        title: 'Who can use Inclusion',
        p1: 'You must be 18 or older. You may use Inclusion for yourself, or as a caregiver for a patient who agrees, or whom you are allowed to act for.',
      },
      status: {
        title: 'A research and demo project',
        p1: 'Inclusion is a research and demo project. Features may change, stop working or be removed at any time.',
        p2: 'The demo uses synthetic (made-up) patients only. Don’t enter a real person’s health data in the demo.',
      },
      care: {
        title: 'Your account and your device',
        p1: 'Keep your sign-in details and your device safe. Your health data is stored only on your device, so if you lose it or erase it, we can’t get the data back.',
      },
      fair: {
        title: 'Fair use',
        li1: 'Don’t try to break, overload or get around the app’s security.',
        li2: 'Don’t use Inclusion to harm anyone or to collect other people’s data.',
        li3: 'Share a brief link only with people you trust: anyone with the link can open it until it expires.',
        li4: 'Don’t put personal details in a problem report.',
      },
      code: {
        title: 'Open-source code',
        p1: 'The Inclusion source code is open under the Apache License 2.0. That license covers the code. These terms cover your use of the service we run. Other names and logos belong to their owners.',
      },
      warranty: {
        title: 'No warranty',
        p1: 'Inclusion is provided “as is” and “as available”, without any warranty, as far as the law allows. We don’t promise that it is correct, complete, always available or free of errors.',
      },
      liability: {
        title: 'Limits on our responsibility',
        p1: 'As far as the law allows, the operator is not responsible for any loss or harm from using Inclusion, or from not being able to use it, including choices made because of its results. Some places don’t allow these limits, so they may not apply to you.',
      },
      changes: {
        title: 'Changes and ending',
        p1: 'We may change these terms. We update the date at the top, and tell you in the app if a change is important. You can stop using Inclusion at any time. To remove your data first, use Erase everything.',
      },
      law: {
        title: 'Governing law',
        p1: 'These terms are governed by the law named below.',
      },
      contact: {
        title: 'Contact',
        p1: 'Questions about these terms? Write to the contact email below.',
      },
    },
  },
};
