// Italian copy for Hearth on iOS (translation of enHearthIos.ts). Never "idoneo" (I7).
import type { NativeTranslation } from './native';

export const itHearthIos: NativeTranslation = {
  hearthIos: {
    scan: 'Scansiona il codice',
    scanTitle: 'Scansiona il codice di abbinamento',
    scanHint: 'Inquadra con la fotocamera il codice sull’altro dispositivo.',
    scanUnavailable:
      'Questo dispositivo non può scansionare codici qui. Digita invece i 16 caratteri.',
    scanCancel: 'Annulla',
    qrLabel: 'Codice di abbinamento come codice QR',
    changeRole: 'Cambia cosa può vedere',
    roleConfirm: 'Cambiare {name} in «{role}»? Il cerchio riceve subito nuove chiavi.',
    roleChanged: '{name} ora è: {role}. Il cerchio ha nuove chiavi.',
    hostCannot: 'Questo dispositivo non può prestare la sua IA: {reason}',
    hostReason: {
      notEligible: 'non può usare Apple Intelligence.',
      notEnabled: 'Apple Intelligence è disattivato in Impostazioni.',
      downloading: 'il suo modello sul dispositivo si sta ancora scaricando.',
      unavailable: 'la sua IA sul dispositivo non è pronta.',
      notSupported:
        'su iPhone, per ora l’IA sul dispositivo risponde solo per questo dispositivo. Questo telefono può comunque usare l’IA di un dispositivo di famiglia.',
    },
    reviewChanges: 'Vedi le modifiche proposte ({count})',
    privacyLink: 'Apri il cerchio familiare',
    rungThisDevice: 'L’IA di questo iPhone. Non esce nulla.',
    relayNote:
      'Le risposte di un dispositivo di famiglia passano dagli stessi controlli di quelle fatte su questo telefono.',
  },
};
