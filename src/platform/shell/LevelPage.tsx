import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAutoSolveRunner } from '../autoSolve.ts';
import { usePrefs } from '../audio/prefs.ts';
import { sfx } from '../audio/sfx.ts';
import { LESSON_BY_ID, WORLD_BY_ID, getLevelLoader, getMissingPrerequisites, warmLesson } from '../catalog.ts';
import { chapterByStep, type ChapterMeta } from '../chapters.ts';
import type { ActView, ChapterView, KeepsakeSpot, GradeResult, LessonMeta, LevelModule, LevelPhase, ResolvedQuality } from '../contracts.ts';
import { useJourney, type Relic } from '../journey.ts';
import { stopAfter } from '../journeys.ts';
import { toAutoSolveSteps } from '../level/runLevel.ts';
import { linksFor } from '../links.ts';
import { onSaveNow } from '../pending.ts';
import { carriedInto, fits, type Carried, type RelicKind } from '../relics.ts';
import { fromEvent, lessonRoute, navigate } from '../router.ts';
import { autoDraftKey, useWorkspace } from '../store.ts';
import { COLORS, ChipBlock, DieFloor, Label, PulseRing } from '../three/primitives.tsx';
import { carry, travelling, useCarry } from '../three/carry.ts';
import { useStageCamera } from '../three/Stage.tsx';
import { Stage } from '../three/Surface.tsx';
import { motionReduced } from '../transition/runtime.ts';
import { useWheelReturn } from '../transition/useDepthWheel.ts';
import { Button, toast } from '../ui/kit.tsx';
import { ActLine } from './ActLine.tsx';
import { LevelTools } from './LevelTools.tsx';
import { AutoBar, Celebration, GradeCard, Prose, useIntroCaption } from './LevelParts.tsx';

const DRAFT_PREFIX = 'v3:';
const DEFAULT_CAMERA = { position: [8, 8, 12] as const, target: [0, 0.5, 0] as const };

const Keepsake = lazy(() => import('../three/kit/Keepsake.tsx').then((m) => ({ default: m.Keepsake })));

/** Close in front of a keepsake, a little above it. */
function lookingAt({ position: [x, y, z], rotation, scale = 1 }: KeepsakeSpot) {
  const turn = rotation?.[1] ?? 0;
  return {
    position: [x + Math.sin(turn) * 5.4 * scale, y + 2.2 * scale, z + Math.cos(turn) * 5.4 * scale] as const,
    target: [x, y + 1.15 * scale, z] as const,
  };
}

/* ------------------------------------------------------------------ */

/** Loaded acts. A chapter moves from one to the next without a loading screen in between. */
const loaded = new Map<string, LevelModule>();

export function LevelPage({ lessonId, quality }: { lessonId: string; quality: ResolvedQuality }) {
  const lesson = LESSON_BY_ID[lessonId];
  const chapter = chapterByStep[lessonId];
  const loader = getLevelLoader(lessonId);
  useWheelReturn(lessonId, () => navigate({name:'world',world:lesson.world}));
  const [ready, arrived] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const epoch = useWorkspace((s) => s.epoch);
  const setActive = useWorkspace((s) => s.setActive);
  const unlockMode = useWorkspace((s) => s.ws.unlockMode);
  const completions = useWorkspace((s) => s.ws.completions);
  const missing = unlockMode === 'guided' ? getMissingPrerequisites(lesson, completions) : [];

  useEffect(() => {
    setActive(lesson.world, lesson.id);
  }, [lesson, setActive]);

  // The act on stage first, then its neighbours, so the hand-over never waits.
  useEffect(() => {
    let alive = true;
    setError(null);
    const fetchAct = async (id: string) => {
      const load = getLevelLoader(id);
      if (!load || loaded.has(id)) return;
      loaded.set(id, await load());
      if (alive) arrived((n) => n + 1);
    };
    fetchAct(lessonId)
      .then(() => Promise.all(chapter.stepIds.map((id) => fetchAct(id).catch(() => undefined))))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [lessonId, chapter]);

  const module = loaded.get(lessonId);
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
  if (!module) {
    return (
      <main className="page page--level">
        <div className="level-loading" aria-live="polite">
          正在装载 {lesson.id}…
        </div>
      </main>
    );
  }
  return <LevelRuntime key={`${lessonId}:${epoch}`} module={module} lesson={lesson} chapter={chapter} quality={quality} ready={ready} />;
}

/* ------------------------------------------------------------------ */

/** `ready` counts the acts of the chapter that have loaded: neighbours arrive after the act on stage. */
function LevelRuntime({ module, lesson, chapter, quality, ready }: { module: LevelModule; lesson: LessonMeta; chapter: ChapterMeta; quality: ResolvedQuality; ready: number }) {
  const ws = useWorkspace((s) => s.ws);
  const saveDraft = useWorkspace((s) => s.saveDraft);
  const complete = useWorkspace((s) => s.complete);
  const markIntroSeen = useWorkspace((s) => s.markIntroSeen);
  const world = WORLD_BY_ID[lesson.world].meta;
  const draftKey = DRAFT_PREFIX + lesson.id;

  const step = chapter.stepIds.indexOf(lesson.id);
  const previous = chapter.stepIds[step-1];
  const nextAct = chapter.stepIds[step+1];
  const previousKey = DRAFT_PREFIX + previous;
  const ownedDraft = (key:string) => ws.drafts[autoDraftKey(key)]===true ? ws.drafts['manual:'+key] : ws.drafts[key];
  const withParts = (draft:unknown) => module.inheritDraft && previous && ws.completions[previous]?.origin==='user'
    ? module.inheritDraft(ownedDraft(previousKey),draft) : draft;
  const [state, setState] = useState(() => module.createInitialState(ws.drafts[autoDraftKey(draftKey)]===true ? ws.drafts[draftKey] : withParts(ws.drafts[draftKey])));
  // the draft is written again shortly after the level opens: what the level can no longer read is set aside first
  useLayoutEffect(() => {
    const { drafts } = useWorkspace.getState().ws;
    // the player's own work may stand behind a demonstration
    const notes = [draftKey, 'manual:' + draftKey].map((key) => {
      const note = module.outgrown?.(drafts[key]);
      if (note && !('kept:' + key in drafts)) saveDraft('kept:' + key, drafts[key], false);
      return note;
    });
    const note = notes.find(Boolean);
    if (note) toast(note);
  }, [module, draftKey, saveDraft]);
  const attempt = useRef(0);
  const personal = useRef(ownedDraft(draftKey));
  const stateRef = useRef(state);
  stateRef.current = state;
  const [phase, setPhase] = useState<LevelPhase>('play');
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [panelTab, setPanelTab] = useState<'steps' | 'hints' | 'course' | 'links' | null>(null);
  // hands on the scene: the card draws back to its one line, the exact controls fade
  const [busy, setBusy] = useState(false);
  const hands = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // the canvas is shared and lives elsewhere in the React tree, so only its DOM events pass here
    const touch = () => {
      setBusy(true);
      setPanelTab(null);
    };
    const el = hands.current;
    el?.addEventListener('pointerdown', touch);
    return () => el?.removeEventListener('pointerdown', touch);
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const editorOpen = usePrefs((s) => s.editor);
  const setEditor = usePrefs((s) => s.setEditor);
  const folded = Boolean(module.editor) && !editorOpen;
  const [payoff, setPayoff] = useState(false);
  const [replay, setReplay] = useState(0);
  const [fails, setFails] = useState(0);
  const autoOrigin = useRef(ws.drafts[autoDraftKey(draftKey)] === true);
  const auto = useAutoSolveRunner([lesson.id]);
  /* every lesson has a demo; a sandbox shows the button only if its module scripts one */
  const hasDemo = useMemo(() => lesson.kind === 'lesson' || module.autoSolve(module.createInitialState()).length > 0, [lesson.kind, module]);
  const autoPlaying = auto.status === 'running';
  /** A demonstration is on or has just ended: the card keeps to its goal, what there is to see is behind it. */
  const showing = auto.status !== 'idle' && auto.status !== 'cancelled';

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
    const forget = onSaveNow(flushDraft);
    return () => {
      forget();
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
    setBusy(false);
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
        setPayoff(true);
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

  const done = ws.completions[lesson.id];
  const { drafts, completions } = ws;
  // The other acts of the chapter, as the player left them. A shared scene shows them in the same room.
  const others = useMemo<readonly ActView[]>(
    () =>
      chapter.stepIds.map((id) => {
        const key = DRAFT_PREFIX + id;
        const draft = drafts[autoDraftKey(key)] === true ? drafts['manual:' + key] : drafts[key];
        const m = id === lesson.id ? undefined : loaded.get(id);
        return { id, title: LESSON_BY_ID[id].title, state: m?.stageKey ? m.createInitialState(draft) : undefined, record: completions[id] };
      }),
    // `loaded` fills in while the first act is played, which `ready` reports
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chapter, lesson.id, drafts, completions, ready]
  );
  const journey = useJourney((s) => s.journey);
  const carried = useMemo(() => carriedInto(chapter.id, journey), [chapter.id, journey]);
  const chapterView = useMemo<ChapterView>(
    () => ({
      carried,
      acts: others.map((a) => (a.id === lesson.id ? { ...a, state } : a)),
      index: step,
      handingOver: payoff && nextAct !== undefined,
      closing: payoff && nextAct === undefined,
      replay,
    }),
    [carried, others, lesson.id, state, step, payoff, nextAct, replay]
  );
  // The keepsake follows the closing scene: the player may still change it before leaving.
  const keep = useJourney((s) => s.keep);
  const relic = useMemo<Relic | null>(
    () => (chapterView.closing && module.relic ? module.relic(chapterView.acts.map((a) => a.state)) : null),
    [chapterView, module]
  );
  // only what changed here is written: news from another tab must not send this one's version back again
  const kept = useRef('');
  useEffect(() => {
    if (!relic || autoOrigin.current) return;
    const text = JSON.stringify(relic);
    if (text === kept.current) return;
    kept.current = text;
    keep(chapter.id, relic);
  }, [relic, keep, chapter.id]);

  const { arrive, leave } = module.keepsakes ?? {};
  const opening = useMemo(() => (step === 0 && carried && arrive ? lookingAt(arrive) : undefined), [step, carried, arrive]);
  useEffect(() => {
    if (chapterView.closing && module.closing) useStageCamera.getState().focus(module.closing.position, module.closing.target);
  }, [chapterView.closing, module]);

  // The next chapter opens with this very thing: it is carried across in plain sight.
  const onward = chapterView.closing && relic && leave ? stopAfter(chapter.id) : null;
  const ahead = onward?.route.name === 'level' ? chapterByStep[onward.route.lessonId].id : null;
  const taken = useMemo(() => (ahead ? carriedInto(ahead, journey) : null), [ahead, journey]);
  useEffect(() => (taken && leave && !motionReduced() ? carry.offer({ kind: taken.kind, data: taken.data, name: taken.name, own: taken.own }, leave) : undefined), [taken, leave]);
  const away = useCarry(travelling);
  useLayoutEffect(() => {
    if (!chapterView.closing) carry.put(opening && carried ? { kind: carried.kind, data: carried.data, name: carried.name, own: carried.own } : null, arrive);
    // only what was in hand when the page opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const viewProps = { state, dispatch, phase, quality, autoPlaying, grade, lesson, chapter: chapterView };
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
          aria-busy={phase === 'grading'}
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
      data-busy={busy}
      data-folded={module.layout === 'workspace' && (folded || chapterView.closing)}
      data-passed={payoff}
      data-closing={chapterView.closing}
      data-room={module.set?.id}
      style={{ ['--accent' as string]: `var(${world.accentVar})` }}
    >
      <div
        className="level-stage"
        data-guide="level-stage"
        ref={hands}
        data-flash={fails > 0 ? `fail-${fails % 2}` : undefined}>
        <Stage
          quality={quality}
          camera={camera}
          intro={module.intro}
          introActive={phase === 'intro'}
          onIntroDone={finishIntro}
          ariaLabel={`${lesson.title}：三维演示`}
          testId="level-stage"
          fx={module.layout === 'workspace' && !module.editor ? 'lite' : 'full'}
          set={module.set}
          glide={0.42}
          from={opening}
          continuity={module.stageKey ? `${module.stageKey}:${useWorkspace.getState().epoch}` : undefined}
        >
          <Scene key={module.stageKey ?? replay} {...viewProps} />
          <Suspense fallback={null}>
            {carried && arrive ? <Keepsake key="arrive" {...arrive} kind={carried.kind} data={carried.data} name={carried.name} own={carried.own} away={away} /> : null}
            {relic && leave && fits(chapter.id, relic.kind, relic.data) ? <Keepsake key="leave" {...leave} rise kind={relic.kind as RelicKind} data={relic.data} name={chapter.story!.relic} away={away} /> : null}
          </Suspense>
          {/* a chapter's room is wider than one act: the show happens where the camera is looking */}
          <group position={module.set ? [camera.target[0], 0, 0] : [0, 0, 0]}>
            {payoff && !motionReduced() ? <Celebration trigger={done?.completedAt} color={COLORS.world[lesson.world]} /> : null}
            {fails > 0 ? <PulseRing key={fails} position={[0, 0.06, 0]} color={COLORS.coral} radius={4.5} trigger={fails} /> : null}
          </group>
        </Stage>
      </div>

      <header className="level-hud">
        <span className="level-hud__code mono" data-testid="lesson-id-pill">
          {lesson.kind === 'sandbox' ? '沙盒' : lesson.id}
        </span>
        <div className="level-hud__text">
          <h1 className="level-hud__title">{chapter.title}</h1>
          <ActLine chapter={chapter} current={lesson.id} />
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
        <LevelTools camera={camera} collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} onIntro={module.intro?.length && !showing ? () => setPhase('intro') : undefined} workspace={module.layout === 'workspace'} editor={module.editor ? { name: module.editor, open: editorOpen, toggle: () => setEditor(!editorOpen) } : undefined} />
      )}
      <aside id="task-panel" inert={collapsed || payoff || phase === 'intro'} className="level-side chip chip--strong" aria-label="任务与提示">
        <div className="chip__body">
          {actions}
          {autoOrigin.current && <small className="faint">这是演示副本，在这里编辑和提交不算自己完成</small>}
          {showing ? (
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
          <div className="level-brief">
            {step === 0 && chapter.story && !showing && !busy ? <Opening question={chapter.story.opens} carried={carried} /> : null}
            <p className="level-goal"><Prose text={module.brief.goal} /></p>
          </div>
          {/* everything else waits behind its own button */}
          <div className="level-more" data-guide="level-tabs" role="group" aria-label="关卡信息">
            {MORE.map(({ id, label, icon }) => {
              if ((id === 'steps' && !module.brief.steps) || (id === 'course' && !module.brief.contrast) || (id === 'links' && !linksFor(lesson.id).some((l) => LESSON_BY_ID[l.id]))) return null;
              return (
                <button key={id} type="button" aria-expanded={panelTab === id} aria-controls="level-more-body" data-testid={`${id}-tab`} onClick={() => setPanelTab(panelTab === id ? null : id)}>
                  <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden><path d={icon} /></svg>
                  {id === 'hints' && hintsShown ? `提示 ${hintsShown}/3` : label}
                </button>
              );
            })}
          </div>
          <div className="level-side__body" id="level-more-body" hidden={!panelTab}>
            {panelTab === 'steps' && module.brief.steps ? (
              <div className="stack">
                <ol className="level-steps">
                  {module.brief.steps.map((s) => (
                    <li key={s}><Prose text={s} /></li>
                  ))}
                </ol>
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
                  <h3>课件和教材里</h3>
                  <p><Prose text={module.brief.contrast.course} /></p>
                </div>
                <div>
                  <h3>这一关</h3>
                  <p><Prose text={module.brief.contrast.here} /></p>
                </div>
              </div>
            ) : null}
            {panelTab === 'links' ? <CrossLinks lessonId={lesson.id} /> : null}
          </div>
        </div>
      </aside>

      <section id="workspace" className="level-dock" data-guide="level-dock" inert={folded || phase === 'intro' || payoff} aria-label="操作区">
        <Panel key={autoOrigin.current ? 'demo' : 'personal'} {...viewProps} />
      </section>

      {payoff ? (
        <Payoff
          lesson={lesson}
          chapter={chapter}
          takeaway={module.brief.takeaway}
          grade={grade}
          origin={autoOrigin.current ? 'auto' : done?.origin}
          relic={relic}
          leave={leave}
          onNextAct={nextAct ? () => {
            flushDraft();
            navigate(lessonRoute(nextAct));
          } : null}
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

const MORE = [
  { id: 'steps', label: '步骤', icon: 'M8 4.5h9M8 10h9M8 15.5h9M3 4.5h1M3 10h1M3 15.5h1' },
  { id: 'hints', label: '提示', icon: 'M7.5 14.5c0-2-3-3-3-6.2a5.5 5.5 0 0 1 11 0c0 3.2-3 4.2-3 6.2zM8 17.5h4' },
  { id: 'course', label: '课件', icon: 'M10 5.5C8 4 5.5 3.5 2.5 3.5v12c3 0 5.5.5 7.5 2 2-1.5 4.5-2 7.5-2v-12c-3 0-5.5.5-7.5 2zv12' },
  { id: 'links', label: '相关', icon: 'M6 10h8M2.5 7.5h4v5h-4zM13.5 7.5h4v5h-4z' },
] as const;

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

/** Seconds before a passed act flows into the next one by itself. */
const HANDOVER_S = 4;

/** How a chapter begins: the question left open by the one before, and what came along from it. */
function Opening({ question, carried }: { question: string; carried: Carried | null }) {
  return (
    <div className="level-opening" data-testid="chapter-opening">
      <p>{question}</p>
      {carried ? (
        <p className="level-opening__relic" data-testid="carried-relic" data-own={carried.own}>
          <span>{carried.own ? '你带来了' : '示例'}</span>
          <strong>{carried.name}</strong>
          <span>{carried.caption}</span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * One card, two moments. Between acts it is a short breath: what was learned, then on to the next
 * act (by itself, unless the player stops it). After the last act it is the finale of the chapter.
 */
function Payoff({
  lesson,
  chapter,
  takeaway,
  grade,
  origin,
  relic,
  leave,
  onNextAct,
  onClose,
  onReplay,
}: {
  lesson: LessonMeta;
  chapter: ChapterMeta;
  takeaway: string;
  grade: GradeResult | null;
  origin?: string;
  relic: Relic | null;
  leave?: KeepsakeSpot;
  onNextAct: (() => void) | null;
  onClose: () => void;
  onReplay: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const stars = grade?.stars ?? 0;
  const outstanding = useWorkspace((s) => chapter.stepIds.find((id) => id !== lesson.id && s.ws.completions[id]?.origin !== 'user'));
  const between = onNextAct !== null;
  // Only the player's own pass moves on by itself; a watched demonstration waits to be read.
  const [flowing, setFlowing] = useState(between && origin === 'user' && !motionReduced());
  const go = useRef(onNextAct);
  go.current = onNextAct;
  useEffect(() => {
    if (!flowing) return;
    const stay = () => setFlowing(false);
    const id = window.setTimeout(() => go.current?.(), HANDOVER_S * 1000);
    // Touching the scene means the player is still looking at it.
    document.querySelector('.level-stage')?.addEventListener('pointerdown', stay, { once: true });
    return () => window.clearTimeout(id);
  }, [flowing]);
  const nextLesson = between ? LESSON_BY_ID[chapter.stepIds[chapter.stepIds.indexOf(lesson.id) + 1]] : null;
  const stop = between ? null : stopAfter(chapter.id);
  const heading = origin === 'auto' ? '演示验证通过' : between ? '这一幕通过' : outstanding ? '本步通过' : '通关';
  return (
    <div className="payoff" role="dialog" aria-label={between ? '这一幕通过' : '通关'} data-testid="payoff" data-between={between}>
      <div className="payoff__card chip chip--lg chip--strong">
        <button autoFocus={!between} className="payoff__close instrument-button" type="button" onClick={onClose} aria-label="关闭通关结果">
          ×
        </button>
        <p className="payoff__code mono">{lesson.id}</p>
        <h2 className="payoff__title">{heading}</h2>
        {stars > 0 ? (
          <p className="payoff__stars" aria-label={`${stars} 星`}>
            {[1, 2, 3].map((i) => (
              <span key={i} data-on={i <= stars}>
                ★
              </span>
            ))}
          </p>
        ) : null}
        <p className="payoff__takeaway">{takeaway}</p>
        {!between && outstanding ? <Button onClick={() => navigate(lessonRoute(outstanding))}>还需独立完成 {outstanding}</Button> : null}
        {relic ? (
          <p className="payoff__relic" data-testid="payoff-relic">
            <span>你带走了</span>
            <strong>{chapter.story?.relic}</strong>
            {relic.caption}
          </p>
        ) : null}
        {!between && chapter.story ? <p className="payoff__leaves">{chapter.story.leaves}</p> : null}
        <div className="row" style={{ justifyContent: 'center' }}>
          {flowing ? (
            <Button onClick={() => setFlowing(false)} data-testid="stay-btn">
              先留在这里
            </Button>
          ) : (
            <Button onClick={onReplay}>重新观察</Button>
          )}
          {nextLesson ? (
            <Button
              variant="primary"
              autoFocus
              data-testid="next-lesson-btn"
              className={flowing ? 'payoff__flow' : undefined}
              style={{ ['--flow' as string]: `${HANDOVER_S}s` }}
              onClick={onNextAct ?? undefined}
            >
              下一幕：{nextLesson.title}
            </Button>
          ) : stop ? (
            <Button
              variant="primary"
              data-testid="next-lesson-btn"
              onPointerEnter={() => stop.route.name === 'level' && warmLesson(stop.route.lessonId)}
              onFocus={() => stop.route.name === 'level' && warmLesson(stop.route.lessonId)}
              onClick={(e) => {
                carry.take();
                navigate(stop.route, { ...fromEvent(e), ...(relic && leave ? { at: lookingAt(leave).target } : {}) });
              }}
            >
              {stop.route.name === 'level' ? '下一关' : '去玩'}：{stop.label}
            </Button>
          ) : (
            <Button
              variant="primary"
              data-testid="next-lesson-btn"
              onClick={(e) => navigate({ name: 'map', view: 'atlas' }, fromEvent(e))}
            >
              回到旅程图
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
        <p className="faint">课件页码：{lesson.courseRef}</p>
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
