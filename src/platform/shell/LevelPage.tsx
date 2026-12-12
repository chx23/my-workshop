import { useWheelReturn } from '../transition/useDepthWheel.ts';
import { LevelTools } from './LevelTools.tsx';
import { motionReduced } from '../transition/runtime.ts';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAutoSolveRunner, type AutoSolveSpeed } from '../autoSolve.ts';
import { LESSON_BY_ID, WORLD_BY_ID, getLevelLoader, getMissingPrerequisites, getNextLesson, warmLesson } from '../catalog.ts';
import type { GradeResult, LessonMeta, LevelModule, LevelPhase, ResolvedQuality } from '../contracts.ts';
import { toAutoSolveSteps } from '../level/runLevel.ts';
import {challengeByStep} from '../challenges.ts';
import { linksFor } from '../links.ts';
import { fromEvent, lessonRoute, navigate } from '../router.ts';
import { autoDraftKey, useWorkspace } from '../store.ts';
import { Stage } from '../three/Surface.tsx';
import { sfx } from '../audio/sfx.ts';
import { Burst, COLORS, ChipBlock, DieFloor, Label, PulseRing } from '../three/primitives.tsx';
import { splitProse } from '../ui/prose.ts';
import { Button, ChipPanel, Segmented, Tabs, toast } from '../ui/kit.tsx';

const DRAFT_PREFIX = 'v3:';
const DEFAULT_CAMERA = { position: [8, 8, 12] as const, target: [0, 0.5, 0] as const };

/* ------------------------------------------------------------------ */

export function LevelPage({ lessonId, quality }: { lessonId: string; quality: ResolvedQuality }) {
  const lesson = LESSON_BY_ID[lessonId];
  const loader = getLevelLoader(lessonId);
  useWheelReturn(lessonId, () => navigate({name:'world',world:lesson.world}));
  const [mod, setMod] = useState<{ id: string; module: LevelModule } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const epoch = useWorkspace((s) => s.epoch);
  const setActive = useWorkspace((s) => s.setActive);
  const unlockMode = useWorkspace((s) => s.ws.unlockMode);
  const completions = useWorkspace((s) => s.ws.completions);
  const missing = unlockMode === 'guided' ? getMissingPrerequisites(lesson, completions) : [];

  useEffect(() => {
    setActive(lesson.world, lesson.id);
  }, [lesson, setActive]);

  useEffect(() => {
    let alive = true;
    setError(null);
    if (!loader) return;
    loader()
      .then((m) => alive && setMod({ id: lessonId, module: m }))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [lessonId, loader]);

  if (missing.length > 0) return <LockedLesson lesson={lesson} quality={quality} missing={missing} />;
  if (!loader) return <UnderConstruction lesson={lesson} quality={quality} />;
  if (error) {
    return (
      <main className="page page--level">
        <div className="level-loading" role="alert">
          关卡加载失败：{error}
          <Button onClick={() => location.reload()}>重新载入</Button>
        </div>
      </main>
    );
  }
  if (!mod || mod.id !== lessonId) {
    return (
      <main className="page page--level">
        <div className="level-loading" aria-live="polite">
          正在装载 {lesson.id}…
        </div>
      </main>
    );
  }
  return <LevelRuntime key={`${lessonId}:${epoch}`} module={mod.module} lesson={lesson} quality={quality} />;
}

/* ------------------------------------------------------------------ */

function LevelRuntime({ module, lesson, quality }: { module: LevelModule; lesson: LessonMeta; quality: ResolvedQuality }) {
  const ws = useWorkspace((s) => s.ws);
  const saveDraft = useWorkspace((s) => s.saveDraft);
  const complete = useWorkspace((s) => s.complete);
  const markIntroSeen = useWorkspace((s) => s.markIntroSeen);
  const world = WORLD_BY_ID[lesson.world].meta;
  const draftKey = DRAFT_PREFIX + lesson.id;

  const challenge = challengeByStep[lesson.id];
  const step = challenge.stepIds.indexOf(lesson.id);
  const previous = challenge.stepIds[step-1];
  const previousKey = DRAFT_PREFIX + previous;
  const ownedDraft = (key:string) => ws.drafts[autoDraftKey(key)]===true ? ws.drafts['manual:'+key] : ws.drafts[key];
  const withParts = (draft:unknown) => module.inheritDraft && previous && ws.completions[previous]?.origin==='user'
    ? module.inheritDraft(ownedDraft(previousKey),draft) : draft;
  const [state, setState] = useState(() => module.createInitialState(ws.drafts[autoDraftKey(draftKey)]===true ? ws.drafts[draftKey] : withParts(ws.drafts[draftKey])));
  const attempt = useRef(0);
  const personal = useRef(ownedDraft(draftKey));
  const stateRef = useRef(state);
  stateRef.current = state;
  const [phase, setPhase] = useState<LevelPhase>('play');
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [panelTab, setPanelTab] = useState<'task' | 'hints' | 'course'>('task');
  const [collapsed, setCollapsed] = useState(false);
  const [payoff, setPayoff] = useState(false);
  const [replay, setReplay] = useState(0);
  const [fails, setFails] = useState(0);
  const autoOrigin = useRef(ws.drafts[autoDraftKey(draftKey)] === true);
  const auto = useAutoSolveRunner([lesson.id]);
  /* every lesson has a demo; a sandbox shows the button only if its module scripts one */
  const hasDemo = useMemo(() => lesson.kind === 'lesson' || module.autoSolve(module.createInitialState()).length > 0, [lesson.kind, module]);
  const autoPlaying = auto.status === 'running';

  // Inspecting or modifying a worked example never changes its origin.
  const apply = useCallback(
    (action: unknown) => {
      const next = module.reduce(stateRef.current, action);
      stateRef.current = next;
      setState(next);
    },
    [module]
  );
  const dispatch = useCallback(
    (action: unknown) => {
      if (auto.status === 'running' || phase==='grading') return;
      if (auto.status === 'ready_to_submit') auto.markManualEdit();
      if (grade && !grade.passed) {setGrade(null);setPhase('play');}
      apply(action);
    },
    [apply, auto, grade, phase]
  );

  // Drain the last pending edit on fast Back/Next or reload. Import and reset
  // create a new epoch and must never receive the outgoing workspace draft.
  const pendingDraft = useRef(false);
  const flushDraft = useCallback(() => {
    if (!pendingDraft.current || !module.serializeDraft) return;
    pendingDraft.current = false;
    saveDraft(draftKey, module.serializeDraft(stateRef.current), autoOrigin.current);
  }, [module, draftKey, saveDraft]);
  useLayoutEffect(() => {
    const epoch = useWorkspace.getState().epoch;
    window.addEventListener('beforeunload', flushDraft, true);
    window.addEventListener('pagehide', flushDraft, true);
    return () => {
      attempt.current++;
      window.removeEventListener('beforeunload', flushDraft, true);
      window.removeEventListener('pagehide', flushDraft, true);
      if (epoch === useWorkspace.getState().epoch) flushDraft();
    };
  }, [flushDraft]);
  useLayoutEffect(() => {
    if (!module.serializeDraft) return;
    pendingDraft.current = true;
    const t = window.setTimeout(flushDraft, 400);
    return () => window.clearTimeout(t);
  }, [state, module, flushDraft]);

  const startAuto = () => {
    attempt.current++;
    setPhase('play');
    if (!autoOrigin.current && module.serializeDraft) {
      personal.current = module.serializeDraft(stateRef.current);
      saveDraft('manual:'+draftKey,personal.current,false);
    }
    const fresh = module.createInitialState();
    stateRef.current = fresh;
    setState(fresh);
    setGrade(null);
    autoOrigin.current = true;
    auto.start(toAutoSolveSteps(module.autoSolve(fresh), apply));
  };

  const submit = async () => {
    const epoch = useWorkspace.getState().epoch;
    const ticket = ++attempt.current;
    const origin = autoOrigin.current ? 'auto' : 'user';
    setCollapsed(false);
    setPhase('grading');
    try {
      const result = await module.grade(stateRef.current);
      if (epoch !== useWorkspace.getState().epoch || ticket!==attempt.current) return;
      setGrade(result);
      setPhase('result');
      if (result.passed && lesson.kind === 'lesson') {
        complete({
          lessonId: lesson.id,
          completedAt: new Date().toISOString(),
          origin,
          hintsUsed: hintsShown,
          ...(result.stars !== undefined ? { stars: result.stars } : {}),
          summary: result.summary,
        });
        if (step===0 && challenge.stepIds.length>1 && origin==='user') {
          flushDraft();
          toast('第一步完成，继续「'+challenge.title+'」', 'success');
          navigate(lessonRoute(challenge.stepIds[1]));
        } else setPayoff(true);
        sfx('success');
      } else if (!result.passed) {
        sfx('error');
        setFails((n) => n + 1);
        toast(result.summary, 'error');
      } else {
        sfx('success', { gain: 0.6 });
      }
    } catch (e) {
      if(ticket!==attempt.current) return;
      setPhase('play');
      toast(`判题出错：${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  const reset = () => {
    attempt.current++;
    auto.reset();
    const fresh = module.createInitialState(withParts(autoOrigin.current ? personal.current : undefined));
    autoOrigin.current = false;
    stateRef.current = fresh;
    setState(fresh);
    setGrade(null);
    setPayoff(false);
    setPhase('play');
  };

  const finishIntro = useCallback(() => {
    setPhase((p) => (p === 'intro' ? 'play' : p));
    markIntroSeen(lesson.id);
  }, [lesson.id, markIntroSeen]);

  const next = getNextLesson(lesson.id, ws.completions);
  const done = ws.completions[lesson.id];
  const viewProps = { state, dispatch, phase, quality, autoPlaying, grade, lesson };
  const Scene = module.Scene;
  const Panel = module.Panel;
  const camera = module.camera ?? DEFAULT_CAMERA;
  const introCaption = useIntroCaption(phase === 'intro' ? module.intro : undefined);

  const actions = (
    <div className="level-actions" data-testid="lesson-action-header">
      {hasDemo ? (
        <Button variant="auto" size="sm" data-testid="auto-solve-btn" data-guide="level-demo" disabled={autoPlaying || phase === 'intro' || phase === 'grading'} onClick={startAuto}>
          {autoOrigin.current ? '重看演示' : '看演示'}
        </Button>
      ) : null}
      <Button size="sm" onClick={reset} data-testid="reset-level-btn">
        {autoOrigin.current ? '返回我的草稿' : '重来'}
      </Button>
      {lesson.kind === 'lesson' ? (
        <Button
          variant="primary"
          size="sm"
          data-testid="submit-grade-btn"
          data-guide="level-submit"
          disabled={autoPlaying || phase === 'grading' || phase === 'intro'}
          onClick={submit}
        >
          {phase === 'grading' ? '判题中…' : '提交判题'}
        </Button>
      ) : null}
    </div>
  );

  return (
    <main
      className={`page page--level level--${module.layout}`}
      data-testid="level-page"
      data-lesson={lesson.id}
      data-phase={phase}
      data-auto={autoPlaying}
      data-collapsed={collapsed}
      data-passed={payoff}
      style={{ ['--accent' as string]: `var(${world.accentVar})` }}
    >
      <div className="level-stage" data-guide="level-stage" data-flash={fails > 0 ? `fail-${fails % 2}` : undefined}>
        <Stage
          quality={quality}
          camera={camera}
          intro={module.intro}
          introActive={phase === 'intro'}
          onIntroDone={finishIntro}
          ariaLabel={`${lesson.title}：三维演示`}
          testId="level-stage"
          fx={module.layout === 'workspace' ? 'lite' : 'full'}
        >
          <Scene key={replay} {...viewProps} />
          {payoff && !motionReduced() ? <Celebration trigger={done?.completedAt} color={COLORS.world[lesson.world]} /> : null}
          {fails > 0 ? <PulseRing key={fails} position={[0, 0.06, 0]} color={COLORS.coral} radius={4.5} trigger={fails} /> : null}
        </Stage>
      </div>

      <header className="level-hud">
        <span className="level-hud__code mono" data-testid="lesson-id-pill">
          {lesson.kind === 'sandbox' ? '沙盒' : lesson.id}
        </span>
        <div className="level-hud__text">
          <h1 className="level-hud__title">{challenge.title}{challenge.stepIds.length>1 && <small>　{step+1}/2</small>}</h1>
          <p className="level-hud__sub">
            {lesson.subtitle}
            <span className="level-hud__ref faint">{lesson.courseRef}</span>
          </p>
        </div>
        {done ? (
          <span className={`pill pill--${done.origin}`} data-testid="lesson-origin-badge">
            {done.origin === 'user' ? '已通关' : done.origin === 'auto' ? '看过演示' : '参考'}
            {done.stars ? ` ${'★'.repeat(done.stars)}` : ''}
          </span>
        ) : null}
      </header>

      {phase === 'intro' ? (
        <div className="level-intro" data-testid="level-intro">
          <p className="level-intro__caption" aria-live="polite">
            {introCaption ?? module.brief.goal}
          </p>
          <Button size="sm" variant="quiet" onClick={finishIntro} data-testid="skip-intro-btn">
            跳过开场
          </Button>
        </div>
      ) : null}

      {phase !== 'intro' && !payoff && (
        <LevelTools camera={camera} collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} workspace={module.layout === 'workspace'} />
      )}
      <aside id="task-panel" inert={collapsed || payoff || phase === 'intro'} className="level-side chip chip--strong" aria-label="任务与提示">
        <div className="chip__body">
          {actions}
          {autoOrigin.current && <small className="faint">演示副本 · 此处编辑和验证不计入独立挑战</small>}
          {challenge.stepIds.length>1 && <div className="checkpoint-tabs">{challenge.stepIds.map((id,i)=><Button key={id} size="sm" disabled={id===lesson.id || (ws.unlockMode==='guided' && !!getMissingPrerequisites(LESSON_BY_ID[id],ws.completions).length)} onClick={()=>navigate(lessonRoute(id))}>{i+1}　{LESSON_BY_ID[id].title}</Button>)}</div>}
          {auto.status !== 'idle' && auto.status !== 'cancelled' ? (
            <AutoBar
              sandbox={lesson.kind === 'sandbox'}
              status={auto.status}
              label={auto.stepLabel}
              percent={auto.progressPercent}
              speed={auto.speed}
              paused={auto.isPaused}
              onSpeed={auto.setSpeed}
              onPause={auto.togglePause}
              onStop={auto.cancel}
            />
          ) : null}
          {grade ? <GradeCard grade={grade} /> : null}
          <Tabs
            data-guide="level-tabs"
            aria-label="关卡信息"
            value={panelTab}
            onChange={setPanelTab}
            tabs={[
              { value: 'task', label: '任务' },
              { value: 'hints', label: `提示 ${hintsShown}/3`, testId: 'hints-tab' },
              ...(module.brief.contrast ? [{ value: 'course' as const, label: '对照课本' }] : []),
            ]}
          />
          <div className="level-side__body">
            {panelTab === 'task' ? (
              <div className="stack">
                <p className="level-goal"><Prose text={module.brief.goal} /></p>
                {module.brief.steps ? (
                  <ol className="level-steps">
                    {module.brief.steps.map((s) => (
                      <li key={s}><Prose text={s} /></li>
                    ))}
                  </ol>
                ) : null}
                {module.intro?.length && !autoPlaying ? <Button size="sm" onClick={()=>setPhase('intro')} data-testid="play-intro">观看开场讲解</Button>:null}
                <CrossLinks lessonId={lesson.id} />
              </div>
            ) : null}
            {panelTab === 'hints' ? (
              <div className="stack">
                {module.brief.hints.slice(0, hintsShown).map((h, i) => (
                  <p key={h} className="level-hint level-hint--new">
                    <span className="faint mono">{i + 1}</span> <Prose text={h} />
                  </p>
                ))}
                {hintsShown === 0 ? (
                  <p className="level-empty" data-testid="hints-empty">
                    提示分三级：先给方向，再给方法，最后几乎是答案。卡住时一级一级打开，看提示不影响通关记录。
                  </p>
                ) : null}
                {hintsShown < 3 ? (
                  <Button size="sm" onClick={() => setHintsShown((n) => n + 1)} data-testid="reveal-hint-btn">
                    {hintsShown === 0 ? '给我一点提示' : hintsShown === 1 ? '再具体一点' : '几乎是答案了'}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {panelTab === 'course' && module.brief.contrast ? (
              <div className="stack level-contrast">
                <div>
                  <h3>课本上</h3>
                  <p><Prose text={module.brief.contrast.course} /></p>
                </div>
                <div>
                  <h3>这一关</h3>
                  <p><Prose text={module.brief.contrast.here} /></p>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </aside>

      <section className="level-dock" data-guide="level-dock" inert={phase === 'intro' || payoff} aria-label="操作区">
        <Panel key={autoOrigin.current ? 'demo' : 'personal'} {...viewProps} />
      </section>

      {payoff ? (
        <Payoff
          lesson={lesson}
          takeaway={module.brief.takeaway}
          grade={grade}
          origin={autoOrigin.current ? 'auto' : done?.origin}
          next={next}
          onClose={() => setPayoff(false)}
          onReplay={() => {
            setPayoff(false);
            setCollapsed(true);
            setReplay((n) => n + 1);
          }}
        />
      ) : null}
    </main>
  );
}

/* ------------------------------------------------------------------ */

function useIntroCaption(shots: LevelModule['intro']): string | null {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!shots?.length) return;
    setIdx(0);
    let i = 0;
    let t: number;
    const tick = () => {
      i += 1;
      if (i < shots.length) {
        setIdx(i);
        t = window.setTimeout(tick, shots[i].durationMs * 1.35);
      }
    };
    t = window.setTimeout(tick, shots[0].durationMs * 1.35);
    return () => window.clearTimeout(t);
  }, [shots]);
  return shots?.[idx]?.caption ?? null;
}

function AutoBar({
  status,
  sandbox,
  label,
  percent,
  speed,
  paused,
  onSpeed,
  onPause,
  onStop,
}: {
  sandbox: boolean;
  status: string;
  label: string;
  percent: number;
  speed: AutoSolveSpeed;
  paused: boolean;
  onSpeed: (s: AutoSolveSpeed) => void;
  onPause: () => void;
  onStop: () => void;
}) {
  const ready = status === 'ready_to_submit';
  return (
    <div className="autobar" data-testid="auto-solve-bar" data-status={status}>
      <div className="autobar__row">
        <span className="autobar__label">
          {ready ? (sandbox ? '演示完成，接着自己改改看' : '演示完成，点「提交判题」让引擎验证') : paused ? `已暂停：${label}` : label}
        </span>
      </div>
      <div className="autobar__track" aria-hidden>
        <span style={{ width: `${ready ? 100 : percent}%` }} />
      </div>
      {!ready ? (
        <div className="autobar__row">
          <Segmented
            aria-label="演示速度"
            value={speed}
            onChange={onSpeed}
            options={[
              { value: 0.5, label: '0.5×', testId: 'auto-solve-speed-0.5' },
              { value: 1, label: '1×', testId: 'auto-solve-speed-1' },
              { value: 2, label: '2×', testId: 'auto-solve-speed-2' },
              { value: 4, label: '4×', testId: 'auto-solve-speed-4' },
            ]}
          />
          <Button size="sm" onClick={onPause} data-testid="auto-solve-pause-btn">
            {paused ? '继续' : '暂停'}
          </Button>
          <Button size="sm" variant="quiet" onClick={onStop} data-testid="auto-solve-stop-btn">
            停止
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Lessons in other worlds that show the same idea from another angle. */
function CrossLinks({ lessonId }: { lessonId: string }) {
  const links = linksFor(lessonId).filter((l) => LESSON_BY_ID[l.id]);
  if (links.length === 0) return null;
  return (
    <section className="level-links" data-testid="cross-links" aria-label="其他世界里的同一个想法">
      <h3>换个世界再看一遍</h3>
      {links.map((l) => {
        const target = LESSON_BY_ID[l.id];
        return (
          <button
            key={l.id}
            type="button"
            className="level-link"
            data-testid={`cross-link-${l.id}`}
            style={{ ['--link-accent' as string]: `var(${WORLD_BY_ID[target.world].meta.accentVar})` }}
            onClick={(e) => navigate(lessonRoute(l.id), fromEvent(e))}
          >
            <span className="level-link__title">
              <span className="mono">{target.id}</span> {target.title}
              <span className="faint">　{WORLD_BY_ID[target.world].meta.title}</span>
            </span>
            <span className="level-link__idea">{l.idea}</span>
          </button>
        );
      })}
    </section>
  );
}

function GradeCard({ grade }: { grade: GradeResult }) {
  return (
    <div className={`grade grade--${grade.passed ? 'pass' : 'fail'}`} data-testid="submission-banner" role="status">
      <p className="grade__summary">{grade.summary}</p>
      {grade.metrics?.length ? (
        <div className="row">
          {grade.metrics.map((m) => (
            <span key={m.label} className="pill">
              {m.label} <span className="mono">{m.value}</span>
            </span>
          ))}
        </div>
      ) : null}
      <ul className="grade__checks">
        {grade.checks.map((c, i) => (
          <li key={`${i}-${c.label}`} data-passed={c.passed} style={{ ['--i' as string]: Math.min(i, 12) }}>
            <span aria-hidden>{c.passed ? '✓' : '✕'}</span>
            <span>
              {c.label}
              {c.detail ? <span className="faint"> — {c.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Stay near the floor so the result remains visible from every lesson camera. */
function Celebration({ trigger, color }: { trigger: unknown; color: string }) {
  return (
    <group>
      <PulseRing position={[0, 0.05, 0]} color={COLORS.gold} radius={4} trigger={trigger} />
      <DelayedRing delay={0.16} radius={6} color={color} trigger={trigger} />
      <Burst position={[0, 0.18, 0]} color={COLORS.gold} trigger={trigger} count={32} speed={4.5} size={0.052} life={0.85} gravity={7} />
    </group>
  );
}

function DelayedRing({ delay, ...ring }: { delay: number; radius: number; color: string; trigger: unknown }) {
  const [fire, setFire] = useState<unknown>(undefined);
  useEffect(() => {
    const id = window.setTimeout(() => setFire(ring.trigger), delay * 1000);
    return () => window.clearTimeout(id);
  }, [ring.trigger, delay]);
  return fire === undefined ? null : <PulseRing position={[0, 0.05, 0]} color={ring.color} radius={ring.radius} trigger={fire} />;
}

function Payoff({
  lesson,
  takeaway,
  grade,
  origin,
  next,
  onClose,
  onReplay,
}: {
  lesson: LessonMeta;
  takeaway: string;
  grade: GradeResult | null;
  origin?: string;
  next: LessonMeta | null;
  onClose: () => void;
  onReplay: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const stars = grade?.stars ?? 0;
  const steps = challengeByStep[lesson.id].stepIds;
  const outstanding = useWorkspace(s => steps.find(id => id!==lesson.id && s.ws.completions[id]?.origin !== 'user'));
  return (
    <div className="payoff" role="dialog" aria-label="通关" data-testid="payoff">
      <div className="payoff__card chip chip--lg chip--strong">
        <button autoFocus className="payoff__close instrument-button" type="button" onClick={onClose} aria-label="关闭通关结果">
          ×
        </button>
        <p className="payoff__code mono">{lesson.id}</p>
        <h2 className="payoff__title">{origin === 'auto' ? '演示验证通过' : outstanding ? '本步通过' : '通关'}</h2>
        {stars > 0 ? (
          <p className="payoff__stars" aria-label={`${stars} 星`}>
            {[1, 2, 3].map((i) => (
              <span key={i} data-on={i <= stars}>
                ★
              </span>
            ))}
          </p>
        ) : null}
        {outstanding && <Button onClick={()=>navigate(lessonRoute(outstanding))}>还需独立完成 {outstanding}</Button>}
        <p className="payoff__takeaway">{takeaway}</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Button onClick={onReplay}>重新观察</Button>
          {next ? (
            <Button
              variant="primary"
              data-testid="next-lesson-btn"
              onPointerEnter={() => warmLesson(next.id)}
              onFocus={() => warmLesson(next.id)}
              onClick={(e) => navigate(lessonRoute(next.id), fromEvent(e))}
            >
              下一关：{next.id} {next.title}
            </Button>
          ) : (
            <Button
              variant="primary"
              data-testid="next-lesson-btn"
              onClick={(e) => navigate({ name: 'world', world: lesson.world }, fromEvent(e))}
            >
              回到世界地图
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function PlaceholderLevel({
  lesson,
  quality,
  sign,
  testId,
  children,
}: {
  lesson: LessonMeta;
  quality: ResolvedQuality;
  sign: string;
  testId: string;
  children: ReactNode;
}) {
  const world = WORLD_BY_ID[lesson.world].meta;
  const color = COLORS.world[lesson.world];
  const blocks = useMemo(
    () => Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) - 1, z: Math.floor(i / 3) - 1, h: 0.3 + ((i * 37) % 7) / 6 })),
    []
  );
  return (
    <main
      className="page page--level level--stage"
      data-testid="level-page"
      data-lesson={lesson.id}
      data-placeholder={testId}
      style={{ ['--accent' as string]: `var(${world.accentVar})` }}
    >
      <div className="level-stage">
        <Stage quality={quality} camera={DEFAULT_CAMERA} ariaLabel={`${lesson.title}：${sign}`} testId="level-stage">
          <DieFloor size={30} color={color} />
          {blocks.map((b, i) => (
            <ChipBlock
              key={i}
              position={[b.x * 2.2, b.h / 2, b.z * 2.2]}
              size={[1.8, b.h, 1.8]}
              color={color}
              glow={0.2}
              opacity={testId === 'level-locked' ? 0.35 : 1}
            />
          ))}
          <Label position={[0, 2.8, 0]} tone="accent" size="lg">
            {sign}
          </Label>
        </Stage>
      </div>
      <header className="level-hud">
        <span className="level-hud__code mono" data-testid="lesson-id-pill">
          {lesson.kind === 'sandbox' ? '沙盒' : lesson.id}
        </span>
        <div className="level-hud__text">
          <h1 className="level-hud__title">{lesson.title}</h1>
          <p className="level-hud__sub">{lesson.subtitle}</p>
        </div>
      </header>
      <aside className="level-side chip chip--strong" data-testid={testId}>
        <div className="chip__body">
          <div className="level-side__body stack">{children}</div>
        </div>
      </aside>
    </main>
  );
}

function UnderConstruction({ lesson, quality }: { lesson: LessonMeta; quality: ResolvedQuality }) {
  const world = WORLD_BY_ID[lesson.world].meta;
  return (
    <PlaceholderLevel lesson={lesson} quality={quality} sign="施工中" testId="level-under-construction">
      <p className="level-goal">这一关的三维舞台还在搭建。</p>
      <p className="muted">
        内容：{lesson.subtitle}（{lesson.courseRef}）。
      </p>
      <Button onClick={(e) => navigate({ name: 'world', world: lesson.world }, fromEvent(e))}>回到{world.title}</Button>
    </PlaceholderLevel>
  );
}

function LockedLesson({ lesson, quality, missing }: { lesson: LessonMeta; quality: ResolvedQuality; missing: readonly LessonMeta[] }) {
  const setUnlockMode = useWorkspace((s) => s.setUnlockMode);
  const first = missing[0];
  return (
    <PlaceholderLevel lesson={lesson} quality={quality} sign="未解锁" testId="level-locked">
      <div className="level-about">
        <h3>这一关学什么</h3>
        <p>{lesson.subtitle}</p>
        <p className="faint">课本对照：{lesson.courseRef}</p>
      </div>
      <p className="level-goal">先完成前面的关卡，这一关才会打开。</p>
      <ul className="level-steps" data-testid="missing-prerequisites">
        {missing.map((m) => (
          <li key={m.id}>
            <span className="mono">{m.id}</span> {m.title}
          </li>
        ))}
      </ul>
      <Button variant="primary" data-testid="go-prerequisite-btn" onClick={(e) => navigate(lessonRoute(first.id), fromEvent(e))}>
        先去 {first.id} {first.title}
      </Button>
      <Button variant="quiet" data-testid="unlock-all-btn" onClick={() => setUnlockMode('demo')}>
        全部解锁，直接看这一关
      </Button>
    </PlaceholderLevel>
  );
}

/** Task prose with expressions set in the code face and kept on one line (see ui/prose.ts). */
function Prose({ text }: { text: string }) {
  return (
    <>
      {splitProse(text).map((seg, i) => (seg.code ? <code key={i} className="prose-code">{seg.text}</code> : seg.text))}
    </>
  );
}

export type { ReactNode };
