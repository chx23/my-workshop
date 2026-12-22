import type { Circuit, CircuitNode, ComponentLibrary, Port } from '../../engine/contracts.ts';
import { getPorts } from '../../engine/ports.ts';

/*
 * Where everything sits on a wired board, as plain numbers (no three.js, so it unit-tests in node).
 *
 * Signals run away from the player: switches along the front edge (+z), lamps along the back edge.
 * The editor's columns become rows of chips; between two rows lies a channel, and every wire is a
 * neatly bent lead: along its own column, across in a channel lane, and in to the pin.
 */

export type P3 = readonly [number, number, number];

export interface PinSpot {
  readonly node: string;
  readonly port: string;
  readonly label: string;
  readonly bits: number;
  readonly out: boolean;
  readonly x: number;
  readonly z: number;
}

export interface PartSpot {
  readonly node: CircuitNode;
  readonly ports: { readonly inputs: readonly Port[]; readonly outputs: readonly Port[] };
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly d: number;
  readonly row: number;
  readonly pins: readonly PinSpot[];
}

export interface Lead {
  readonly id: string;
  /** Leads that leave the same pin share a net, and their first stretch. */
  readonly net: string;
  readonly source: string;
  readonly sourceHandle: string;
  readonly target: string;
  readonly targetHandle: string;
  readonly bits: number;
  /** Corners in the board plane: [x, z]. */
  readonly corners: readonly (readonly [number, number])[];
  readonly length: number;
}

export interface BoardPlan {
  readonly width: number;
  readonly depth: number;
  readonly parts: readonly PartSpot[];
  readonly inputs: readonly PartSpot[];
  readonly outputs: readonly PartSpot[];
  readonly leads: readonly Lead[];
  readonly pins: readonly PinSpot[];
  readonly rowZ: readonly number[];
}

export interface PlanOptions {
  readonly width: number;
  readonly depth: number;
  /** Fixed sockets, used by the main board. Rows count from the front. */
  readonly socket?: (node: CircuitNode) => { readonly row: number; readonly x: number; readonly w?: number; readonly d?: number } | null;
  /** Depth kept for each row of sockets, filled or not, so nothing moves as the board fills up. */
  readonly sockets?: readonly number[];
}

export const PIN_PITCH = 0.44;
const LANE = 0.15;
const PADS = 0.42;
const COLUMN_GAP = 90;
const EPS = 1e-6;

const SHORT: Record<string, string> = {
  mux1: '选择器', mux4: '4 位选择器', mux8: '8 位选择器', mux16: '16 位选择器',
  adder4: '4 位加法器', adder8: '8 位加法器', increment8: '加一器',
  register2: '寄存器', register4: '4 位寄存器', register8: '8 位寄存器', register16: '16 位寄存器',
  predecode: '译码器', phase: '拍计数器', controller: '控制器', datapath: '数据通路', pc: '程序计数器',
};
const GATE: Record<string, string> = { NAND: '与非', NOT: '非', AND: '与', OR: '或', XOR: '异或', XNOR: '同或', SPLIT: '拆', JOIN: '拼', DFF: '触发器', RAM: 'RAM', ROM: 'ROM' };

const ENGLISH: Record<string, string> = { CU: '控制器', Phase: '拍计数器', PhaseFSM: '拍计数器', Datapath: '数据通路' };

/** What is printed on the package. */
export function chipName(n: CircuitNode): string {
  if (n.type === 'INPUT' || n.type === 'OUTPUT') return n.id;
  if (n.type === 'CONST') return String(n.value ?? 0);
  // the reference machine is labelled in English; the bench is not
  if (n.alias) return ENGLISH[n.alias] ?? n.alias;
  if (n.type === 'COMPONENT') return SHORT[/^teaching-(\w+)@/.exec(n.componentKey ?? '')?.[1] ?? ''] ?? n.label;
  return GATE[n.type] ?? n.type;
}

/** Width of a line of text whose Engraving height is 1. */
export function textWidth(text: string): number {
  let w = 0;
  for (const c of text) w += c.charCodeAt(0) > 0x2e80 ? 0.74 : c === ' ' ? 0.2 : 0.46;
  return w;
}

/** Usual height of a name on a package. */
export const NAME_H = 0.54;

/** Parts that keep a value have a window on the package, so they are deeper. */
export const isModule = (n: CircuitNode) => n.type === 'COMPONENT' || n.type === 'DFF' || n.type === 'RAM' || n.type === 'ROM';

function chipSize(n: CircuitNode, ports: PartSpot['ports'], name: string): [number, number] {
  const pins = Math.max(ports.inputs.length, ports.outputs.length);
  // short names get the room to be printed large, which the far rows need
  const text = textWidth(name);
  const w = Math.max(isModule(n) ? 1.7 : 0.94, pins * PIN_PITCH + 0.28, text * (text > 3 ? 0.79 : 0.86) + 0.1);
  return [w, isModule(n) ? 1.3 : 0.86];
}

export function inputWidth(bits: number): number {
  return bits === 1 ? 1.16 : Math.max(1.3, bits * 0.33 + 0.36);
}
export function outputWidth(name: string, bits: number): number {
  return Math.max(1.35, textWidth(name) * 0.56 + 0.4, bits > 1 ? Math.min(3.2, 0.9 + bits * 0.2) : 0);
}

/** Puts items as close to where they want to be as their widths allow, inside ±span/2, keeping their order. */
export function spread(items: readonly { readonly want: number; readonly w: number }[], span: number, gap: number): number[] {
  const n = items.length;
  if (!n) return [];
  const total = items.reduce((s, i) => s + i.w, 0) + gap * (n - 1);
  const g = total > span ? Math.max(0.04, gap - (total - span) / Math.max(1, n - 1)) : gap;
  const left: number[] = [];
  let edge = -span / 2;
  for (const it of items) {
    const x = Math.max(it.want, edge + it.w / 2);
    left.push(x);
    edge = x + it.w / 2 + g;
  }
  const right: number[] = new Array(n);
  edge = span / 2;
  for (let i = n - 1; i >= 0; i -= 1) {
    const it = items[i];
    const x = Math.min(Math.min(it.want, edge - it.w / 2), left[i]);
    right[i] = x;
    edge = x - it.w / 2 - g;
  }
  // `right` never moves a part past the right edge; a second sweep repairs what it pushed off the left
  edge = -span / 2;
  return right.map((x, i) => {
    const p = Math.max((x + Math.min(left[i], span / 2 - items[i].w / 2)) / 2, edge + items[i].w / 2);
    edge = p + items[i].w / 2 + g;
    return p;
  });
}

/** Evenly spread along an edge in the given order, no farther apart than they need. */
export function lineUp(widths: readonly number[], span: number, most = 1.5): number[] {
  const total = widths.reduce((s, w) => s + w, 0);
  const gap = widths.length > 1 ? Math.max(0.05, Math.min(most, (span - total) / (widths.length - 1))) : 0;
  let x = -(total + gap * (widths.length - 1)) / 2;
  return widths.map((w) => {
    const at = x + w / 2;
    x += w + gap;
    return at;
  });
}

interface Draft {
  node: CircuitNode;
  ports: PartSpot['ports'];
  name: string;
  w: number;
  d: number;
  x: number;
  row: number;
}

const pinX = (p: { x: number; w: number }, i: number, n: number) => p.x + (i - (n - 1) / 2) * Math.min(PIN_PITCH, (p.w - 0.2) / n);

export function planBoard(circuit: Circuit, library: ComponentLibrary, { width, depth, socket, sockets = [] }: PlanOptions): BoardPlan {
  const drafts = circuit.nodes.map((node): Draft => {
    let ports: PartSpot['ports'];
    try {
      ports = getPorts(node, library);
    } catch {
      ports = { inputs: [], outputs: [] };
    }
    const name = chipName(node);
    const [w, d] = chipSize(node, ports, name);
    return { node, ports, name, w, d, x: 0, row: 0 };
  });
  const byY = (a: Draft, b: Draft) => a.node.position.y - b.node.position.y || a.node.position.x - b.node.position.x;
  const ins = drafts.filter((p) => p.node.type === 'INPUT').sort(byY);
  const outs = drafts.filter((p) => p.node.type === 'OUTPUT').sort(byY);
  const parts = drafts.filter((p) => p.node.type !== 'INPUT' && p.node.type !== 'OUTPUT');

  for (const p of ins) p.w = inputWidth(p.node.bits ?? 1);
  lineUp(ins.map((p) => p.w), width).forEach((x, i) => (ins[i].x = x));
  // many outputs share the readout panel in two decks; their pins alternate along the edge
  for (const p of outs) p.w = outs.length > 5 ? (width - 0.4) / outs.length : outputWidth(p.name, p.node.bits ?? 1);
  lineUp(outs.map((p) => p.w), width, outs.length > 5 ? 0 : 0.6).forEach((x, i) => (outs[i].x = x));

  /* rows */
  // Placement follows the editor only. It never looks at the wires, so chips hold still while the player connects them.
  const ys = parts.map((p) => p.node.position.y);
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const want = (p: Draft) => (hi - lo < 1 ? 0 : ((p.node.position.y - lo) / (hi - lo) - 0.5) * (width - 3));
  let rows: Draft[][] = [];
  if (socket) {
    const glue: Draft[] = [];
    for (const p of parts) {
      const s = socket(p.node);
      if (!s) {
        p.w = Math.min(p.w, 1.3);
        glue.push(p);
        continue;
      }
      p.x = s.x;
      p.w = Math.max(s.w ?? 0, p.w);
      p.d = s.d ?? p.d;
      (rows[s.row] ??= []).push(p);
    }
    glue.sort((a, b) => a.node.position.x - b.node.position.x || byY(a, b));
    const extra: Draft[][] = [];
    let room = 0;
    for (const p of glue) {
      if (room < p.w) {
        extra.push([]);
        room = width - 0.4;
      }
      extra[extra.length - 1].push(p);
      room -= p.w + 0.04;
    }
    for (const r of extra) {
      spread(r.map((p, i) => ({ want: (i - (r.length - 1) / 2) * 1.05, w: p.w })), width - 0.4, 0.12).forEach((x, i) => (r[i].x = x));
    }
    // small gates take the front, in one row until they need two
    rows = [...(extra.length ? extra : [[]]), ...Array.from({ length: Math.max(rows.length, sockets.length) }, (_, i) => rows[i] ?? [])];
  } else {
    const columns: Draft[][] = [];
    let start = -Infinity;
    for (const p of [...parts].sort((a, b) => a.node.position.x - b.node.position.x)) {
      if (p.node.position.x - start > COLUMN_GAP) {
        columns.push([]);
        start = p.node.position.x;
      }
      columns[columns.length - 1].push(p);
    }
    for (const col of columns) {
      col.sort(byY);
      const total = col.reduce((s, p) => s + p.w + 0.24, 0);
      const decks = Math.max(1, Math.ceil(total / width));
      for (let k = 0; k < decks; k += 1) rows.push(col.filter((_, i) => i % decks === k));
    }
    // more rows than the board has depth for: neighbours that fit side by side share one, the shortest first
    while (rows.length > depth / 1.6) {
      const span = rows.slice(1).map((r, i) => [...rows[i], ...r].reduce((s, p) => s + p.w + 0.24, 0));
      const k = span.indexOf(Math.min(...span));
      if (span[k] > width - 0.3) break;
      rows.splice(k, 2, [...rows[k], ...rows[k + 1]].sort(byY));
    }
    for (const r of rows) {
      // the editor lines its columns up along one edge; on the board a short row moves towards the middle
      const mean = r.reduce((s, p) => s + want(p), 0) / r.length;
      spread(r.map((p) => ({ want: want(p) - mean * 0.75, w: p.w })), width - 0.3, 0.34).forEach((x, i) => (r[i].x = x));
    }
  }
  rows.forEach((r, i) => r.forEach((p) => (p.row = i)));
  const R = rows.length;
  ins.forEach((p) => (p.row = -1));
  outs.forEach((p) => (p.row = R));

  /* nets, trunks and channel lanes: only x and row order matter here */
  const at = new Map(drafts.map((p) => [p.node.id, p]));
  const xOut = (p: Draft, port: string) => pinX(p, p.ports.outputs.findIndex((o) => o.id === port), Math.max(1, p.ports.outputs.length));
  const xIn = (p: Draft, port: string) => pinX(p, p.ports.inputs.findIndex((o) => o.id === port), Math.max(1, p.ports.inputs.length));
  const wires = circuit.wires.filter((w) => at.get(w.source)?.ports.outputs.some((p) => p.id === w.sourceHandle) && at.get(w.target)?.ports.inputs.some((p) => p.id === w.targetHandle));

  // every pin column in the rows a trunk crosses is taken, and so is every trunk laid before
  const pinCols: { x: number; row: number; out: boolean; key: string }[] = drafts.flatMap((p) => [
    ...p.ports.inputs.map((o, i) => ({ x: pinX(p, i, p.ports.inputs.length), row: p.row, out: false, key: `${p.node.id}:${o.id}` })),
    ...p.ports.outputs.map((o, i) => ({ x: pinX(p, i, p.ports.outputs.length), row: p.row, out: true, key: `${p.node.id}:${o.id}` })),
  ]);
  const trunks: { x: number; from: number; to: number; net: string }[] = [];
  const trunkOf = new Map<string, number>();
  const nets = new Map<string, typeof wires>();
  for (const w of wires) nets.set(`${w.source}:${w.sourceHandle}`, [...(nets.get(`${w.source}:${w.sourceHandle}`) ?? []), w]);
  const layTrunk = (net: string, key: string, xs: number, xt: number, from: number, to: number) => {
    let best = xs;
    let cost = Infinity;
    for (let k = 0; k <= 40; k += 1) {
      for (const s of k ? [-1, 1] : [1]) {
        const x = xs + s * k * LANE;
        if (Math.abs(x) > width / 2 - 0.08) continue;
        let c = k * 0.16 + Math.abs(x - xt) * 0.04;
        for (const t of trunks) if (t.net !== net && Math.abs(t.x - x) < LANE * 0.9 && t.from <= to && from <= t.to) c += 9;
        for (const p of pinCols) {
          if (Math.abs(p.x - x) > 0.12 || p.key === net) continue;
          if (p.row >= from && p.row <= to) c += 3;
          else if ((p.row === from - 1 && p.out) || (p.row === to + 1 && !p.out && Math.abs(xt - p.x) > 0.02)) c += 2;
        }
        for (let r = from; r <= to; r += 1) if (rows[r]?.some((p) => Math.abs(p.x - x) < p.w / 2 + 0.05)) c += 0.5;
        if (c < cost - EPS) {
          cost = c;
          best = x;
        }
      }
    }
    trunks.push({ x: best, from, to, net });
    trunkOf.set(key, best);
  };
  for (const [net, group] of nets) {
    const src = at.get(group[0].source)!;
    const xs = xOut(src, group[0].sourceHandle);
    const ahead = group.map((w) => at.get(w.target)!).filter((t) => t.row > src.row + 1);
    const back = group.map((w) => at.get(w.target)!).filter((t) => t.row <= src.row);
    if (ahead.length) layTrunk(net, `${net}>`, xs, ahead[0].x, src.row + 1, Math.max(...ahead.map((t) => t.row)) - 1);
    if (back.length) layTrunk(net, `${net}<`, xs, back[0].x, Math.min(...back.map((t) => t.row)), src.row);
  }

  interface Run { net: string; lo: number; hi: number; front: number[]; back: number[] }
  const channels: Run[][] = Array.from({ length: R + 1 }, () => []);
  /** A stretch across channel `k`, met by the lead from its front side at `a` and left towards the back at `b` (or the other way round). */
  const run = (k: number, net: string, a: number, b: number, forward: readonly [boolean, boolean]) => {
    if (Math.abs(a - b) < 0.02) return;
    let own = channels[k].find((r) => r.net === net);
    if (!own) channels[k].push((own = { net, lo: a, hi: a, front: [], back: [] }));
    own.lo = Math.min(own.lo, a, b);
    own.hi = Math.max(own.hi, a, b);
    (forward[0] ? own.front : own.back).push(a);
    (forward[1] ? own.back : own.front).push(b);
  };
  const routes = wires.map((w) => {
    const net = `${w.source}:${w.sourceHandle}`;
    const s = at.get(w.source)!;
    const t = at.get(w.target)!;
    const xs = xOut(s, w.sourceHandle);
    const xt = xIn(t, w.targetHandle);
    const next = t.row === s.row + 1;
    const xv = next ? xs : trunkOf.get(t.row > s.row ? `${net}>` : `${net}<`)!;
    const ahead = t.row > s.row;
    // into the first channel from the front; a returning lead leaves it, and enters the last one, from the back
    if (!next) run(s.row + 1, net, xs, xv, [true, ahead]);
    run(t.row, net, xv, xt, [ahead, true]);
    return { w, net, s, t, xs, xt, xv, next };
  });
  const lanes = channels.map((runs) => {
    const laneOf = new Map<string, number>();
    const ends: number[] = [];
    for (const r of [...runs].sort((a, b) => a.lo - b.lo || b.hi - a.hi)) {
      let k = ends.findIndex((e) => e < r.lo - 0.12);
      if (k < 0) k = ends.length;
      ends[k] = r.hi;
      laneOf.set(r.net, k);
    }
    // two leads may share a column on opposite sides of a channel: turn the one from the front off first
    const clashes = () => {
      let n = 0;
      for (const a of runs) for (const b of runs) {
        if (a === b || laneOf.get(a.net)! < laneOf.get(b.net)!) continue;
        for (const x of a.front) if (b.back.some((y) => Math.abs(x - y) < 0.1)) n += 1;
      }
      return n;
    };
    let left = clashes();
    for (let pass = 0; pass < 4 && left; pass += 1) {
      for (let i = 0; i < ends.length; i += 1) for (let j = i + 1; j < ends.length; j += 1) {
        const swap = () => laneOf.forEach((k, net) => laneOf.set(net, k === i ? j : k === j ? i : k));
        swap();
        const now = clashes();
        if (now < left) left = now;
        else swap();
      }
    }
    return { laneOf, count: ends.length };
  });

  /* depth: rows and channels share the board; spare room goes to the channels */
  const rowD = rows.map((r, i) => Math.max(0.5, sockets[i - (rows.length - sockets.length)] ?? 0, ...r.map((p) => p.d)));
  // a channel never gets narrower than its two rows of pads; everything else gives way on a crowded board
  const laneD = lanes.map((l) => 0.12 + Math.max(0, l.count - 1) * LANE);
  const fixed = PADS * (R + 1);
  const soft = rowD.reduce((a, b) => a + b, 0) + laneD.reduce((a, b) => a + b, 0);
  const squeeze = Math.min(1, (depth - fixed) / soft);
  // equal channels while they are wide enough, so a new lead does not shift the rows
  const even = (depth - rowD.reduce((a, b) => a + b, 0)) / (R + 1);
  const roomy = even >= PADS + Math.max(...laneD);
  const spare = Math.max(0, depth - fixed - soft) / (R + 1);
  let z = depth / 2;
  const chan: { front: number; back: number }[] = [];
  const rowZ: number[] = [];
  for (let k = 0; k <= R; k += 1) {
    const h = roomy ? even : PADS + laneD[k] * squeeze + spare;
    chan.push({ front: z, back: z - h });
    z -= h;
    if (k < R) {
      rowZ.push(z - (rowD[k] * squeeze) / 2);
      z -= rowD[k] * squeeze;
    }
  }
  const laneZ = (k: number, net: string) => {
    const l = lanes[k];
    const i = l.laneOf.get(net) ?? 0;
    const { front, back } = chan[k];
    const mid = (front + back) / 2;
    const step = Math.min(0.24, (front - back - 0.3) / Math.max(1, l.count));
    return mid + ((l.count - 1) / 2 - i) * step;
  };

  const edge = depth / 2;
  const zOf = (p: Draft) => (p.row < 0 ? edge : p.row >= R ? -edge : rowZ[p.row]);
  const place = (p: Draft): PartSpot => {
    const zc = zOf(p);
    const d = p.d * squeeze;
    const port = p.row < 0 || p.row >= R ? 0 : d / 2 + 0.1;
    return {
      node: p.node, ports: p.ports, name: p.name, x: p.x, z: zc, w: p.w, d, row: p.row,
      pins: [
        ...p.ports.inputs.map((o, i): PinSpot => ({ node: p.node.id, port: o.id, label: o.label, bits: o.bits, out: false, x: pinX(p, i, p.ports.inputs.length), z: zc + port })),
        ...p.ports.outputs.map((o, i): PinSpot => ({ node: p.node.id, port: o.id, label: o.label, bits: o.bits, out: true, x: pinX(p, i, p.ports.outputs.length), z: zc - port })),
      ],
    };
  };
  const placed = new Map(drafts.map((p) => [p.node.id, place(p)]));
  const leads = routes.map(({ w, net, s, t, xs, xt, xv, next }): Lead => {
    const from = placed.get(s.node.id)!.pins.find((p) => p.out && p.port === w.sourceHandle)!;
    const to = placed.get(t.node.id)!.pins.find((p) => !p.out && p.port === w.targetHandle)!;
    const c: [number, number][] = [[xs, from.z]];
    if (!next && Math.abs(xv - xs) > 0.02) {
      const l = laneZ(s.row + 1, net);
      c.push([xs, l], [xv, l]);
    }
    if (Math.abs(xt - xv) > 0.02) {
      const l = laneZ(t.row, net);
      c.push([xv, l], [xt, l]);
    }
    c.push([xt, to.z]);
    const corners = c.filter((p, i) => i === 0 || Math.hypot(p[0] - c[i - 1][0], p[1] - c[i - 1][1]) > 1e-4);
    let length = 0;
    for (let i = 1; i < corners.length; i += 1) length += Math.hypot(corners[i][0] - corners[i - 1][0], corners[i][1] - corners[i - 1][1]);
    return { id: w.id, net, source: w.source, sourceHandle: w.sourceHandle, target: w.target, targetHandle: w.targetHandle, bits: from.bits, corners, length };
  });
  const pick = (list: Draft[]) => list.map((p) => placed.get(p.node.id)!);
  return { width, depth, parts: pick(parts), inputs: pick(ins), outputs: pick(outs), leads, pins: [...placed.values()].flatMap((p) => p.pins), rowZ };
}

/* ---------------- lead geometry ---------------- */

const LOW = 0.075;
const HIGH = 0.19;

/**
 * Bends the corners of a lead. Stretches that run across the board ride above those that run along
 * it, so crossing leads read as crossing, not as joined.
 */
export function bendLead(corners: Lead['corners'], radius = 0.13, low = LOW, high = HIGH): P3[] {
  const n = corners.length;
  const out: P3[] = [];
  const level = (i: number) => (Math.abs(corners[i + 1][1] - corners[i][1]) < 1e-4 ? high : low);
  out.push([corners[0][0], n > 1 ? level(0) : low, corners[0][1]]);
  for (let i = 1; i < n - 1; i += 1) {
    const [ax, az] = corners[i - 1];
    const [bx, bz] = corners[i];
    const [cx, cz] = corners[i + 1];
    const la = Math.hypot(bx - ax, bz - az);
    const lb = Math.hypot(cx - bx, cz - bz);
    const r = Math.min(radius, la * 0.48, lb * 0.48);
    const p = [bx + ((ax - bx) / la) * r, bz + ((az - bz) / la) * r];
    const q = [bx + ((cx - bx) / lb) * r, bz + ((cz - bz) / lb) * r];
    const [y0, y1] = [level(i - 1), level(i)];
    for (let k = 0; k <= 4; k += 1) {
      const t = k / 4;
      const u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * bx + t * t * q[0], y0 + (y1 - y0) * t, u * u * p[1] + 2 * u * t * bz + t * t * q[1]]);
    }
  }
  if (n > 1) out.push([corners[n - 1][0], level(n - 2), corners[n - 1][1]]);
  return out;
}

export interface LeadBuffers {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Distance from the source pin, for the travelling front. */
  readonly along: Float32Array;
  readonly index: Uint32Array;
  readonly ranges: readonly { readonly first: number; readonly count: number }[];
}

const SIDES = 7;

/** All leads of one board as a single mesh. `flat` turns round wire into copper track. */
export function buildLeads(leads: readonly Lead[], flat = false): LeadBuffers {
  const paths = leads.map((l) => (flat ? bendLead(l.corners, 0.1, 0.022, 0.034) : bendLead(l.corners)));
  const verts = paths.reduce((s, p) => s + p.length * SIDES, 0);
  const quads = paths.reduce((s, p) => s + (p.length - 1) * SIDES, 0);
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const along = new Float32Array(verts);
  const index = new Uint32Array(quads * 6);
  const ranges: { first: number; count: number }[] = [];
  let v = 0;
  let k = 0;
  paths.forEach((path, li) => {
    const bus = leads[li].bits > 1;
    const a = flat ? (bus ? 0.062 : 0.036) : bus ? 0.07 : 0.05;
    const b = flat ? 0.014 : a;
    const first = v;
    let walked = 0;
    path.forEach((p, i) => {
      const prev = path[Math.max(0, i - 1)];
      const next = path[Math.min(path.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[2] - prev[2];
      const len = Math.hypot(dx, dz) || 1;
      const [sx, sz] = [-dz / len, dx / len];
      if (i > 0) walked += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
      for (let s = 0; s < SIDES; s += 1) {
        const t = (s / SIDES) * Math.PI * 2;
        const [c, y] = [Math.cos(t), Math.sin(t)];
        position.set([p[0] + sx * c * a, p[1] + y * b, p[2] + sz * c * a], v * 3);
        const nl = Math.hypot(c / a, y / b);
        normal.set([(sx * c) / a / nl, y / b / nl, (sz * c) / a / nl], v * 3);
        along[v] = walked;
        v += 1;
      }
      if (i === 0) return;
      for (let s = 0; s < SIDES; s += 1) {
        const n = (s + 1) % SIDES;
        const [a0, a1, b0, b1] = [v - 2 * SIDES + s, v - 2 * SIDES + n, v - SIDES + s, v - SIDES + n];
        index.set([a0, b0, a1, b0, b1, a1], k);
        k += 6;
      }
    });
    ranges.push({ first, count: v - first });
  });
  return { position, normal, along, index, ranges };
}

export function fillPerLead(target: Float32Array, ranges: LeadBuffers['ranges'], values: readonly number[]): void {
  ranges.forEach((r, i) => target.fill(values[i] ?? 0, r.first, r.first + r.count));
}
