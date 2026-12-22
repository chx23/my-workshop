import { useDepthWheel } from '../transition/useDepthWheel.ts';
import './home.css';
import '../console/console.css';
import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { Vector3 } from 'three';
import { loadAdder, loadMaze, type Direction } from '../../worlds/registry.ts';
import { APP_BY_ID } from '../apps.ts';
import { sfx, setSoundDepth } from '../audio/sfx.ts';
import { ALL_LESSONS, LESSON_BY_ID, warmLesson } from '../catalog.ts';
import { nextStation } from '../map/progress.ts';
import { chapterProgress, continueAt } from '../chapters.ts';
import { Interior, viewFor } from '../console/Interior.tsx';
import { Readout } from '../console/Readout.tsx';
import { search, type Machine, type Strategy } from '../console/search.ts';
import { advance, depthOf, goDepth, loadSession, persist, start, titles, type Replay, type Session } from '../console/session.ts';
import { Title } from '../console/Title.tsx';
import { computeTrackProgress, type ResolvedQuality } from '../contracts.ts';
import { EXHIBITS } from '../exhibits/catalog.ts';
import { depthSets, hallSet } from '../exhibits/hallSet.ts';
import { GuideStrip, Placard } from '../exhibits/Placard.tsx';
import { ConsoleMount, gaze, Grip, Rig } from '../exhibits/Rig.tsx';
import { placeExhibit, showExhibit, stepExhibit, table, useStand } from '../exhibits/stand.ts';
import { dwell, inFront } from '../exhibits/turntable.ts';
import { heartOf, homeView } from '../exhibits/view.ts';
import { useJourney } from '../journey.ts';
import { appProgress } from '../journeys.ts';
import { fromEvent, lessonRoute, navigate, type MapView } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { Stage } from '../three/Surface.tsx';
import { motionReduced, useTransitionState } from '../transition/runtime.ts';
import { Button, toast } from '../ui/kit.tsx';
const loadAtlas = () => import('./AtlasPage.tsx');
const AtlasPage = lazy(() => loadAtlas().then((m) => ({ default: m.AtlasPage })));
// Seven working models: fetched once the console has been drawn.
const Hall = lazy(() => import('../exhibits/Hall.tsx'));

/** The console taken apart: the camera then orbits freely around the lifted boards. */
const APART = { position: [-17.5, 13, 25] as const, target: [-6.4, 3.1, 1.2] as const };
const keyMap: Record<string, Direction> = {
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
  arrowup: 'up',
  arrowleft: 'left',
  arrowdown: 'down',
  arrowright: 'right',
};
let loaded: Machine | undefined;
let current: Session | undefined;
export function MapPage({ quality, view }: { quality: ResolvedQuality; view?: MapView }) {
  const [machine, setMachine] = useState(loaded);
  const [error, setError] = useState('');
  useEffect(() => {
    if (loaded) return;
    let alive = true;
    loadMaze()
      .then((m) => {
        if (!alive) return;
        try {
          current = loadSession(m);
        } catch (e) {
          current = start(m);
          toast('无法恢复上局，当前从入口开始。' + String(e), 'error');
        }
        loaded = m;
        setMachine(m);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, []);
  if (view === 'atlas')
    return (
      <Suspense fallback={<span role="status">正在展开旅程图…</span>}>
        <AtlasPage quality={quality} />
      </Suspense>
    );
  if (!machine || !current)
    return (
      <main className="page page--map boot">
        <Title />
        {error ? (
          <div role="alert">
            {error} <Button onClick={() => location.reload()}>重新装载</Button>
          </div>
        ) : (
          <span role="status">游戏机上电中…</span>
        )}
      </main>
    );
  return <Console quality={quality} machine={machine} initial={current} depth={depthOf('#/' + view)} />;
}

/** Reports the console's first pictures, which is when the rest of the hall may start loading. */
function FirstPicture({ onDrawn }: { onDrawn: () => void }) {
  const n = useRef(0);
  useFrame(() => {
    if ((n.current += 1) === 4) onDrawn();
  });
  return null;
}

/** An empty hall shows itself: after a while without a visitor it moves on to the next exhibit. */
function usePatrol(active: boolean) {
  const idle = useTransitionState((s) => s.phase === 'idle');
  useEffect(() => {
    if (!active || !idle) return;
    let rest = 0;
    const stir = () => (rest = 0);
    const timer = window.setInterval(() => {
      // someone is reading: a dialog is open or a control is in use
      if (document.hidden || document.querySelector('[role=dialog]') || document.querySelector('.page--map :is(button, a):is(:hover, :focus-visible)')) return stir();
      rest += 0.25;
      if (rest < dwell(inFront(table))) return;
      stir();
      stepExhibit(1);
    }, 250);
    window.addEventListener('pointermove', stir);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointermove', stir);
    };
  }, [active, idle]);
}
let hallReady = false;

function Console({ machine, initial, quality, depth }: { machine: Machine; initial: Session; quality: ResolvedQuality; depth: number }) {
  const ws = useWorkspace((s) => s.ws);
  const [session, setSession] = useState(initial);
  const [preview, setPreview] = useState<Session>();
  const [paused, pause] = useState(false);
  const [hall, openHall] = useState(hallReady);
  const [open, expand] = useState(false);
  const [phase, setPhase] = useState(0);
  const [carry, setCarry] = useState(0);
  const [example, setExample] = useState(false);
  const [dir, setDir] = useState<Direction | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [adder, setAdder] = useState<Awaited<ReturnType<typeof loadAdder>>>();
  const [adderError, setAdderError] = useState('');
  const [retry, reload] = useState(0);
  const [prior, setPrior] = useState<Session>();

  const still = motionReduced();
  const home = depth < 0;
  const front = useStand((s) => s.front);
  const entering = useStand((s) => s.entering);
  const atConsole = front === 0;
  const auto = home && !paused && !still && !open;
  usePatrol(auto && hall && entering === null);
  const data = auto && atConsole && preview ? preview : session;
  const { frame, focus } = data;
  const selected = frame.last[focus];
  const exploded = home && open;
  const camera = useMemo(() => (exploded ? APART : home ? homeView(inFront(table), innerWidth / innerHeight) : viewFor(depth, focus)), [exploded, home, depth, focus]);
  const steps = useMemo(() => (replay ? search(machine, replay.origin, replay.strategy) : []), [machine, replay?.origin, replay?.strategy]);
  const snapshot = replay ? steps[replay.cursor] : undefined;
  const directionTimer = useRef(0);
  const storageWarning = useRef(false);
  const save = useCallback((s: Session) => {
    setSession(s);
    current = s;
    try {
      persist(s);
    } catch {
      if (!storageWarning.current) toast('本机存储不可用，本局仅在当前页面保留', 'error');
      storageWarning.current = true;
    }
  }, []);
  const take = useCallback(() => {
    pause(true);
    expand(false);
    setPreview(undefined);
  }, []);
  const stop = () => setReplay(null);
  /** Fly into a machine; its page takes over once the camera is inside. */
  const enter = useCallback((i: number) => {
    const { app } = EXHIBITS[i];
    if (!app) return;
    pause(true);
    expand(false);
    void APP_BY_ID[app.id].load().catch(() => undefined);
    showExhibit(i);
    sfx('power');
    useStand.setState({ entering: i });
  }, []);
  const arrive = (i: number) => {
    const { app } = EXHIBITS[i];
    if (app) navigate({ name: 'app', appId: app.id }, { at: heartOf(i) });
  };
  /** The visitor's hand on the hall ends the patrol and calls back a flight that has not landed. */
  const touch = useCallback(() => {
    take();
    if (useStand.getState().entering !== null) useStand.setState({ entering: null });
  }, [take]);
  const visit = (i: number) => {
    touch();
    showExhibit(i);
  };
  const nudge = (places: number) => {
    touch();
    stepExhibit(places);
  };
  function go(d: number) {
    take();
    if (d !== 0) setReplay((r) => (r?.running ? { ...r, running: false } : r));
    if (d > 2 && !session.frame.last[session.focus]) {
      toast('这一格还没有写入，请先定位亮起的像素', 'info');
      return;
    }

    if (d !== depth) sfx(d === 4 ? 'compile' : 'signal', { pitch: d < depth ? 0.8 : 1.08 });
    goDepth(d);
  }
  function pick(i: number) {
    take();

    save({ ...data, focus: i });
    setPhase(0);
    setCarry(0);
    setExample(false);
    if (depth <= 0) {
      stop();
      sfx('pixel');
      goDepth(1);
    } else if (depth > 2 && !frame.last[i]) go(2);
    else if (i === session.focus && depth < 3 && (depth < 2 || frame.last[i])) go(depth + 1);
  }
  const play = (d: Direction) => {
    setPrior(undefined);
    const next = advance(machine, current!, d);
    save(next);
    setDir(d);
    clearTimeout(directionTimer.current);
    directionTimer.current = window.setTimeout(() => setDir(null), 165);
    sfx(next.frame.blocked ? 'wall' : next.frame.cell === 15 ? 'success' : 'joystick', { pan: (next.frame.x - 8) / 12 });
  };
  const move = (d: Direction) => {
    take();
    stop();
    if (depth !== 0) goDepth(0);
    play(d);
  };
  useEffect(
    () => () => {
      clearTimeout(directionTimer.current);
      document.body.style.cursor = '';
      setSoundDepth(0);
    },
    []
  );
  useEffect(() => {
    setPhase(0);
    setCarry(0);
    setExample(false);
    setSoundDepth(Math.max(0, depth));
    if (depth !== 0) setReplay((r) => (r?.running ? { ...r, running: false } : r));
    if (depth >= 4 && !adder) {
      let alive = true;
      loadAdder()
        .then((mod) => {
          if (alive) setAdder(mod);
        })
        .catch((e) => {
          if (alive) setAdderError(String(e));
        });
      return () => {
        alive = false;
      };
    }
  }, [depth, retry]);
  const probe = useMemo(() => {
    if (!adder || !selected || depth !== 5) return;
    return adder.probe(example ? 15 : selected.add.a, example ? 1 : selected.add.b, carry);
  }, [adder, selected, carry, depth, example]);
  useEffect(() => {
    if (!auto || session.inputs.length) return;
    let i = 0;
    const route = search(machine, 0, 'bfs').at(-1)!.active.path;
    let idle = start(machine);
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (i === route.length) {
        idle = start(machine);
        i = 0;
      } else idle = advance(machine, idle, route[i++]);
      setPreview(idle);
    }, 1450);
    return () => clearInterval(timer);
  }, [machine, auto, session.inputs.length]);
  const onSearch = (strategy: Strategy, running: boolean) =>
    setReplay({ strategy, running, origin: frame.cell, cursor: running ? 0 : 1, walked: 0 });
  const onStep = () => {
    if (!replay || !snapshot) return;
    if (snapshot.found) {
      if (replay.walked >= snapshot.active.path.length) {
        setReplay({ ...replay, running: false });
        return;
      }
      play(snapshot.active.path[replay.walked]);
      setReplay({ ...replay, walked: replay.walked + 1, running: replay.running && replay.walked + 1 < snapshot.active.path.length });
    } else setReplay({ ...replay, cursor: replay.cursor + 1 });
  };
  const latest = useRef({ move, go, onStep, enter, visit, nudge });
  useLayoutEffect(() => {
    latest.current = { move, go, onStep, enter, visit, nudge };
  });
  // The words of the hall fall away and the picture narrows: keep the console where it stands on screen.
  const wasHome = useRef(home);
  useLayoutEffect(() => {
    if (wasHome.current === home) return;
    wasHome.current = home;
    useStand.setState({ entering: null, hover: null });
    if (home) return;
    placeExhibit(0);
    const c = useStageCamera.getState().controls;
    if (!c || still) return;
    const eye = c.getPosition(new Vector3(), false), target = c.getTarget(new Vector3(), false);
    const shift = new Vector3(0, target.y, 0).sub(target);
    eye.add(shift);
    target.add(shift);
    void c.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, false);
  }, [home, still]);
  useEffect(() => () => useStand.setState({ entering: null, hover: null }), []);
  useEffect(() => {
    if (!replay?.running || depth !== 0) return;
    const timer = setInterval(
      () => {
        if (!document.hidden) latest.current.onStep();
      },
      still ? 600 : 470
    );
    return () => clearInterval(timer);
  }, [replay?.running, depth, still]);
  useDepthWheel((deeper) => {
    const target = depthOf(location.hash) + (deeper ? 1 : -1);
    if (home && deeper && inFront(table) !== 0) enter(inFront(table));
    else if (target < -1) touch();
    else if (target <= 5) go(target);
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as Element;
      if (e.altKey || e.ctrlKey || e.metaKey || target.closest('input,select,textarea,[contenteditable],.topbar__menu,[role=dialog]')) return;
      const d = keyMap[e.key.toLowerCase()];
      const layer = depthOf(location.hash);
      if (e.defaultPrevented) return;
      const at = inFront(table);
      if (layer < 0 && at !== 0) {
        // the arrows walk the maze only while the console is in front
        const on = target.closest('button, a');
        if (d === 'left' || d === 'right') {
          e.preventDefault();
          latest.current.nudge(d === 'right' ? 1 : -1);
        } else if (e.key === 'Escape') latest.current.visit(0);
        else if (e.key === 'Enter' && !on) latest.current.enter(at);
        return;
      }
      if (d && layer <= 0) {
        e.preventDefault();
        if (!e.repeat) latest.current.move(d);
      }
      if (e.key === 'Escape' && layer >= 0) latest.current.go(layer - 1);
    };

    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
    };
  }, []);
  const earned = chapterProgress(ws);
  const progress = computeTrackProgress(ALL_LESSONS, ws.completions);
  // the same place the tram waits at on the journey map
  const resume = LESSON_BY_ID[continueAt(nextStation(ws.completions), ws)];
  const step = () => {
    setPhase((v) => (v + 1) % 3);
    sfx('relay');
  };
  const toggle = () => {
    setCarry((v) => 1 - v);
    sfx('relay');
  };
  const reset = () => {
    take();
    stop();
    setPrior(undefined);
    save(start(machine));
  };
  const apps = appProgress(useJourney((s) => s.journey));
  const near = EXHIBITS[front];
  return (
    <main
      className="page page--map console"
      data-testid="map-page"
      data-depth={depth}
      data-act={exploded ? 'layers' : 'show'}
      data-focus={home ? near.id : undefined}
      data-hall={hall ? 'open' : 'dark'}
      data-paused={paused || still}
    >
      <Stage
        quality={quality}
        camera={camera}
        set={home ? hallSet : depthSets[depth]}
        fog={home ? hallSet.fog : [26, 74]}
        ariaLabel={
          home
            ? `应用陈列台，正对着${near.name}。左右拖动转台，点展品走进去`
            : '发光迷宫游戏机，拖动摇杆或按方向键，点选屏幕像素可追踪写入'
        }
        testId="map-stage"
        glow={0.68}
      >
        <Rig active={home && !exploded} onArrive={arrive} />
        <Grip active={home && !exploded} onTouch={touch} />
        <ConsoleMount home={home}>
          <Interior
            frame={frame}
            colors={machine.palette}
            focus={focus}
            search={depth === 0 ? snapshot : undefined}
            depth={depth}
            phase={phase}
            probe={probe}
            open={exploded}
            away={home && !atConsole}
            dir={dir}
            move={move}
            take={take}
            pick={pick}
            step={step}
            toggle={toggle}
            inspect={() => (depth < 1 ? pick(focus) : go(depth + 1))}
            back={() => (home ? (take(), expand(!exploded)) : go(depth - 1))}
          />
        </ConsoleMount>
        {hall ? (
          <Suspense fallback={null}>
            <Hall home={home && !exploded} high={quality === 'high'} onEnter={enter} />
          </Suspense>
        ) : (
          <FirstPicture onDrawn={() => openHall((hallReady = true))} />
        )}
      </Stage>
      {home ? (
        <>
          {atConsole ? (
            <section className="opening">
              <Title />
              <p className="film-sub">把计算机拆开来看</p>
              <p className="film-pitch">
                走出一座发光的迷宫。
                <br />
                跟随一颗像素，看见代码如何变成光。
              </p>
              <div className="row">
                <Button variant="primary" size="lg" data-testid="hero-primary-cta" data-guide="home-start" onClick={() => go(0)} data-silent>
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden>
                    <path d="M4 2 L18 10 L4 18Z" />
                  </svg>
                  {session.inputs.length ? '继续这局' : '启动游戏机'}
                </Button>
                <Button size="lg" data-testid="open-atlas" data-guide="home-atlas" onPointerEnter={loadAtlas} onFocus={loadAtlas} onClick={(e) => navigate({ name: 'map', view: 'atlas' }, fromEvent(e))}>
                  旅程图
                </Button>
              </div>
              <button
                className="course-resume"
                onPointerEnter={() => warmLesson(resume.id)}
                onClick={(e) => navigate(lessonRoute(resume.id), fromEvent(e))}
              >
                {progress.completed ? '继续课程' : '从第一课开始'}　{resume.id}　{resume.title}
              </button>
            </section>
          ) : (
            <Placard i={front} onEnter={enter} warmAtlas={loadAtlas} />
          )}
          <div className="map-caption">
            <span data-testid="home-overall-progress">
              大关 <span className="mono">{earned.completed} / {earned.total}</span>　检查点 <span className="mono">{progress.completed} / {progress.total}</span>　应用 <span className="mono">{apps.completed} / {apps.total}</span>
            </span>
            <span className="key-hints" data-guide="home-keys">
              {atConsole ? (
                <>
                  <span><kbd>方向键</kbd>走迷宫</span>
                  <span><kbd>点击</kbd>像素深入</span>
                </>
              ) : (
                <>
                  <span><kbd>←</kbd><kbd>→</kbd>转动展台</span>
                  <span><kbd>滚轮↑</kbd>走进去</span>
                </>
              )}
            </span>
          </div>
          <div className="map-controls">
            <button
              disabled={still}
              onClick={() => {
                expand(false);
                pause(!paused);
              }}
            >
              {still ? '动效已减弱' : paused ? '继续巡视' : '暂停巡视'}
            </button>
            {atConsole ? (
              <button
                aria-pressed={exploded}
                onClick={() => {
                  pause(true);
                  expand(!exploded);
                  sfx('relay');
                }}
              >
                {exploded ? '重新组装' : '拆解芯片'}
              </button>
            ) : null}
            <button
              onClick={() => {
                take();
                gaze.goal = 0;
                showExhibit(inFront(table));
              }}
            >
              视角复位
            </button>
          </div>
          {exploded ? null : (
            <>
              <button type="button" className="turn turn--back" aria-label="上一件展品" data-testid="exhibit-prev" onClick={() => nudge(-1)}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
              </button>
              <button type="button" className="turn turn--on" aria-label="下一件展品" data-testid="exhibit-next" onClick={() => nudge(1)}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
              </button>
            </>
          )}
          <GuideStrip onPick={visit} />
        </>
      ) : (
        <>
          <Readout
            machine={machine}
            session={session}
            replay={replay}
            snapshot={snapshot}
            depth={depth}
            phase={phase}
            probe={probe}
            go={go}
            move={move}
            pick={pick}
            step={step}
            reset={reset}
            onSearch={(m, run) => {
              if (frame.cell !== 15) onSearch(m, run);
              else toast('已经抵达出口，开始新一局再试', 'info');
            }}
            onStep={onStep}
            cancel={stop}
            onRun={() => setReplay((r) => r && { ...r, running: !r.running })}
            example={example}
            swap={() => {
              setExample((v) => !v);
              setCarry(0);
            }}
            carry={carry}
            toggle={toggle}
            choose={(i) => {
              if (!prior) setPrior(session);
              save(advance(machine, session, i));
              sfx('pixel', { pitch: 1 + i * 0.025 });
            }}
            restore={
              prior
                ? () => {
                    save(prior);
                    setPrior(undefined);
                  }
                : undefined
            }
          />
          {adderError && depth === 5 && (
            <button
              className="reload-probe"
              onClick={() => {
                setAdderError('');
                reload((n) => n + 1);
              }}
            >
              电路加载失败，点击重试
            </button>
          )}
          <nav className="layer-nav" aria-label="探索深度">
            <button onClick={() => go(-1)}>首页</button>
            {titles.map((name, i) => (
              <button key={name} disabled={!selected && i > 2} aria-current={depth === i ? 'step' : undefined} onClick={() => go(i)}>
                <span className="mono">0{i + 1}</span>
                {name}
              </button>
            ))}
            <button onClick={() => useStageCamera.getState().focus(camera.position, camera.target)}>视角复位</button>
          </nav>
          <span className="wheel-tip key-hints">
            <span><kbd>滚轮↑</kbd>深入</span>
            <span><kbd>滚轮↓</kbd>返回</span>
            <span><kbd>Esc</kbd>退出一层</span>
          </span>
        </>
      )}
    </main>
  );
}
