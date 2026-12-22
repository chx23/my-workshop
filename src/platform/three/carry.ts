import { create } from 'zustand';
import type { KeepsakeSpot } from '../contracts.ts';
import type { RelicKind } from '../relics.ts';

/** The keepsake as the next chapter will show it. */
export interface Load {
  readonly kind: RelicKind;
  readonly data: unknown;
  readonly name: string;
  readonly own: boolean;
}

/**
 * One keepsake on its way from the bench it was made on to the bench it is needed on. It stays in
 * sight, whole, while the picture of the old room falls apart behind it.
 *
 *   empty ─ offer ─▶ offered ─ prepared ─▶ ready ─ take ─▶ held ─ put ─▶ down ─ landed ─▶ empty
 *
 * Nothing waits for it: whoever leaves before it is ready travels as before, without it.
 */
export type Hand = 'empty' | 'offered' | 'ready' | 'held' | 'down';
interface Carrying {
  readonly hand: Hand;
  readonly load: Load | null;
  /** Where it stood, and once `down`, where it goes. */
  readonly spot: KeepsakeSpot | null;
  /** Counts the offers: each is prepared anew. */
  readonly turn: number;
}
const EMPTY: Omit<Carrying, 'turn'> = { hand: 'empty', load: null, spot: null };
export const useCarry = create<Carrying>(() => ({ ...EMPTY, turn: 0 }));
const now = useCarry.getState;
const same = (a: Load, b: Load) => a.kind === b.kind && a.own === b.own && a.name === b.name && JSON.stringify(a.data) === JSON.stringify(b.data);

export const carry = {
  /** The closing scene shows what will be taken along. Returns a withdrawal, void once it is in hand. */
  offer(load: Load, spot: KeepsakeSpot): () => void {
    if (now().hand === 'held' || now().hand === 'down') return () => undefined;
    useCarry.setState((s) => ({ hand: 'offered', load, spot, turn: s.turn + 1 }));
    return () => {
      if (now().load === load && (now().hand === 'offered' || now().hand === 'ready')) useCarry.setState(EMPTY);
    };
  },
  /** Shaders and pictures are on the graphics card. */
  prepared(load: Load): void {
    if (now().hand === 'offered' && now().load === load) useCarry.setState({ hand: 'ready' });
  },
  take(): boolean {
    if (now().hand !== 'ready') return false;
    useCarry.setState({ hand: 'held' });
    return true;
  },
  /** The next bench. Anything but the very thing it expects is let go of. */
  put(load: Load | null, spot: KeepsakeSpot | undefined): void {
    const { hand, load: held } = now();
    if (hand !== 'held' && hand !== 'down') return;
    if (held && load && spot && same(held, load)) useCarry.setState({ hand: 'down', spot });
    else useCarry.setState(EMPTY);
  },
  /** It stands where it should, or the journey was called off: the one on the bench is seen again. */
  landed(): void {
    useCarry.setState(EMPTY);
  },
};
/** While it travels, the ones standing on either bench are not to be seen. */
export const travelling = (s: Carrying): boolean => s.hand === 'held' || s.hand === 'down';
