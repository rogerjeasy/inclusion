// Gemini Nano in real Chrome, through the app's own on-device judge on the dev-only runner page
// apps/web/demo-pack-runner.html (pnpm dev:web). Shared by build-demo-pack.ts (JUDGE=device) and
// run-trialgpt.ts (--arm device|hybrid). The page calls the app's JudgePort ONLY_ON_DEVICE; the
// caller applies the fail-closed validator to every reply, exactly as for the cloud judge.
import type { JudgePort, JudgeResult } from '../../../apps/web/src/application/patient/ports.ts';

type JudgeArgs = Parameters<JudgePort['judge']>;

/** What apps/web/src/devtools/demoPackRunner.ts puts on the runner page's window. */
interface RunnerGlobals {
  inclusionDemoPackJudge?: (summary: JudgeArgs[0], batch: JudgeArgs[1]) => Promise<JudgeResult>;
  inclusionDemoPackModel?: string;
}

export interface DeviceRunner {
  /** The model label the page reports, e.g. "Gemini Nano (Chrome 157)". */
  readonly model: string;
  judge(summary: JudgeArgs[0], batch: JudgeArgs[1]): Promise<JudgeResult>;
  close(): Promise<void>;
}

export const DEFAULT_RUNNER_URL = 'http://localhost:5173/demo-pack-runner.html';

/** Opens the runner in a persistent Chrome profile whose on-device model is (or will be) downloaded. */
export async function openDeviceRunner(
  profile: string | undefined,
  url: string = DEFAULT_RUNNER_URL,
): Promise<DeviceRunner> {
  if (!profile)
    throw new Error('the device judge needs CHROME_PROFILE: a Chrome profile directory');
  const { chromium } = await import('playwright-core');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: false,
    // The on-device model arrives through Chrome's component updater.
    ignoreDefaultArgs: ['--disable-component-update', '--disable-background-networking'],
    args: [
      '--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano',
    ],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(0);
  await page.goto(url);
  const ready = () =>
    page.waitForFunction(
      () => (globalThis as unknown as RunnerGlobals).inclusionDemoPackJudge !== undefined,
      null,
      { timeout: 120_000 },
    );
  try {
    await ready();
  } catch {
    const status = await page
      .locator('#status')
      .innerText()
      .catch(() => 'no status');
    await context.close();
    throw new Error(`the on-device model is not ready in that profile (${status})`);
  }
  const model = await page.evaluate(
    () => (globalThis as unknown as RunnerGlobals).inclusionDemoPackModel ?? 'Gemini Nano (Chrome)',
  );
  return {
    model,
    close: () => context.close(),
    async judge(summary, batch) {
      const once = () =>
        page.evaluate(
          ([s, b]) => {
            const judge = (globalThis as unknown as RunnerGlobals).inclusionDemoPackJudge;
            if (!judge) throw new Error('the on-device judge went away');
            return judge(s, b);
          },
          [summary, batch] as const,
        );
      try {
        return await once();
      } catch {
        // The dev server reloaded the page (a source file changed): wait for the judge, ask again.
        await ready().catch(() => page.reload().then(ready));
        return once();
      }
    },
  };
}
