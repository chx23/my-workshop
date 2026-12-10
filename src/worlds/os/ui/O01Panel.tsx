import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Button, Segmented } from '../../../platform/ui/kit.tsx';
import { ADDRESS_CHOICES, DISK_SECTORS, KERNEL_LOAD, REGION_NAMES, runBoot } from '../engine/boot.ts';
import { focusRound } from '../levels/common.ts';
import { O01_ROUNDS, REGIONS, type BootField, type O01Action, type O01State } from '../levels/O01.runtime.ts';
import { ChoiceCards, Note, OsDock, RoundPicker } from './OsKit.tsx';

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;

export function O01Panel({ state, dispatch, autoPlaying, grade }: LevelViewProps<O01State, O01Action>) {
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const run = state.booted ? runBoot(state.booted) : null;
  const set = (field: BootField) => (value: number) => !autoPlaying && dispatch({ type: 'set', field, value });
  const roundState = (i: number) => (failed === i ? 'fail' : (i === 0 ? state.pick !== null : state.booted !== null) ? 'done' : 'todo');
  return (
    <OsDock title="开机引导" testId="os-panel" actions={<span className="faint">ROM → 磁盘 → 内存 → 跳转</span>}>
      <RoundPicker testId="o01-rounds" value={state.round} disabled={autoPlaying} onChange={(index) => dispatch({ type: 'selectRound', index })} rounds={O01_ROUNDS.map((r, i) => ({ label: r.label, state: roundState(i) }))} />
      {state.round === 0 ? (
        <>
          <p className="os-q">刚按下电源，内存里还什么都没有。CPU 取第一条指令的地方是哪里？（也可以直接点舞台上的部件）</p>
          <ChoiceCards testId="o01-pick" value={state.pick} disabled={autoPlaying} onChange={(region) => dispatch({ type: 'pick', region })} options={REGIONS.map((r) => ({ value: r, label: REGION_NAMES[r] }))} />
        </>
      ) : (
        <>
          <p className="os-q">
            设置 ROM 里的引导程序：从磁盘哪几个扇区读内核、装到内存哪里、最后跳到哪里。内核文件头写着 <strong>链接地址 {hex(KERNEL_LOAD)}，入口 = 链接地址</strong>。
          </p>
          <div className="os-row">
            <span className="faint">起始扇区</span>
            <Segmented aria-label="起始扇区" value={state.cfg.startSector} onChange={set('startSector')} options={Array.from({ length: DISK_SECTORS }, (_, i) => ({ value: i, label: String(i), testId: `o01-start-${i}` }))} />
            <span className="faint">扇区数</span>
            <Segmented aria-label="扇区数" value={state.cfg.sectorCount} onChange={set('sectorCount')} options={Array.from({ length: 6 }, (_, i) => ({ value: i + 1, label: String(i + 1), testId: `o01-count-${i + 1}` }))} />
          </div>
          <div className="os-row">
            <span className="faint">装入地址</span>
            <Segmented aria-label="装入地址" value={state.cfg.loadAddr} onChange={set('loadAddr')} options={ADDRESS_CHOICES.map((a) => ({ value: a, label: hex(a), testId: `o01-load-${a}` }))} />
            <span className="faint">跳转到</span>
            <Segmented aria-label="跳转地址" value={state.cfg.entry} onChange={set('entry')} options={ADDRESS_CHOICES.map((a) => ({ value: a, label: hex(a), testId: `o01-entry-${a}` }))} />
            <span className="os-spacer" />
            <Button variant="default" size="sm" disabled={autoPlaying} data-testid="o01-boot" onClick={() => dispatch({ type: 'boot' })}>
              开机
            </Button>
          </div>
          {run ? (
            <Note tone={run.ok ? 'green' : 'coral'} testId="o01-result">
              {run.message}
            </Note>
          ) : (
            <Note>还没开机。设好以后按「开机」，看内核块飞进内存。</Note>
          )}
        </>
      )}
    </OsDock>
  );
}
