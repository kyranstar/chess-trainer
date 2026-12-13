/** A "Find the move" link opened by someone already using the app (ADR-090): the position on its own page, not recorded, then back to Today. */
import { go, href, type Route } from '../app/router';
import { readTry } from '../share/tryLink';
import { FindTheMove } from './FindTheMove';
import { Today } from './Today';
import type { Learner } from '../app/store';

export function TryPage({ route, learner }: { route: Route; learner: Learner }) {
  const puzzle = readTry(route.parts);
  if (!puzzle) return <Today learner={learner} />;
  return (
    <div className="page tour try-page" data-testid="try-page">
      <a className="back" href={href('today')}>Today</a>
      <div className="tour-body">
        <FindTheMove key={route.parts.join('/')} puzzle={puzzle} nextLabel="Back to Today" onNext={() => go('today')} />
      </div>
    </div>
  );
}
