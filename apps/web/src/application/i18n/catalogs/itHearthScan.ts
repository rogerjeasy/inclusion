// Italian copy for scanning and showing the Hearth pairing QR code on the phone apps.
import type { Translation } from '../translate';

export const itHearthScan = {
  hearthScan: {
    scan: 'Scansiona il codice',
    hint: 'Inquadra il codice sull’altro dispositivo. L’immagine resta su questo telefono.',
    cameraDenied: 'Inclusion non può usare la fotocamera. Digita invece i 16 caratteri.',
    close: 'Chiudi la fotocamera',
    qrLabel: 'Codice di abbinamento come codice QR',
    read: 'Codice letto. Controlla il nome del dispositivo, poi unisciti.',
  },
} satisfies Translation;
