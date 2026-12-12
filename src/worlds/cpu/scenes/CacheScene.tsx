import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, InstancedCells, Label, lerpColor, Packet, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { R08_BASE, R08_CONFIGS, r08Cache, r08Run, type R08Action, type R08State } from '../levels/r08Runtime.ts';

/*
 * Back: the 8×8 array in memory (one cell per word, row i = addresses 0x600 + 8i …). Cells that are
 * currently held in the cache glow cyan; the word being read is gold.
 * Front: the 16 word slots of the cache arranged as `lines × blockWords`. Each access flies a packet
 * from memory to its line; the line flashes green on a hit and coral on a miss.
 */

const MEM_CELL = 0.62;
const MEM_Z0 = -8.4;
const CACHE_Z = 1.0;
const memPos = (k: number, y = 0.2): V3 => [((k % 8) - 3.5) * MEM_CELL, y, MEM_Z0 + Math.floor(k / 8) * MEM_CELL];
const SLOT_W = 0.56;
const lineGap = (lines: number) => (lines > 8 ? 0.36 : 0.62);
const lineZ = (line: number, lines: number) => CACHE_Z + (line - (lines - 1) / 2) * lineGap(lines);
const slotPos = (line: number, word: number, lines: number, words: number, y = 0.3): V3 => [(word - (words - 1) / 2) * SLOT_W, y, lineZ(line, lines)];

export function CacheScene({ state, dispatch, autoPlaying }: LevelViewProps<R08State, R08Action>) {
  const cfg = R08_CONFIGS[state.config];
  const run = r08Run(state.order);
  const cache = useMemo(() => r08Cache(state.order, state.config, state.cursor), [state.order, state.config, state.cursor]);
  const last = cache.events[cache.events.length - 1] ?? null;
  const lastWord = last ? last.access.addr - R08_BASE : -1;
  const slotDepth = cfg.lines > 8 ? 0.3 : 0.5;

  // Which array words are resident: every word of the block held by each line.
  const resident = useMemo(() => {
    const set = new Set<number>();
    cache.finalTags.forEach((tag, index) => {
      if (tag === null) return;
      const block = tag * cfg.lines + index;
      for (let w = 0; w < cfg.blockWords; w += 1) set.add(block * cfg.blockWords + w - R08_BASE);
    });
    return set;
  }, [cache, cfg]);

  const seen = useMemo(() => new Set(run.accesses.slice(0, state.cursor).map((a) => a.addr - R08_BASE)), [run, state.cursor]);

  const memCells = useMemo<CellSpec[]>(
    () =>
      Array.from({ length: 64 }, (_, k) => {
        const hot = k === lastWord;
        const inCache = resident.has(k);
        const color = hot ? (last?.hit ? COLORS.green : COLORS.gold) : inCache ? COLORS.cyan : seen.has(k) ? lerpColor(COLORS.violet, COLORS.oxide, 0.45) : COLORS.bit0;
        return { position: memPos(k, hot ? 0.34 : inCache ? 0.22 : 0.08), scale: [0.86, hot ? 0.6 : inCache ? 0.36 : 0.12, 0.86], color };
      }),
    [resident, seen, lastWord, last],
  );

  const slotCells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let line = 0; line < cfg.lines; line += 1) {
      const filled = cache.finalTags[line] !== null;
      const isLast = last?.index === line;
      for (let w = 0; w < cfg.blockWords; w += 1) {
        const color = isLast ? (last!.hit ? COLORS.green : COLORS.coral) : filled ? COLORS.cyan : COLORS.bit0;
        out.push({ position: slotPos(line, w, cfg.lines, cfg.blockWords, isLast ? 0.36 : 0.26), scale: [SLOT_W * 0.88, isLast ? 0.42 : filled ? 0.3 : 0.12, slotDepth * 0.86], color });
      }
    }
    return out;
  }, [cache, cfg, last, slotDepth]);

  const target: V3 | null = last ? slotPos(last.index, last.access.addr % cfg.blockWords, cfg.lines, cfg.blockWords, 0.6) : null;
  const leftX = -(cfg.blockWords / 2) * SLOT_W - 0.75;
  const showTags = cfg.lines <= 16;

  return (
    <group>
      <DieFloor size={34} color={COLORS.world.cpu} />
      <ChipBlock position={[0, 0.01, MEM_Z0 + 3.5 * MEM_CELL]} size={[8 * MEM_CELL + 0.5, 0.03, 8 * MEM_CELL + 0.5]} color={COLORS.oxide2} glow={0.05} />
      <InstancedCells cells={memCells} size={MEM_CELL} emissive={0.6}
        onPick={autoPlaying ? undefined : word => dispatch({ type: 'locate', word })} />
      <Label position={[0, 0.3, MEM_Z0 - 0.75]} tone="dim" size="sm">
        点选数组元素，定位读取它的那一步
      </Label>
      {(['row', 'col'] as const).map((order, i) => (
        <group key={order} position={[(i === 0 ? -1 : 1) * 1.14, 0.17, MEM_Z0 + 8.93 * MEM_CELL]}>
          <ChipBlock position={[0, 0, 0]} size={[1.98, 0.16, 0.73]}
            color={state.order === order ? COLORS.world.cpu : COLORS.oxide2}
            glow={state.order === order ? 0.65 : 0.12}
            onClick={autoPlaying ? undefined : e => {
              e.stopPropagation();
              dispatch({ type: 'order', order });
            }} />
          <Label position={[0, 0.18, 0]} tone={state.order === order ? 'gold' : 'default'} size="sm">
            {i === 0 ? '按行 +1' : '按列 +8'}
          </Label>
        </group>
      ))}
      {[0, 7].map((i) => (
        <Label key={i} position={[-4.5 * MEM_CELL - 0.35, 0.2, MEM_Z0 + i * MEM_CELL]} tone="dim" size="sm">
          {`第 ${i} 行`}
        </Label>
      ))}

      <ChipBlock position={[0, 0.02, CACHE_Z]} size={[cfg.blockWords * SLOT_W + 0.4, 0.04, cfg.lines * lineGap(cfg.lines) + 0.3]} color={COLORS.oxide2} glow={0.08} />
      <InstancedCells cells={slotCells} size={1} emissive={0.6}
        onPick={autoPlaying ? undefined : k => dispatch({ type: 'line', index: Math.floor(k / cfg.blockWords) })} />
      {showTags
        ? Array.from({ length: cfg.lines }, (_, line) => {
            const tag = cache.finalTags[line];
            return (
              <Label key={line} position={[leftX, 0.3, lineZ(line, cfg.lines)]} tone={last?.index === line ? (last.hit ? 'green' : 'coral') : tag === null ? 'dim' : 'cyan'} size="sm">
                {tag === null ? `${line}：空` : `${line}：块 ${(tag * cfg.lines + line).toString(16).toUpperCase()}`}
              </Label>
            );
          })
        : null}
      <Label position={[0, 0.3, lineZ(cfg.lines - 1, cfg.lines) + 0.75]} tone="accent" size="sm">
        {`Cache ${cfg.lines} 行 × ${cfg.blockWords} 字　点选缓存行查看下次访问`}
      </Label>

      {last && target ? (
        <>
          <Packet from={memPos(lastWord, 0.7)} to={target} trigger={state.cursor} color={last.hit ? COLORS.green : COLORS.coral} duration={0.45} arc={1.2} />
          {!last.hit ? <PulseRing position={[target[0], 0.1, target[2]]} color={COLORS.coral} radius={0.6} trigger={state.cursor} /> : null}
          <Label position={[0, 0.3, lineZ(0, cfg.lines) - 0.75]} tone={last.hit ? 'green' : 'coral'} size="md">
            {`读 ${last.access.addr.toString(16).toUpperCase()} → 第 ${last.index} 行：${last.hit ? '命中' : '未命中'}`}
          </Label>
        </>
      ) : null}
    </group>
  );
}
