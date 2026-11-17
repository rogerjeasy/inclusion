import { HeroCopy } from './HeroCopy';
import { HeroVisual } from './HeroVisual';

/** The home page's opening: night sky, dawn light on the horizon, the product in front. */
export function HeroSection() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero__sky" aria-hidden="true">
        <span className="hero__orb hero__orb--a" />
        <span className="hero__orb hero__orb--b" />
        <span className="hero__orb hero__orb--c" />
        <span className="hero__grid-lines" />
        <span className="hero__horizon" />
      </div>
      <div className="container hero__grid">
        <HeroCopy />
        <HeroVisual />
      </div>
    </section>
  );
}
