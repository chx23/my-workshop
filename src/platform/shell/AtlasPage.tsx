import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { APP_BY_ID } from '../apps.ts';
import { sfx } from '../audio/sfx.ts';
import { ALL_LESSONS, getMissingPrerequisites, isWorldUnlocked, LESSON_BY_ID, warmLesson, WORLD_BY_ID, WORLDS } from '../catalog.ts';
import { chapterByStep, chapterProgress, continueAt } from '../chapters.ts';
import { computeTrackProgress, isLessonUnlocked, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { hallSet } from '../exhibits/hallSet.ts';
import { useJourney } from '../journey.ts';
import { appDone, appProgress, LEGS } from '../journeys.ts';
import { AtlasRig } from '../map/AtlasRig.tsx';
import { lampOf, nextStation, reached, shelve } from '../map/progress.ts';
import { STATION_BY_ID, TERMINI } from '../map/route.ts';
import { Shelf } from '../map/Shelf.tsx';
import { Table } from '../map/Table.tsx';
import { Track, type Current, type Mark } from '../map/Track.tsx';
import { atlasView, type Look } from '../map/view.ts';
import { fromEvent, navigate, type NavigateOptions } from '../router.ts';
import { useWorkspace } from '../store.ts';
import type { StageSet } from '../three/sets/types.ts';
import { Dust } from '../three/backdrop.tsx';
import { material } from '../three/kit/materials.ts';
import { Stage } from '../three/Surface.tsx';
import { motionReduced } from '../transition/runtime.ts';
import { enterByWheel, useDepthWheel } from '../transition/useDepthWheel.ts';
import { Button, toast } from '../ui/kit.tsx';
import './home.css';
import '../map/atlas.css';
import { WorldIcon } from './WorldIcon.tsx';

/** The same museum, the lamp now over the map table. */
const mapSet: StageSet = {
  ...hallSet,
  fog: [44, 92],
  sun: { at: [-17, 25, 12], look: [0, 0, -2.5], color: '#ffeed6', intensity: 3.5, span: 20 },
  lamp: { at: [9, 9, 7], color: '#ffb469', intensity: 120, distance: 30 },
};
const LAMP_WORDS = { own: '自己完成', seen: '看过演示', dark: '还没走完' } as const;

export function AtlasPage({ quality }: { quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const journey = useJourney((s) => s.journey);
  const [mark, setMark] = useState<Mark>(null);
  const [leg, setLeg] = useState<number | null>(null);
  const [shelf, setShelf] = useState(false);
  const [niche, setNiche] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [held, setHeld] = useState(false);
  const [turn, setTurn] = useState(0);
  const current = useRef<Current>({ front: 0, t: 0 });
  const still = motionReduced();
  const items = useMemo(() => shelve(journey.relics), [journey.relics]);
  const kept = items.filter((i) => i.data).length;

  const progress = computeTrackProgress(ALL_LESSONS, ws.completions);
  const earned = chapterProgress(ws);
  const apps = appProgress(journey);
  const next = nextStation(ws.completions);
  const nextAct = continueAt(next, ws);
  const look: Look = shelf ? (picked && items.some((i) => i.chapterId === picked && i.data) ? 'piece' : 'shelf') : 'table';
  const camera = useMemo(() => atlasView('table', innerWidth / innerHeight), []);

  /** Into the act that comes next in a chapter. Locked ones say what is missing. */
  const board = (id: string, opts?: NavigateOptions, wheel = false) => {
    const act = continueAt(chapterByStep[id], ws);
    const lesson = LESSON_BY_ID[act];
    if (!isLessonUnlocked(lesson, ws.completions, ws.unlockMode)) {
      const missing = getMissingPrerequisites(lesson, ws.completions).map((l) => `${l.id} ${l.title}`);
      toast(`这一关需要先完成：${missing.join('、')}`, 'info', { label: '全部解锁', run: () => useWorkspace.getState().setUnlockMode('demo') });
      return;
    }
    if (wheel) enterByWheel(act);
    const { x, y, z } = STATION_BY_ID[id].at;
    navigate({ name: 'level', world: lesson.world, lessonId: act }, { ...opts, at: shelf ? undefined : [x, y + 0.6, z] });
  };
  const alight = (id: string, opts?: NavigateOptions) => {
    const [x, y, z] = TERMINI.find((t) => t.id === id)!.at;
    const at: [number, number, number] = [x, y + 0.8, z];
    if (id === 'console') navigate({ name: 'map', view: 'play/maze' }, opts);
    else navigate({ name: 'app', appId: id }, { ...opts, at: shelf ? undefined : at });
  };
  const point = (m: Mark) => {
    setMark(m);
    if (m?.kind === 'stop') warmLesson(continueAt(chapterByStep[m.id], ws));
    if (m?.kind === 'app') void APP_BY_ID[m.id].load().catch(() => undefined);
  };
  const walk = (to: boolean) => {
    if (to !== shelf) sfx('whoosh');
    setShelf(to);
    setHeld(false);
    setPicked(null);
    setNiche(null);
    setMark(null);
  };
  const pick = (id: string | null) => {
    if (!shelf) return walk(true);
    setHeld(false);
    setPicked(id);
    if (id) sfx(items.some((i) => i.chapterId === id && i.data) ? 'arrive' : 'toggle');
  };
  useDepthWheel((deeper) => {
    if (!deeper) shelf ? (picked ? pick(null) : walk(false)) : navigate({ name: 'map' });
    else if (mark?.kind === 'stop') board(mark.id, undefined, true);
    else if (mark) alight(mark.id);
  });
  useEffect(() => {
    if (!shelf) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role=dialog]')) return;
      if (picked) setPicked(null);
      else setShelf(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [shelf, picked]);
  /** A finger has no hover: the first tap shows the card, the second goes in. */
  const tapped = useRef<string | null>(null);
  const press = (go: () => void, id: string, e: { nativeEvent: MouseEvent }) => {
    const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch';
    if (touch && tapped.current !== id) {
      tapped.current = id;
      return;
    }
    go();
  };

  const world = (id: WorldId, opts?: NavigateOptions) => {
    if (!isWorldUnlocked(id, ws.completions, ws.unlockMode)) toast('这个世界的关卡还没解锁，可以先看看，或在右上角切换为「全部解锁」', 'info');
    sfx('power');
    navigate({ name: 'world', world: id }, opts);
  };

  return (
    <main className="page page--map atlas" data-testid="atlas-page" data-look={look} data-mark={mark?.id} data-still={still}>
      <Stage quality={quality} camera={camera} set={mapSet} fog={mapSet.fog} ariaLabel="旅程图：一张大桌上的铁路，二十五个大关是站点，每段终点是一件应用，后面是成果架" testId="map-stage" glow={0.7}>
        <AtlasRig look={look} turn={turn} held={held} onHold={() => setHeld(true)} />
        <Table />
        <Track
          ws={ws}
          journey={journey}
          mark={shelf ? null : mark}
          lift={leg}
          current={current}
          onMark={(m) => !shelf && point(m)}
          onStop={(id, e) => !shelf && press(() => board(id, { origin: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } }), id, e)}
          onEnd={(id, e) => !shelf && press(() => alight(id, { origin: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } }), id, e)}
        />
        <Shelf items={items} hovered={niche} picked={picked} reach={shelf} onHover={setNiche} onPick={pick} />
        <mesh position={[0, -7, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material('plastic', '#0b0d13')} receiveShadow raycast={() => undefined}>
          <circleGeometry args={[70, 64]} />
        </mesh>
        <Dust count={quality === 'high' ? 90 : 24} spread={26} height={16} />
      </Stage>

      <section className="map-hero atlas-head" aria-labelledby="map-title">
        <button type="button" className="instrument-button map-hero__back" onClick={(e) => (shelf ? walk(false) : navigate({ name: 'map' }, fromEvent(e)))}>
          {shelf ? '回到地图' : '返回陈列台'}
        </button>
        <h1 id="map-title" className="map-hero__title">
          {shelf ? '成果架' : '旅程图'}
        </h1>
        <p className="map-hero__pitch">
          {shelf ? (
            <>
              每走完一个大关，留下一件东西。
              <br />
              已经摆上 {kept} 件，还空着 {items.length - kept} 个位置。
            </>
          ) : (
            <>
              从一个比特出发，坐到计算的边界。
              <br />
              亮起来的铁轨，是你走过的路。
            </>
          )}
        </p>
        <Button variant="primary" size="lg" data-testid="course-resume" onPointerEnter={() => warmLesson(nextAct)} onFocus={() => warmLesson(nextAct)} onClick={(e) => board(next.id, fromEvent(e))}>
          {progress.completed ? '继续' : '出发'}：{next.title}
        </Button>
        <dl className="atlas-sum" data-testid="home-overall-progress">
          <div><dt>大关</dt><dd className="mono">{earned.completed} / {earned.total}</dd></div>
          <div><dt>检查点</dt><dd className="mono">{progress.completed} / {progress.total}</dd></div>
          <div><dt>应用</dt><dd className="mono">{apps.completed} / {apps.total}</dd></div>
        </dl>
        {progress.autoCompleted > 0 ? <p className="map-hero__progress faint">其中 {progress.autoCompleted} 个检查点是看演示走完的，亮紫色</p> : null}
      </section>

      <Card mark={shelf ? null : mark} piece={shelf ? (picked ?? niche) : null} opened={Boolean(picked)} items={items} ws={ws} journey={journey} onGo={board} onClose={() => setPicked(null)} />

      <div className="map-controls" role="group" aria-label="旅程图视角">
        <button type="button" aria-pressed={shelf} data-testid="atlas-shelf" onClick={() => walk(!shelf)}>
          {shelf ? '看地图' : '看成果架'}
        </button>
        <button
          type="button"
          onClick={() => {
            setHeld(false);
            setTurn((n) => n + 1);
          }}
        >
          视角复位
        </button>
      </div>

      <nav className="metro" aria-label={shelf ? '成果' : '站点'}>
        <ol>
          {LEGS.map((l, li) => (
            <li key={l.id} style={{ flexGrow: l.chapters.length + l.apps.length + (l.console ? 1 : 0) }} onPointerEnter={() => setLeg(li)} onPointerLeave={() => setLeg(null)}>
              <span className="metro__leg">{l.title}</span>
              <ol>
                {l.chapters.map((id) => {
                  const c = chapterByStep[id];
                  const lamp = lampOf(c, ws.completions);
                  const item = items.find((i) => i.chapterId === id)!;
                  const name = shelf ? `${item.name}${item.data ? '' : '，还空着'}` : `${c.title}，${LAMP_WORDS[lamp]}`;
                  return (
                    <li key={id} data-lit={lamp} style={{ ['--k' as string]: reached(c, ws.completions) } as CSSProperties}>
                      <button
                        type="button"
                        className="metro__stop"
                        data-testid={shelf ? `relic-${id}` : `stop-${id}`}
                        data-lamp={shelf ? (item.data ? 'own' : 'dark') : lamp}
                        data-active={shelf ? (picked ?? niche) === id : mark?.id === id}
                        style={{ ['--accent' as string]: `var(--w-${c.world})` }}
                        aria-label={name}
                        aria-pressed={shelf ? picked === id : undefined}
                        onPointerEnter={() => (shelf ? setNiche(id) : point({ kind: 'stop', id }))}
                        onPointerLeave={() => (shelf ? setNiche(null) : setMark(null))}
                        onFocus={() => (shelf ? setNiche(id) : point({ kind: 'stop', id }))}
                        onBlur={() => (shelf ? setNiche(null) : setMark(null))}
                        onClick={(e) => (shelf ? pick(picked === id ? null : id) : board(id, fromEvent(e)))}
                      />
                    </li>
                  );
                })}
                {[...(l.console ? ['console'] : []), ...l.apps].map((id) => {
                  const app = APP_BY_ID[id];
                  const m: Mark = { kind: app ? 'app' : 'console', id };
                  return (
                    <li key={id} data-end>
                      <button
                        type="button"
                        className="metro__end"
                        data-testid={app ? `app-link-${id}` : 'console-link'}
                        data-done={app ? appDone(journey, id) : undefined}
                        data-active={mark?.id === id}
                        aria-label={app ? `应用：${app.title}` : '发光迷宫游戏机'}
                        onPointerEnter={() => !shelf && point(m)}
                        onPointerLeave={() => setMark(null)}
                        onFocus={() => !shelf && point(m)}
                        onBlur={() => setMark(null)}
                        onClick={(e) => alight(id, fromEvent(e))}
                      />
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      </nav>
      <nav className="map-index" aria-label="世界列表">
        <ol>
          {WORLDS.map((w) => {
            const p = chapterProgress(ws, w.id);
            return (
              <li key={w.id}>
                <button
                  type="button"
                  className="map-index__item"
                  data-testid={`world-link-${w.id}`}
                  data-locked={!isWorldUnlocked(w.id, ws.completions, ws.unlockMode)}
                  data-active={mark?.kind === 'stop' && chapterByStep[mark.id].world === w.id}
                  style={{ ['--accent' as string]: `var(${w.accentVar})` }}
                  onClick={(e) => world(w.id, fromEvent(e))}
                >
                  <span className="map-index__dot" aria-hidden>
                    <WorldIcon id={w.id} />
                  </span>
                  <span className="map-index__name">{w.title}</span>
                  <span className="map-index__count mono">{p.completed}/{p.total}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </main>
  );
}

/** Appears on the right only while something is pointed at, focused or opened. */
function Card({ mark, piece, opened, items, ws, journey, onGo, onClose }: {
  mark: Mark;
  piece: string | null;
  opened: boolean;
  items: ReturnType<typeof shelve>;
  ws: ReturnType<typeof useWorkspace.getState>['ws'];
  journey: ReturnType<typeof useJourney.getState>['journey'];
  onGo: (id: string, opts?: NavigateOptions) => void;
  onClose: () => void;
}) {
  if (piece) {
    const item = items.find((i) => i.chapterId === piece)!;
    const c = chapterByStep[piece];
    return (
      <aside className="atlas-card" data-testid="atlas-card" data-live={opened} style={{ ['--accent' as string]: `var(--w-${c.world})` }} key={piece}>
        <h2>{item.name}</h2>
        <p>{item.data ? item.caption : `走完「${c.title}」，它就会摆在这里。`}</p>
        <p className="faint">{c.title}</p>
        {opened ? (
          <div className="row">
            <Button data-testid="relic-go" onClick={(e) => onGo(piece, fromEvent(e))}>去这一关</Button>
            <Button variant="quiet" onClick={onClose}>放回去</Button>
          </div>
        ) : null}
      </aside>
    );
  }
  if (!mark) return null;
  if (mark.kind !== 'stop') {
    const app = APP_BY_ID[mark.id];
    return (
      <aside className="atlas-card" data-testid="atlas-card" key={mark.id}>
        <h2>{app ? app.title : '发光迷宫游戏机'}</h2>
        <p>{app ? app.pitch : '你造的这些零件，现在一起跑一个游戏。'}</p>
        <p className="faint">{app ? (appDone(journey, app.id) ? '已经玩通' : '点一下走进去') : '点一下坐到游戏机前'}</p>
      </aside>
    );
  }
  const c = chapterByStep[mark.id];
  const n = c.stepIds.filter((id) => ws.completions[id]).length;
  return (
    <aside className="atlas-card" data-testid="atlas-card" style={{ ['--accent' as string]: `var(--w-${c.world})` }} key={mark.id}>
      <h2>{c.title}</h2>
      <p>{c.story!.thread}</p>
      <dl>
        <dt>留下的问题</dt>
        <dd>{c.story!.leaves}</dd>
      </dl>
      <p className="atlas-card__foot">
        <span className="atlas-card__world">{WORLD_BY_ID[c.world].meta.title}</span>
        <span className="mono">{n} / {c.stepIds.length} 幕</span>
        <span>{LAMP_WORDS[lampOf(c, ws.completions)]}</span>
      </p>
    </aside>
  );
}
