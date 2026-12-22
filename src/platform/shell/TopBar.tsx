import { useEffect, useRef, useState } from 'react';
import { ALL_LESSONS, WORLD_BY_ID } from '../catalog.ts';
import { computeTrackProgress } from '../contracts.ts';
import { APP_BY_ID } from '../apps.ts';
import { chapterProgress } from '../chapters.ts';
import { emptyJourney, parseJourney, useJourney, type Journey } from '../journey.ts';
import { saveNow } from '../pending.ts';
import { appProgress } from '../journeys.ts';
import { fromEvent, navigate, type Route } from '../router.ts';
import { exportWorkspaceJson, importWorkspaceJson } from '../storage.ts';
import { useWorkspace, saveWorkspaceNow } from '../store.ts';
import { usePrefs } from '../audio/prefs.ts';
import { replayOpening } from '../exhibits/opening.ts';
import { showExhibit } from '../exhibits/stand.ts';
import { motionReduced } from '../transition/runtime.ts';
import { Button, Modal, Segmented, toast } from '../ui/kit.tsx';

function ChipMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      <rect x="5" y="5" width="14" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="9" y="9" width="6" height="6" rx="1" fill="var(--gold)" />
      {[8, 12, 16].map((p) => (
        <g key={p} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <line x1={p} y1="2" x2={p} y2="5" />
          <line x1={p} y1="19" x2={p} y2="22" />
          <line x1="2" y1={p} x2="5" y2={p} />
          <line x1="19" y1={p} x2="22" y2={p} />
        </g>
      ))}
    </svg>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" fillOpacity="0.15" />
      {on ? (
        <>
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18 6.5a7.8 7.8 0 0 1 0 11" />
        </>
      ) : (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      )}
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  );
}

function MixFader({ channel }: { channel: 'music' | 'effects' }) {
  const value = usePrefs((s) => s[channel]);
  const setVolume = usePrefs((s) => s.setVolume);
  const label = channel === 'music' ? '音乐' : '音效';
  return (
    <label className="topbar__dropdown-group">
      <span>{label}</span>
      <input type="range" aria-label={label + '音量'} data-testid={channel + '-volume'}
        min={0} max={100} value={value} style={{ accentColor: 'var(--gold)' }}
        onChange={(e) => setVolume(channel, e.currentTarget.valueAsNumber)} />
      <span className="mono" style={{ minWidth: '4ch', textAlign: 'right' }}>{value}%</span>
    </label>
  );
}

function ProgressRing({ percent }: { percent: number }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      <circle cx="12" cy="12" r={r} fill="none" stroke="var(--bit-0)" strokeWidth="3" />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke="var(--gold)"
        strokeWidth="3"
        strokeDasharray={`${(percent / 100) * c} ${c}`}
        strokeLinecap="round"
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

export function TopBar({ route }: { route: Route }) {
  const ws = useWorkspace((s) => s.ws);
  const setUnlockMode = useWorkspace((s) => s.setUnlockMode);
  const setQuality = useWorkspace((s) => s.setQuality);
  const replace = useWorkspace((s) => s.replace);
  const resetProgress = useWorkspace((s) => s.resetProgress);
  const [menuOpen, setMenuOpen] = useState(false);
  const sound = usePrefs((s) => s.sound);
  const setSound = usePrefs((s) => s.setSound);
  const replayGuide = usePrefs((s) => s.replayGuide);
  const motion = usePrefs((s) => s.motion);
  const setMotion = usePrefs((s) => s.setMotion);
  const [confirmReset, setConfirmReset] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menuOpen]);
  const fileRef = useRef<HTMLInputElement>(null);
  const earned = chapterProgress(ws);
  const journey = useJourney((s) => s.journey);
  const apps = appProgress(journey);
  const progress = computeTrackProgress(ALL_LESSONS, ws.completions);

  const world = route.name === 'world' || route.name === 'level' ? WORLD_BY_ID[route.world].meta : null;

  /** The course is on the disk before the new journey tells the other tabs to start again from there. */
  const startOver = (course: () => void, next: Journey) => {
    course();
    saveWorkspaceNow();
    useJourney.getState().replace(next);
  };

  const doExport = () => {
    setMenuOpen(false);
    // work of the last half second is still on its way to the save
    saveNow();
    const file = { ...JSON.parse(exportWorkspaceJson(useWorkspace.getState().ws)), journey: useJourney.getState().journey };
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cs-workshop-存档-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('存档已导出', 'success');
  };

  const doImport = async (file: File) => {
    const text = await file.text();
    const result = importWorkspaceJson(text);
    // Files saved before v7 have no journey; what the player carries now is kept.
    const carried = result.ok ? (JSON.parse(text) as { journey?: unknown }).journey : undefined;
    const journeyRead = carried === undefined ? null : parseJourney(carried);
    // both halves are read before either is replaced
    const error = !result.ok ? result.error : journeyRead && !journeyRead.ok ? journeyRead.error : null;
    if (error !== null || !result.ok) {
      toast(`导入失败，现在的进度没有动：${error}`, 'error');
      return;
    }
    saveNow();
    startOver(() => replace(result.value), journeyRead?.ok ? journeyRead.value : useJourney.getState().journey);
    toast('存档已导入', 'success');
  };

  return (
    <header className="topbar">
      <button
        type="button"
        className="topbar__brand"
        onClick={(e) => navigate({ name: 'map' }, fromEvent(e))}
        aria-label="CS Workshop：回到首页"
      >
        <ChipMark />
        <span>CS Workshop</span>
      </button>
      <nav className="topbar__crumbs" aria-label="当前位置">
        {world ? (
          <>
            <button
              type="button"
              className="topbar__crumb"
              style={{ color: `var(${world.accentVar})` }}
              onClick={(e) => navigate({ name: 'world', world: world.id }, fromEvent(e))}
            >
              {world.title}
            </button>
          </>
        ) : null}
        {route.name === 'app' ? (
          <>
            <span className="topbar__crumb topbar__crumb--here">{APP_BY_ID[route.appId].title}</span>
          </>
        ) : null}
      </nav>
      <div className="topbar__right">
        <div className="topbar__progress">
          <button
            type="button"
            className="topbar__tool"
            aria-label="学习进度，打开旅程图"
            aria-describedby="topbar-tally"
            onClick={(e) => navigate({ name: 'map', view: 'atlas' }, fromEvent(e))}
          >
            <span className="topbar__ring" key={progress.completed}>
              <ProgressRing percent={earned.percent} />
            </span>
          </button>
          <div id="topbar-tally" className="topbar__tally" data-testid="topbar-progress-badge">
            <span>
              大关 <span className="mono">{earned.completed}/{earned.total}</span>
            </span>
            <span>
              检查点 <span className="mono">{progress.completed}/{progress.total}</span>
            </span>
            <span>
              应用 <span className="mono">{apps.completed}/{apps.total}</span>
            </span>
          </div>
        </div>
        <button
          type="button"
          className="topbar__tool"
          data-testid="sound-toggle-btn"
          data-sound={sound ? 'on' : 'off'}
          aria-pressed={sound}
          aria-label="声音"
          title={sound ? '静音' : '打开声音'}
          onClick={() => setSound(!sound)}
        >
          <SpeakerIcon on={sound} />
        </button>
        <div className="topbar__menu" ref={menuRef}>
          <button
            type="button"
            className="topbar__tool"
            data-guide="topbar-mode"
            aria-label="设置"
            title="设置"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            data-testid="settings-menu-btn"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <SettingsIcon />
          </button>
          {menuOpen ? (
            <div className="topbar__dropdown chip chip--strong" role="dialog" aria-label="设置">
              <div className="topbar__dropdown-group">
                <span className="faint">关卡</span>
                <Segmented
                  aria-label="解锁方式"
                  value={ws.unlockMode}
                  onChange={setUnlockMode}
                  options={[
                    { value: 'guided', label: '闯关', testId: 'unlock-guided' },
                    { value: 'demo', label: '全部解锁', testId: 'unlock-demo' },
                  ]}
                />
              </div>
              <div className="topbar__dropdown-group">
                <span className="faint">画质</span>
                <Segmented
                  aria-label="画质"
                  value={ws.quality}
                  onChange={setQuality}
                  options={[
                    { value: 'auto', label: '自动' },
                    { value: 'high', label: '高' },
                    { value: 'low', label: '流畅', testId: 'quality-low' },
                  ]}
                />
              </div>
              <div className="topbar__dropdown-group">
                <span className="faint">动效</span>
                <Segmented
                  aria-label="动效"
                  value={motion}
                  onChange={setMotion}
                  options={[
                    { value: 'system', label: '完整', testId: 'motion-full' },
                    { value: 'reduced', label: '减弱', testId: 'motion-reduced' },
                  ]}
                />
              </div>
              <MixFader channel="music" />
              <MixFader channel="effects" />
              <button
                type="button"
                className="topbar__item"
                data-testid="replay-guide-btn"
                onClick={() => {
                  setMenuOpen(false);
                  replayGuide();
                }}
              >
                重新看新手引导
              </button>
              {motionReduced() ? null : (
                <button
                  type="button"
                  className="topbar__item"
                  data-testid="replay-opening-btn"
                  onClick={() => {
                    setMenuOpen(false);
                    showExhibit(0);
                    replayOpening();
                    navigate({ name: 'map' });
                  }}
                >
                  重看开场
                </button>
              )}
              <button type="button" className="topbar__item" data-testid="export-json-btn" onClick={doExport}>
                导出存档
              </button>
              <button type="button" className="topbar__item" onClick={() => fileRef.current?.click()}>
                导入存档
              </button>
              <button
                type="button"
                className="topbar__item topbar__item--danger"
                data-testid="reset-progress-btn"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmReset(true);
                }}
              >
                清空进度
              </button>
            </div>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            data-testid="import-json-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void doImport(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
      {confirmReset ? (
        <Modal
          title="清空全部进度？"
          testId="reset-confirm-modal"
          onClose={() => setConfirmReset(false)}
          actions={
            <>
              <Button data-testid="cancel-reset-btn" onClick={() => setConfirmReset(false)}>
                保留进度
              </Button>
              <Button
                variant="primary"
                data-testid="confirm-reset-btn"
                onClick={() => {
                  startOver(resetProgress, emptyJourney);
                  setConfirmReset(false);
                  setMenuOpen(false);
                  toast('进度已清空');
                }}
              >
                清空进度
              </Button>
            </>
          }
        >
          所有关卡的完成记录和草稿都会删除，画质与解锁方式保留。想留底的话，先导出存档。
        </Modal>
      ) : null}
    </header>
  );
}
