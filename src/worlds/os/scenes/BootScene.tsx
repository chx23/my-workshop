import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, glowColor, InstancedCells, Label, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { buildDisk, DISK_SECTORS, runBoot, SECTOR_WORDS, type BootRun } from '../engine/boot.ts';
import type { O01Action, O01State } from '../levels/O01.runtime.ts';
import { Arc } from './common.tsx';

/*
 * Left: the ROM chip and the CPU. Middle: RAM as three rows of 4-word slots starting at 0x080,
 * 0x100 and 0x180. Right: the disk platter with eight sectors. Pressing 开机 sends each copied
 * sector flying from the platter into its RAM slot; then the CPU jumps and the screen shows
 * what the kernel printed.
 */

const ROM_POS: V3 = [-6.2, 0, -1.4];
const CPU_POS: V3 = [-3.8, 0, -3.6];
const DISK_POS: V3 = [5.6, 0, -2.6];
const DISK_R = 1.6;
const RAM_X0 = -2.7;
const RAM_Z0 = -1.2;
const SLOT = 0.2;
const ROW_SLOTS = 32;
const ROW_BASES = [0x080, 0x100, 0x180];

function slotPos(addr: number): V3 {
  const row = Math.floor((addr - 0x080) / (ROW_SLOTS * SECTOR_WORDS));
  const col = Math.floor(((addr - 0x080) % (ROW_SLOTS * SECTOR_WORDS)) / SECTOR_WORDS);
  return [RAM_X0 + col * SLOT, 0.12, RAM_Z0 + row * 0.9];
}

function sectorAngle(i: number): number {
  return ((i + 0.5) / DISK_SECTORS) * Math.PI * 2;
}

function sectorPos(i: number, r = DISK_R * 0.68): V3 {
  const a = sectorAngle(i);
  return [DISK_POS[0] + Math.sin(a) * r, 0.35, DISK_POS[2] - Math.cos(a) * r];
}

const KIND_COLOR = { kernel: COLORS.green, file: COLORS.ink3, boot: COLORS.ink3 } as const;

/** Sector blocks flying from the platter to RAM, one after another; reports how many have landed. */
function Flights({ run, tick, onLanded }: { run: BootRun; tick: number; onLanded: (n: number) => void }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const t = useRef(0);
  const reported = useRef(-1);
  const reduced = prefersReducedMotion();
  const curves = useMemo(
    () =>
      run.copies.map((c) => {
        const a = new THREE.Vector3(...sectorPos(c.sector));
        const b = new THREE.Vector3(...slotPos(c.addr));
        const m = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, 2.6, 0));
        return new THREE.QuadraticBezierCurve3(a, m, b);
      }),
    [run]
  );
  useEffect(() => {
    t.current = reduced ? 99 : 0;
    reported.current = -1;
  }, [tick, reduced]);
  useFrame((_, dt) => {
    t.current += dt;
    let landed = 0;
    curves.forEach((curve, k) => {
      const u = (t.current - k * 0.45) / 0.9;
      const m = refs.current[k];
      if (u >= 1) landed += 1;
      if (!m) return;
      m.visible = u > 0 && u < 1;
      if (m.visible) m.position.copy(curve.getPoint(u));
    });
    if (landed !== reported.current) {
      reported.current = landed;
      onLanded(landed);
    }
  });
  return (
    <group>
      {run.copies.map((c, k) => (
        <mesh key={`${tick}-${k}`} ref={(m) => (refs.current[k] = m)} visible={false}>
          <boxGeometry args={[0.42, 0.22, 0.42]} />
          <meshBasicMaterial color={glowColor(c.kind === 'kernel' ? COLORS.green : COLORS.coral, 2.4)} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

export function BootScene({ state, dispatch, autoPlaying }: LevelViewProps<O01State, O01Action>) {
  const disk = useMemo(() => buildDisk(), []);
  const run = useMemo(() => (state.booted ? runBoot(state.booted) : null), [state.booted]);
  const [landed, setLanded] = useState(0);
  const allLanded = run !== null && landed >= run.copies.length;
  const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;

  const cells = useMemo<CellSpec[]>(() => {
    const filled = new Map<number, string>();
    if (run) run.copies.slice(0, landed).forEach((c) => filled.set(c.addr, c.kind === 'kernel' ? COLORS.green : COLORS.coral));
    const out: CellSpec[] = [];
    for (let r = 0; r < ROW_BASES.length; r += 1) {
      for (let k = 0; k < ROW_SLOTS; k += 1) {
        const addr = ROW_BASES[r] + k * SECTOR_WORDS;
        const c = filled.get(addr);
        out.push({ position: slotPos(addr), scale: [0.9, c ? 0.5 : 0.18, 2.6], color: c ?? COLORS.bit0 });
      }
    }
    return out;
  }, [run, landed]);

  const pick = state.round === 0 ? state.pick : null;
  const cfg = state.cfg;
  const jumpTo = run && allLanded && run.stage !== 'copy' && state.booted ? state.booted.entry : null;
  const jumpTarget: V3 | null = jumpTo !== null ? (jumpTo >= 0x080 ? slotPos(jumpTo) : [ROM_POS[0], 0.5, ROM_POS[2]]) : null;

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />

      {/* ROM */}
      <ChipBlock position={[ROM_POS[0], 0.25, ROM_POS[2]]} size={[2, 0.5, 1.5]} color={COLORS.gold} glow={pick === 'rom' ? 1 : 0.35} onClick={autoPlaying ? undefined : () => dispatch({ type: 'pick', region: 'rom' })} />
      <Label position={[ROM_POS[0], 1.15, ROM_POS[2]]} tone={pick === 'rom' ? 'gold' : 'default'}>
        ROM：引导程序
      </Label>
      <Label position={[ROM_POS[0], 0.62, ROM_POS[2] + 1.05]} size="sm" tone="dim">
        0x000–0x03F，断电不丢
      </Label>

      {/* CPU */}
      <ChipBlock position={[CPU_POS[0], 0.35, CPU_POS[2]]} size={[1.8, 0.7, 1.8]} color={COLORS.world.cpu} glow={run?.ok && allLanded ? 0.9 : 0.4} />
      <Label position={[CPU_POS[0], 1.3, CPU_POS[2]]}>CPU</Label>
      <Label position={[CPU_POS[0], 0.75, CPU_POS[2] + 1.2]} size="sm" tone="cyan">
        PC = {jumpTo !== null ? hex(jumpTo) : '0x000'}
      </Label>
      {pick !== null || jumpTarget === null ? <GlowLine points={[[CPU_POS[0], 0.6, CPU_POS[2]], [ROM_POS[0], 0.6, ROM_POS[2]]]} color={COLORS.gold} width={2} intensity={pick === 'rom' ? 1 : 0.3} dashed={pick === null} /> : null}
      {jumpTarget ? <GlowLine points={[[CPU_POS[0], 0.8, CPU_POS[2]], [jumpTarget[0], 1.6, (CPU_POS[2] + jumpTarget[2]) / 2], [jumpTarget[0], 0.4, jumpTarget[2]]]} color={run?.ok ? COLORS.green : COLORS.coral} width={3} /> : null}
      {jumpTarget ? <PulseRing position={[jumpTarget[0], 0.05, jumpTarget[2]]} color={run?.ok ? COLORS.green : COLORS.coral} radius={0.6} trigger={state.bootTick} /> : null}

      {/* RAM */}
      <mesh position={[RAM_X0 + (ROW_SLOTS * SLOT) / 2 - SLOT / 2, 0.01, RAM_Z0 + 0.9]} rotation={[-Math.PI / 2, 0, 0]} onClick={autoPlaying ? undefined : () => dispatch({ type: 'pick', region: 'ram' })}>
        <planeGeometry args={[ROW_SLOTS * SLOT + 0.5, 2.9]} />
        <meshBasicMaterial color={pick === 'ram' ? COLORS.oxide2 : COLORS.oxide} transparent opacity={0.85} />
      </mesh>
      <InstancedCells cells={cells} size={SLOT} emissive={0.9} />
      {ROW_BASES.map((b) => {
        const p = slotPos(b);
        return (
          <Label key={b} position={[p[0] - 0.75, 0.2, p[2]]} size="sm" tone={b === cfg.loadAddr && state.round === 1 ? 'gold' : 'dim'}>
            <span className="mono">{hex(b)}</span>
          </Label>
        );
      })}
      <Label position={[RAM_X0 + 3.2, 0.5, RAM_Z0 + 2.45]} tone={pick === 'ram' ? 'gold' : 'default'}>
        RAM 主存{run ? '' : '：刚通电，空的'}
      </Label>

      {/* Disk */}
      <group position={[DISK_POS[0], 0, DISK_POS[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        {disk.map((sec) => {
          const a0 = (sec.index / DISK_SECTORS) * Math.PI * 2;
          const chosen = state.round === 1 && sec.index >= cfg.startSector && sec.index < cfg.startSector + cfg.sectorCount;
          return (
            <group key={sec.index} position={[0, 0, 0.12]}>
              <Arc from={a0 + 0.03} to={a0 + (Math.PI * 2) / DISK_SECTORS - 0.03} inner={0.55} outer={DISK_R} color={KIND_COLOR[sec.kind]} strength={chosen ? 1.5 : sec.kind === 'kernel' ? 0.6 : 0.3} />
            </group>
          );
        })}
      </group>
      <mesh position={[DISK_POS[0], 0.05, DISK_POS[2]]} onClick={autoPlaying ? undefined : () => dispatch({ type: 'pick', region: 'disk' })}>
        <cylinderGeometry args={[DISK_R + 0.15, DISK_R + 0.15, 0.1, 48]} />
        <meshStandardMaterial color={COLORS.oxide2} emissive={pick === 'disk' ? COLORS.gold : COLORS.oxide} emissiveIntensity={pick === 'disk' ? 0.4 : 0.1} metalness={0.7} roughness={0.3} />
      </mesh>
      {disk.map((sec) => (
        <Label key={`s${sec.index}`} position={sectorPos(sec.index, DISK_R + 0.75)} size="sm" tone={sec.kind === 'kernel' ? 'green' : 'dim'}>
          {sec.index} {sec.label}
        </Label>
      ))}
      <Label position={[DISK_POS[0], 0.9, DISK_POS[2] - DISK_R - 1.5]} tone={pick === 'disk' ? 'gold' : 'default'}>
        磁盘：操作系统存在这里
      </Label>

      {run ? <Flights run={run} tick={state.bootTick} onLanded={setLanded} /> : null}

      {run && allLanded ? (
        <Label position={[CPU_POS[0] + 0.2, 2.3, CPU_POS[2]]} tone={run.ok ? 'green' : 'coral'} size="lg">
          {run.ok ? `屏幕：${run.output}` : run.stage === 'copy' ? run.message : `屏幕：${run.output || '（没有输出）'}`}
        </Label>
      ) : null}
    </group>
  );
}
