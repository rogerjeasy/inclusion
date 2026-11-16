import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// Radix popovers measure their trigger; jsdom has no ResizeObserver.
if (!('ResizeObserver' in globalThis)) {
  class NoopResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.assign(globalThis, { ResizeObserver: NoopResizeObserver });
}
