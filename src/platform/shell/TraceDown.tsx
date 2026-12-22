import { useEffect, useMemo, useRef, useState } from 'react';
import { loadAdder } from '../../worlds/registry.ts';
import type { AppTrace } from '../apps.ts';
import { sfx } from '../audio/sfx.ts';
import { Button, Modal } from '../ui/kit.tsx';

type Probe = ReturnType<Awaited<ReturnType<typeof loadAdder>>['probe']>;
const LAYERS = ['一次运算', '处理器执行', '门电路复算'] as const;
const toSigned = (n: number) => (n << 16) >> 16;
const signed = (n: number) => (n < 0 ? `(${n})` : String(n));
const bits4 = (n: number) => n.toString(2).padStart(4, '0');

/**
 * 追到底: one real multiply–add from the player's own round, first as arithmetic, then as
 * instructions on the course CPU, then as four gate-level adders built from the lesson's own parts.
 */
export function TraceDown({ trace, onClose }: { trace: AppTrace; onClose: () => void }) {
  const [layer, setLayer] = useState(0);
  const [step, setStep] = useState(0);
  const [probe, setProbe] = useState<Probe | null>(null);
  useEffect(() => {
    let alive = true;
    void loadAdder().then((m) => alive && setProbe(m.probe(trace.add.a, trace.add.b)));
    return () => {
      alive = false;
    };
  }, [trace]);
  const last = trace.steps.length;
  const next = () => {
    sfx('tick');
    if (layer === 1 && step < last) setStep(step + 1);
    else setLayer(layer + 1);
  };
  const done = layer === 2;
  return (
    <Modal
      wide
      title="追到底：这台机器里的一次运算"
      onClose={onClose}
      actions={
        <div className="trace__foot">
          <p className="faint">{layer === 0 ? trace.note : layer === 1 ? '这是课里的 CS-RISC-16，真的在一条一条执行。' : '每一格都是 L04 的四位加法器，由与非门搭成。'}</p>
          {done ? (
            <Button variant="primary" onClick={onClose}>
              看完了
            </Button>
          ) : (
            <Button variant="primary" onClick={next} data-testid="trace-next">
              {layer === 0 ? '交给处理器' : step < last ? '执行下一条' : '交给门电路'}
            </Button>
          )}
        </div>
      }
    >
      <div className="trace" data-testid="trace-down" data-layer={layer}>
        <ol className="trace__layers">
          {LAYERS.map((name, i) => (
            <li key={name}>
              <button type="button" aria-current={layer === i ? 'step' : undefined} onClick={() => setLayer(i)}>
                {i + 1} {name}
              </button>
            </li>
          ))}
        </ol>
        {layer === 0 ? <Terms trace={trace} /> : layer === 1 ? <Machine trace={trace} step={step} /> : <Gates trace={trace} probe={probe} />}
      </div>
    </Modal>
  );
}

function Terms({ trace }: { trace: AppTrace }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { picture, terms } = trace;
  useEffect(() => {
    if (!picture || !ref.current) return;
    const c = ref.current.getContext('2d')!;
    const s = ref.current.width / picture.size;
    picture.values.forEach((v, i) => {
      const g = Math.round(14 + v * 226);
      c.fillStyle = `rgb(${g},${g},${Math.min(255, g + 8)})`;
      c.fillRect((i % picture.size) * s, Math.floor(i / picture.size) * s, s - 0.6, s - 0.6);
    });
    picture.marks.forEach((i, k) => {
      c.strokeStyle = k ? '#67dcf2' : '#ffce4d';
      c.lineWidth = 4;
      c.strokeRect((i % picture.size) * s - 3, Math.floor(i / picture.size) * s - 3, s + 5, s + 5);
    });
  }, [picture]);
  const [x1, w1, x2, w2] = terms.map((t) => t.value);
  return (
    <div className="trace__row">
      {picture ? <canvas ref={ref} width={336} height={336} className="trace__picture" role="img" aria-label={picture.label} /> : null}
      <div>
        <p>{trace.lead}</p>
        <dl className="trace__terms">
          {terms.map((t, i) => (
            <div key={i} data-k={i < 2 ? 1 : 2}>
              <dt>{t.name}</dt>
              <dd className="mono">{t.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mono trace__sum">
          {x1} × {signed(w1)} + {signed(x2)} × {signed(w2)} = {x1 * w1 + x2 * w2}
        </p>
      </div>
    </div>
  );
}

function Machine({ trace, step }: { trace: AppTrace; step: number }) {
  const now = step ? trace.steps[step - 1] : null;
  return (
    <div className="trace__row trace__row--machine">
      <ol className="trace__code mono">
        {trace.steps.map((s, i) => (
          <li key={i} data-state={i + 1 === step ? 'now' : i < step ? 'past' : 'next'}>
            {s.text}
          </li>
        ))}
      </ol>
      <dl className="trace__regs">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} data-hot={now?.wrote === i + 1}>
            <dt>R{i + 1}</dt>
            <dd className="mono" data-testid={`trace-r${i + 1}`}>
              {now ? now.regs[i + 1] : 0}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Gates({ trace, probe }: { trace: AppTrace; probe: Probe | null }) {
  const stages = useMemo(() => (probe ? [...probe.stages].reverse() : []), [probe]);
  if (!probe) return <p>正在接通门电路…</p>;
  const same = probe.sum === trace.add.sum;
  return (
    <div>
      <p>
        最后那条 ADD 要算 <span className="mono">{toSigned(trace.add.a)} + {signed(toSigned(trace.add.b))}</span>。写成 16 位补码，分成四段，进位从右往左传。
      </p>
      <div className="trace__gates mono">
        {stages.map((s, i) => (
          <div key={i} className="trace__stage">
            <span className="trace__carry" data-on={s.cout === 1}>
              进位 {s.cout}
            </span>
            <span>{bits4(s.a)}</span>
            <span>{bits4(s.b)}</span>
            <b>{bits4(s.sum)}</b>
          </div>
        ))}
      </div>
      <p data-testid="trace-check" data-same={same} className="trace__check">
        {same ? `门电路得到 ${toSigned(probe.sum)}，和处理器算的一样。` : `门电路得到 ${toSigned(probe.sum)}，和处理器的 ${toSigned(trace.add.sum)} 不同。`}
      </p>
    </div>
  );
}
