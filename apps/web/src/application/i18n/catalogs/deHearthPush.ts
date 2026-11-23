// German copy for Hearth push (translation of enHearthPush.ts).
import type { Translation } from '../translate';

export const deHearthPush = {
  hearthPush: {
    title: 'Inclusion',
    body: 'Inclusion hat Neuigkeiten.',
    cardTitle: 'Hinweise bei geschlossener App',
    lede: 'Erhalten Sie auf diesem Gerät einen dezenten Hinweis, wenn jemand im Kreis eine Warnung auslöst. Der Hinweis sagt nie, was passiert ist oder um wen es geht. Öffnen Sie Inclusion, um ihn zu lesen.',
    statusOn: 'Auf diesem Gerät an.',
    statusOff: 'Auf diesem Gerät aus.',
    turnOn: 'Hinweise einschalten',
    turnOff: 'Hinweise ausschalten',
    turnedOn: 'Hinweise sind auf diesem Gerät an.',
    turnedOff: 'Hinweise sind auf diesem Gerät aus.',
    blocked:
      'Mitteilungen für Inclusion sind auf diesem Gerät blockiert. Erlauben Sie sie in den Browser- oder Systemeinstellungen und versuchen Sie es erneut.',
    unavailable:
      'Dieses Gerät oder dieser Browser kann bei geschlossener App keine Hinweise empfangen. Neue Warnungen erscheinen, wenn Sie die App öffnen.',
    demo: 'Der simulierte Familienlaptop lebt in diesem Browser und braucht keine Hinweise. Koppeln Sie zum Ausprobieren eine zweite Demo in einem anderen Tab oder auf einem anderen Gerät.',
    failed:
      'Hinweise konnten nicht eingeschaltet werden. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.',
    privacy:
      'So bleibt es privat: Der Server speichert für diesen Kreis nur einen zufälligen Geräteplatz und ein Zustell-Token, nie Ihren Namen oder Ihr Konto. Kein Hinweis enthält Inhalte.',
    channel: 'Hinweise aus dem Familienkreis',
    channelBody:
      'Ein dezenter Hinweis, wenn jemand in Ihrem Familienkreis eine Warnung auslöst. Er sagt nie, was passiert ist.',
  },
} satisfies Translation;
