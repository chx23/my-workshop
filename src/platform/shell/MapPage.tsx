import { useState } from 'react';
import { ALL_LESSONS, WORLDS, WORLD_BY_ID, getResumeLesson, getWorldLessons, isWorldUnlocked } from '../catalog.ts';
import { computeTrackProgress, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { WaferMap } from '../map/WaferMap.tsx';
import { fromEvent, lessonRoute, navigate, type NavigateOptions } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { Stage } from '../three/Stage.tsx';
import { Button, toast } from '../ui/kit.tsx';

const CAMERA = { position: [6, 25, 27] as const, target: [-6.5, -1.5, 1.5] as const };
const INTRO = [
  { position: [0, 3, 34] as const, target: [0, 0, 0] as const, durationMs: 1400 },
  { position: [20, 20, 24] as const, target: [-3, 0, 0] as const, durationMs: 1600 },
];

export function MapPage({ quality }: { quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const [hovered, setHovered] = useState<WorldId | null>(null);
  const [introDone, setIntroDone] = useState(false);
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
    navigate({ name: 'world', world: id }, opts);
  };

  const info = hovered ? WORLD_BY_ID[hovered] : null;
  const infoProgress = info ? computeTrackProgress(info.lessons, ws.completions) : null;

  return (
    <main className="page page--map" data-testid="map-page">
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
          high={quality === 'high'}
          hovered={hovered}
          onHover={setHovered}
          onOpen={open}
        />
      </Stage>

      <section className="map-hero" aria-labelledby="map-title">
        <p className="map-hero__marking mono" aria-hidden>
          {`CSW3-08${progress.total}\nTHU 2026`}
        </p>
        <h1 id="map-title" className="map-hero__title">
          把计算机
          <br />
          拆开来看
        </h1>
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
