import { FaqSection } from '../landing/FaqSection';
import { SitePage } from './SitePage';

export function FaqPage() {
  return (
    <SitePage copy="faq">
      <FaqSection />
    </SitePage>
  );
}
