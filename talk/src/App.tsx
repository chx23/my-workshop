import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { holdGameDemo, resetGameStorage } from './pilot/game.ts';
import { PilotCursor } from './pilot/Cursor.tsx';
import { isAborted, pilot } from './pilot/pilot.ts';
import { Dock, Help, Hud } from './player/Hud.tsx';
import { GameFrame } from './player/GameFrame.tsx';
import { Stage } from './player/Stage.tsx';
import { StoryContext } from './player/story.ts';
import { modeOf, playable } from './player/types.ts';
import { SEGMENTS } from './scenes/index.ts';

// Before the iframe loads: a clean, guide-free save for the talk's private origin.
resetGameStorage();

export interface Position {
  readonly seg: number;
  readonly beat: number;
}

type Status = 'idle' | 'driving' | 'error';

function step({ seg, beat }: Position, dir: 1 | -1): Position {
  if (dir > 0) {
    if (beat + 1 < SEGMENTS[seg].beats) return { seg, beat: beat + 1 };
    return seg + 1 < SEGMENTS.length ? { seg: seg + 1, beat: 0 } : { seg, beat };
  }
  if (beat > 0) return { seg, beat: beat - 1 };
  return seg > 0 ? { seg: seg - 1, beat: SEGMENTS[seg - 1].beats - 1 } : { seg, beat };
}

/** Read by the walk-through check (talk/scripts/walk.mjs). */
declare global {
  interface Window {
    __talk?: {
      pos: Position;
      status: Status;
      takeover: boolean;
      errors: string[];
      segments: { id: string; beats: number }[];
      goto(seg: number, beat?: number): void;
      next(): void;
      prev(): void;
      setTakeover(on: boolean): void;
      pace(k: number): void;
    };
  }
}

export function App() {
  const [pos, setPos] = useState<Position>({ seg: 0, beat: 0 });
  const [status, setStatus] = useState<Status>('idle');
  const [takeover, setTakeover] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [clock, setClock] = useState(false);
  const [black, setBlack] = useState(false);
  const [help, setHelp] = useState(false);
  const [mouse, setMouse] = useState(true);
  const [started, setStarted] = useState<number | null>(null);
  const errors = useRef<string[]>([]);
  /** The last beat the game was driven to, and whether that finished cleanly. */
  const last = useRef<{ seg: number; beat: number; ok: boolean } | null>(null);
  /** Set when the speaker operated the game by hand: the next beat must restore, not continue. */
  const dirty = useRef(false);
  /** Cancels the script's run for the current beat. */
  const drive = useRef<AbortController | null>(null);
  /** The beat whose drive has finished: only then may the camera push in. */
  const [settled, setSettled] = useState<Position | null>(null);
  /** Whether the camera was pushed in when the current beat began (the drive waits for it to pull back). */
  const zoomedRef = useRef(false);
  /** The segment we stepped forward from, for hand-over animations. */
  const [seen, setSeen] = useState(pos.seg);
  const [from, setFrom] = useState<string | null>(null);
  /** Whether the latest move was one step forward (a jump or a step back never plays a hand-over). */
  const stepped = useRef(false);
  if (seen !== pos.seg) {
    setFrom(stepped.current && pos.seg === seen + 1 && pos.beat === 0 ? SEGMENTS[seen].id : null);
    setSeen(pos.seg);
  } else if (from && pos.beat !== 0) setFrom(null);

  const seg = SEGMENTS[pos.seg];
  const mode = modeOf(seg, pos.beat);

  const move = useCallback((dir: 1 | -1) => {
    setStarted((t) => t ?? Date.now());
    stepped.current = dir === 1;
    setPos((p) => step(p, dir));
  }, []);
  const goto = useCallback((s: number, beat = 0) => {
    const i = Math.max(0, Math.min(SEGMENTS.length - 1, s));
    stepped.current = false;
    setPos({ seg: i, beat: Math.max(0, Math.min(SEGMENTS[i].beats - 1, beat)) });
  }, []);
  const release = useCallback(() => {
    // Hand the game back to the script: it puts the game where the current beat expects it.
    dirty.current = true;
    setTakeover(false);
    setPos((p) => ({ ...p }));
  }, []);
  const takeOver = useCallback(() => {
    if (!playable(modeOf(SEGMENTS[pos.seg], pos.beat))) return;
    dirty.current = true;
    // The speaker's hand owns the game now: stop the script mid-action, or it keeps clicking.
    drive.current?.abort();
    holdGameDemo(pilot);
    setStatus('idle');
    setTakeover(true);
  }, [pos]);

  // Drive the game for each beat.
  useEffect(() => {
    const driver = seg.driver;
    const prev = last.current;
    const sequential = !!prev && prev.seg === pos.seg && prev.beat === pos.beat - 1 && prev.ok && !dirty.current;
    dirty.current = false;
    const me = { seg: pos.seg, beat: pos.beat, ok: false };
    last.current = me;
    setToast(null);
    setSettled(null);
    if (!driver) {
      me.ok = true;
      setStatus('idle');
      setSettled(me);
      return;
    }
    const ctl = new AbortController();
    drive.current = ctl;
    setStatus('driving');
    const run = sequential && driver.run ? driver.run.bind(driver) : driver.restore.bind(driver);
    // A pushed-in camera pulls back first, so the audience (and the cursor) see the whole game move.
    const wait = zoomedRef.current ? 1150 : 0;
    (async () => {
      if (wait) await pilot.sleep(wait, ctl.signal);
      await run(pos.beat, pilot, ctl.signal);
    })().then(
      () => {
        me.ok = true;
        setStatus('idle');
        setSettled(me);
      },
      (e: unknown) => {
        if (isAborted(e)) return;
        const msg = e instanceof Error ? e.message : String(e);
        errors.current.push(`${seg.id}#${pos.beat}: ${msg}`);
        setStatus('error');
        setToast(`游戏没跟上（${msg}）。已切换为手动操作，按 PageDown 继续。`);
        if (playable(modeOf(seg, pos.beat))) {
          holdGameDemo(pilot);
          setTakeover(true);
        }
      },
    );
    return () => ctl.abort();
  }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera pushes in on what the beat is about, once the game got there; the speaker's hand gets the wide view.
  const ready = !!settled && settled.seg === pos.seg && settled.beat === pos.beat && !takeover;
  const focus = useMemo(() => (ready ? (seg.focus?.(pos.beat) ?? null) : null), [ready, seg, pos.beat]);
  useEffect(() => {
    zoomedRef.current = !!focus;
  }, [focus]);

  // Only one input owner: the speaker's hand or the script.
  useEffect(() => {
    if (!takeover) return;
    pilot.hideCursor();
    window.setTimeout(() => (document.querySelector('.game iframe') as HTMLIFrameElement | null)?.focus(), 50);
    return () => {
      // Keys belong to the talk again: take focus back from the game.
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.focus();
    };
  }, [takeover]);

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (help && k !== '?' && k !== 'h' && k !== 'H') setHelp(false);
    if (['PageDown', 'ArrowRight', 'ArrowDown', ' ', 'Enter'].includes(k)) {
      e.preventDefault();
      if (takeover) {
        dirty.current = true;
        setTakeover(false);
      }
      if (black) setBlack(false);
      else move(1);
    } else if (['PageUp', 'ArrowLeft', 'ArrowUp', 'Backspace'].includes(k)) {
      e.preventDefault();
      if (takeover) {
        dirty.current = true;
        setTakeover(false);
      }
      move(-1);
    } else if (k === 'Home') goto(0);
    else if (k === 'End') goto(SEGMENTS.length - 1);
    else if (/^[0-9]$/.test(k)) goto(k === '0' ? 9 : Number(k) - 1);
    else if (k === '-') goto(10);
    else if (k === 't' || k === 'T') takeover ? release() : takeOver();
    else if (k === 'f' || k === 'F') {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    } else if (k === 'c' || k === 'C') setClock((v) => !v);
    else if (k === 'b' || k === 'B' || k === '.') setBlack((v) => !v);
    else if (k === '?' || k === 'h' || k === 'H') setHelp((v) => !v);
    else if (k === 'Escape') {
      setHelp(false);
      setBlack(false);
    }
  };
  const keys = useRef(onKey);
  keys.current = onKey;
  const takingOver = useRef(takeover);
  takingOver.current = takeover;

  useEffect(() => {
    const own = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', own);
    // The game can grab focus by itself (its code editor does during the C01 demo). Real key
    // presses that land in the game still belong to the talk, except while the speaker plays:
    // then only the page keys come back. The pilot's own synthetic keys are left alone.
    let win: Window | null = null;
    const fromGame = (e: KeyboardEvent) => {
      if (!e.isTrusted) return;
      if (takingOver.current && e.key !== 'PageDown' && e.key !== 'PageUp') return;
      e.preventDefault();
      e.stopPropagation();
      keys.current(e);
    };
    const hook = window.setInterval(() => {
      if (pilot.win && pilot.win !== win) {
        win?.removeEventListener('keydown', fromGame, true);
        win = pilot.win;
        win.addEventListener('keydown', fromGame, true);
      }
    }, 400);
    return () => {
      window.removeEventListener('keydown', own);
      window.clearInterval(hook);
      win?.removeEventListener('keydown', fromGame, true);
    };
  }, []);

  // The mouse pointer and the dock show up only while the mouse moves.
  useEffect(() => {
    let t = 0;
    const wake = () => {
      setMouse(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setMouse(false), 2600);
    };
    window.addEventListener('mousemove', wake);
    wake();
    return () => {
      window.removeEventListener('mousemove', wake);
      window.clearTimeout(t);
    };
  }, []);

  window.__talk = {
    pos,
    status,
    takeover,
    errors: errors.current,
    segments: SEGMENTS.map((s) => ({ id: s.id, beats: s.beats })),
    goto,
    next: () => move(1),
    prev: () => move(-1),
    setTakeover: (on) => (on ? takeOver() : release()),
    pace: (k) => {
      pilot.pace = k;
    },
  };

  const View = seg.View;
  return (
    <>
      <Stage hideCursor={!mouse && !takeover}>
        <div className="backdrop" aria-hidden />
        <GameFrame mode={mode} takeover={takeover} focus={focus} />
        {!takeover && (
          <div
            className="catcher"
            onClick={() => move(1)}
            onContextMenu={(e) => {
              e.preventDefault();
              move(-1);
            }}
          />
        )}
        <AnimatePresence mode="wait">
          <motion.section
            key={seg.id}
            className="scene"
            data-scene={seg.id}
            initial={{ opacity: 0, scale: 1.025 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] } }}
            exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.32, ease: [0.65, 0, 0.35, 1] } }}
          >
            <StoryContext.Provider value={{ zoomed: !!focus, from, ready }}>
              <View beat={pos.beat} />
            </StoryContext.Provider>
          </motion.section>
        </AnimatePresence>
        <Wipe key={'wipe-' + seg.id} />
        <Hud pos={pos} status={status} takeover={takeover} clock={clock} started={started} onRelease={release} />
        <Dock pos={pos} shown={mouse && !takeover} goto={goto} />
        <AnimatePresence>
          {toast && (
            <motion.div className="toast" role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
        {help && <Help close={() => setHelp(false)} />}
        <div className="blackout" data-on={black} onClick={() => setBlack(false)} />
      </Stage>
      <PilotCursor />
    </>
  );
}

/** A thin light that sweeps across the stage whenever a new segment begins. */
function Wipe() {
  return (
    <motion.div
      className="wipe"
      aria-hidden
      initial={{ x: '-12%', opacity: 0 }}
      animate={{ x: '112%', opacity: [0, 1, 1, 0] }}
      transition={{ duration: 1.15, ease: [0.65, 0, 0.35, 1], delay: 0.2 }}
    />
  );
}
