// English copy for the iOS photo inputs (Report Snap, the paper report, the After-Visit Summary),
// part of the English source catalog (AGENTS.md §5). Grade 6–8 reading level; never "eligible".

export const enIosPhoto = {
  iosPhoto: {
    camera: 'Take a photo',
    library: 'Choose a photo',
    sample: 'Try a synthetic photo',
    sampleHint:
      'In the demo, you photograph a synthetic page drawn on this device from the sample patient’s records.',
    reading: 'Reading the photo on this device…',
    private:
      'The photo is read on this device and is never saved or sent. Only what you keep is saved.',
    pageAlt: 'The photo that was read',
    wordsTitle: 'Words read from the photo',
    snapTitle: 'Photo of a report',
    snapBody:
      'Take or choose a photo of a pathology or lab report. Its words are read on this device, and every fact must quote them.',
    resultsTitle: 'Photo of a paper report',
    resultsBody:
      'Take or choose a photo of a printed lab or imaging report. Only numbers and sentences printed on it are kept.',
    visitTitle: 'Photo of the summary',
    visitBody:
      'Take or choose a photo of your After-Visit Summary. Its words are read on this device, then you choose what to keep.',
    errors: {
      DEMO_ONLY: 'In the demo, only the synthetic photo can be read.',
      DISABLED: 'Reading photos is turned off for now. You can paste the text instead.',
      NO_READER: 'This device can’t read text from photos. You can paste the text instead.',
      IMAGE_UNREADABLE: 'This photo couldn’t be opened. Try another photo.',
      NO_TEXT:
        'We couldn’t find any text in this photo. Take it again in good light, flat and in focus.',
      NOTHING_FOUND: 'We read the page but found nothing to add. You can add facts by hand.',
      NO_SAMPLE: 'This sample patient has no synthetic page to photograph.',
    },
  },
};
