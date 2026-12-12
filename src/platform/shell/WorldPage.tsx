import { useDepthWheel, enterByWheel } from '../transition/useDepthWheel.ts';
import { positionFor } from '../map/WorldMachines.tsx';
import { WorldIcon } from './WorldIcon.tsx';
import { useMemo, useState } from 'react';
import { LESSON_BY_ID, WORLD_BY_ID, getMissingPrerequisites, getResumeLesson, warmLesson, getLevelLoader } from '../catalog.ts';
import { challenges, challengeProgress, nodeRecords, continueAt, challengeByStep } from '../challenges.ts';
import { isLessonUnlocked, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { WorldScene } from '../map/WorldScene.tsx';
import { fromEvent, navigate, type NavigateOptions } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { Stage } from '../three/Surface.tsx';
import { Button, toast } from '../ui/kit.tsx';

export function WorldPage({ world, quality }: { world: WorldId; quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const mod = WORLD_BY_ID[world];
  const [hovered, setHovered] = useState<string | null>(null);
  const progress = challengeProgress(ws, world);
  const nodes = useMemo(() => challenges.filter((item) => item.world === world), [world]);
  const records = useMemo(() => nodeRecords(ws), [ws]);
  const entry = (id: string) => continueAt(challengeByStep[id], ws);
  const canOpen = (id: string) => isLessonUnlocked(LESSON_BY_ID[entry(id)], ws.completions, ws.unlockMode);
  const resume = challengeByStep[getResumeLesson(world, ws.completions, ws.unlockMode).id];
  const preview = (id: string | null) => {
    setHovered(id);
    if (id) warmLesson(entry(id));
  };

  const open = (id: string, opts?: NavigateOptions) => {
    const lesson = LESSON_BY_ID[entry(id)];
    if (!canOpen(id)) {
      const missing = getMissingPrerequisites(lesson, ws.completions).map((l) => `${l.id} ${l.title}`);
      toast(`这一关需要先完成：${missing.join('、')}`, 'info', {
        label: '全部解锁',
        run: () => useWorkspace.getState().setUnlockMode('demo'),
      });
      return;
    }
    navigate(
      { name: 'level', world, lessonId: entry(id) },
      { ...opts, at: positionFor(world, nodes.indexOf(challengeByStep[id]), nodes.length) }
    );
  };

  useDepthWheel((deeper) => {
    if (deeper && hovered) {
      if (canOpen(hovered)) enterByWheel(entry(hovered));
      open(hovered);
    } else if (!deeper) navigate({ name: 'map' });
  }, !!hovered);
  return (
    <main className="page page--world" data-testid="world-page" style={{ ['--accent' as string]: `var(${mod.meta.accentVar})` }}>
      <Stage
        quality={quality}
        camera={{ position: [0, 20.7, 20.7], target: [-4.9, 0, 2] }}
        ariaLabel={`${mod.meta.title}的关卡星图`}
        testId="world-stage"
        cinematic
      >
        <WorldScene
          world={mod.meta}
          lessons={nodes}
          completions={records}
          canOpen={canOpen}
          currentId={resume?.id ?? null}
          hovered={hovered}
          onHover={preview}
          onOpen={open}
        />
      </Stage>

      <aside className="world-panel chip chip--lg" aria-labelledby="world-title">
        <div className="chip__body">
          <p className="faint world-panel__chapter">
            <WorldIcon id={world} />
            {mod.meta.chapterRefs}
          </p>
          <h1 id="world-title" className="world-panel__title">
            {mod.meta.title}
          </h1>
          <p className="world-panel__pitch">{mod.meta.pitch}</p>
          <div
            className="world-panel__meter"
            role="progressbar"
            aria-label="本世界完成度"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.completed}
            aria-valuetext={`已完成 ${progress.completed} / ${progress.total}`}
          >
            <span style={{ width: `${progress.percent}%` }} />
          </div>
          <Button
            variant="primary"
            onClick={(e) => open(resume.id, fromEvent(e))}
            data-testid="world-resume-btn"
            data-guide="world-start"
            onFocus={() => warmLesson(entry(resume.id))}
            onMouseEnter={() => warmLesson(entry(resume.id))}
          >
            {progress.completed === 0 ? '开始' : progress.completed === progress.total ? '再玩一遍' : '继续'}：{entry(resume.id)}
          </Button>
          <ol className="world-panel__list" data-testid={`lesson-rail-${world}`} data-guide="world-list">
            {nodes.map((l) => {
              const done = records[l.id];
              const unlocked = canOpen(l.id);
              const ready = Boolean(getLevelLoader(entry(l.id)));
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    className="world-panel__item"
                    data-testid={`rail-lesson-${l.id}`}
                    data-done={Boolean(done)}
                    data-locked={!unlocked}
                    data-hover={hovered === l.id}
                    onMouseEnter={() => preview(l.id)}
                    onFocus={() => preview(l.id)}
                    onBlur={() => preview(null)}
                    aria-current={resume.id === l.id ? 'step' : undefined}
                    onMouseLeave={() => setHovered(null)}
                    onClick={(e) => open(l.id, fromEvent(e))}
                  >
                    <span className="world-panel__code mono">{l.kind === 'sandbox' ? '沙盒' : l.id}</span>
                    <span className="world-panel__name">
                      {l.title}
                      {l.stepIds.length > 1 && <small>　{l.stepIds.filter((id) => ws.completions[id]?.origin === 'user').length}/2</small>}
                      {l.extension ? <span className="pill">拓展</span> : null}
                      {!ready ? <span className="pill">施工中</span> : null}
                    </span>
                    {done ? (
                      <span className={`pill pill--${done.origin}`}>
                        {done.origin === 'user' ? '已通关' : done.origin === 'auto' ? '看过演示' : '参考'}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>
    </main>
  );
}
