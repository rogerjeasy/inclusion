import { Aurora } from './Aurora';
import { HeroCopy } from './HeroCopy';
import { HeroVisual } from './HeroVisual';

export function HeroSection() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <Aurora />
      <div className="container hero__grid">
        <HeroCopy />
        <HeroVisual />
      </div>
    </section>
  );
}
