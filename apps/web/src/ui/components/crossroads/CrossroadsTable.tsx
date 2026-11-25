// The accessible table alternative: one row per measure, one column per path. Every cell carries
// its ID, which the plain-language summary cites.
import {
  CELL_ROWS,
  usePreferences,
  type Cell,
  type CellRow,
  type ComparisonTable,
  type MessageKey,
} from '../../../application';
import { burdenValue } from '../../lib/burden';
import { cellAnchor, durationText, pathName } from '../../lib/crossroads';
import { formatDate, formatNumber } from '../../lib/format';

const ROW_KEY = {
  open: 'crossroads.rowOpen',
  closed: 'crossroads.rowClosed',
  after: 'crossroads.rowAfter',
  dates: 'crossroads.rowDates',
  start: 'crossroads.rowStart',
  stop: 'crossroads.rowStop',
  visits: 'crossroads.rowVisits',
  trip: 'crossroads.rowTrip',
  travel: 'crossroads.rowTravel',
  distance: 'crossroads.rowDistance',
  biopsy: 'crossroads.rowBiopsy',
  placebo: 'crossroads.rowPlacebo',
} as const satisfies Record<CellRow, MessageKey>;

export function CrossroadsTable({ table, id }: { table: ComparisonTable; id: string }) {
  const { t, language } = usePreferences();
  const show = (c: Cell): string => {
    if (c.value === null) return t('crossroads.notListed');
    switch (c.row) {
      case 'start':
      case 'stop':
        return formatDate(language, c.value, { day: 'numeric', month: 'short', year: 'numeric' });
      case 'biopsy':
      case 'placebo':
        return burdenValue(t, language, c.value);
      case 'visits':
        return formatNumber(language, Number(c.value));
      case 'trip':
      case 'travel':
        return durationText(language, Number(c.value));
      case 'distance':
        return t('common.km', { km: formatNumber(language, Number(c.value)) });
      default:
        return formatNumber(language, Number(c.value));
    }
  };
  return (
    <div className="scroll-x" id={id}>
      <table className="compare-table crossroads-table">
        <caption className="fine-print">{t('crossroads.tableCaption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('crossroads.measure')}</th>
            {table.columns.map((c) => (
              <th key={c.letter} scope="col">
                {t('crossroads.pathLabel', { letter: c.letter })}: {pathName(t, c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CELL_ROWS.map((row) => (
            <tr key={row}>
              <th scope="row">{t(ROW_KEY[row])}</th>
              {table.columns.map((c) => (
                <td key={c.letter} id={cellAnchor(id, c.cells[row].id)}>
                  {show(c.cells[row])} <span className="crossroads-cell-id">{c.cells[row].id}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
