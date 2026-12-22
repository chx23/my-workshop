import { useDepthWheel } from '../transition/useDepthWheel.ts';
import './home.css';
import '../console/console.css';
import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { Vector3 } from 'three';
import { loadAdder, loadMaze, type Direction } from '../../worlds/registry.ts';
import { APP_BY_ID } from '../apps.ts';
import { sfx, setSoundDepth } from '../audio/sfx.ts';
import { Interior, viewFor } from '../console/Interior.tsx';
import { Readout } from '../console/Readout.tsx';
import { search, type Machine, type Strategy } from '../console/search.ts';
import { advance, depthOf, goDepth, loadSession, persist, start, titles, type Replay, type Session } from '../console/session.ts';
import { Title } from '../console/Title.tsx';
import type { ResolvedQuality } from '../contracts.ts';
import { EXHIBITS } from '../exhibits/catalog.ts';
import { depthSets, hallSet } from '../exhibits/hallSet.ts';
import { GuideStrip, Placard } from '../exhibits/Placard.tsx';
import { ConsoleMount, gaze, Grip, Rig } from '../exhibits/Rig.tsx';
import { dwell, inFront } from '../exhibits/arc.ts';
import { beginOpening, dueOpening, hurryOpening, opening, useOpening } from '../exhibits/opening.ts';
import { FirstPixel } from '../exhibits/FirstPixel.tsx';
import { placeExhibit, showExhibit, stepExhibit, useStand, walk } from '../exhibits/stand.ts';
import { heartOf, homeView } from '../exhibits/view.ts';
import { fromEvent, navigate, type MapView } from '../router.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { Stage } from '../three/Surface.tsx';
import { motionReduced, useTransitionState } from '../transition/runtime.ts';
import { Button, toast } from '../ui/kit.tsx';
const loadAtlas = () => import('./AtlasPage.tsx');
const AtlasPage = lazy(() => loadAtlas().then((m) => ({ default: m.AtlasPage })));
// Seven working models: fetched once the console has been drawn.
const Hall = lazy(() => import('../exhibits/Hall.tsx'));

/** The console taken apart: the camera then orbits freely around the lifted boards. */
const APART = { position: [-10.5, 13.5, 27] as const, target: [0, 3.4, 0.6] as const };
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
        {error ? (
          <div role="alert">
            <Title />
            {error} <Button onClick={() => location.reload()}>重新装载</Button>
          </div>
        ) : (
          <FirstPixel label="游戏机上电中…" />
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
      if (rest < dwell(inFront(walk))) return;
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
  const [session, setSession] = useState(initial);
  const [preview, setPreview] = useState<Session>();
  const [paused, pause] = useState(false);
  const [hall, openHall] = useState(hallReady);
  // decided before the first picture, so nothing of the hall is seen ahead of its opening
  useState(() => depth < 0 && beginOpening(dueOpening(motionReduced())));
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
  const shot = useOpening((s) => s.mode);
  // only the full opening takes the page over; the short one is a camera move the visitor may cut into
  const showing = home && shot === 'full';
  const front = useStand((s) => s.front);
  const entering = useStand((s) => s.entering);
  const atConsole = front === 0;
  const hovered = useStand((s) => (s.hover ? EXHIBITS[s.hover].app : null));
  const auto = home && !paused && !still && !open && !showing;
  usePatrol(auto && hall && entering === null);
  const data = auto && atConsole && preview ? preview : session;
  const { frame, focus } = data;
  const selected = frame.last[focus];
  const exploded = home && open;
  const camera = useMemo(() => (exploded ? APART : home ? homeView(inFront(walk), innerWidth / innerHeight) : viewFor(depth, focus)), [exploded, home, depth, focus]);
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
  // any sign of the visitor's hand brings the opening to its end; the same press does nothing else
  useEffect(() => {
    if (!home || shot === 'none') return;
    const hurry = (e: Event) => {
      if (shot === 'short') return hurryOpening();
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab' || e.key === 'Shift')) return;
      if ((e.target as Element).closest?.('.topbar, [role=dialog]')) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      hurryOpening();
    };
    const kinds = ['pointerdown', 'keydown', 'wheel'] as const;
    kinds.forEach((k) => window.addEventListener(k, hurry, { capture: true, passive: false }));
    return () => kinds.forEach((k) => window.removeEventListener(k, hurry, true));
  }, [home, shot]);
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
    if (home && deeper && inFront(walk) !== 0) enter(inFront(walk));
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
      const at = inFront(walk);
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
      data-opening={showing ? 'full' : undefined}
    >
      <Stage
        quality={quality}
        camera={camera}
        set={home ? hallSet : depthSets[depth]}
        fog={home ? hallSet.fog : [26, 74]}
        ariaLabel={
          home
            ? front ? `应用大厅，站在${near.name}前面。左右拖动去看下一件，点它走进去` : '应用大厅：迷宫游戏机在中间，七件应用围成半圆。点哪一件，就走到它面前'
            : '发光迷宫游戏机，拖动摇杆或按方向键，点选屏幕像素可追踪写入'
        }
        testId="map-stage"
        glow={0.68}
      >
        <Rig active={home && !exploded} focus={focus} onArrive={arrive} />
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
            <Hall home={home && !exploded} high={quality === 'high'} focus={focus} onEnter={enter} />
          </Suspense>
        ) : (
          <FirstPicture onDrawn={() => openHall((hallReady = true))} />
        )}
      </Stage>
      {showing ? <FirstPixel /> : null}
      {home ? (
        <>
          {atConsole ? (
            <section className="opening" inert={showing}>
              <h1 className="sr-only">像素之下</h1>
              <p className="opening__line">{hovered ? hovered.pitch : '从一格像素，走进一台计算机'}</p>
              <div className="row">
                <Button variant="primary" size="lg" data-testid="hero-primary-cta" data-guide="home-start" onClick={() => go(0)} data-silent>
                  {session.inputs.length ? '继续这局' : '启动游戏机'}
                </Button>
                <Button size="lg" data-testid="open-atlas" data-guide="home-atlas" onPointerEnter={loadAtlas} onFocus={loadAtlas} onClick={(e) => navigate({ name: 'map', view: 'atlas' }, fromEvent(e))}>
                  旅程图
                </Button>
              </div>
            </section>
          ) : (
            <Placard i={front} onEnter={enter} warmAtlas={loadAtlas} />
          )}
          <div className="hall-tools" role="group" aria-label="大厅" data-guide="home-keys" inert={showing}>
            {atConsole ? (
              <button
                type="button"
                className="tool"
                aria-pressed={exploded}
                aria-label={exploded ? '重新组装' : '拆解芯片'}
                onClick={() => {
                  pause(true);
                  expand(!exploded);
                  sfx('relay');
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden><path d={exploded ? 'M4 12l8-4 8 4-8 4z M4 12v3l8 4 8-4v-3' : 'M4 7l8-4 8 4-8 4z M4 12l8 4 8-4 M4 17l8 4 8-4'} /></svg>
              </button>
            ) : null}
            <button
              type="button"
              className="tool"
              disabled={still}
              aria-label={still ? '动效已减弱' : paused ? '继续巡视' : '暂停巡视'}
              onClick={() => {
                expand(false);
                pause(!paused);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden><path d={paused || still ? 'M8 5l11 7-11 7z' : 'M8.5 5v14 M15.5 5v14'} /></svg>
            </button>
            {atConsole ? null : (
              <button type="button" className="tool" aria-label="回到大厅" onClick={() => visit(0)}>
                <svg viewBox="0 0 24 24" aria-hidden><path d="M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5" /></svg>
              </button>
            )}
          </div>
          {atConsole ? null : (
            <>
              <button type="button" className="turn turn--back" aria-label="上一件展品" data-testid="exhibit-prev" onClick={() => nudge(-1)}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
              </button>
              <button type="button" className="turn turn--on" aria-label="下一件展品" data-testid="exhibit-next" onClick={() => nudge(1)}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
              </button>
            </>
          )}
          <GuideStrip onPick={visit} off={showing || exploded} />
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
            <span><kbd>滚轮↓</kbd>深入</span>
            <span><kbd>滚轮↑</kbd>返回</span>
            <span><kbd>Esc</kbd>退出一层</span>
          </span>
        </>
      )}
    </main>
  );
}
