import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { APP_BY_ID, type AppAct, type AppModule, type AppTrace } from '../apps.ts';
import { useAutoSolveRunner } from '../autoSolve.ts';
import { sfx } from '../audio/sfx.ts';
import { LESSON_BY_ID, WORLD_BY_ID } from '../catalog.ts';
import type { GradeResult, LevelPhase, ResolvedQuality } from '../contracts.ts';
import { useJourney } from '../journey.ts';
import { onSaveNow } from '../pending.ts';
import { toAutoSolveSteps } from '../level/runLevel.ts';
import { stopAfterApp } from '../journeys.ts';
import { fromEvent, lessonRoute, navigate } from '../router.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { Stage } from '../three/Surface.tsx';
import { Button, toast } from '../ui/kit.tsx';
import { AutoBar, GradeCard } from './LevelParts.tsx';
import { TraceDown } from './TraceDown.tsx';
import './app.css';

/**
 * An application fills the window with one physical place. The controls that matter are in the
 * scene; the page only adds a line of acts, one small card and the application's own slim strip.
 */
export function AppPage({ appId, act, quality }: { appId: string; act?: string; quality: ResolvedQuality }) {
  const entry = APP_BY_ID[appId];
  const epoch = useJourney((s) => s.epoch);
  const [module, setModule] = useState<AppModule | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    entry.load().then(
      (m) => alive && setModule(m),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e))
    );
    return () => {
      alive = false;
    };
  }, [entry]);
  if (error || !module) {
    return (
      <main className="page page--app">
        <div className="level-loading" role={error ? 'alert' : undefined} aria-live="polite">
          {error ? `应用加载失败：${error}` : `正在布置「${entry.title}」…`}
          {!error ? null : <Button onClick={() => navigate({ name: 'map', view: 'atlas' })}>回到旅程图</Button>}
        </div>
      </main>
    );
  }
  const current = module.acts.find((a) => a.id === act) ?? module.acts[0];
  return <AppRuntime key={epoch} module={module} appId={appId} act={current} quality={quality} />;
}

type Shot = ReturnType<AppModule['view']>['camera'];
const pullBack = ({ position: p, target: t }: Shot, k: number): Shot => {
  const drop = (k - 1) * 3.2;
  return { position: [t[0] + (p[0] - t[0]) * k, t[1] - drop + (p[1] - t[1]) * k, t[2] + (p[2] - t[2]) * k], target: [t[0], t[1] - drop, t[2]] };
};
const room = () => (window.innerHeight < 800 ? 1.13 : 1);
function useRoom() {
  const [k, setK] = useState(room);
  useEffect(() => {
    const on = () => setK(room());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return k;
}

function AppRuntime({ module, appId, act, quality }: { module: AppModule; appId: string; act: AppAct; quality: ResolvedQuality }) {
  const entry = APP_BY_ID[appId];
  const records = useJourney((s) => s.journey.acts);
  const finishAct = useJourney((s) => s.finishAct);
  const saveDraft = useJourney((s) => s.saveDraft);
  const [state, setState] = useState(() => module.enter(module.createInitialState(useJourney.getState().journey.drafts[appId]), act.id));
  const live = useRef(state);
  // after an import or a reset nothing from before may be written
  const epoch = useRef(useJourney.getState().epoch);
  const stale = () => epoch.current !== useJourney.getState().epoch;
  live.current = state;
  const [phase, setPhase] = useState<LevelPhase>('play');
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [hints, setHints] = useState(0);
  const [open, setOpen] = useState(true);
  const [finished, setFinished] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const watching = useRef(demo);
  watching.current = demo;
  const [trace, setTrace] = useState<AppTrace | null>(null);
  const own = useRef<unknown>(null);
  const auto = useAutoSolveRunner([appId, act.id]);
  const autoPlaying = auto.status === 'running';

  const apply = useCallback(
    (action: unknown) => {
      live.current = module.reduce(live.current, action);
      setState(live.current);
    },
    [module]
  );
  const dispatch = useCallback(
    (action: unknown) => {
      if (auto.status === 'running' || phase === 'grading') return;
      if (auto.status === 'ready_to_submit') auto.markManualEdit();
      if (grade && !grade.passed) {
        setGrade(null);
        setPhase('play');
      }
      apply(action);
    },
    [apply, auto, grade, phase]
  );

  // Moving between acts keeps the machine and everything the player built.
  const shown = useRef(act.id);
  useEffect(() => {
    if (shown.current === act.id) return;
    shown.current = act.id;
    auto.reset();
    setDemo(false);
    setGrade(null);
    setFinished(null);
    setHints(0);
    setPhase('play');
    // what a demonstration built is not the player's: go on with their own machine
    live.current = module.enter(watching.current ? module.createInitialState(own.current) : live.current, act.id);
    setState(live.current);
  }, [act.id, module, auto]);

  // Work is written shortly after it settles, and at once when the page goes away.
  const unsaved = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (demo) return;
    const flush = () => {
      if (unsaved.current !== flush) return;
      unsaved.current = null;
      if (stale()) return;
      saveDraft(appId, module.serializeDraft(state));
    };
    unsaved.current = flush;
    const id = window.setTimeout(flush, 500);
    return () => window.clearTimeout(id);
  }, [state, demo, appId, module, saveDraft]);
  useLayoutEffect(() => {
    const flush = () => unsaved.current?.();
    window.addEventListener('beforeunload', flush, true);
    window.addEventListener('pagehide', flush, true);
    const forget = onSaveNow(flush);
    return () => {
      forget();
      window.removeEventListener('beforeunload', flush, true);
      window.removeEventListener('pagehide', flush, true);
      flush();
    };
  }, []);

  const settle = useCallback(
    (result: GradeResult) => {
      setGrade(result);
      setPhase('result');
      if (result.passed) {
        finishAct(appId, act.id, demo ? 'auto' : 'user');
        setFinished(act.id);
        sfx('success');
      } else {
        sfx('error');
      }
    },
    [act.id, appId, demo, finishAct]
  );
  // A `watch` act ends the moment its goal is reached.
  useEffect(() => {
    if (act.ends !== 'watch' || finished === act.id || shown.current !== act.id) return;
    const v = module.verdict(state, act.id);
    if (v && !(v instanceof Promise) && v.passed) settle(v);
  }, [state, act, module, finished, settle]);

  const submit = async () => {
    setPhase('grading');
    const at = act.id;
    try {
      const v = await module.verdict(live.current, at);
      if (shown.current !== at || stale()) return;
      if (v) settle(v);
      else setPhase('play');
    } catch (e) {
      setPhase('play');
      toast(`判题出错：${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };
  const startDemo = () => {
    // the player's own machine is saved before the demonstration takes the stage
    unsaved.current?.();
    if (!demo) own.current = module.serializeDraft(live.current);
    setDemo(true);
    setGrade(null);
    setFinished(null);
    setPhase('play');
    live.current = module.enter(module.createInitialState(), act.id);
    setState(live.current);
    auto.start(toAutoSolveSteps(module.autoSolve(live.current, act.id), apply));
  };
  const restart = () => {
    auto.reset();
    const draft = demo ? own.current : undefined;
    setDemo(false);
    setGrade(null);
    setFinished(null);
    setPhase('play');
    live.current = module.enter(module.createInitialState(draft), act.id);
    setState(live.current);
  };

  const { camera: shot, set } = module.view(state, act.id);
  const back = useRoom();
  // the strip has a fixed height, so a short window needs the camera a little further back
  const camera = useMemo(() => pullBack(shot, back), [shot, back]);
  const index = module.acts.indexOf(act);
  const next = module.acts[index + 1];
  const onward = next ? null : stopAfterApp(appId);
  const go = (id: string) => navigate({ name: 'app', appId, act: id });
  const view = { state, dispatch, act: act.id, phase, quality, autoPlaying, grade };
  const { Scene, Panel } = module;
  const behind = useMemo(() => act.behind.filter((b) => LESSON_BY_ID[b.lessonId]), [act]);

  return (
    <main className="page page--app" data-testid="app-page" data-app={appId} data-act={act.id} data-phase={phase} data-auto={autoPlaying} data-shown={auto.status === 'ready_to_submit'} style={{ ['--accent' as string]: 'var(--app)' }}>
      <div className="level-stage">
        <Stage quality={quality} camera={camera} set={set} glide={0.45} ariaLabel={`${entry.title}：可以直接操作的三维场景`} testId="app-stage">
          <Scene {...view} />
        </Stage>
      </div>

      <header className="app-hud">
        <h1 className="app-hud__title">{entry.title}</h1>
        <nav className="act-line" aria-label="应用的三幕">
          {module.acts.map((a, i) => {
            const record = records[`${appId}:${a.id}`];
            return (
              <button key={a.id} type="button" className="act-line__act" data-testid={`app-act-${a.id}`} data-done={record?.origin ?? 'none'} aria-current={a.id === act.id ? 'step' : undefined} onClick={() => a.id !== act.id && go(a.id)}>
                <span className="act-line__dot mono" aria-hidden>
                  {record ? '✓' : i + 1}
                </span>
                <span className="act-line__title">{a.title}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <aside className="app-card chip chip--strong" data-open={open} data-done={finished} data-testid={open && finished ? 'app-act-done' : undefined} aria-label="任务">
        <div className="chip__body">
          {/* once the act is done its heading shares this row: a tall card would cover the results behind it */}
          <div className="app-card__head">
            {open && finished ? <h2>{demo ? '演示走完了' : next ? '这一幕通过' : '全部通过'}</h2> : null}
            <button type="button" className="instrument-button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? '收起' : '任务'}
            </button>
            <button type="button" className="instrument-button" onClick={() => useStageCamera.getState().focus(camera.position, camera.target)}>
              复位视角
            </button>
          </div>
          {open ? (
            finished ? (
              <div className="app-card__done">
                {grade?.metrics?.length ? (
                  <div className="app-card__metrics">
                    {grade.metrics.map((m) => (
                      <span key={m.label}>
                        {m.label} <b className="mono">{m.value}</b>
                      </span>
                    ))}
                  </div>
                ) : null}
                <p>{act.takeaway}</p>
                <div className="row">
                  {module.trace ? (
                    <Button size="sm" variant="auto" data-testid="trace-btn" onClick={() => setTrace(module.trace!(live.current))}>
                      追到底：看一次运算
                    </Button>
                  ) : null}
                  <Button size="sm" onClick={restart} data-testid="reset-level-btn">
                    {demo ? '返回我的进度' : '再玩一次'}
                  </Button>
                  {next ? (
                    <Button size="sm" variant="primary" data-testid="next-act-btn" onClick={() => go(next.id)}>
                      下一幕：{next.title}
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" onClick={(e) => navigate({ name: 'map', view: 'atlas' }, fromEvent(e))}>
                        旅程图
                      </Button>
                      {onward ? (
                        <Button size="sm" variant="primary" data-testid="next-stop-btn" onClick={(e) => navigate(onward.route, fromEvent(e))}>
                          下一站：{onward.label}
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <>
                <p className="app-card__goal">{act.goal}</p>
                {/* one at a time: a tall card would cover what the hint talks about */}
                {hints ? (
                  <p key={hints} className="level-hint level-hint--new">
                    {act.hints[hints - 1]}
                  </p>
                ) : null}
                {auto.status !== 'idle' && auto.status !== 'cancelled' ? (
                  <AutoBar sandbox={act.ends === 'watch'} status={auto.status} label={auto.stepLabel} percent={auto.progressPercent} speed={auto.speed} paused={auto.isPaused} onSpeed={auto.setSpeed} onPause={auto.togglePause} onStop={auto.cancel} />
                ) : null}
                {grade && !grade.passed ? <GradeCard grade={grade} /> : null}
                <div className="app-card__actions">
                  {act.hints.length ? (
                    <Button size="sm" variant="quiet" onClick={() => setHints((n) => (n % act.hints.length) + 1)} data-testid="reveal-hint-btn">
                      提示 {hints}/{act.hints.length}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="auto" onClick={startDemo} disabled={autoPlaying} data-testid="auto-solve-btn">
                    {demo ? '重看演示' : '看演示'}
                  </Button>
                  <Button size="sm" onClick={restart} data-testid="reset-level-btn">
                    {demo ? '返回我的进度' : '重来'}
                  </Button>
                  {act.ends === 'submit' ? (
                    <Button size="sm" variant="primary" onClick={submit} disabled={autoPlaying || phase === 'grading'} data-testid="submit-grade-btn"
          aria-busy={phase === 'grading'}>
                      {phase === 'grading' ? '判题中…' : '提交判题'}
                    </Button>
                  ) : null}
                </div>
              </>
            )
          ) : null}
          {open && behind.length ? (
            <div className="app-card__behind">
              <span className="faint">背后的原理</span>
              {behind.map((b) => {
                const l = LESSON_BY_ID[b.lessonId];
                return (
                  <button key={b.lessonId} type="button" style={{ ['--link-accent' as string]: `var(${WORLD_BY_ID[l.world].meta.accentVar})` }} title={b.idea} onClick={(e) => navigate(lessonRoute(b.lessonId), fromEvent(e))}>
                    {l.title}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </aside>

      <section className="app-strip" aria-label="操作台">
        <Panel {...view} />
      </section>
      {trace ? <TraceDown trace={trace} onClose={() => setTrace(null)} /> : null}
    </main>
  );
}
