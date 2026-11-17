import { useT } from '../../../application';
import { Icon } from '../../components';

/**
 * What moves between the device and the cloud: public checklists flow down, and the lane up for
 * health data is closed. The words carry the meaning; the moving dots only decorate them.
 */
export function DataFlow() {
  const t = useT();
  return (
    <figure className="flow" aria-label={t('home3.flowLabel')}>
      <div className="flow__node flow__node--cloud">
        <span className="flow__node-icon">
          <Icon name="cloud" />
        </span>
        <span className="flex flex-col">
          <strong>{t('home3.flowCloud')}</strong>
          <span>{t('home3.flowCloudNote')}</span>
        </span>
      </div>
      <div className="flow__lanes">
        <div className="flow__lane flow__lane--down">
          <span className="flow__track" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="flow__label">
            <Icon name="arrow-right" className="flow__arrow flow__arrow--down" />
            <span className="flex flex-col">
              <strong>{t('home3.flowDown')}</strong>
              <span>{t('home3.flowDownNote')}</span>
            </span>
          </span>
        </div>
        <div className="flow__lane flow__lane--up">
          <span className="flow__track flow__track--blocked" aria-hidden="true">
            <span className="flow__lock">
              <Icon name="lock" />
            </span>
          </span>
          <span className="flow__label">
            <Icon name="arrow-right" className="flow__arrow flow__arrow--up" />
            <span className="flex flex-col">
              <strong>{t('home3.flowUp')}</strong>
              <span>{t('home3.flowUpNote')}</span>
            </span>
          </span>
        </div>
      </div>
      <div className="flow__node flow__node--device">
        <span className="flow__node-icon">
          <Icon name="device" />
        </span>
        <span className="flex flex-col">
          <strong>{t('home3.flowDevice')}</strong>
          <span>{t('home3.flowDeviceNote')}</span>
        </span>
      </div>
    </figure>
  );
}
