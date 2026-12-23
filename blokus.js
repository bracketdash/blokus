/* Two-player Blokus rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * A state is { b, h, l, w }:
 *   b  the 14 × 14 board, 196 characters, row by row from the top: "1" or "2" for whose piece is there,
 *      "." empty
 *   h  the pieces each side has left, as bits: bit k is PIECES[k]
 *   l  the last piece each side put down, or -1
 *   w  0 while the game is on, 1 or 2 for who has won, or 3 for a draw
 * Player 1 goes first.
 *
 * A move is { s, at }: SHAPES[s], one way of turning a piece, with its top left corner's square at `at`.
 * Or { pass: true }, for a side that can't go when the other still can.
 */
(function (root) {
  "use strict";

  const WIN = 100000, N = 14, SIZE = N * N;
  const STARTS = [4 * N + 4, 9 * N + 9]; // each side's first piece covers one of these

  /* The 21 pieces: every shape from one to five squares. */
  const PIECES = [
    ["1", ["#"]], ["2", ["##"]], ["I3", ["###"]], ["V3", ["##", "#."]],
    ["I4", ["####"]], ["L4", ["###", "#.."]], ["T4", ["###", ".#."]], ["O4", ["##", "##"]], ["Z4", ["##.", ".##"]],
    ["F", [".##", "##.", ".#."]], ["I5", ["#####"]], ["L5", ["####", "#..."]], ["N", ["##..", ".###"]], ["P", ["##", "##", "#."]],
    ["T5", ["###", ".#.", ".#."]], ["U", ["#.#", "###"]], ["V5", ["###", "#..", "#.."]], ["W", ["##.", ".##", "..#"]],
    ["X", [".#.", "###", ".#."]], ["Y", ["####", ".#.."]], ["Z5", ["##.", ".#.", ".##"]],
  ].map(([name, rows]) => ({ name, cells: rows.flatMap((row, r) => [...row].flatMap((c, x) => (c === "#" ? [[r, x]] : []))) }));
  const ALL = (1 << PIECES.length) - 1;

  const tidy = (cells) => {
    const r0 = Math.min(...cells.map((c) => c[0])), c0 = Math.min(...cells.map((c) => c[1]));
    return cells.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const turn = (cells) => tidy(cells.map(([r, c]) => [c, -r])); // a quarter turn to the right
  const flip = (cells) => tidy(cells.map(([r, c]) => [r, -c]));

  /* SHAPES: each piece every way it can lie, with the squares that touch its sides and its corners. */
  const SHAPES = [], WAYS = PIECES.map(() => []), SHAPE_AT = new Map();
  PIECES.forEach(({ cells }, piece) => {
    let x = tidy(cells);
    for (let k = 0; k < 8; k++, x = k === 4 ? flip(tidy(cells)) : turn(x)) {
      const key = x.join("|");
      if (SHAPE_AT.has(key)) continue;
      SHAPE_AT.set(key, SHAPES.length);
      WAYS[piece].push(SHAPES.length);
      const has = new Set(x.map(String)), sides = new Set(), corners = new Set();
      for (const [r, c] of x) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) if (!has.has(`${r + dr},${c + dc}`)) sides.add(`${r + dr},${c + dc}`);
      for (const [r, c] of x) for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const y = `${r + dr},${c + dc}`; if (!has.has(y) && !sides.has(y)) corners.add(y); }
      const list = (set) => [...set].map((y) => y.split(",").map(Number));
      SHAPES.push({ piece, cells: x, size: x.length, rows: Math.max(...x.map((c) => c[0])) + 1, cols: Math.max(...x.map((c) => c[1])) + 1, sides: list(sides), corners: list(corners) });
    }
  });
  const turned = (s) => SHAPE_AT.get(turn(SHAPES[s].cells).join("|"));
  const flipped = (s) => SHAPE_AT.get(flip(SHAPES[s].cells).join("|"));

  /* FITS[s][at]: the squares a shape covers there, the squares it touches by a side, and by a corner. Null off the board. */
  const FITS = SHAPES.map((shape) => Array.from({ length: SIZE }, (_, at) => {
    const r0 = Math.floor(at / N), c0 = at % N;
    if (r0 + shape.rows > N || c0 + shape.cols > N) return null;
    const on = (list) => list.map(([r, c]) => [r + r0, c + c0]).filter(([r, c]) => r >= 0 && r < N && c >= 0 && c < N).map(([r, c]) => r * N + c);
    return { cells: on(shape.cells), sides: on(shape.sides), corners: on(shape.corners) };
  }));
  const SIDES = Array.from({ length: SIZE }, (_, i) => FITS[0][i].sides), CORNERS = Array.from({ length: SIZE }, (_, i) => FITS[0][i].corners);

  const other = (player) => (player === 1 ? 2 : 1);
  const has = (state, player, piece) => (state.h[player - 1] >> piece) & 1;
  const initialState = () => ({ b: ".".repeat(SIZE), h: [ALL, ALL], l: [-1, -1], w: 0 });
  const isOver = (state) => state.w !== 0;

  /**
   * What each square is to a side, as bytes: 1 when it can cover it (empty, and not beside its own),
   * and 3 when it's a corner to build from as well.
   */
  function openTo(b, player) {
    const me = String(player), out = new Uint8Array(SIZE);
    let started = false;
    for (let i = 0; i < SIZE; i++) {
      if (b[i] === me) started = true;
      if (b[i] !== ".") continue;
      let ok = 1;
      for (const j of SIDES[i]) if (b[j] === me) { ok = 0; break; }
      if (ok) for (const j of CORNERS[i]) if (b[j] === me) { ok = 3; break; }
      out[i] = ok;
    }
    if (!started) for (const i of STARTS) if (out[i]) out[i] = 3;
    return out;
  }

  /** Call `fn(s, at, cells)` for each place a side can put a piece. It stops when that returns true. */
  function eachMove(state, player, open, fn) {
    // From each corner to build from, every way of every piece that covers it.
    const seen = new Set();
    for (let i = 0; i < SIZE; i++) {
      if (open[i] !== 3) continue;
      const r = Math.floor(i / N), c = i % N;
      for (let piece = 0; piece < PIECES.length; piece++) {
        if (!has(state, player, piece)) continue;
        for (const s of WAYS[piece]) {
          const shape = SHAPES[s];
          for (const [dr, dc] of shape.cells) {
            const r0 = r - dr, c0 = c - dc;
            if (r0 < 0 || c0 < 0 || r0 + shape.rows > N || c0 + shape.cols > N) continue;
            const at = r0 * N + c0, cells = FITS[s][at].cells;
            let ok = true;
            for (let k = 0; k < cells.length; k++) if (!open[cells[k]]) { ok = false; break; }
            if (!ok) continue;
            const key = s * SIZE + at;
            if (seen.has(key)) continue;
            seen.add(key);
            if (fn(s, at, cells)) return true;
          }
        }
      }
    }
    return false;
  }

  const canMove = (state, player) => eachMove(state, player, openTo(state.b, player), () => true);

  /** Every legal move. */
  function allMoves(state, player) {
    if (state.w) return [];
    const out = [];
    eachMove(state, player, openTo(state.b, player), (s, at) => { out.push({ s, at }); });
    return out.length ? out : [{ pass: true }];
  }

  const sameMove = (a, b) => !!a && !!b && a.s === b.s && a.at === b.at && !a.pass === !b.pass;

  function isLegal(state, player, move) {
    if (state.w || !move) return false;
    if (move.pass) return !canMove(state, player);
    const fit = FITS[move.s] && FITS[move.s][move.at];
    if (!fit || !has(state, player, SHAPES[move.s].piece)) return false;
    const open = openTo(state.b, player);
    return fit.cells.every((i) => open[i]) && fit.cells.some((i) => open[i] === 3);
  }

  function after(b, player, move) {
    if (move.pass) return b;
    const x = b.split("");
    for (const i of FITS[move.s][move.at].cells) x[i] = String(player);
    return x.join("");
  }

  /** The score at the end: a point off for each square left, or 15 for none left, and 5 more if the last was the single square. */
  function pointsOf(state, player) {
    const left = squaresLeft(state.h[player - 1]);
    return left ? -left : 15 + (state.l[player - 1] === 0 ? 5 : 0);
  }
  function squaresLeft(bits) {
    let n = 0;
    for (let k = 0; k < PIECES.length; k++) if ((bits >> k) & 1) n += PIECES[k].cells.length;
    return n;
  }

  function resultOf(state) {
    const a = pointsOf(state, 1), b = pointsOf(state, 2);
    return a === b ? 3 : a > b ? 1 : 2;
  }

  /** When neither side can go, the game's over. */
  function getNextState(state, player, move) {
    const next = { b: after(state.b, player, move), h: state.h.slice(), l: state.l.slice(), w: 0 }, them = other(player);
    if (!move.pass) {
      const { piece } = SHAPES[move.s];
      next.h[player - 1] &= ~(1 << piece);
      next.l[player - 1] = piece;
    }
    if (!canMove(next, them) && (move.pass || !canMove(next, player))) next.w = resultOf(next);
    return { state: next, player: them };
  }

  /* ---------- scoring for MinnieMax ---------- */

  // What things are worth: squares put down, corners to build from, and squares within reach of them.
  // Found by playing thousands of games.
  const WEIGHTS = { square: 10, corner: 3.1, near: 2.7, far: 0.9, big: 3, wide: 15 };

  // How many squares there are of each kind for a side: [corners, near them, a little further].
  const reachList = new Int16Array(SIZE), reachMark = new Uint8Array(SIZE);
  function reachOf(b, player) {
    const open = openTo(b, player);
    let n = 0, corners = 0, near = 0, far = 0;
    reachMark.fill(0);
    for (let i = 0; i < SIZE; i++) if (open[i] === 3) { reachMark[i] = 1; reachList[n++] = i; }
    corners = n;
    for (let k = 0; k < n; k++) {
      const i = reachList[k], step = reachMark[i];
      if (step > 1) { if (step < 4) near++; else far++; }
      if (step === 5) continue;
      for (const j of SIDES[i]) if (open[j] && !reachMark[j]) { reachMark[j] = step + 1; reachList[n++] = j; }
    }
    return [corners, near, far];
  }

  /** What a side has: squares down, and room to put down more. */
  function worthOf(state, player) {
    const W = WEIGHTS, left = squaresLeft(state.h[player - 1]), [corners, near, far] = reachOf(state.b, player);
    // Room only counts for as much as there's still to put down.
    const room = Math.min(1, left / 40);
    return W.square * (89 - left) + room * (W.corner * corners + W.near * near + W.far * far);
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining = 0) {
    if (state.w) return state.w === player ? WIN + movesRemaining : 0;
    return worthOf(state, player);
  }

  /** The moves MinnieMax looks at: the most promising, the best first, which helps it see further. */
  function getMoves(state, player) {
    if (state.w) return [];
    const list = [], open = openTo(state.b, player), theirs = openTo(state.b, other(player)), W = WEIGHTS;
    // A quick look at each: how big it is, the corners it makes, and the ones it takes from the other side.
    eachMove(state, player, open, (s, at, cells) => {
      const fit = FITS[s][at];
      let v = SHAPES[s].size * W.big;
      for (const i of fit.corners) if (open[i] === 1) v += 1;
      for (const i of cells) if (theirs[i] === 3) v += 1.5; else if (theirs[i]) v += 0.2;
      list.push({ move: { s, at }, rank: v });
    });
    if (!list.length) return [{ pass: true }];
    if (list.length === 1) return [list[0].move];
    // Then a proper one at the best of those.
    const short = list.sort((x, y) => y.rank - x.rank).slice(0, W.wide * 4), them = other(player);
    for (const x of short) {
      const next = { b: after(state.b, player, x.move), h: state.h.slice() };
      next.h[player - 1] &= ~(1 << SHAPES[x.move.s].piece);
      x.rank = worthOf(next, player) - worthOf(next, them);
    }
    return short.sort((x, y) => y.rank - x.rank).slice(0, W.wide).map(({ move }) => move);
  }

  const outcome = (score) => (score >= WIN / 2 ? "win" : score <= -WIN / 2 ? "lose" : "even");
  const keyOf = (state) => state.b + state.h.join(",") + (state.h.includes(0) ? state.l.join(",") : "");

  /** The move that led to the last step of a game, or null: a new game, an edited board, or the turn handed over. */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before || before.player === now.player || before.state.w) return null;
    const p = before.player, a = before.state, z = now.state, cells = [];
    if (a.b === z.b) return String(a.h) === String(z.h) && String(a.l) === String(z.l) && !canMove(a, p) ? { pass: true } : null;
    for (let i = 0; i < SIZE; i++) if (a.b[i] !== z.b[i]) { if (z.b[i] !== String(p)) return null; cells.push([Math.floor(i / N), i % N]); }
    const s = SHAPE_AT.get(tidy(cells).join("|"));
    if (s === undefined) return null;
    const move = { s, at: Math.min(...cells.map((c) => c[0])) * N + Math.min(...cells.map((c) => c[1])) };
    return isLegal(a, p, move) && keyOf(getNextState(a, p, move).state) === keyOf(z) ? move : null;
  }

  const countOf = (b, player) => b.split(String(player)).length - 1;

  /** The groups of touching squares a side has, as lists. Each is one piece, since a side's pieces only meet at corners. */
  function groupsOf(b, player) {
    const me = String(player), seen = new Set(), out = [];
    for (let i = 0; i < SIZE; i++) {
      if (b[i] !== me || seen.has(i)) continue;
      const group = [i];
      seen.add(i);
      for (const x of group) for (const y of SIDES[x]) if (b[y] === me && !seen.has(y)) { seen.add(y); group.push(y); }
      out.push(group);
    }
    return out;
  }

  /** Which pieces are down on a board, found from their shapes: { bits, why, at } with `why` "" when it all adds up. */
  function piecesOn(b, player) {
    let bits = 0;
    for (const group of groupsOf(b, player)) {
      const s = SHAPE_AT.get(tidy(group.map((i) => [Math.floor(i / N), i % N])).join("|"));
      if (s === undefined) return { bits, why: "shape", at: group };
      const bit = 1 << SHAPES[s].piece;
      if (bits & bit) return { bits, why: "twice", at: group };
      bits |= bit;
    }
    return { bits, why: "", at: [] };
  }

  /** What's wrong with a board set up by hand: null when nothing is, or { why, player }. */
  function problemWith(b) {
    for (const player of [1, 2]) {
      const { why } = piecesOn(b, player);
      if (why) return { why, player };
    }
    const state = stateFor(b);
    return !canMove(state, 1) && !canMove(state, 2) ? { why: "over" } : null;
  }

  function stateFor(b) {
    return { b, h: [1, 2].map((p) => ALL & ~piecesOn(b, p).bits), l: [-1, -1], w: 0 };
  }

  function isValid(state) {
    if (!state || typeof state.b !== "string" || state.b.length !== SIZE || /[^12.]/.test(state.b) || ![0, 1, 2, 3].includes(state.w)) return false;
    if (!Array.isArray(state.h) || state.h.length !== 2 || !Array.isArray(state.l) || state.l.length !== 2) return false;
    if (!state.l.every((k) => Number.isInteger(k) && k >= -1 && k < PIECES.length)) return false;
    return [1, 2].every((p) => { const { bits, why } = piecesOn(state.b, p); return !why && state.h[p - 1] === (ALL & ~bits); });
  }

  const api = {
    WIN, N, SIZE, STARTS, PIECES, ALL, SHAPES, WAYS, FITS, SIDES, CORNERS, WEIGHTS, turned, flipped, other, has, initialState, isOver, openTo, canMove, allMoves, sameMove, isLegal, after, pointsOf, squaresLeft,
    getNextState, reachOf, worthOf, getStateScore, getMoves, outcome, keyOf, lastMove, countOf, groupsOf, piecesOn, problemWith, stateFor, isValid,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Blokus = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
