import { useLocation, useNavigate } from 'react-router-dom';
import { usePatient, useT, type MessageKey } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Button, ButtonLink } from '../Button';
import { Icon } from '../Icon';

/** Results opened with this query start the check at once (the rail's "Check trials"). */
export const RUN_QUERY = 'run=1';

const STEPS: readonly MessageKey[] = ['demo.step1', 'demo.step2', 'demo.step3'];

/**
 * The demo's three steps (pick a synthetic patient, confirm the facts, check trials), with the next
 * action always in reach: the rail sticks under the top bar on every screen of a demo.
 */
export function DemoRail() {
  const t = useT();
  const { state, counts, screening, actions } = usePatient();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const done = [
    state.sampleId !== undefined,
    counts.confirmed > 0,
    state.lastScreening !== undefined,
  ] as const;
  const current = done.indexOf(false);

  const checkHere = () => void actions.runScreening();
  const action = (() => {
    if (current === 0)
      return pathname === PATHS.dashboard ? null : (
        <ButtonLink to={PATHS.dashboard}>{t('demo.next1')}</ButtonLink>
      );
    if (current === 1)
      return pathname === PATHS.facts ? (
        <Button
          onClick={() => {
            actions.confirmAll();
            navigate(`${PATHS.results}?${RUN_QUERY}`);
          }}
        >
          <Icon name="check" />
          {t('demo.next2Here')}
        </Button>
      ) : (
        <ButtonLink to={PATHS.facts}>{t('demo.next2')}</ButtonLink>
      );
    if (current === 2)
      return pathname === PATHS.results ? (
        <Button onClick={checkHere} disabled={screening.running}>
          <Icon name="flask" />
          {t('demo.next3')}
        </Button>
      ) : (
        <ButtonLink to={`${PATHS.results}?${RUN_QUERY}`}>
          <Icon name="flask" />
          {t('demo.next3')}
        </ButtonLink>
      );
    return pathname === PATHS.privacy ? null : (
      <ButtonLink to={PATHS.privacy} variant="secondary">
        <Icon name="shield" />
        {t('demo.done')}
      </ButtonLink>
    );
  })();

  return (
    <nav className="demo-rail no-print" aria-label={t('demo.railLabel')}>
      <ol className="demo-rail__steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={`demo-rail__step${done[i] ? ' demo-rail__step--done' : ''}${
              i === current ? ' demo-rail__step--current' : ''
            }`}
            aria-current={i === current ? 'step' : undefined}
          >
            <span className="demo-rail__num" aria-hidden="true">
              {done[i] ? <Icon name="check" /> : i + 1}
            </span>
            <span className="demo-rail__label">{t(label)}</span>
            {done[i] && <span className="visually-hidden"> ({t('demo.stepDone')})</span>}
          </li>
        ))}
      </ol>
      {action}
    </nav>
  );
}
