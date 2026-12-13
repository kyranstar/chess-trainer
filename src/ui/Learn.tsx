import { isAdminLike } from '../account/role';
import { type ReactNode, useMemo, useState } from 'react';
import { go, href } from '../app/router';
import { type Learner, useDb, useDueReviews, useNow, useOnline } from '../app/store';
import { CONCEPT_BY_ID, courseSize, LESSON_BY_ID, LINK_PROVIDERS, linksFor, SOURCE_BY_ID, THEMES } from '../content';
import type { Concept, Lesson, LessonLink } from '../content/types';
import { recordLessonEvent } from '../db/db';
import { CHECK, type ConceptStatus, KPK_CHECK, needsRefresh, nextToLearn } from '../learn/curriculum';
import { learnedCount, learnLabel, statusLine } from '../learn/labels';
import { topicStart } from '../learn/topicLesson';
import { formatPct } from '../metrics/metrics';
import { LessonPlayer } from './LessonPlayer';
import { CheckRunner } from './runners';
import { RunFrame } from './Stage';
import { Ring, Tick } from './Home';
import { useGames } from './Games';
import { useWorld } from '../world/WorldHome';
import { WorldMap } from '../world/WorldMap';

const STAGE_LABEL: Record<ConceptStatus['stage'], string> = {
  new: 'Not started',
  started: 'Started',
  taught: 'Studied, not yet checked',
  demonstrated: 'Demonstrated',
};

export function stageText(s: ConceptStatus, now: number = Date.now()): string {
  if (needsRefresh(s, now)) return s.lastCheck?.passed ? 'Demonstrated, test due again' : 'Demonstrated earlier, last test not passed';
  if (s.stage === 'demonstrated') return s.demonstratedVia === 'pretest' ? 'Demonstrated by pre-test' : 'Demonstrated';
  if (s.stage === 'taught' && !s.assessable) return 'Studied';
  if (s.stage === 'taught' && s.taughtVia === 'self-reported-link') return 'Marked done by you, not yet checked';
  return STAGE_LABEL[s.stage];
}

export function evidenceText(s: ConceptStatus): string {
  if (!s.assessable) return 'No test of its own exists for this yet';
  if (s.evidence.n === 0) return 'Untested';
  const iv = s.evidence.interval!;
  const what = s.concept.assessment.kind === 'kpk-playout' ? 'endings played out correctly first time' : 'unseen solved first try';
  return `${s.evidence.successes} of ${s.evidence.n} ${what} (${formatPct(s.evidence.rate)}, plausible range ${formatPct(iv.lo)}–${formatPct(iv.hi)})${s.evidenceState === 'provisional' ? ', provisional' : ''}`;
}

/**
 * The course as six groups (ADR-069). The topics' twelve areas made a list five screens long
 * with a heading every three rows; for the screen they are gathered into groups a person
 * would name, and only the group being worked on is open. An area not named here is a group
 * of its own, so a new area in the content cannot go missing.
 */
const GROUPS: { name: string; areas: string[] }[] = [
  { name: 'Board vision and safety', areas: ['Board vision and safety'] },
  { name: 'Checkmates', areas: ['Checkmates'] },
  { name: 'Tactics', areas: ['Tactical motifs'] },
  { name: 'Openings', areas: ['Opening principles', 'Repertoire'] },
  { name: 'Endgames', areas: ['Pawn endgames', 'Rook endgames'] },
  { name: 'Strategy and calculation', areas: ['Defense and conversion', 'Candidate moves and calculation', 'Positional play', 'Time management'] },
];

/** What a topic's row says beside its name, only where there is something to do or to know. */
function rowNote(s: ConceptStatus, online: boolean): { text: string; due: boolean } | null {
  const label = learnLabel(s);
  if (label === 'Test due') return { text: 'Test due', due: true };
  if (label === 'Lesson again') return { text: 'Read again', due: true };
  if (label === 'Started') return { text: 'Started', due: true };
  if (!s.hasAnyLesson) return { text: 'no lesson yet', due: false };
  if (!online && !s.offlineLesson && s.stage === 'new') return { text: 'needs a connection', due: false };
  if (!s.prereqsMet && s.stage === 'new') return { text: `after ${s.unmetPrereqs.map((p) => CONCEPT_BY_ID.get(p)?.title).join(', ')}`, due: false };
  return null;
}

/**
 * Course: what was Learn and Practice (ADR-069). One screen for "what am I learning and what
 * can I practise": how far the course is, the next thing as the one filled block, the topics
 * in groups, and the ways to practise as three chips (everything Practice listed is behind "More").
 */
export function LearnHome({ learner }: { learner: Learner }) {
  const online = useOnline();
  const now = useNow();
  const due = useDueReviews(learner.reviews, now);
  // The same choice the daily session makes, so "next" means one thing in the app.
  const { pick: next, again } = nextToLearn(learner.statuses, { online, newToChess: learner.newToChess });
  const groups = useMemo(() => {
    const named = new Set(GROUPS.flatMap((g) => g.areas));
    const rules = learner.statuses.filter((s) => s.concept.audience);
    const extra = [...new Set(learner.statuses.filter((s) => !s.concept.audience && !named.has(s.concept.area)).map((s) => s.concept.area))];
    const course = [...GROUPS, ...extra.map((a) => ({ name: a, areas: [a] }))]
      .map((g) => ({ name: g.name, topics: learner.statuses.filter((s) => !s.concept.audience && g.areas.includes(s.concept.area)) }))
      .filter((g) => g.topics.length > 0);
    const rulesGroup = rules.length ? [{ name: 'The rules', topics: rules }] : [];
    // The rules of the game are the first group for someone who said they are new to chess, and the last for everyone else (ADR-067).
    return learner.newToChess ? [...rulesGroup, ...course] : [...course, ...rulesGroup];
  }, [learner.statuses, learner.newToChess]);
  const doneIn = (topics: ConceptStatus[]) => topics.filter((s) => (s.concept.audience ? s.stage === 'taught' : s.stage === 'demonstrated')).length;
  // Open: the group of the next topic, and any group with something due in it; with neither, the first.
  const wanted = (g: { topics: ConceptStatus[] }) => g.topics.some((s) => s.concept.id === next?.concept.id || rowNote(s, online)?.due);
  const [open, setOpen] = useState<Set<string> | null>(null);
  const isOpen = (g: { name: string; topics: ConceptStatus[] }, i: number) => (open ? open.has(g.name) : wanted(g) || (i === 0 && !groups.some(wanted)));
  const toggle = (name: string, to: boolean) => setOpen((was) => {
    const set = new Set(was ?? groups.filter((g, i) => isOpen(g, i)).map((g) => g.name));
    if (to) set.add(name);
    else set.delete(name);
    return set;
  });
  const learned = learnedCount(learner.statuses);
  const lesson = next ? LESSON_BY_ID.get(next.concept.localLessons[0] ?? '') : undefined;
  // The course drawn as the river (ADR-106); the topics are listed under it as before.
  const games = useGames();
  const world = useWorld(learner, games, now);
  return (
    <div className="page course is-world" data-testid="learn-home">
      <h1 className="map-title">Map</h1>
      <WorldMap world={world} />
      <div className="course-head">
        <h2>Topics</h2>
        <p data-testid="learn-counts"><Ring done={learned} of={courseSize(isAdminLike())} size={30} /><span><strong>{learned}</strong> of {courseSize(isAdminLike())} learned</span></p>
      </div>
      {!online && <p className="muted small">Offline.</p>}
      {next && (
        <section className="hero up-next">
          <div className="up-next-text">
            <p className="hero-kicker">Up next</p>
            <h2>{next.concept.title}</h2>
            <p className="hero-line">{again ? 'The lesson again' : next.stage === 'started' ? 'Lesson, started' : 'Lesson'}{lesson ? `, ${lesson.estMinutes} min` : ''}</p>
          </div>
          <a className="hero-go" data-testid="learn-next" href={href(`learn/${next.concept.id}`)}>{next.stage === 'started' ? 'Continue' : 'Start'}</a>
        </section>
      )}
      {groups.map((g, i) => {
        const done = doneIn(g.topics);
        return (
          <details key={g.name} className="concept-group" data-testid="course-group" data-group={g.name} open={isOpen(g, i)} onToggle={(e) => toggle(g.name, (e.currentTarget as HTMLDetailsElement).open)}>
            <summary>
              <h2>{g.name}</h2>
              <span className="group-bar" aria-hidden="true"><i style={{ width: `${(100 * done) / g.topics.length}%` }} /></span>
              <span className="group-count">{done} of {g.topics.length}</span>
            </summary>
            <ul className="course-list">
              {g.topics.map((s) => {
                const note = rowNote(s, online);
                // A topic passed once keeps its tick while its test is due again: the chip says that.
                const mark = s.stage === 'demonstrated' ? 'done' : s.stage === 'new' ? 'new' : 'part';
                return (
                  <li key={s.concept.id}>
                    <a href={href(`learn/${s.concept.id}`)} data-testid={`concept-${s.concept.id}`} data-stage={s.stage}>
                      <span className={`topic-mark is-${mark}`} aria-hidden="true">{mark === 'done' && <Tick size={12} />}</span>
                      <span className="concept-name">{s.concept.title}</span>
                      {note && <span className={note.due ? 'topic-chip' : 'topic-note'}>{note.text}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
      <div className="course-practise" data-testid="course-practise">
        <span>Practise</span>
        <a className="is-games" data-testid="course-mix" href={href('practice/run', { mode: 'mix' })}>A mix</a>
        {due.length > 0 && <a className="is-review" data-testid="course-review" href={href('practice/run', { mode: 'review' })}>{due.length} to review</a>}
        <a className="is-more" data-testid="course-more" href={href('practice')}>More</a>
      </div>
    </div>
  );
}

function providerName(l: LessonLink): string {
  return LINK_PROVIDERS[l.sourceId]?.name ?? l.sourceId;
}

/** Everything about one concept: definition, lessons (local and linked), and the check. */
export function ConceptStudy({ concept, learner, sessionId, onTaught, embedded, comeback = false }: {
  concept: Concept; learner: Learner; sessionId: string | null; onTaught?: () => void; embedded?: boolean;
  /** The topic is back on evidence (ADR-083 §6a): its lesson opens, on the guided positions. */
  comeback?: boolean;
}) {
  const db = useDb();
  const online = useOnline();
  const status = learner.statuses.find((s) => s.concept.id === concept.id)!;
  // In a session the lesson stored on the device opens at once: the learner tapped "start
  // training", not "choose how to study". Leaving the lesson shows the other ways.
  const [mode, setMode] = useState<{ kind: 'overview' } | { kind: 'lesson'; id: string } | { kind: 'check' }>(() =>
    embedded && concept.localLessons.length > 0 && (status.again || comeback || (status.stage !== 'taught' && status.stage !== 'demonstrated')) ? { kind: 'lesson', id: concept.localLessons[0]! } : { kind: 'overview' });
  const [opened, setOpened] = useState<string | null>(null);
  const openedBefore = learner.events.some((e) => e.conceptId === concept.id && e.type === 'link-opened');
  // A lesson that is back after a test that was not passed: opened since then (a reload in between must not take the button away).
  const openedSince = status.again && status.againBegunAt !== null;
  const def = concept.descriptionTheme ? THEMES[concept.descriptionTheme] : undefined;

  // On the concept's own page a lesson or a check gets the same frame as any other run: the
  // way back in the bar, the count beside it, the buttons pinned to the bottom.
  const overview = () => setMode({ kind: 'overview' });
  const framed = (title: string, inner: ReactNode) => (embedded ? inner : (
    <RunFrame testid="concept-run" back={{ href: href(`learn/${concept.id}`), label: concept.title, onClick: overview }} title={title}>{inner}</RunFrame>
  ));
  if (mode.kind === 'lesson') {
    const lesson = LESSON_BY_ID.get(mode.id)!;
    const done = new Set(learner.events.filter((e) => e.type === 'local-completed' && e.conceptId === concept.id).map((e) => e.lessonId));
    const topic = lesson.guided ? topicStart({ again: embedded ? status.again : false, comeback: !!embedded && comeback, finished: done, lessonId: lesson.id }) : undefined;
    return framed('Lesson', <LessonPlayer key={lesson.id} lesson={lesson} sessionId={sessionId} showExit={!!embedded} topic={topic} onOpenLesson={(id) => setMode({ kind: 'lesson', id })} onFinished={() => { overview(); onTaught?.(); }} onExit={overview} />);
  }
  if (mode.kind === 'check') {
    return framed('', <CheckRunner concept={concept} learner={learner} sessionId={sessionId} onDone={overview} />);
  }

  async function open(l: LessonLink) {
    await recordLessonEvent(db, { conceptId: concept.id, lessonId: null, url: l.url, type: 'link-opened', ts: Date.now() });
    setOpened(l.url);
  }
  async function markDone() {
    await recordLessonEvent(db, { conceptId: concept.id, lessonId: null, url: opened, type: 'link-marked-done', ts: Date.now() });
    setOpened(null);
    onTaught?.();
  }

  const page = (inner: ReactNode) => (embedded ? inner : <div className="page"><a className="back" href={href('learn')}>Learn</a>{inner}</div>);
  const label = learnLabel(status);
  const local = concept.localLessons.map((id) => LESSON_BY_ID.get(id)!);
  // Several lessons: each is named, and the next one not yet finished is the one to go on with.
  const finished = new Set(learner.events.filter((e) => e.type === 'local-completed' && e.conceptId === concept.id).map((e) => e.lessonId));
  const begun = new Set(learner.events.filter((e) => e.type === 'local-started' && e.conceptId === concept.id).map((e) => e.lessonId));
  const nextLesson = local.find((l) => !finished.has(l.id)) ?? null;
  const lessonButton = (l: Lesson, main: boolean) => (
    <button key={l.id} className={main ? 'primary big' : 'big lesson-name'} data-testid="start-lesson" onClick={() => setMode({ kind: 'lesson', id: l.id })}>
      {main
        ? (finished.has(l.id) ? 'Read the lesson again' : begun.has(l.id) ? 'Continue the lesson' : 'Start the lesson')
        : local.length === 1 ? (finished.has(l.id) ? 'Read the lesson again' : 'Start the lesson') : `${finished.has(l.id) ? 'Read again: ' : ''}${l.title}`}
    </button>
  );
  // Lessons on other sites: the owner's paid courses are shown to him only (ADR-077).
  const links = linksFor(concept, isAdminLike());
  const firstLink = links[0];
  const linkButton = firstLink && (
    <a key="link" className="button primary big" data-testid="open-link-main" href={firstLink.url} target="_blank" rel="noreferrer" onClick={() => void open(firstLink)}>Open the lesson on {providerName(firstLink)}</a>
  );
  // Inside a day's training the check is not offered: it comes on a later day, and the card above says so.
  const checkButton = (main: boolean) => !embedded && status.assessable && (
    <button className={main ? 'primary big' : 'big'} data-testid="start-check" onClick={() => setMode({ kind: 'check' })}>
      {label === 'Learned' ? 'Take the test again' : label === 'Test due' || label === 'Lesson again' ? 'Take the test' : 'Skip ahead with a pre-test'}
    </button>
  );
  const practiseButton = (main: boolean) => (concept.themes.length > 0 || concept.assessment.kind === 'kpk-playout') && (
    <button className={main ? 'primary big' : 'big'} onClick={() => go('practice/run', concept.assessment.kind === 'kpk-playout' ? { mode: 'kpk' } : { concept: concept.id })}>Practise</button>
  );
  // One main action, the one the concept's state calls for; the rest are secondary.
  const actions = label === 'Not started' || label === 'Started'
    ? [
      ...(nextLesson ? [lessonButton(nextLesson, true)] : local.length === 0 && linkButton ? [linkButton] : []),
      ...local.filter((l) => l !== nextLesson).map((l) => lessonButton(l, false)),
      checkButton(local.length === 0 && !linkButton), practiseButton(false),
    ]
    : label === 'Lesson again'
      // The check was not passed: the lesson is the thing to do, and the check can still be taken from here.
      ? [...(local[0] ? [lessonButton(local[0], true)] : linkButton ? [linkButton] : []), ...local.slice(1).map((l) => lessonButton(l, false)), practiseButton(false), checkButton(false)]
    : label === 'Test due'
      ? [checkButton(true), ...local.map((l) => lessonButton(l, false)), practiseButton(false)]
      : [practiseButton(true), ...local.map((l) => lessonButton(l, false)), checkButton(false)];
  return page(
    <div className="concept" data-testid="concept" data-concept={concept.id} data-stage={status.stage}>
      {!embedded && <p className="kicker">{concept.area}</p>}
      <h1>{concept.title}</h1>
      {def && <p className="definition">{def.description}</p>}
      <p className="concept-status" data-testid="concept-stage">{statusLine(status)}</p>
      {status.unmetPrereqs.length > 0 && status.stage === 'new' && (
        <p className="muted small">Comes after {status.unmetPrereqs.map((p, i) => <span key={p}>{i > 0 && ', '}<a href={href(`learn/${p}`)}>{CONCEPT_BY_ID.get(p)?.title}</a></span>)}.</p>
      )}
      <div className="actions stack">{actions}</div>
      {status.lastCheck && <p className="muted small" data-testid="last-check">Last test: {status.lastCheck.passed ? 'passed' : 'not passed'}{status.lastCheck.total ? ` (${status.lastCheck.correct} of ${status.lastCheck.total})` : ''}.</p>}

      {links.length > 0 && (
        <details className="more" open={local.length === 0 || !!opened || openedBefore} data-testid="more-lessons">
          <summary>More lessons{online ? '' : ' (need a connection)'}</summary>
          <p className="muted small">These open on another site.</p>
          {!online && <p className="note" data-testid="offline-links">You are offline. These lessons need a connection.</p>}
          {links.map((l) => (
            <div className="resource" key={l.url}>
              <p className="resource-title">{l.title}</p>
              <p className="muted">{providerName(l)}{l.author ? `, ${l.author}` : ''}{l.level ? `, level ${l.level}` : ''}. {l.access[0]!.toUpperCase()}{l.access.slice(1)}.{l.note && isAdminLike() ? ` ${l.note}` : ''}</p>
              <a className="button" href={l.url} target="_blank" rel="noreferrer" data-testid="open-link" onClick={() => void open(l)}>Open on {providerName(l)}</a>
              {l.fallbackUrl && l.fallbackUrl !== l.url && (
                <p className="definition-small">If the link fails: <a href={l.fallbackUrl} target="_blank" rel="noreferrer" onClick={() => void open(l)}>the {l.sourceId === 'lichess-practice' ? 'study' : 'course page'}</a>.</p>
              )}
            </div>
          ))}
          {((opened || openedBefore) && status.stage !== 'taught' && status.stage !== 'demonstrated' || (status.again && (!!opened || openedSince))) && (
            <div className="return-card" data-testid="return-card">
              <p><strong>Back from the lesson?</strong></p>
              <div className="actions"><button className="primary" data-testid="mark-done" onClick={() => void markDone()}>I finished the lesson</button></div>
            </div>
          )}
        </details>
      )}
      {!status.hasAnyLesson && <p className="note">No lesson for this yet.</p>}

      <details className="more" data-testid="about-concept">
        <summary>About this</summary>
        <dl className="facts">
          <dt>Evidence</dt>
          <dd data-testid="concept-evidence">{evidenceText(status)}</dd>
          <dt>Test</dt>
          <dd>{status.assessable
            ? concept.assessment.kind === 'kpk-playout' ? `${KPK_CHECK.size} unseen endings against perfect play, no help; ${KPK_CHECK.pass} correct pass.` : `${CHECK.size} unseen positions, no hints; ${CHECK.pass} first-try solves pass.`
            : 'No test yet.'}</dd>
          {local.map((l) => {
            const src = SOURCE_BY_ID.get(l.sourceId)!;
            return (<div key={l.id} className="facts-row"><dt>Lesson</dt><dd>{l.title}: {src.author}, <cite>{src.title}</cite>. About {l.estMinutes} minutes.</dd></div>);
          })}
        </dl>
      </details>
    </div>,
  );
}

export function ConceptPage({ id, learner }: { id: string; learner: Learner }) {
  const concept = CONCEPT_BY_ID.get(id);
  if (!concept) return <div className="page"><h1>Concept not found</h1><a className="back" href={href('learn')}>Learn</a></div>;
  return <ConceptStudy concept={concept} learner={learner} sessionId={null} />;
}
