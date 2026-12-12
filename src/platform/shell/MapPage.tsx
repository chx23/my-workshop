import { useDepthWheel } from '../transition/useDepthWheel.ts';
import './home.css';
import '../console/console.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { loadAdder, loadMaze, type Direction } from '../../worlds/registry.ts';
import { ALL_LESSONS, getResumeLesson, isWorldUnlocked, warmLesson, WORLDS, WORLD_BY_ID } from '../catalog.ts';
import { challengeProgress } from '../challenges.ts';
import { computeTrackProgress, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { sfx, setSoundDepth } from '../audio/sfx.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { Stage } from '../three/Surface.tsx';
import { COLORS } from '../three/primitives.tsx';
import { motionReduced, useTransitionState } from '../transition/runtime.ts';
import { useHomeClock } from '../map/useHomeClock.ts';
const loadAtlas = () => import('./AtlasPage.tsx');
const AtlasPage = lazy(() => loadAtlas().then((m) => ({ default: m.AtlasPage })));
import { fromEvent, navigate, lessonRoute, type MapView } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { Button, toast } from '../ui/kit.tsx';
import { WorldIcon } from './WorldIcon.tsx';
import { Swarm } from '../map/Swarm.tsx';
import { Title } from '../console/Title.tsx';
import { Interior, viewFor } from '../console/Interior.tsx';
import { Readout } from '../console/Readout.tsx';
import { advance, depthOf, goDepth, loadSession, persist, start, titles, type Replay, type Session } from '../console/session.ts';
import { search, type Machine, type Strategy } from '../console/search.ts';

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
      <Suspense fallback={<span role="status">正在展开课程地图…</span>}>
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

function Patrol({ active, stop }: { active: boolean; stop: () => void }) {
  const c = useStageCamera((s) => s.controls);
  const idle = useTransitionState((s) => s.phase === 'idle');
  const [scratch] = useState(() => ({ t: 0, eye: new Vector3(), target: new Vector3(), goal: new Vector3() }));
  useEffect(() => {
    if (!c) return;
    c.addEventListener('controlstart', stop);
    return () => c.removeEventListener('controlstart', stop);
  }, [c, stop]);
  useFrame(({ pointer }, dt) => {
    if (!c || !active || !idle) return;
    const { eye, target, goal } = scratch;
    c.getPosition(eye, false);
    c.getTarget(target, false);
    const t = (scratch.t += Math.min(0.06, dt));
    const w = 1 - Math.exp(-dt * 2.7);
    // Every close-up returns to the wide frame before the next motion.
    const sweep = Math.max(0, Math.sin((t * Math.PI) / 10 - 1.65)) ** 4;
    const focus = Math.cos((t * Math.PI) / 20 - 1.61) * -4.75 * sweep;
    eye.lerp(
      goal.set(
        4.35 + Math.sin(t * 0.29) * 1.85 + pointer.x * 0.45 + focus,
        14.9 + Math.sin(t * 0.34) * 0.84 - sweep * 4.6,
        11.35 + Math.cos(t * 0.29) * 0.68 + pointer.y * 0.4 - sweep * 3.35
      ),
      w
    );
    target.lerp(goal.set(focus - 0.08 + 0.22 * Math.sin(t * 0.48), 0.68, 0.15), w);
    void c.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, false);
  });
  return null;
}

function Console({ machine, initial, quality, depth }: { machine: Machine; initial: Session; quality: ResolvedQuality; depth: number }) {
  const ws = useWorkspace((s) => s.ws);
  const [session, setSession] = useState(initial);
  const [preview, setPreview] = useState<Session>();
  const [paused, pause] = useState(false);
  const [hovered, hover] = useState<WorldId | null>(null);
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
  const auto = home && !paused && !still && !hovered && !open;
  const moment = useHomeClock(still, !auto);
  const featured = hovered ?? moment.featured;
  const data = auto && preview ? preview : session;
  const { frame, focus } = data;
  const selected = frame.last[focus];
  const exploded = open || (auto && moment.act === 'layers');
  const camera = viewFor(depth, focus, exploded);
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
  const latest = useRef({ move, go, onStep });
  useLayoutEffect(() => {
    latest.current = { move, go, onStep };
  });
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
    if (target < -1) take();
    else if (target <= 5) go(target);
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as Element;
      if (e.altKey || e.ctrlKey || e.metaKey || target.closest('input,select,textarea,[contenteditable],.topbar__menu,[role=dialog]')) return;
      const d = keyMap[e.key.toLowerCase()];
      const layer = depthOf(location.hash);
      if (e.defaultPrevented) return;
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
  const challenge = challengeProgress(ws);
  const progress = computeTrackProgress(ALL_LESSONS, ws.completions);
  const last = Object.values(ws.completions).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  const resume = getResumeLesson(ALL_LESSONS.find((l) => l.id === last?.lessonId)?.world ?? 'bits', ws.completions, ws.unlockMode);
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
  return (
    <main
      className="page page--map console"
      data-testid="map-page"
      data-depth={depth}
      data-act={exploded ? 'layers' : moment.act}
      data-shape={hovered ?? moment.shape}
      data-paused={paused || still}
    >
      <Stage
        quality={quality}
        camera={camera}
        fog={[26, 74]}
        ariaLabel="发光迷宫游戏机，拖动摇杆或按方向键，点选屏幕像素可追踪写入"
        testId="map-stage"
        glow={0.68}
      >
        <Interior
          frame={frame}
          colors={machine.palette}
          focus={focus}
          search={depth === 0 ? snapshot : undefined}
          depth={depth}
          phase={phase}
          probe={probe}
          open={exploded}
          dir={dir}
          move={move}
          take={take}
          pick={pick}
          step={step}
          toggle={toggle}
          inspect={() => (depth < 1 ? pick(focus) : go(depth + 1))}
          back={() => (home ? (take(), expand(!exploded)) : go(depth - 1))}
        />
        <Patrol active={auto && !exploded} stop={take} />
        {home && (
          <Swarm
            count={4200}
            shape={hovered ?? moment.shape}
            color={featured ? COLORS.world[featured] : COLORS.cyan}
            position={[5.45, 1, -1.79]}
            rotation={[-0.65, 0, 0]}
            scale={0.08}
            act={moment.act}
            still={paused || still}
            fast={!!hovered}
          />
        )}
      </Stage>
      {home ? (
        <>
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
              <Button size="lg" onPointerEnter={loadAtlas} onFocus={loadAtlas} onClick={() => navigate({ name: 'map', view: 'atlas' })}>
                课程地图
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
          <div className="map-caption">
            <span data-testid="home-overall-progress">
              独立挑战 <span className="mono">{challenge.completed} / {challenge.total}</span>　检查点 <span className="mono">{progress.completed} / {progress.total}</span>
            </span>
            {hovered ? (
              <span data-testid="home-feature" data-world={hovered}>
                {WORLD_BY_ID[hovered].meta.pitch}
              </span>
            ) : (
              <span className="key-hints" data-guide="home-keys">
                <span><kbd>方向键</kbd>移动</span>
                <span><kbd>点击</kbd>像素深入</span>
              </span>
            )}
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
            <button
              onClick={() => {
                take();
                const v = viewFor(-1, focus, false);
                useStageCamera.getState().focus(v.position, v.target);
              }}
            >
              视角复位
            </button>
          </div>
          <nav className="map-index" aria-label="世界列表" data-guide="home-worlds">
            <ol>
              {WORLDS.map((w) => {
                const p = challengeProgress(ws, w.id);
                const warm = () => {
                  hover(w.id);
                  warmLesson(getResumeLesson(w.id, ws.completions, ws.unlockMode).id);
                };
                return (
                  <li key={w.id}>
                    <button
                      className="map-index__item"
                      data-testid={'world-link-' + w.id}
                      data-active={hovered === w.id}
                      data-locked={!isWorldUnlocked(w.id, ws.completions, ws.unlockMode)}
                      style={{ ['--accent' as string]: 'var(' + w.accentVar + ')' }}
                      onMouseEnter={warm}
                      onFocus={warm}
                      onMouseLeave={() => hover(null)}
                      onBlur={() => hover(null)}
                      onClick={(e) => navigate({ name: 'world', world: w.id }, { ...fromEvent(e), at: [(w.order - 4.5) * 1.2, 0.5, 2] })}
                    >
                      <span className="map-index__dot" aria-hidden>
                        <WorldIcon id={w.id} />
                      </span>
                      <span className="map-index__name">{w.title}</span>
                      <span className="map-index__count mono">
                        {p.completed}/{p.total}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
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
