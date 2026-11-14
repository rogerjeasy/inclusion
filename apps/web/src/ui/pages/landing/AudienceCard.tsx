import { Icon, type IconName } from '../../components';

export function AudienceCard({
  icon,
  title,
  body,
}: {
  icon: IconName;
  title: string;
  body: string;
}) {
  return (
    <li className="card feature reveal flex flex-col gap-3">
      <span className="icon-tile icon-tile--dawn">
        <Icon name={icon} className="icon--lg" />
      </span>
      <h3 className="text-xl">{title}</h3>
      <p className="muted">{body}</p>
    </li>
  );
}
