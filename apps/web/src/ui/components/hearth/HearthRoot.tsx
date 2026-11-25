// The circle for the signed-in workspace, with navigation: a tap on an alert's quiet notification
// opens the Family circle page at its alerts, where the "Call the clinic" button is.
import { useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { HearthProvider, type HearthServices } from '../../../application';
import { PATHS } from '../../routing/paths';

export function HearthRoot({
  services,
  children,
}: {
  services: HearthServices;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const openAlerts = useCallback(() => navigate(`${PATHS.circle}#alerts`), [navigate]);
  return (
    <HearthProvider services={services} onOpenAlerts={openAlerts}>
      {children}
    </HearthProvider>
  );
}
