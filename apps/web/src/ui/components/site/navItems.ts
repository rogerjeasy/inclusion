import type { MessageKey } from '../../../application';
import { SECTIONS, type SectionId } from '../../routing/paths';

/** Home-page sections in the header, in page order. */
export const NAV_ITEMS: readonly { section: SectionId; label: MessageKey }[] = [
  { section: SECTIONS.howItWorks, label: 'nav.howItWorks' },
  { section: SECTIONS.trials, label: 'nav.trials' },
  { section: SECTIONS.features, label: 'nav.features' },
  { section: SECTIONS.privacy, label: 'nav.privacy' },
  { section: SECTIONS.faq, label: 'nav.faq' },
];
