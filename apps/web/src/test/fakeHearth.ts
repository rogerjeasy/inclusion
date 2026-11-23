// Hearth services for UI tests: the real Web Crypto adapter over one in-memory mailbox, and the
// patient fakes' vault, model and notifier.
import type { DirectLinkPort, HearthServices, PatientServices } from '../application';
import { createHearthCrypto } from '../infra/hearth/crypto';
import { createMemoryMailbox } from '../infra/hearth/memoryMailbox';
import { fakePush } from './fakePush';

export function fakeHearth(patient: PatientServices, direct?: DirectLinkPort) {
  const mailbox = createMemoryMailbox(patient.ledger);
  const push = fakePush();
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
    push: push.port,
  };
  return { port, mailbox, push };
}
