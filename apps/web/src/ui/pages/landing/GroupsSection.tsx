import { useT, type Group } from '../../../application';
import { SectionHeading } from '../../components';
import { GroupPill } from '../../components/patient/bits';
import { Section } from './Section';

const GROUPS: readonly Group[] = ['POSSIBLE_MATCH', 'NEEDS_CONVERSATION', 'NOT_A_MATCH'];

/** The three ways a result can read. Never a yes: only the study team can confirm (I7). */
export function GroupsSection() {
  const t = useT();
  return (
    <Section labelledBy="groups-title">
      <SectionHeading
        id="groups-title"
        eyebrow={t('site.groups.eyebrow')}
        title={t('site.groups.title')}
      />
      <ul className="grid [--grid-min:16rem]">
        {GROUPS.map((g) => (
          <li key={g} className={`card feature group-card group-card--${g} reveal`}>
            <GroupPill group={g} />
            <p>{t(`groupHelp.${g}`)}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
