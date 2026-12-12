import './home.css';
import { WorldIcon } from './WorldIcon.tsx';
import { MathUtils, Vector3 } from 'three';
import { stageBridge } from '../three/stageBridge.ts';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx.ts';
import { ALL_LESSONS, warmLesson, WORLDS, WORLD_BY_ID, getResumeLesson, getWorldLessons, isWorldUnlocked } from '../catalog.ts';
import { computeTrackProgress, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { ACT_NAMES, makeTimeline, momentAt, type Moment } from '../map/acts.ts';
import { Swarm } from '../map/Swarm.tsx';
import { WaferMap, worldBox, worldCenter } from '../map/WaferMap.tsx';
import { fromEvent, lessonRoute, navigate, type NavigateOptions } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { Stage } from '../three/Surface.tsx';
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

const CAMERA = { position: [12, 34, 44] as const, target: [-10.5, -4, 4.8] as const };

function HomeCamera({
  active,
  act,
  featured,
  takeOver,
}: {
  active: boolean;
  act: Moment['act'];
  featured: WorldId | null;
  takeOver: () => void;
}) {
  const controls = useStageCamera((s) => s.controls);
  const [pose] = useState(() => ({
    eye: new Vector3(),
    target: new Vector3(),
    next: new Vector3(),
    // The contact shot belongs to a fresh visit. Back already has a pull-out.
    elapsed: stageBridge.currentNavId() === 0 ? 0 : 4,
  }));
  useEffect(() => {
    if (!controls) return;
    const pause = () => {
      pose.elapsed = Math.max(4, pose.elapsed);
      takeOver();
    };
    // The wheel sends only "control". Keep listening during a hover as well.
    controls.addEventListener('control', pause);
    return () => controls.removeEventListener('control', pause);
  }, [pose, controls, takeOver]);
  useFrame(({ pointer }, dt) => {
    if (!active || !controls) {
      if (controls) pose.elapsed = Math.max(4, pose.elapsed);
      return;
    }
    const t = (pose.elapsed += Math.min(dt, 0.05));
    const { eye, target, next } = pose;
    controls.getPosition(eye, false);
    controls.getTarget(target, false);
    const [x, , z] = featured ? worldCenter(WORLD_BY_ID[featured].meta) : [0, 0, 0];
    const close = act === 'micro';
    const orbit = 0.52 + Math.sin(t * 0.143) * 0.21 + pointer.x * 0.064;
    const pitch = (act === 'layers' ? 0.41 : act === 'night' ? 0.84 : 0.65) + Math.sin(t * 0.19) * 0.095 + pointer.y * 0.025;
    const distance = close ? 23 : act === 'flood' ? 46 : act === 'layers' ? 61 : 57;
    const tx = close ? x * 0.85 - 5 : -10.5;
    const tz = close ? z * 0.8 + 2 : 4.8;
    const ty = close ? 0 : -5.4;
    // Follow the front edge bond wire to its landing pad, then pull out to the die.
    const intro = MathUtils.smootherstep(t, 0.42, 2.9);
    const k = t < 3 ? 1 : 1 - Math.exp(-Math.min(dt, 0.06) * 1.85);
    next.set(
      tx + distance * Math.cos(pitch) * Math.sin(orbit),
      ty + distance * Math.sin(pitch),
      tz + distance * Math.cos(pitch) * Math.cos(orbit)
    );
    if (intro < 1) next.lerp(new Vector3(2, 4.8, 18), 1 - intro);
    eye.lerp(next, k);
    next.set(tx, ty, tz);
    if (intro < 1) next.lerp(new Vector3(-1.85, 0.32, 12 - Math.min(1, t) * 3), 1 - intro);
    target.lerp(next, k);
    // Damping lives here. A smooth command every frame queues unresolved rest promises.
    void controls.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, false);
  });
  return null;
}

function useHomeClock(still: boolean, pause: boolean) {
  const [timeline] = useState(() => makeTimeline(Math.floor(Math.random() * 2 ** 31)));
  const elapsed = useRef(0);
  const [moment, setMoment] = useState(() => momentAt(timeline, 0));
  useEffect(() => {
    if (still || pause) return;
    let prev = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) elapsed.current += Math.min(0.24, (now - prev) / 1000);
      prev = now;
      const next = momentAt(timeline, elapsed.current);
      setMoment((m) => (m.act === next.act && m.shape === next.shape ? m : next));
    }, 125);
    return () => clearInterval(timer);
  }, [timeline, pause, still]);
  return still ? momentAt(timeline, 4) : moment;
}

export function MapPage({ quality }: { quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const [hovered, setHovered] = useState<WorldId | null>(null);
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState<'layers' | 'seal' | null>(null);
  const takeOver = useCallback(() => setPaused(true), []);
  const [pour, setPour] = useState<WorldId | null>(null);
  const transitionIdle = useTransitionState((s) => s.phase === 'idle');
  const still = motionReduced();
  const moment = useHomeClock(still, paused || !!hovered);
  const act = manual ?? moment.act;
  const expanded = act === 'layers' || act === 'micro';
  const reset = () => {
    setManual('seal');
    setPaused(true);
    useStageCamera.getState().focus(CAMERA.position, CAMERA.target);
  };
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
    sfx('power');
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

  return (
    <main className="page page--map" data-testid="map-page" data-act={act} data-paused={paused || still} data-shape={swarmShape}>
      <Stage
        quality={quality}
        camera={CAMERA}
        fog={[46, 116]}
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
          act={act}
          still={still || paused}
          onHover={setHovered}
          onOpen={openFrom3D}
        />
        <Swarm
          shape={swarmShape}
          color={swarmColor}
          count={high ? 36_000 : 12_000}
          act={act}
          fast={Boolean(shapeWorld)}
          still={still || paused}
          pour={pour ? worldBox(WORLD_BY_ID[pour].meta) : null}
          position={[1.5, 7.8, -4]}
          rotation={[-0.43, 0.03, 0]}
          scale={0.42}
        />
        <HomeCamera active={!still && !paused && !pour && !hovered && transitionIdle} act={act} featured={featured} takeOver={takeOver} />
      </Stage>

      <section className="map-hero" aria-labelledby="map-title">
        <h1 id="map-title" className="map-hero__title">
          把计算机
          <br />
          拆开来看
        </h1>
        <p className="map-hero__pitch">
          拨动一个比特，搭出一台计算机。
          <br />
          走进八个世界，亲手运行你的程序。
        </p>
        <div className="row">
          <Button
            variant="primary"
            size="lg"
            data-testid="hero-primary-cta"
            onPointerEnter={() => warmLesson(resume.id)}
            onFocus={() => warmLesson(resume.id)}
            onClick={(e) => navigate(lessonRoute(resume.id), fromEvent(e))}
          >
            {progress.completed > 0 ? `继续：${resume.id} ${resume.title}` : '从第一个比特开始'}
          </Button>
        </div>
        <p className="map-hero__progress faint" data-testid="home-overall-progress">
          已完成 {progress.completed} / {progress.total} 关{progress.autoCompleted > 0 ? `，其中 ${progress.autoCompleted} 关看过自动演示` : ''}
        </p>
      </section>

      <div className="map-controls" role="group" aria-label="芯片视角">
        <button
          type="button"
          disabled={still}
          onClick={() => {
            setPaused(!paused);
            setManual(null);
          }}
        >
          {still ? '动效已减弱' : paused ? '▶ 继续巡视' : 'Ⅱ 暂停巡视'}
        </button>
        <button
          type="button"
          aria-pressed={expanded}
          onClick={() => {
            sfx('relay');
            if (expanded) reset();
            else {
              setManual('layers');
              setPaused(true);
              useStageCamera.getState().focus([14, 24, 53], CAMERA.target);
            }
          }}
        >
          {expanded ? '重新组装' : '拆解芯片'}
        </button>
        <button type="button" onClick={reset}>
          视角复位
        </button>
      </div>
      <div className="map-caption">
        <span className="mono">{ACT_NAMES[act]}</span>
        {manual === 'layers' && !hovered ? (
          <span>金属封装、硅片、互连层和陶瓷基板</span>
        ) : featured ? (
          <span data-testid="home-feature" data-world={featured}>
            <strong style={{ color: 'var(' + WORLD_BY_ID[featured].meta.accentVar + ')' }}>{WORLD_BY_ID[featured].meta.title}</strong>
            {TAGLINES[featured]}
          </span>
        ) : (
          <span>{act === 'night' ? '已完成的关卡在静息时依然点亮' : '电流正沿键合线进入硅片'}</span>
        )}
      </div>
      <nav className="map-index" aria-label="世界列表">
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
                  data-active={w.id === featured}
                  style={{ ['--accent' as string]: `var(${w.accentVar})` }}
                  onMouseEnter={() => setHovered(w.id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(w.id)}
                  onBlur={() => setHovered(null)}
                  onClick={(e) => open(w.id, fromEvent(e))}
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
    </main>
  );
}
