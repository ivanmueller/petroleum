import { fullDay, type HomeRecords } from './model';

/** Each source's own latest date (`AGENTS.md`, rule 4), and when the page's records were read. */
export function DataDates({ dates }: { dates: HomeRecords['dates'] }) {
  return (
    <dl className="home-dates">
      <dt>Sale notices</dt>
      <dd>{fullDay(dates.saleNotices)}</dd>
      <dt>Licences, rigs</dt>
      <dd>{fullDay(dates.licencesAndRigs)}</dd>
      <dt>Production</dt>
      <dd>{dates.production}</dd>
      <dt>Updated</dt>
      <dd>{dates.updated}</dd>
    </dl>
  );
}

export function MadeUpTag() {
  return <span className="home-made-up">Made-up records</span>;
}
