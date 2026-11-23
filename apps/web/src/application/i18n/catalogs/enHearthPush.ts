// English copy for Hearth push: alerts that reach a family member while the app is closed. The
// title and body are the generic notice on every lock screen (also resolved by iOS and Android
// from the generated native catalogs, keys hearthPush_title and hearthPush_body): never a name,
// never what happened.

export const enHearthPush = {
  hearthPush: {
    title: 'Inclusion',
    body: 'Inclusion has an update.',
    cardTitle: 'Alerts when the app is closed',
    lede: 'Get a quiet notice on this device when someone in the circle raises an alert. The notice never says what happened or who it is about. Open Inclusion to read it.',
    statusOn: 'On for this device.',
    statusOff: 'Off for this device.',
    turnOn: 'Turn on alerts',
    turnOff: 'Turn off alerts',
    turnedOn: 'Alerts are on for this device.',
    turnedOff: 'Alerts are off for this device.',
    blocked:
      'Notifications are blocked for Inclusion on this device. Allow them in your browser or system settings, then try again.',
    unavailable:
      'This device or browser can’t get alerts while Inclusion is closed. New alerts still show when you open the app.',
    demo: 'The simulated family laptop lives in this browser, so it needs no alerts. To try them, pair a second demo in another tab or on another device.',
    failed: 'Couldn’t turn on alerts. Check your connection and try again.',
    privacy:
      'How it stays private: the server keeps only a random device slot and a delivery token for this circle, never your name or account. Each notice carries no content.',
    channel: 'Family circle alerts',
    channelBody:
      'A quiet notice when someone in your family circle raises an alert. It never says what happened.',
  },
};
