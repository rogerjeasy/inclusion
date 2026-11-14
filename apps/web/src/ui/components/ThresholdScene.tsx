/**
 * The Threshold, in 3D: a door swings open, dawn light spills across the floor, and a figure
 * steps into it. Pure CSS (perspective + preserve-3d), so it costs no script and no network.
 * Decorative only (aria-hidden); motion stops under prefers-reduced-motion.
 */
export function ThresholdScene({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  return (
    <div className={`scene scene--${size}`} aria-hidden="true">
      <div className="scene__view">
        <div className="scene__glow" />
        <div className="scene__stage">
          <div className="scene__wall">
            <div className="scene__doorway">
              <div className="scene__rays" />
              <svg className="scene__figure" viewBox="0 0 40 100">
                <circle cx="20" cy="15" r="9" fill="currentColor" />
                <path d="M5 100C5 58 10 32 20 32s15 26 15 68Z" fill="currentColor" />
              </svg>
            </div>
            <div className="scene__door" />
          </div>
          <div className="scene__floor">
            <div className="scene__pool" />
            <div className="scene__shadow" />
          </div>
        </div>
        <div className="scene__motes">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
