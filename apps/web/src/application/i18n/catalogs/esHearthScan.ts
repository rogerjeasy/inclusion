// Spanish copy for scanning and showing the Hearth pairing QR code on the phone apps.
import type { Translation } from '../translate';

export const esHearthScan = {
  hearthScan: {
    scan: 'Escanear el código',
    hint: 'Apunte la cámara al código del otro dispositivo. La imagen se queda en este teléfono.',
    cameraDenied: 'Inclusion no puede usar la cámara. Escriba los 16 caracteres.',
    close: 'Cerrar la cámara',
    qrLabel: 'Código de emparejamiento en código QR',
    read: 'Código leído. Revise el nombre del dispositivo y únase.',
  },
} satisfies Translation;
