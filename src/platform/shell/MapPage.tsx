import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx.ts';
import { ALL_LESSONS, WORLDS, WORLD_BY_ID, getResumeLesson, getWorldLessons, isWorldUnlocked } from '../catalog.ts';
import { computeTrackProgress, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { ACT_NAMES, makeTimeline, momentAt, type Moment } from '../map/acts.ts';
import { Swarm } from '../map/Swarm.tsx';
import { WaferMap, worldBox, worldCenter } from '../map/WaferMap.tsx';
import { fromEvent, lessonRoute, navigate, type NavigateOptions } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { Stage, useStageCamera } from '../three/Stage.tsx';
import { COLORS } from '../three/primitives.tsx';
import { motionReduced, useTransitionState } from '../transition/runtime.ts';
import { Button, toast } from '../ui/kit.tsx';

/** One line per world, shown while its emblem hangs over the chip. */
const TAGLINES: Record<WorldId, string> = {
  bits: '一切从一个开关开始：开是 1，关是 0',
  logic: '只用与非门，就能搭出整台计算机',
  cpu: '取指、译码、执行，一拍一拍往前走',
  compiler: '把一行算式翻译成一串机器指令',
  os: '让许多程序轮流用同一颗 CPU',
  algo: '同一个问题，快一万倍的做法',
  ai: '从梯度下降一路走到一个小型 GPT',
  theory: '一条纸带加一个读写头，能算的都能算',
};

/** The living-chip clock: re-renders only when the act or the emblem changes. */
function useHomeClock(still: boolean): Moment {
  const [timeline] = useState(() => makeTimeline(Math.floor(Math.random() * 2 ** 31)));
  const start = useRef(performance.now());
  const [moment, setMoment] = useState(() => momentAt(timeline, still ? 9999 : 0));
  useEffect(() => {
    if (still) {
      setMoment({ ...momentAt(timeline, 9999), act: 'power', shape: timeline.shapes[0], featured: timeline.shapes[0] });
      return;
    }
    const id = window.setInterval(() => {
      const m = momentAt(timeline, (performance.now() - start.current) / 1000);
      setMoment((prev) => (prev.act === m.act && prev.shapeIndex === m.shapeIndex && prev.shape === m.shape ? prev : m));
    }, 200);
    return () => window.clearInterval(id);
  }, [timeline, still]);
  return moment;
}

/**
 * Slow autonomous drift of the home camera plus a little pointer parallax. It yields to the
 * player: any drag pauses it for a few seconds, and it never runs during the intro.
 */
function HomeCamera({ active }: { active: boolean }) {
  const base = useRef<{ az: number; polar: number } | null>(null);
  const pausedUntil = useRef(0);
  const t = useRef(0);
  useEffect(() => {
    const c = useStageCamera.getState().controls;
    if (!c || !active) {
      base.current = null;
      return;
    }
    base.current = { az: c.azimuthAngle, polar: c.polarAngle };
    const smooth = c.smoothTime;
    const pause = () => (pausedUntil.current = performance.now() + 6000);
    c.addEventListener('controlstart', pause);
    return () => {
      c.removeEventListener('controlstart', pause);
      c.smoothTime = smooth;
    };
  }, [active]);
  useFrame((state, dt) => {
    const c = useStageCamera.getState().controls;
    const b = base.current;
    if (!c || !b || performance.now() < pausedUntil.current) return;
    t.current += dt;
    const az = b.az + Math.sin(t.current * 0.045) * 0.2 + state.pointer.x * 0.05;
    const polar = b.polar + Math.sin(t.current * 0.031) * 0.04 - state.pointer.y * 0.025;
    if (c.smoothTime !== 1.6) c.smoothTime = 1.6;
    void c.rotateTo(az, polar, true);
  });
  return null;
}

const CAMERA = { position: [6, 25, 27] as const, target: [-6.5, -1.5, 1.5] as const };
const INTRO = [
  { position: [0, 3, 34] as const, target: [0, 0, 0] as const, durationMs: 1400 },
  { position: [20, 20, 24] as const, target: [-3, 0, 0] as const, durationMs: 1600 },
];

export function MapPage({ quality }: { quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const [hovered, setHovered] = useState<WorldId | null>(null);
  const [introDone, setIntroDone] = useState(false);
  const [pour, setPour] = useState<WorldId | null>(null);
  const transitionIdle = useTransitionState((s) => s.phase === 'idle');
  const still = motionReduced();
  const moment = useHomeClock(still);
  const high = quality === 'high';
  const progress = computeTrackProgress(ALL_LESSONS, ws.completions);

  // continue where the player left off: most recent completion's world, else bits
  const lastWorld = Object.values(ws.completions).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  const resumeWorld: WorldId = lastWorld ? (ALL_LESSONS.find((l) => l.id === lastWorld.lessonId)?.world ?? 'bits') : 'bits';
  const resume = getResumeLesson(resumeWorld, ws.completions, ws.unlockMode);

  const open = (id: WorldId, opts?: NavigateOptions) => {
    if (!isWorldUnlocked(id, ws.completions, ws.unlockMode)) {
      const first = getWorldLessons(id)[0];
      toast(`先完成前置关卡 ${first.prerequisiteIds.join('、')}，或在右上角切换为「全部解锁」`, 'info');
    }
    setPour(id);
    navigate({ name: 'world', world: id }, { ...opts, at: worldCenter(WORLD_BY_ID[id].meta, 0.6) });
  };
  const openFrom3D = (id: WorldId, e: ThreeEvent<MouseEvent>) => open(id, { origin: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } });

  // what the swarm draws: the pointed-at world wins over the clock
  const shapeWorld = pour ?? hovered;
  const swarmShape = shapeWorld ?? moment.shape;
  const swarmColor = shapeWorld ? COLORS.world[shapeWorld] : moment.featured ? COLORS.world[moment.featured] : '#8f7dff';
  const featured = hovered ?? moment.featured;
  useEffect(() => {
    if (moment.shapeIndex > 0 && !hovered) sfx('swell', { gain: 0.6 });
  }, [moment.shapeIndex, hovered]);

  const info = hovered ? WORLD_BY_ID[hovered] : null;
  const infoProgress = info ? computeTrackProgress(info.lessons, ws.completions) : null;

  return (
    <main className="page page--map" data-testid="map-page" data-act={moment.act} data-shape={swarmShape}>
      <Stage
        quality={quality}
        camera={CAMERA}
        intro={INTRO}
        introActive={!introDone}
        onIntroDone={() => setIntroDone(true)}
        ariaLabel="芯片宇宙地图：八个世界排布在一枚芯片上，点击区块进入"
        testId="map-stage"
        cinematic
      >
        <WaferMap
          worlds={WORLDS}
          completions={ws.completions}
          unlockMode={ws.unlockMode}
          high={high}
          hovered={hovered}
          featured={featured}
          act={moment.act}
          still={still}
          onHover={setHovered}
          onOpen={openFrom3D}
        />
        <Swarm
          shape={swarmShape}
          color={swarmColor}
          count={high ? 120_000 : 30_000}
          act={moment.act}
          fast={Boolean(shapeWorld)}
          still={still}
          pour={pour ? worldBox(WORLD_BY_ID[pour].meta) : null}
          position={[3.5, 10.5, -6]}
          rotation={[-0.43, 0.03, 0]}
          scale={0.62}
        />
        <HomeCamera active={introDone && !still && !pour && !hovered && transitionIdle} />
      </Stage>

      <section className="map-hero" aria-labelledby="map-title">
        <p className="map-hero__marking mono" aria-hidden>
          {`CSW3-08${progress.total}\n${ACT_NAMES[moment.act]}`}
        </p>
        <h1 id="map-title" className="map-hero__title">
          把计算机
          <br />
          拆开来看
        </h1>
        {featured ? (
          <p className="map-hero__now" data-testid="home-feature" data-world={featured} key={featured} style={{ ['--accent' as string]: `var(${WORLD_BY_ID[featured].meta.accentVar})` }}>
            <span className="map-hero__now-name">{WORLD_BY_ID[featured].meta.title}</span>
            <span>{TAGLINES[featured]}</span>
          </p>
        ) : (
          <p className="map-hero__now map-hero__now--idle" aria-hidden>
            <span className="map-hero__now-name">{ACT_NAMES[moment.act]}</span>
            <span>{moment.act === 'night' ? '芯片进入低功耗，只有你点亮过的区块还亮着' : '电子正在集结'}</span>
          </p>
        )}
        <p className="map-hero__pitch">
          这枚芯片上的八个区块，对应《计算机科学基础》的八个部分。从一个比特出发，搭电路、造 CPU、写编译器、调度进程，最后跑起一个小型 GPT。每一关都在你的浏览器里真实运行。
        </p>
        <div className="row">
          <Button variant="primary" size="lg" data-testid="hero-primary-cta" onClick={(e) => navigate(lessonRoute(resume.id), fromEvent(e))}>
            {progress.completed > 0 ? `继续：${resume.id} ${resume.title}` : '从第一个比特开始'}
          </Button>
        </div>
        <p className="map-hero__progress faint" data-testid="home-overall-progress">
          已完成 {progress.completed} / {progress.total} 关
          {progress.autoCompleted > 0 ? `，其中 ${progress.autoCompleted} 关看过自动演示` : ''}
        </p>
      </section>

      <nav className="map-index chip" aria-label="世界列表">
        <ol>
          {WORLDS.map((w) => {
            const p = computeTrackProgress(getWorldLessons(w.id), ws.completions);
            const open_ = isWorldUnlocked(w.id, ws.completions, ws.unlockMode);
            return (
              <li key={w.id}>
                <button
                  type="button"
                  className="map-index__item"
                  data-testid={`world-link-${w.id}`}
                  data-locked={!open_}
                  style={{ ['--accent' as string]: `var(${w.accentVar})` }}
                  onMouseEnter={() => setHovered(w.id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(w.id)}
                  onBlur={() => setHovered(null)}
                  onClick={(e) => open(w.id, fromEvent(e))}
                >
                  <span className="map-index__dot" aria-hidden />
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

      {info && infoProgress ? (
        <aside className="map-info chip chip--strong" style={{ ['--accent' as string]: `var(${info.meta.accentVar})` }} aria-live="polite">
          <p className="map-info__chapter faint">{info.meta.chapterRefs}</p>
          <h2 className="map-info__title">{info.meta.title}</h2>
          <p className="map-info__pitch">{info.meta.pitch}</p>
          <div className="map-info__bar" aria-hidden>
            <span style={{ width: `${infoProgress.percent}%` }} />
          </div>
          <p className="faint mono" style={{ fontSize: 'var(--t-xs)', margin: 0 }}>
            {infoProgress.completed}/{infoProgress.total} 关
            {isWorldUnlocked(info.meta.id, ws.completions, ws.unlockMode) ? '' : ' · 未解锁'}
          </p>
        </aside>
      ) : null}
    </main>
  );
}
