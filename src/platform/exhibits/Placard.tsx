import type { MouseEvent } from 'react';
import { APP_BY_ID } from '../apps.ts';
import { warmLesson } from '../catalog.ts';
import { chapterByStep, continueAt, earned } from '../chapters.ts';
import { useJourney } from '../journey.ts';
import { appDone } from '../journeys.ts';
import { fromEvent, lessonRoute, navigate } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { Button } from '../ui/kit.tsx';
import { EXHIBITS } from './catalog.ts';
import { useStand, walk } from './stand.ts';

/** The words beside an application: what it is, what it is made of, and the way in. */
export function Placard({ i, onEnter, warmAtlas }: { i: number; onEnter: (i: number) => void; warmAtlas: () => void }) {
  const ws = useWorkspace((s) => s.ws);
  const done = useJourney((s) => appDone(s.journey, EXHIBITS[i].id));
  const { app, uses } = EXHIBITS[i];
  if (!app) return null;
  const warm = () => void APP_BY_ID[app.id].load().catch(() => undefined);
  return (
    <section className="placard" aria-labelledby="placard-title" key={app.id} data-testid="exhibit-placard">
      <h1 id="placard-title" className="placard__title">
        {app.title}
      </h1>
      <p className="placard__pitch">{app.pitch}</p>
      <div className="row">
        <Button variant="primary" size="lg" data-testid={`app-link-${app.id}`} onPointerEnter={warm} onFocus={warm} onClick={() => onEnter(i)} data-silent>
          {done ? '再玩一遍' : '走进去'}
        </Button>
        <Button size="lg" data-testid="open-atlas" onPointerEnter={warmAtlas} onFocus={warmAtlas} onClick={(e) => navigate({ name: 'map', view: 'atlas' }, fromEvent(e))}>
          旅程图
        </Button>
      </div>
      <div className="placard__uses">
        <h2>用到的大关</h2>
        <ul>
          {uses.map((id) => {
            const c = chapterByStep[id];
            const own = earned(ws.completions, c);
            const at = continueAt(c, ws);
            return (
              <li key={id}>
                <button
                  type="button"
                  style={{ ['--accent' as string]: `var(--w-${c.world})` }}
                  data-done={own}
                  onPointerEnter={() => warmLesson(at)}
                  onClick={(e: MouseEvent<HTMLButtonElement>) => navigate(lessonRoute(at), fromEvent(e))}
                >
                  {c.title}
                  {own ? <span className="sr-only">（已完成）</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="faint mono placard__ref">{app.courseRef}</p>
    </section>
  );
}

const ICONS: Readonly<Record<string, string>> = {
  console: 'M3 6h18v12H3z M8 9v6 M5 12h6 M16 11h.01 M18.5 14h.01',
  sound: 'M3 12h2 M7 8v8 M10.5 5v14 M14 9v6 M17.5 6v12 M21 11v2',
  video: 'M3 5h18v14H3z M7 5v14 M17 5v14 M3 9.7h4 M3 14.3h4 M17 9.7h4 M17 14.3h4',
  boot: 'M12 3v9 M7 6.2a8 8 0 1 0 10 0',
  disk: 'M12 21a9 9 0 1 1 9-9 M12 12h.01 M20 20l-6.5-6.5',
  arm: 'M4 20h7 M7.5 20v-6l5-7 6 4 M18.5 11v4 M16.5 15h4',
  tree: 'M12 4v5 M12 9l-6 5 M12 9l6 5 M6 14l-3 5 M6 14l3 5 M18 14l-3 5 M18 14l3 5',
  lock: 'M5 11h14v10H5z M8 11V7.5a4 4 0 0 1 7.8-1.2 M12 15v2.5',
};

/**
 * Every exhibit, always reachable by keyboard. In the whole hall each button lies over the brass
 * plate of its machine (Hall.tsx moves them there); beside an exhibit they form a strip at the foot.
 */
export function GuideStrip({ onPick, off }: { onPick: (i: number) => void; off: boolean }) {
  const front = useStand((s) => s.front);
  const acts = useJourney((s) => s.journey);
  return (
    <nav className="strip" aria-label="展品导览" data-guide="home-strip" data-on-stage inert={off}>
      <ol>
        {EXHIBITS.map((e, i) => {
          const point = () => useStand.setState({ hover: i });
          const leave = () => useStand.getState().hover === i && useStand.setState({ hover: null });
          return (
            <li key={e.id}>
              <button
                type="button"
                id={`plate-${i}`}
                className="strip__item"
                data-testid={`exhibit-${e.id}`}
                data-done={e.app ? appDone(acts, e.id) : undefined}
                aria-current={front === i ? 'true' : undefined}
                aria-label={e.app ? `${e.name}：${e.app.title}` : e.name}
                onPointerEnter={point}
                onPointerLeave={leave}
                onFocus={point}
                onBlur={leave}
                onClick={() => {
                  walk.held = false;
                  onPick(i);
                }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={ICONS[e.id]} />
                </svg>
                <span>{e.name}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
