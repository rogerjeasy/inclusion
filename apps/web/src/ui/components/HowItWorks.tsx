import { useT, type MessageKey } from '../../application';
import type { IconName } from './Icon';
import { StepCard } from './StepCard';

const STEPS: readonly { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'cloud', title: 'landing.step1Title', body: 'landing.step1Body' },
  { icon: 'device', title: 'landing.step2Title', body: 'landing.step2Body' },
  { icon: 'people', title: 'landing.step3Title', body: 'landing.step3Body' },
];

/** The three-step story (trials in the cloud, you on your device, you choose what to share). */
export function HowItWorks() {
  const t = useT();
  return (
    <ol className="grid steps">
      {STEPS.map((step) => (
        <StepCard key={step.title} icon={step.icon} title={t(step.title)} body={t(step.body)} />
      ))}
    </ol>
  );
}
