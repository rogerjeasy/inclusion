import { useMemo } from 'react';
import { encodeQr } from '../../../application';

/** The join link as a QR code, drawn on the device (no QR service ever sees the code). */
export function QrCode({ text, label }: { text: string; label: string }) {
  const qr = useMemo(() => encodeQr(text), [text]);
  const quiet = 4;
  const size = qr.size + quiet * 2;
  let path = '';
  qr.modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }),
  );
  return (
    <svg
      className="qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} className="qr__light" />
      <path d={path} className="qr__dark" />
    </svg>
  );
}
