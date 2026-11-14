import type { ReactNode } from 'react';

/** A phone in 3D perspective, gently floating. Its screen shows `children`. */
export function PhoneMockup({ children }: { children: ReactNode }) {
  return (
    <div className="phone">
      <div className="phone__screen">
        <span className="phone__island" />
        {children}
      </div>
    </div>
  );
}
