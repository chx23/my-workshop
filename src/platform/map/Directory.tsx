import { useEffect, useMemo, useRef, useState } from 'react';
import { isWorldUnlocked, warmLesson, WORLDS } from '../catalog.ts';
import { chapterProgress, continueAt } from '../chapters.ts';
import type { UnifiedWorkspace, WorldId } from '../contracts.ts';
import type { Journey } from '../journey.ts';
import { fromEvent, type NavigateOptions } from '../router.ts';
import { WorldIcon } from '../shell/WorldIcon.tsx';
import { directory, OPEN_SIEVE, type Sieve } from './directory.ts';
import type { Lamp } from './progress.ts';

export const LAMP_WORDS = { own: '自己完成', seen: '看过演示', dark: '还没走完' } as const;
const STATES: readonly Lamp[] = ['dark', 'own', 'seen'];

/** The journey as a plain list: for whoever knows what they are looking for. */
export function Directory({ ws, journey, onStop, onApp, onWorld, onClose }: {
  ws: UnifiedWorkspace;
  journey: Journey;
  onStop: (id: string, opts?: NavigateOptions) => void;
  onApp: (id: string, opts?: NavigateOptions) => void;
  onWorld: (id: WorldId, opts?: NavigateOptions) => void;
  onClose: () => void;
}) {
  const [sieve, setSieve] = useState<Sieve>(OPEN_SIEVE);
  const found = useMemo(() => directory(ws.completions, journey, sieve), [ws.completions, journey, sieve]);
  const count = found.reduce((n, s) => n + s.entries.length, 0);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus({ preventScroll: true }), []);
  const world = WORLDS.find((w) => w.id === sieve.world);
  return (
    <section className="directory" data-testid="directory" aria-label="快速目录">
      <header className="directory__head">
        <h1>目录</h1>
        <input ref={search} type="search" value={sieve.text} placeholder="找一关，比如 补码、缓存、L04" aria-label="在目录里找" data-testid="directory-search" onChange={(e) => setSieve({ ...sieve, text: e.target.value })} />
        <div className="directory__states" role="group" aria-label="按完成情况筛选">
          {STATES.map((s) => (
            <button key={s} type="button" className="chip-toggle" data-lamp={s} aria-pressed={sieve.state === s} data-testid={`directory-${s}`} onClick={() => setSieve({ ...sieve, state: sieve.state === s ? null : s })}>
              {LAMP_WORDS[s]}
            </button>
          ))}
        </div>
        <button type="button" className="instrument-button" data-testid="directory-close" onClick={onClose}>回到地图</button>
      </header>
      <div className="directory__worlds" role="group" aria-label="按世界筛选">
        {WORLDS.map((w) => {
          const p = chapterProgress(ws, w.id);
          return (
            <button key={w.id} type="button" className="chip-toggle" aria-pressed={sieve.world === w.id} data-testid={`directory-world-${w.id}`} style={{ ['--accent' as string]: `var(${w.accentVar})` }} onClick={() => setSieve({ ...sieve, world: sieve.world === w.id ? null : w.id })}>
              <WorldIcon id={w.id} />
              {w.title}
              <span className="mono">{p.completed}/{p.total}</span>
            </button>
          );
        })}
      </div>
      {world ? (
        <p className="directory__world">
          {world.pitch}
          <button type="button" className="link" data-testid={`world-link-${world.id}`} data-locked={!isWorldUnlocked(world.id, ws.completions, ws.unlockMode)} onClick={(e) => onWorld(world.id, fromEvent(e))}>
            走进{world.title}
          </button>
        </p>
      ) : null}
      <p className="sr-only" role="status">找到 {count} 项</p>
      <div className="directory__list"><div>
        {found.map((s) => (
          <section key={s.id} aria-labelledby={`leg-${s.id}`}>
            <h2 id={`leg-${s.id}`}>{s.title}</h2>
            <ul>
              {s.entries.map((e) => {
                const stop = e.kind === 'stop' ? e.chapter : null;
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      className="directory__row"
                      data-testid={`directory-${e.id}`}
                      data-lamp={e.state}
                      data-app={!stop || undefined}
                      style={stop ? { ['--accent' as string]: `var(--w-${stop.world})` } : undefined}
                      onPointerEnter={() => stop && warmLesson(continueAt(stop, ws))}
                      onFocus={() => stop && warmLesson(continueAt(stop, ws))}
                      onClick={(ev) => (stop ? onStop(e.id, fromEvent(ev)) : onApp(e.id, fromEvent(ev)))}
                    >
                      <span className="directory__name">{stop ? stop.title : e.kind === 'app' ? e.app.title : null}</span>
                      <span className="directory__what">{stop ? stop.story!.thread : e.kind === 'app' ? e.app.pitch : null}</span>
                      <span className="directory__state">{e.state === 'dark' ? (stop ? `${stop.stepIds.filter((id) => ws.completions[id]).length} / ${stop.stepIds.length} 幕` : '还没玩通') : LAMP_WORDS[e.state]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {count ? null : (
          <p className="directory__none">
            没有符合的关卡。
            <button type="button" className="link" onClick={() => setSieve(OPEN_SIEVE)}>清掉筛选</button>
          </p>
        )}
      </div></div>
    </section>
  );
}
