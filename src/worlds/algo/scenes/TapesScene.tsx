import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { FILE_A, FILE_B, mergeDone, mergeOpen, mergeTakes, pointers, type MergeAction, type MergeState } from '../levels/mergeRuntime.ts';
import { Glide } from './common.tsx';

/*
 * Two input tapes run towards a pair of read heads; the output tape grows to the right. Each
 * record is one block: the record under each head is lit, and taking it sends the block
 * gliding onto the end of the output tape while its tape advances one record.
 */

const HEAD_X = -2.2;
const DX = 0.78;
const ROW_Z: [number, number] = [-1.4, -0.1];
const OUT_Z = 1.6;
const OUT_X0 = -3.2;

export function TapesScene({ state }: LevelViewProps<MergeState, MergeAction>) {
  const takes = mergeTakes().slice(0, state.takes.length);
  const outIndex = new Map<string, number>(takes.map((t, k) => [`${t.from}:${t.key}`, k]));
  const [pa, pb] = pointers(state.takes);
  const done = mergeDone(state);
  const files: [readonly number[], number][] = [
    [FILE_A, pa],
    [FILE_B, pb],
  ];
  const last = takes[takes.length - 1];
  const total = FILE_A.length + FILE_B.length;
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      {([0, 1] as const).map((f) => (
        <group key={f}>
          <ChipBlock position={[HEAD_X + 2.0, 0.03, ROW_Z[f]]} size={[5.4, 0.06, 0.8]} color={COLORS.oxide2} />
          <ChipBlock position={[HEAD_X, 1.2, ROW_Z[f]]} size={[0.74, 0.05, 0.74]} color={state.wrong === f ? COLORS.coral : COLORS.cyan} glow={state.wrong === f ? 1 : 0.4} opacity={0.55} />
          <Label position={[HEAD_X - 1.1, 0.3, ROW_Z[f]]} size="sm" tone="dim">
            文件 {f + 1}
          </Label>
        </group>
      ))}
      <ChipBlock position={[OUT_X0 + ((total - 1) * 0.72) / 2, 0.03, OUT_Z]} size={[total * 0.72 + 0.4, 0.06, 0.8]} color={COLORS.world.algo} glow={0.15} />
      <Label position={[OUT_X0 - 0.9, 0.3, OUT_Z]} size="sm" tone="dim">
        输出
      </Label>
      {files.map(([keys, p], f) =>
        keys.map((key, k) => {
          const out = outIndex.get(`${f}:${key}`);
          const taken = out !== undefined;
          const pos: V3 = taken ? [OUT_X0 + out * 0.72, 0.26, OUT_Z] : [HEAD_X + (k - p) * DX, 0.26, ROW_Z[f]];
          const underHead = !taken && k === p;
          return (
            <Glide key={`${f}:${key}`} to={pos} speed={5}>
              <ChipBlock position={[0, 0, 0]} size={[0.62, 0.4, 0.62]} color={taken ? (done ? COLORS.green : COLORS.world.algo) : underHead ? COLORS.gold : COLORS.ink3} glow={underHead ? 0.9 : taken ? 0.4 : 0.15} />
              <Label position={[0, 0.42, 0]} size="sm" tone={underHead ? 'gold' : 'default'}>
                <span className="mono">{key}</span>
              </Label>
            </Glide>
          );
        })
      )}
      {last ? <PulseRing position={[OUT_X0 + (takes.length - 1) * 0.72, 0.05, OUT_Z]} color={COLORS.gold} radius={0.5} trigger={state.takes.length} /> : null}
      <Label position={[0.4, 1.9, -1.6]} size="lg" tone={done ? 'green' : 'default'}>
        {!mergeOpen(state) ? '先预测要比较几次，再开始合并' : done ? '合并完成：一趟读完两个文件' : last && !last.compared ? '一个文件读完了：剩下的直接抄' : '比一比两个读头下的记录，小的先走'}
      </Label>
    </group>
  );
}
