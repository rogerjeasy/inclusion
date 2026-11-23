// Spanish copy for Hearth on iOS (translation of enHearthIos.ts). Never "elegible" (I7).
import type { NativeTranslation } from './native';

export const esHearthIos: NativeTranslation = {
  hearthIos: {
    scan: 'Escanear el código',
    scanTitle: 'Escanear el código de vinculación',
    scanHint: 'Apunte la cámara al código que muestra el otro dispositivo.',
    scanUnavailable: 'Este dispositivo no puede escanear códigos aquí. Escriba los 16 caracteres.',
    scanCancel: 'Cancelar',
    qrLabel: 'Código de vinculación como código QR',
    changeRole: 'Cambiar lo que puede ver',
    roleConfirm: '¿Cambiar a {name} a «{role}»? El círculo recibe claves nuevas al instante.',
    roleChanged: '{name} ahora es: {role}. El círculo tiene claves nuevas.',
    hostCannot: 'Este dispositivo no puede prestar su IA: {reason}',
    hostReason: {
      notEligible: 'no puede usar Apple Intelligence.',
      notEnabled: 'Apple Intelligence está desactivado en Ajustes.',
      downloading: 'su modelo en el dispositivo aún se está descargando.',
      unavailable: 'su IA en el dispositivo no está lista.',
      notSupported:
        'en iPhone, la IA del dispositivo por ahora solo responde para este dispositivo. Este teléfono sí puede usar la IA de un dispositivo familiar.',
    },
    reviewChanges: 'Revisar los cambios sugeridos ({count})',
    privacyLink: 'Abrir el círculo familiar',
    rungThisDevice: 'La IA de este iPhone. Nada sale de él.',
    relayNote:
      'Las respuestas de un dispositivo familiar pasan por los mismos controles que las de este teléfono.',
  },
};
