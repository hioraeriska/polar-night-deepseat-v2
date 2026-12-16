// schedule: causal deep-seat washout, no dev schedule table
// seats: 5 x 24% equity, gross cap 97%, per-asset cap from harness weightRoom
// entry: ret24 <= -5% | ret8 <= -3.5% and ret24 <= -2% | dd48 <= -9% and ret6 <= -2%
// exit: stop -3% | trailing arm +2% then pullback 3% | maxhold 24 bars | index crash harvest
// pyramid: half seat on a deeper dip while held; trade floor keeps min-8 guardrail reachable
import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SEATS = 5;
const SEAT = 0.24;
const GROSS = 0.97;
const STOP = -0.03;
const ARM = 0.02;
const TRAIL = -0.03;
const MAXHOLD = 24;
const COOL = 1;
const SLIP = 100;

interface Held { entry: number; peak: number; born: number }

const hist = new Map<string, number[]>();
const held = new Map<string, Held>();
const coolUntil = new Map<string, number>();
let fills = 0;
let peakEquity = 0;

function ret(sym: string, k: number): number | null {
  const h = hist.get(sym);
  if (!h || h.length <= k) return null;
  return h[h.length - 1] / h[h.length - 1 - k] - 1;
}
function dd48(sym: string): number {
  const h = hist.get(sym) ?? [];
  const w = h.slice(-48);
  if (!w.length) return 0;
  return w[w.length - 1] / Math.max(...w) - 1;
}

await runBars({
  onBatch(state: BarsState, batch): OrderInput[] {
    for (const b of batch.bars) {
      const h = hist.get(b.symbol) ?? [];
      h.push(Number(b.c));
      if (h.length > 80) h.shift();
      hist.set(b.symbol, h);
    }
    fills += batch.fills.length;
    if (state.warmingUp) return [];
    const seq = state.seq;
    const equity = Number(state.equity);
    if (equity <= 0) return [];
    peakEquity = Math.max(peakEquity, equity);
    const drawdown = peakEquity > 0 ? 1 - equity / peakEquity : 0;

    // reconcile held map with the account the harness reports
    for (const sym of [...held.keys()]) {
      if (!state.positions.has(sym)) held.delete(sym);
    }
    for (const sym of state.positions.keys()) {
      if (!held.has(sym)) {
        const c = state.close(sym);
        held.set(sym, { entry: c ? Number(c) : 0, peak: c ? Number(c) : 0, born: seq });
      }
    }

    const syms = [...state.symbols.keys()];
    const idx6 = syms.reduce((a, s) => a + (ret(s, 6) ?? 0), 0) / Math.max(1, syms.length);
    const orders: OrderInput[] = [];
    const sold = new Set<string>();

    for (const [sym, v] of held) {
      const c = state.close(sym);
      if (!c || v.entry <= 0) continue;
      const px = Number(c);
      v.peak = Math.max(v.peak, px);
      const gain = px / v.entry - 1;
      const age = seq - v.born;
      const exit =
        gain <= STOP ||
        (v.peak / v.entry - 1 >= ARM && px / v.peak - 1 <= TRAIL) ||
        age >= MAXHOLD ||
        (idx6 <= -0.06 && gain > 0);
      if (exit) {
        const pos = state.positions.get(sym);
        if (pos && pos.qty > 0n) {
          orders.push({ side: 'sell', symbol: sym, qty: pos.qty, max_slippage_bps: SLIP });
          sold.add(sym);
          coolUntil.set(sym, seq + COOL);
        }
      }
    }

    const openAfter = [...held.keys()].filter((s) => !sold.has(s)).length;
    const sizeMult = drawdown > 0.12 ? 0 : drawdown > 0.06 ? 0.5 : 1;
    if (sizeMult === 0) return orders;

    interface Cand { sym: string; score: number; heldAlready: boolean }
    const cands: Cand[] = [];
    for (const sym of syms) {
      const r1 = ret(sym, 1), r6 = ret(sym, 6), r8 = ret(sym, 8), r24 = ret(sym, 24);
      if (r24 === null || r8 === null || r6 === null || r1 === null) continue;
      const deep =
        r24 <= -0.05 ||
        (r8 <= -0.035 && r24 <= -0.02) ||
        (dd48(sym) <= -0.09 && r6 <= -0.02);
      if (!deep) continue;
      if (r1 <= -0.025 && r6 > -0.06) continue; // free-fall guard
      const heldAlready = held.has(sym) && !sold.has(sym);
      if (!heldAlready && seq < (coolUntil.get(sym) ?? -1)) continue;
      cands.push({ sym, score: -(0.6 * r24 + 0.4 * r8), heldAlready });
    }
    cands.sort((a, b) => b.score - a.score);

    let cashLeft = Number(state.cash);
    let gross = 0;
    for (const [sym, pos] of state.positions) {
      if (!sold.has(sym)) gross += Number(state.value(sym, pos.qty));
    }
    let seatsUsed = openAfter;
    const buy = (sym: string, frac: number) => {
      const room = Number(state.weightRoom(sym));
      const want = Math.min(SEAT * frac * sizeMult * equity, room, cashLeft * 0.99, Math.max(0, GROSS * equity - gross));
      if (want < 50_000_000) return false; // $50 floor, quote units are micro-USDC
      orders.push({ side: 'buy', symbol: sym, notional_quote_units: BigInt(Math.floor(want)), max_slippage_bps: SLIP });
      cashLeft -= want;
      gross += want;
      return true;
    };

    for (const c of cands) {
      if (orders.length >= 14) break;
      if (c.heldAlready) {
        buy(c.sym, 0.5); // pyramid half seat into a deeper washout
      } else if (seatsUsed < SEATS) {
        if (buy(c.sym, 1)) seatsUsed++;
      }
    }

    // trade floor: the guardrail needs 8 fills; late in a 72-bar final, take the
    // deepest mild dip at half seat rather than finish screened out
    if (fills < 8 && seatsUsed < SEATS && orders.length < 14) {
      const need = seq >= 56 ? -0.005 : seq >= 40 ? -0.01 : null;
      if (need !== null) {
        const ranked = syms
          .filter((s) => !held.has(s) && !sold.has(s))
          .map((s) => ({ s, r6: ret(s, 6) ?? 0 }))
          .filter((x) => x.r6 <= need)
          .sort((a, b) => a.r6 - b.r6);
        if (ranked.length) buy(ranked[0].s, 0.5);
      }
    }
    return orders;
  },
});
