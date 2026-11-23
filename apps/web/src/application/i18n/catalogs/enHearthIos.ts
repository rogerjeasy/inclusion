// English copy for Hearth, the family circle, used only by the iOS app (scanning a pairing code,
// drawing it, changing a role, and why this device can't lend its AI). Never "eligible" (I7).

export const enHearthIos = {
  hearthIos: {
    scan: 'Scan the code',
    scanTitle: 'Scan the pairing code',
    scanHint: 'Point the camera at the code on the other device.',
    scanUnavailable: 'This device can’t scan codes here. Type the 16 characters instead.',
    scanCancel: 'Cancel',
    qrLabel: 'Pairing code as a QR code',
    changeRole: 'Change what they can see',
    roleConfirm: 'Change {name} to “{role}”? The circle gets new keys at once.',
    roleChanged: '{name} is now: {role}. The circle has new keys.',
    hostCannot: 'This device can’t lend its AI: {reason}',
    hostReason: {
      notEligible: 'it can’t run Apple Intelligence.',
      notEnabled: 'Apple Intelligence is turned off in Settings.',
      downloading: 'its on-device model is still downloading.',
      unavailable: 'its on-device AI isn’t ready.',
      notSupported:
        'on iPhone, the on-device AI answers only for this device for now. This phone can still borrow a family device’s AI.',
    },
    reviewChanges: 'Review suggested changes ({count})',
    privacyLink: 'Open the family circle',
    rungThisDevice: 'The AI on this iPhone. Nothing leaves it.',
    relayNote:
      'Answers from a family device go through the same checks as answers made on this phone.',
  },
};
