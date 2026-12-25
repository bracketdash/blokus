const K = window.Blokus;
const STORAGE_KEY = "blokus";
const NAMES = { 1: "Blue", 2: "Orange" }, COLOR = { 1: "blue", 2: "orange" };
// What the pieces are called, for screen readers.
const PIECE_NAMES = ["single square", "two in a row", "three in a row", "small corner", "four in a row", "short L", "short T", "square of four", "short zigzag", "F shape", "five in a row", "long L", "long zigzag", "P shape", "long T", "U shape", "big corner", "staircase", "plus", "Y shape", "Z shape"];

const $ = (id) => document.getElementById(id);
const boardEl = $("board"), statusEl = $("status"), hintEl = $("hint"), leftEl = $("left"), trayEl = $("tray"), paletteEl = $("palette");
const heldEl = $("held"), turnPieceEl = $("turn"), flipPieceEl = $("flip"), placeEl = $("place");
const undoEl = $("undo"), passEl = $("pass"), turnEl = $("switch-turn"), editEl = $("edit"), clearEl = $("clear");

let scores = null; // every move with its score, best first, for the board shown
let held = null;   // the piece in hand, { s, at }: which way it's turned, and where it is, or -1 for nowhere yet
let brush = "1";   // what a tap puts there while editing
let cells = [];

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state, player: player === 2 ? 2 : 1 };
};
/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (minnie.editing ? { state: K.stateFor(minnie.editing.state.b), player: minnie.editing.player } : current(minnie));

/** Is the board being edited still the way it was? Then Done just goes back to the game, even one that's over. */
const asItWas = (minnie) => JSON.stringify(minnie.editing.state) === JSON.stringify(current(minnie).state);

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const nameOf = (i) => `${"abcdefghijklmn"[i % K.N]}${K.N - Math.floor(i / K.N)}`;
const pieceOf = (move) => K.SHAPES[move.s].piece;

/* ---------- drawing ---------- */

const mini = (s) => {
  const { rows, cols, cells: list } = K.SHAPES[s];
  return `<span class="mini" style="grid-template: repeat(${rows}, 7px) / repeat(${cols}, 7px)">${list.map(([r, c]) => `<i style="grid-area: ${r + 1} / ${c + 1}"></i>`).join("")}</span>`;
};

function build() {
  cells = Array.from({ length: K.SIZE }, (_, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.dataset.i = i;
    boardEl.append(el);
    return el;
  });
  // The biggest first: they're the ones to get rid of early.
  trayEl.innerHTML = K.PIECES.map((_, k) => k).reverse().map((k) => `<button type="button" class="ps-plain" data-piece="${k}">${mini(K.WAYS[k][0])}</button>`).join("");
  paletteEl.innerHTML = [["1", "Blue"], ["2", "Orange"], [".", "Clear a square"]].map(([c, label]) => `<button type="button" class="ps-plain ${COLOR[c] || ""}" data-piece="${c}" aria-label="${label}">${c === "." ? '<svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>' : "<i></i>"}</button>`).join("");
}
// Arrow keys go to the next place that can be used, and the keyboard keeps its place when one turns off.
const keys = Playset.grid.keys(boardEl, { cells: () => cells, cols: K.N });

function render(minnie) {
  const { state, player } = shown(minnie), editing = !!minnie.editing;
  const over = !editing && K.isOver(state), aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const live = !editing && !over && !aiTurn, stuck = live && !K.canMove(state, player);
  const best = live && scores && !scores[0].move.pass ? scores[0].move : null;
  if (!live || stuck) held = null;
  const last = editing || (held && held.at >= 0) ? null : K.lastMove(minnie.history);
  const lastAt = new Set(last && !last.pass ? K.FITS[last.s][last.at].cells : []), bestAt = new Set(best && !(held && held.at >= 0) ? K.FITS[best.s][best.at].cells : []);
  const heldAt = new Set(held && held.at >= 0 ? K.FITS[held.s][held.at].cells : []), fits = !!held && held.at >= 0 && K.isLegal(state, player, held);

  cells.forEach((el, i) => {
    const c = state.b[i], hand = heldAt.has(i), isBest = bestAt.has(i);
    let cls = "ps-plain square";
    if (hand) cls += ` ${COLOR[player]} inhand${fits ? "" : " wrong"}`;
    else if (c !== ".") cls += ` ${COLOR[c]}`;
    else if (isBest) cls += ` ${COLOR[player]} best`;
    if (c === "." && !hand && K.STARTS.includes(i)) cls += " start";
    if (lastAt.has(i)) cls += " last";
    if (el.className !== cls) el.className = cls;
    el.disabled = !(editing || (live && (held || isBest)));
    let label = `${nameOf(i)}: ${c === "." ? "empty" : COLOR[c]}`;
    if (K.STARTS.includes(i) && c === ".") label += ", starting square";
    if (editing) label += ", tap to change";
    else if (hand) label += fits ? ", your piece, tap to put it down" : ", your piece, which doesn't fit here";
    else if (isBest) label += ", best move";
    if (lastAt.has(i)) label += ", last move";
    if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
  });
  boardEl.classList.toggle("editing", editing);

  leftEl.textContent = [1, 2].map((p) => {
    const n = K.squaresLeft(state.h[p - 1]);
    return `${NAMES[p]}: ${n ? `${plural(n, "square")} left` : "all down"}`;
  }).join(" · ");

  heldEl.hidden = !held;
  placeEl.disabled = !fits;
  trayEl.hidden = editing || over;
  drawTray();
  trayEl.className = `tray ${COLOR[player]}`;
  trayEl.querySelectorAll("button").forEach((el) => {
    const k = +el.dataset.piece, isBest = !!best && pieceOf(best) === k, on = !!held && pieceOf(held) === k;
    el.hidden = !K.has(state, player, k);
    el.disabled = !live || stuck;
    el.classList.toggle("is-best", isBest);
    el.setAttribute("aria-pressed", String(on));
    el.setAttribute("aria-label", `${PIECE_NAMES[k]}${isBest ? ", best move" : ""}`);
  });
  paletteEl.hidden = !editing;
  paletteEl.querySelectorAll("button").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.piece === brush)));

  statusEl.classList.toggle("is-over", over);
  if (over) statusEl.textContent = state.w === 3 ? "A draw" : `${NAMES[state.w]} wins!`;
  else statusEl.innerHTML = `<span class="ps-dot dot-${COLOR[player]}"></span>${NAMES[player]} to move`;
  hintEl.textContent = hintText(minnie, state, player, { over, aiTurn, stuck, fits });
  undoEl.disabled = !minnie.canUndo();
  passEl.hidden = !stuck;
  turnEl.textContent = `${NAMES[K.other(player)]}'s turn instead`;
  turnEl.disabled = aiTurn || over;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = editing ? !asItWas(minnie) && !!K.problemWith(state.b) : aiTurn;
  editEl.classList.toggle("ps-btn--primary", editing);
  clearEl.hidden = !editing;
  keys.keep();
}

function hintText(minnie, state, player, { over, aiTurn, stuck, fits }) {
  const me = NAMES[player], them = NAMES[K.other(player)];
  if (minnie.editing) {
    const wrong = !asItWas(minnie) && K.problemWith(state.b);
    if (wrong && wrong.why === "shape") return `${NAMES[wrong.player]} has squares together that aren't one of the pieces. Its pieces only touch at corners.`;
    if (wrong && wrong.why === "twice") return `${NAMES[wrong.player]} has two of the same piece down.`;
    if (wrong) return "Neither side could go, so that game would be over.";
    return "Pick a color and tap the squares it's on. The pieces are worked out from their shapes.";
  }
  if (over) {
    const say = (p) => `${NAMES[p]} ${String(K.pointsOf(state, p)).replace("-", "−")}`;
    return `${say(1)}, ${say(2)}.`;
  }
  if (aiTurn) return `MinnieMax is choosing ${me}'s move…`;
  if (stuck) return `${me} has nowhere to put a piece, so tap Pass.`;
  if (held) {
    if (held.at < 0) return "Tap the board where it should go.";
    if (fits) return "It fits. Tap it again to put it down, or tap somewhere else.";
    return K.countOf(state.b, player) ? "It doesn't fit there: it has to touch your color at a corner, and never along a side." : "It doesn't fit there: the first piece has to cover a marked square.";
  }
  if (!scores) return "Thinking…";
  const { move, depth } = scores[0], what = `the ${PIECE_NAMES[pieceOf(move)]}, where it's outlined`;
  // MinnieMax isn't shown every move, so a win is only likely.
  const { outcome } = MinnieMax.readScore(scores[0], K.WIN);
  if (outcome === "win") return `Best move: ${what}. ${me} should win from here.`;
  if (outcome === "lose") return `Best try: ${what}. ${them} should win from here.`;
  return `Best move, looking ${plural(depth, "move")} ahead: ${what}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
let seen = null; // the last step drawn, so only a new move is animated
let moving = []; // the animations running now

function run(el, frames, options) {
  const a = el.animate(frames, { fill: "backwards", ...options });
  a.playbackRate = rate();
  moving.push(a);
  return a;
}

/** Stop what's playing: the board is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
}

/** Show the last move: the piece drops onto the board, all in one. */
function animate(minnie) {
  const move = K.lastMove(minnie.history);
  if (!move || move.pass) return; // the board was edited, or the turn handed over
  const { cells: list } = K.FITS[move.s][move.at], rows = list.map((i) => Math.floor(i / K.N)), cols = list.map((i) => i % K.N), size = cells[1].offsetLeft - cells[0].offsetLeft;
  const r0 = (Math.min(...rows) + Math.max(...rows)) / 2, c0 = (Math.min(...cols) + Math.max(...cols)) / 2, grow = 1.35;
  list.forEach((i, k) => {
    // Each square moves out from the middle as it grows, so the piece stays whole.
    const x = (cols[k] - c0) * size * (grow - 1), y = (rows[k] - r0) * size * (grow - 1) - 14;
    run(cells[i], [{ transform: `translate(${x}px, ${y}px) scale(${grow})`, opacity: 0.2, zIndex: 2 }, { opacity: 1, offset: 0.5 }, { transform: "none", opacity: 1, zIndex: 2 }], { duration: 300, easing: "ease-in" });
  });
  minnie.minMoveTime = 750 / rate(); // MinnieMax's next move waits for this one to play out
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  held = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/** Something changed: draw it, think about it, and show how it happened if it's a new step. */
function changed(minnie) {
  const { history } = minnie, now = history[history.length - 1], before = history[history.length - 2];
  const isNew = !!before && before === seen && now !== seen;
  if (now !== seen) stopMoving();
  seen = now;
  think(minnie);
  if (isNew && !matchMedia("(prefers-reduced-motion: reduce)").matches) animate(minnie);
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  if (minnie.editing || minnie.isAiTurn()) return false;
  const { state, player } = current(minnie);
  if (!K.isLegal(state, player, move)) return false;
  const next = K.getNextState(state, player, move.pass ? move : { s: move.s, at: move.at });
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

/** The middle of a piece on the board, in rows and columns. */
const middleOf = ({ s, at }) => [Math.floor(at / K.N) + (K.SHAPES[s].rows - 1) / 2, (at % K.N) + (K.SHAPES[s].cols - 1) / 2];

/** Where a piece would go with its middle nearest a place, kept on the board. */
function near(s, r, c) {
  const { rows, cols } = K.SHAPES[s], fit = (x, most) => Math.max(0, Math.min(most, Math.round(x)));
  return fit(r - (rows - 1) / 2, K.N - rows) * K.N + fit(c - (cols - 1) / 2, K.N - cols);
}

/** Where the piece in hand goes when a square is tapped: over it, somewhere it fits if it can, as near the middle as possible. */
function aim(state, player, s, i) {
  const r = Math.floor(i / K.N), c = i % K.N, off = (at) => { const [y, x] = middleOf({ s, at }); return Math.hypot(y - r, x - c); };
  const over = K.SHAPES[s].cells.map(([y, x]) => [r - y, c - x]).filter(([y, x]) => y >= 0 && x >= 0 && y + K.SHAPES[s].rows <= K.N && x + K.SHAPES[s].cols <= K.N).map(([y, x]) => y * K.N + x);
  const good = over.filter((at) => K.isLegal(state, player, { s, at })), list = good.length ? good : over;
  return list.length ? list.sort((a, b) => off(a) - off(b))[0] : near(s, r, c);
}

function tap(minnie, i) {
  if (minnie.editing) {
    const { b } = minnie.editing.state;
    minnie.editing.state.b = b.slice(0, i) + (b[i] === brush ? "." : brush) + b.slice(i + 1);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  if (!held) {
    if (!scores || scores[0].move.pass) return;
    held = { ...scores[0].move }; // the best move, picked up where it is
  } else if (held.at >= 0 && K.FITS[held.s][held.at].cells.includes(i) && K.isLegal(state, player, held)) return play(minnie, held);
  else held = { s: held.s, at: aim(state, player, held.s, i) };
  render(minnie);
}

/** Turn or flip the piece in hand, about its middle: `mid`, where it was before any turning, so four turns bring it back. */
function change(minnie, way) {
  if (!held) return;
  const s = way(held.s), mid = held.at < 0 ? null : held.mid || middleOf(held);
  held = { s, at: mid ? near(s, ...mid) : -1, mid };
  render(minnie);
}

/** Pick a piece up, the way the best move has it if it's that one. */
function pickUp(minnie, piece) {
  if (held && pieceOf(held) === piece) held = null;
  else {
    const best = scores && !scores[0].move.pass ? scores[0].move : null;
    held = { s: best && pieceOf(best) === piece ? best.s : K.WAYS[piece][0], at: -1 };
  }
  render(minnie);
}

/** The tray shows the piece in hand the way it's turned, and the rest as they come. */
function drawTray() {
  trayEl.querySelectorAll("button").forEach((el) => {
    const k = +el.dataset.piece, s = held && pieceOf(held) === k ? held.s : K.WAYS[k][0];
    if (+el.dataset.s === s) return;
    el.dataset.s = s;
    el.innerHTML = mini(s);
  });
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { b } = minnie.editing.state;
  if (!K.problemWith(b)) minnie.stopEditing(K.stateFor(b));
  else if (asItWas(minnie)) minnie.cancelEditing();
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This trainer is for finding good moves. It isn't a replacement for Blokus, so the best move always shows. To play without it, get the real game.",
  initialState: K.initialState(),
  getMoves: ({ state, player }) => K.getMoves(state, player),
  getNextState: ({ state, player, move }) => K.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => K.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => K.isOver(state),
  getStateKey: ({ state, player }) => K.keyOf(state) + player,
  isValidState: ({ state }) => K.isValid(state),
  onChange: ({ minnie }) => changed(minnie),
  onReady: ({ minnie }) => {
    seen = minnie.getState();
    const on = (el, selector, fn) => el.addEventListener("click", (e) => {
      const hit = e.target.closest(selector);
      if (hit) fn(hit);
    });
    on(boardEl, "button", (el) => tap(minnie, +el.dataset.i));
    on(trayEl, "button", (el) => pickUp(minnie, +el.dataset.piece));
    on(paletteEl, "button", (el) => { brush = el.dataset.piece; render(minnie); });
    turnPieceEl.addEventListener("click", () => change(minnie, K.turned));
    flipPieceEl.addEventListener("click", () => change(minnie, K.flipped));
    placeEl.addEventListener("click", () => play(minnie, held));
    undoEl.addEventListener("click", () => minnie.undo());
    passEl.addEventListener("click", () => play(minnie, { pass: true }));
    turnEl.addEventListener("click", () => minnie.switchTurn());
    editEl.addEventListener("click", () => {
      stopMoving();
      if (minnie.editing) return stopEditing(minnie);
      held = null;
      minnie.startEditing();
    });
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.b = ".".repeat(K.SIZE);
      render(minnie);
    });
    window.BlokusApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
      get held() { return held; },
    };
  },
});
