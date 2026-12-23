"use strict";
/* Node tests for blokus.js, the rules for two: npm test. */
const G = require("../blokus.js");
const { check, eq, section, done } = require("./check.js").suite();

const seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const N = G.N, at = (r, c) => r * N + c;

/** Every move again, the slow and plain way: each piece, each way up, on each square of the board. */
function plainMoves(state, player) {
  const me = String(player), get = (r, c) => (r < 0 || c < 0 || r >= N || c >= N ? "#" : state.b[r * N + c]), first = !state.b.includes(me), out = [];
  G.PIECES.forEach(({ cells }, piece) => {
    if (!((state.h[player - 1] >> piece) & 1)) return;
    const ways = new Set();
    for (let k = 0; k < 8; k++) {
      let list = cells.map(([r, c]) => (k > 3 ? [r, -c] : [r, c]));
      for (let j = 0; j < k % 4; j++) list = list.map(([r, c]) => [c, -r]);
      const r0 = Math.min(...list.map((x) => x[0])), c0 = Math.min(...list.map((x) => x[1]));
      ways.add(list.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).join(";"));
    }
    for (const way of ways) {
      const list = way.split(";").map((x) => x.split(",").map(Number));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const on = list.map(([y, x]) => [y + r, x + c]);
        if (on.some(([y, x]) => get(y, x) !== ".")) continue;
        if (on.some(([y, x]) => get(y + 1, x) === me || get(y - 1, x) === me || get(y, x + 1) === me || get(y, x - 1) === me)) continue;
        const joined = first ? on.some(([y, x]) => (y === 4 && x === 4) || (y === 9 && x === 9)) : on.some(([y, x]) => [get(y + 1, x + 1), get(y + 1, x - 1), get(y - 1, x + 1), get(y - 1, x - 1)].includes(me));
        if (joined) out.push(on.map(([y, x]) => at(y, x)).join());
      }
    }
  });
  return out.sort().join(" ");
}
const cellsOf = (m) => G.FITS[m.s][m.at].cells.join();

section("The pieces", () => {
  eq("21, with 89 squares", [G.PIECES.length, G.squaresLeft(G.ALL)], [21, 89]);
  eq("91 ways to lie", G.SHAPES.length, 91);
  check("four turns or two flips come back around", G.SHAPES.every((_, s) => G.turned(G.turned(G.turned(G.turned(s)))) === s && G.flipped(G.flipped(s)) === s));
  eq("all different", new Set(G.WAYS.map((w) => w.map((s) => G.SHAPES[s].cells.join("|")).sort()[0])).size, 21);
});

section("Putting pieces down", () => {
  const start = G.initialState();
  eq("414 ways to cover each marked square", G.allMoves(start, 1).length, 828);
  const one = G.getNextState(start, 1, { s: G.WAYS[0][0], at: at(4, 4) });
  eq("the other side gets the other one", G.allMoves(one.state, 2).length, 414);
  const two = { ...one.state };
  check("corners only", G.isLegal(two, 1, { s: G.WAYS[1][0], at: at(5, 5) }) && !G.isLegal(two, 1, { s: G.WAYS[1][0], at: at(4, 5) }) && !G.isLegal(two, 1, { s: G.WAYS[1][0], at: at(7, 7) }));
  check("each piece once", !G.isLegal(two, 1, { s: G.WAYS[0][0], at: at(5, 5) }));
  check("not off the board", !G.isLegal(start, 1, { s: G.WAYS[10][0], at: at(4, 11) }));
});

section("The end", () => {
  const s = G.initialState();
  eq("a point off for each square left", G.pointsOf({ ...s, h: [0b11, 0] }, 1), -3);
  eq("15 for none, and 5 more for ending on the single", [G.pointsOf({ ...s, h: [0, 0], l: [4, 0] }, 1), G.pointsOf({ ...s, h: [0, 0], l: [4, 0] }, 2)], [15, 20]);
});

section("Random games", () => {
  const rng = seeded(5), bad = { moves: 0, last: 0, shown: 0, valid: 0, ends: 0 };
  let steps = 0, ends = 0, passes = 0;
  for (let g = 0; g < 16; g++) {
    let state = G.initialState(), player = 1;
    for (let k = 0; k < 90 && !state.w; k++) {
      const all = G.allMoves(state, player), shown = G.getMoves(state, player), plain = plainMoves(state, player);
      if (all[0].pass ? plain !== "" : all.map(cellsOf).sort().join(" ") !== plain) bad.moves++;
      if (!shown.length || shown.some((m) => !all.some((x) => G.sameMove(x, m)))) bad.shown++;
      if (all.slice(0, 20).some((m) => !G.isLegal(state, player, m))) bad.shown++;
      const move = pick(rng() < 0.6 ? shown.slice(0, 6) : all, rng), before = { state, player }, now = G.getNextState(state, player, move);
      if (move.pass) passes++;
      if (!G.sameMove(G.lastMove([before, now]), move)) bad.last++;
      ({ state, player } = now);
      steps++;
      if (!G.isValid(JSON.parse(JSON.stringify(state)))) bad.valid++;
      if ((state.w !== 0) !== (plainMoves(state, 1) === "" && plainMoves(state, 2) === "")) bad.ends++;
    }
    if (state.w) ends++;
  }
  check(`played enough (${steps} moves, ${passes} passes, ${ends} finished)`, steps > 400 && ends === 16 && passes > 10);
  eq("every move matches a plain second version of the rules, and so does every ending", bad, { moves: 0, last: 0, shown: 0, valid: 0, ends: 0 });
});

section("Boards set by hand, and saves", () => {
  const s = G.initialState(), put = (list) => { const b = Array(G.SIZE).fill("."); for (const [c, r, x] of list) b[at(r, x)] = c; return b.join(""); };
  eq("nonsense isn't valid", [null, {}, { ...s, b: "1" }, { ...s, h: [1, 1] }, { ...s, w: 9 }].map(G.isValid), Array(5).fill(false));
  const b = put([["1", 4, 4], ["1", 4, 5], ["1", 5, 6], ["2", 9, 9]]);
  eq("pieces are found from their shapes", [G.problemWith(b), G.stateFor(b).h.map((h) => 89 - G.squaresLeft(h)), G.isValid(G.stateFor(b))], [null, [3, 1], true]);
  eq("what's wrong", [put([0, 1, 2, 3, 4, 5].map((x) => ["1", 4, x])), put([["2", 4, 4], ["2", 5, 5]])].map(G.problemWith), [{ why: "shape", player: 1 }, { why: "twice", player: 2 }]);
});

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const search = (state, player, movesAhead) =>
  new MinnieMax({
    getMoves: (a) => G.getMoves(a.state, a.player),
    getNextState: (a) => G.getNextState(a.state, a.player, a.move),
    getStateScore: (a) => G.getStateScore(a.state, a.player, a.movesRemaining),
    isGameOver: (a) => G.isOver(a.state),
    getStateKey: (a) => G.keyOf(a.state) + a.player,
    maxMovesAhead: movesAhead, efforts: { medium: Infinity },
  }).getScoredMoves(state, player);

/** The value of a position, trying everything it's shown. */
function plain(state, player, me, depth) {
  if (G.isOver(state) || depth === 0) return G.getStateScore(state, me, depth) - G.getStateScore(state, G.other(me), depth);
  const values = G.getMoves(state, player).map((m) => G.getNextState(state, player, m)).map((s) => plain(s.state, s.player, me, depth - 1));
  return player === me ? Math.max(...values) : Math.min(...values);
}

section("MinnieMax", async () => {
  const rng = seeded(4);
  let wrong = 0, tried = 0;
  for (let g = 0; g < 10; g++) {
    let state = G.initialState(), player = 1;
    for (let k = 0; k < 3 + g * 2 && !state.w; k++) ({ state, player } = G.getNextState(state, player, pick(G.getMoves(state, player), rng)));
    if (state.w) continue;
    tried++;
    const mine = (await search(state, player, 2))[0].score, real = plain(state, player, player, 2);
    if (G.outcome(real) === "even" ? Math.abs(mine - real) > 1e-6 : G.outcome(mine) !== G.outcome(real)) wrong++;
  }
  check("played enough", tried > 6);
  eq(`scores ${tried} boards as a plain search does`, wrong, 0);
}).then(() => done());
