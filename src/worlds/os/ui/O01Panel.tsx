import { useEffect, useState } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { ADDRESS_CHOICES, DISK_SECTORS, KERNEL_LOAD, powerOn, REGION_NAMES, runBoot } from '../engine/boot.ts';
import { focusRound } from '../levels/common.ts';
import { bootLength } from '../scenes/pc/pcMath.ts';
import { O01_ROUNDS, REGIONS, type BootField, type O01Action, type O01State } from '../levels/O01.runtime.ts';
import { ChoiceCards, Note, OsStrip, RoundPicker } from './OsKit.tsx';

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;
const FIELDS: readonly { field: BootField; label: string; name: string; test: string; values: readonly number[]; show: (v: number) => string }[] = [
  { field: 'startSector', label: '起始扇区', name: '起始扇区', test: 'o01-start', values: Array.from({ length: DISK_SECTORS }, (_, i) => i), show: String },
  { field: 'sectorCount', label: '扇区数', name: '扇区数', test: 'o01-count', values: [1, 2, 3, 4, 5, 6], show: String },
  { field: 'loadAddr', label: '装到', name: '装入地址', test: 'o01-load', values: ADDRESS_CHOICES, show: hex },
  { field: 'entry', label: '跳到', name: '跳转地址', test: 'o01-entry', values: ADDRESS_CHOICES, show: hex },
];

export function O01Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O01State, O01Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const run = state.booted ? runBoot(state.booted) : null;
  const first = powerOn();
  // the verdict waits until the machine on the stage has got that far
  const [told, setTold] = useState(state.bootTick);
  const wait = run && !stageBridge.motionReduced() ? bootLength(run) * 1000 : 0;
  useEffect(() => {
    const id = window.setTimeout(() => setTold(state.bootTick), wait);
    return () => window.clearTimeout(id);
  }, [state.bootTick, wait]);
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 0 ? state.pick !== null : state.booted !== null) ? 'done' : 'todo');
  const rounds = <RoundPicker testId="o01-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O01_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />;
  if (state.round === 0)
    return (
      <OsStrip label="开机引导：精确控制" testId="os-panel">
        <div className="os-row">
          {rounds}
          <p className="os-q">第一条指令从哪里取？</p>
          <ChoiceCards testId="o01-pick" value={state.pick} disabled={autoPlaying} onChange={(region) => dispatch({ type: 'pick', region })} options={REGIONS.map((r) => ({ value: r, label: REGION_NAMES[r] }))} />
          {state.pick !== null ? (
            <Note tone={state.pick === first.firstFetchFrom ? 'green' : 'coral'}>
              PC 复位为 {hex(first.pc)}，那里是{REGION_NAMES[first.firstFetchFrom]}
            </Note>
          ) : null}
        </div>
      </OsStrip>
    );
  return (
    <OsStrip label="开机引导：精确控制" testId="os-panel">
      <div className="os-row">
        {rounds}
        {run && told !== state.bootTick ? (
          <Note>正在开机……</Note>
        ) : run ? (
          <Note tone={run.ok ? 'green' : 'coral'} testId="o01-result">
            {run.message}
          </Note>
        ) : (
          <Note>内核文件头写着：装在 {hex(KERNEL_LOAD)}，入口也是 {hex(KERNEL_LOAD)}。</Note>
        )}
        <span className="os-spacer" />
        <Button size="sm" disabled={autoPlaying} data-testid="o01-boot" onClick={() => dispatch({ type: 'boot' })}>
          开机
        </Button>
      </div>
      <div className="os-row">
        {FIELDS.map((f) => (
          <span key={f.field} className="os-field">
            {f.label}
            <Segmented aria-label={f.name} value={state.cfg[f.field]} onChange={(value: number) => !autoPlaying && dispatch({ type: 'set', field: f.field, value })} options={f.values.map((v) => ({ value: v, label: f.show(v), testId: `${f.test}-${v}` }))} />
          </span>
        ))}
      </div>
    </OsStrip>
  );
}
