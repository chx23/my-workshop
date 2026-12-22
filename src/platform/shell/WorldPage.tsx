import { useDepthWheel, enterByWheel } from '../transition/useDepthWheel.ts';
import { positionFor } from '../map/WorldMachines.tsx';
import { WorldIcon } from './WorldIcon.tsx';
import { useMemo, useState } from 'react';
import { LESSON_BY_ID, WORLD_BY_ID, getMissingPrerequisites, warmLesson } from '../catalog.ts';
import { chapterByStep, chapterProgress, chapterRecords, chaptersOf, continueAt, resumeChapter } from '../chapters.ts';
import { isLessonUnlocked, type ResolvedQuality, type WorldId } from '../contracts.ts';
import { WorldScene } from '../map/WorldScene.tsx';
import { appsOf } from '../journeys.ts';
import { fromEvent, navigate, type NavigateOptions } from '../router.ts';
import { useWorkspace } from '../store.ts';
import { Stage } from '../three/Surface.tsx';
import { Button, toast } from '../ui/kit.tsx';

export function WorldPage({ world, quality }: { world: WorldId; quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const mod = WORLD_BY_ID[world];
  const [hovered, setHovered] = useState<string | null>(null);
  const progress = chapterProgress(ws, world);
  const nodes = useMemo(() => chaptersOf(world), [world]);
  const records = useMemo(() => chapterRecords(ws), [ws]);
  const entry = (id: string) => continueAt(chapterByStep[id], ws);
  const canOpen = (id: string) => isLessonUnlocked(LESSON_BY_ID[entry(id)], ws.completions, ws.unlockMode);
  const resume = resumeChapter(world, ws);
  const apps = useMemo(() => appsOf(nodes.map((c) => c.id)), [nodes]);
  const preview = (id: string | null) => {
    setHovered(id);
    if (id) warmLesson(entry(id));
  };

  /** `id` names a chapter; `act` goes straight to one of its acts. */
  const open = (id: string, opts?: NavigateOptions, act = entry(id)) => {
    const lesson = LESSON_BY_ID[act];
    if (!isLessonUnlocked(lesson, ws.completions, ws.unlockMode)) {
      const missing = getMissingPrerequisites(lesson, ws.completions).map((l) => `${l.id} ${l.title}`);
      toast(`这一关需要先完成：${missing.join('、')}`, 'info', {
        label: '全部解锁',
        run: () => useWorkspace.getState().setUnlockMode('demo'),
      });
      return;
    }
    navigate(
      { name: 'level', world, lessonId: act },
      { ...opts, at: positionFor(world, nodes.indexOf(chapterByStep[id]), nodes.length) }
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
            {nodes.map((c, n) => {
              const done = records[c.id];
              const passed = c.stepIds.filter((id) => ws.completions[id]?.origin === 'user').length;
              return (
                <li key={c.id} className="chapter-row" data-hover={hovered === c.id} data-current={resume.id === c.id}>
                  <button
                    type="button"
                    className="chapter-row__head"
                    data-testid={`chapter-${c.id}`}
                    data-done={Boolean(done)}
                    data-locked={!canOpen(c.id)}
                    onMouseEnter={() => preview(c.id)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => preview(c.id)}
                    onBlur={() => preview(null)}
                    onClick={(e) => open(c.id, fromEvent(e))}
                  >
                    <span className="chapter-row__n mono">{c.story ? n + 1 : '∞'}</span>
                    <span className="chapter-row__name">{c.title}</span>
                    {c.story ? (
                      <span className="mono faint">
                        {passed}/{c.stepIds.length}
                      </span>
                    ) : (
                      <span className="pill">沙盒</span>
                    )}
                  </button>
                  <ul className="chapter-row__acts">
                    {c.stepIds.map((id) => {
                      const l = LESSON_BY_ID[id];
                      const record = ws.completions[id];
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            className="chapter-row__act"
                            data-testid={`rail-lesson-${id}`}
                            data-done={Boolean(record)}
                            data-origin={record?.origin ?? 'none'}
                            data-hover={hovered === c.id}
                            data-locked={!isLessonUnlocked(l, ws.completions, ws.unlockMode)}
                            aria-current={entry(c.id) === id && resume.id === c.id ? 'step' : undefined}
                            title={l.subtitle}
                            onMouseEnter={() => (setHovered(c.id), warmLesson(id))}
                            onMouseLeave={() => setHovered(null)}
                            onFocus={() => (setHovered(c.id), warmLesson(id))}
                            onBlur={() => setHovered(null)}
                            onClick={(e) => open(c.id, fromEvent(e), id)}
                          >
                            <span className="mono">{l.kind === 'sandbox' ? '进入' : id}</span> {l.kind === 'sandbox' ? l.subtitle : l.title}
                            {record && record.origin !== 'user' ? <span className="faint">　{record.origin === 'auto' ? '看过演示' : '参考'}</span> : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
            {apps.map((a) => (
              <li key={a.id} className="chapter-row chapter-row--app">
                <button type="button" className="chapter-row__head" data-testid={`app-link-${a.id}`} onClick={(e) => navigate({ name: 'app', appId: a.id }, fromEvent(e))}>
                  <span className="chapter-row__n mono" aria-hidden>
                    ▸
                  </span>
                  <span className="chapter-row__name">{a.title}</span>
                  <span className="pill">应用</span>
                </button>
                <p>{a.pitch}</p>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </main>
  );
}
