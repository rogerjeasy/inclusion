// Hearth services for UI tests: the real Web Crypto adapter over one in-memory mailbox, and the
// patient fakes' vault, model and notifier.
import type { DirectLinkPort, HearthServices, PatientServices } from '../application';
import { createHearthCrypto } from '../infra/hearth/crypto';
import { createMemoryMailbox } from '../infra/hearth/memoryMailbox';

export function fakeHearth(patient: PatientServices, direct?: DirectLinkPort) {
  const mailbox = createMemoryMailbox(patient.ledger);
  const port: HearthServices = {
    crypto: createHearthCrypto(),
    mailbox,
    demoMailbox: () => createMemoryMailbox(patient.ledger),
    openVault: patient.openVault,
    device: patient.device,
    notifier: patient.notifier,
    demoPack: patient.demoPack,
    now: patient.now,
    ...(direct && { direct }),
  };
  return { port, mailbox };
}
