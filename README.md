# Blokus Trainer

1. Go here: https://bracketdash.github.io/blokus/
2. See the best move for two-player Blokus: an outlined place on the board, and the piece that goes there. Tap it to pick that piece up, and tap it again to put it down.
3. To play another piece, tap it in the tray, then tap the board. It goes somewhere it fits near where you tapped, if there is one. Turn and flip it with the buttons, tap somewhere else to move it, and tap it again (or "Put it here") to put it down. It's striped red where it doesn't fit.
4. The last piece has yellow dots. New ones drop onto the board; the arrow at the top right switches between normal and fast. (If your device is set to reduce motion, they just appear.)
5. To match a game already in progress, tap Edit board, pick a color and tap the squares it's on, then Done. The pieces are worked out from their shapes. Switch whose turn it is and undo moves at any time (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player, P1 (blue) and P2 (orange). Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

This is the game for two, on a 14 × 14 board with two starting squares. It doesn't do the four-color game on the big board.

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds.

There can be hundreds of ways to go, so MinnieMax sizes up every one, takes a closer look at the best 60, and looks further into the best 15, usually three or four moves ahead. Since it skips the rest, it only ever says a side *should* win.

Where it stops looking, it counts the squares each side has put down, the corners they can still build from, and how much room there is around those.

After Edit board it can't tell which piece went down last, so the 5 points for ending on the single square only count for pieces put down after that.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `blokus.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/blokus.test.js` plays random games to the end and checks every move, and every ending, against a second, plainer version of the rules. It also checks the pieces, scoring, saves and boards set by hand, and MinnieMax's search against a plain one. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
