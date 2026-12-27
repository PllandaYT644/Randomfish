"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { initial, legalMoves, chooseMove, applyMove, notation, inCheck, result } = require("../js/engine.js");

function position(board, turn = "w", castling = "") {
  return { board, turn, castling, ep: null, history: [], halfmove: 0 };
}

function getMove(pos, uci) {
  const move = legalMoves(pos).find(m => m.from + m.to + (m.promotion || "") === uci);
  assert.ok(move, "Missing move " + uci);
  return move;
}

function play(pos, sequence) {
  return sequence.split(" ").reduce((state, uci) => applyMove(state, getMove(state, uci)), pos);
}

function perft(pos, depth) {
  const moves = legalMoves(pos);
  return depth === 1 ? moves.length :
    moves.reduce((total, move) => total + perft(applyMove(pos, move), depth - 1), 0);
}

function rolls(...values) {
  return () => {
    assert.ok(values.length, "Unexpected random draw");
    return values.shift();
  };
}

test("standard opening perft and replay without mutating saved positions", () => {
  const pos = initial();
  assert.deepEqual([1, 2, 3].map(d => perft(pos, d)), [20, 400, 8902]);
  assert.deepEqual(pos, initial());
});

test("Kiwipete perft covers castling, pins and discovered attacks", () => {
  const pos = position({
    a8: "bR", e8: "bK", h8: "bR", a7: "bP", c7: "bP", d7: "bP", e7: "bQ", f7: "bP", g7: "bB",
    a6: "bB", b6: "bN", e6: "bP", f6: "bN", g6: "bP", d5: "wP", e5: "wN", b4: "bP", e4: "wP",
    c3: "wN", f3: "wQ", h3: "bP", a2: "wP", b2: "wP", c2: "wP", d2: "wB", e2: "wB", f2: "wP",
    g2: "wP", h2: "wP", a1: "wR", e1: "wK", h1: "wR"
  }, "w", "KQkq");
  assert.deepEqual([1, 2, 3].map(d => perft(pos, d)), [48, 2039, 97862]);
});

test("castling never crosses an attacked square and consumes both rights", () => {
  const pos = position({ e1: "wK", a1: "wR", h1: "wR", e8: "bK", f8: "bR" }, "w", "KQ");
  assert.deepEqual(legalMoves(pos).filter(m => m.castle).map(m => m.castle), ["Q"]);
  const move = getMove(pos, "e1c1");
  assert.equal(notation(pos, move), "O-O-O");
  const next = applyMove(pos, move);
  assert.equal(next.board.d1, "wR");
  assert.equal(next.board.a1, undefined);
  assert.equal(next.castling, "");
});

test("both castling directions show check from the relocated rook", () => {
  const short = position({ e1: "wK", h1: "wR", f8: "bK" }, "w", "K");
  assert.equal(notation(short, getMove(short, "e1g1")), "O-O+");
  const long = position({ e8: "bK", a8: "bR", d1: "wK" }, "b", "q");
  assert.equal(notation(long, getMove(long, "e8c8")), "O-O-O+");
  const quiet = position({ e1: "wK", h1: "wR", e8: "bK" }, "w", "K");
  assert.equal(notation(quiet, getMove(quiet, "e1g1")), "O-O");
});

test("en passant captures expire immediately and cannot expose the king", () => {
  const pos = play(initial(), "e2e4 a7a6 e4e5 d7d5");
  const move = getMove(pos, "e5d6");
  assert.equal(notation(pos, move), "exd6 e.p.");
  assert.equal(applyMove(pos, move).board.d5, undefined);
  assert.equal(play(pos, "a2a3").ep, null);
  const pinned = position({ h5: "wK", g5: "wP", a5: "bR", f7: "bP", b8: "bK" }, "b");
  assert.ok(!legalMoves(play(pinned, "f7f5")).some(m => m.enPassant));
});

test("en passant includes the check suffix after the capture annotation", () => {
  const start = position({ a1: "wK", e1: "wR", e5: "wP", e8: "bK", d7: "bP" }, "b");
  const pos = play(start, "d7d5");
  assert.equal(notation(pos, getMove(pos, "e5d6")), "exd6 e.p.+");
});

test("Randomfish samples uniformly by movable piece before choosing a destination", () => {
  const pos = position({ e1: "wK", a1: "wR", h2: "wP", h3: "bP", e8: "bK" });
  assert.equal(legalMoves(pos).filter(m => m.from === "h2").length, 0);
  const from = n => chooseMove(pos, false, rolls(n, 0)).from;
  assert.deepEqual([0, 0.499, 0.5, 0.999].map(from), ["a1", "a1", "e1", "e1"]);
  const rookMoves = legalMoves(pos).filter(m => m.from === "a1");
  const choices = rookMoves.map((m, i) => chooseMove(pos, false, rolls(0, (i + 0.5) / rookMoves.length)));
  assert.deepEqual(choices, rookMoves);
});

test("every promotion has a chance after picking the target square", () => {
  const pos = position({ a1: "wK", d7: "wP", e8: "bR", h8: "bK" });
  const pick = (to, promote) => chooseMove(pos, false, rolls(0.9, to, promote));
  assert.equal(pick(0.499, 0).to, "d8");
  assert.equal(pick(0.5, 0).to, "e8");
  for (const [i, piece] of [..."QRBN"].entries()) {
    const move = pick(0.5, (i + 0.5) / 4);
    assert.equal(applyMove(pos, move).board.e8, "w" + piece);
  }
  assert.equal(notation(pos, pick(0.5, 0)), "dxe8=Q+");
});

test("promotion notation handles captures, underpromotion, check and mate", () => {
  const pos = position({ a1: "wK", e7: "wP", f8: "bR", a6: "bK" });
  for (const piece of "QRBN") {
    assert.equal(notation(pos, getMove(pos, "e7e8" + piece)), "e8=" + piece);
    assert.equal(notation(pos, getMove(pos, "e7f8" + piece)), "exf8=" + piece);
  }
  const check = position({ a1: "wK", e7: "wP", h8: "bK" });
  assert.equal(notation(check, getMove(check, "e7e8Q")), "e8=Q+");
  const mate = position({ g6: "wK", e7: "wP", h8: "bK", f8: "bR" });
  assert.equal(notation(mate, getMove(mate, "e7f8Q")), "exf8=Q#");
});

test("unrestricted moves show check or mate on the resulting board", () => {
  const check = position({ a1: "wK", h8: "bK", b8: "bR" }, "b");
  assert.equal(notation(check, { from: "b8", to: "a5", unrestricted: true }, "b"), "Rb8–a5+");
  const mate = play(initial(), "f2f3 e7e5 g2g4");
  assert.equal(notation(mate, { from: "d8", to: "h4", unrestricted: true }, "b"), "Qd8–h4#");
});

test("mate blocks a regular move but the unrestricted side may escape any check", () => {
  const pos = play(initial(), "f2f3 e7e5 g2g4");
  const move = getMove(pos, "d8h4");
  assert.equal(notation(pos, move), "Qh4#");
  assert.equal(notation(pos, move, "w"), "Qh4+");
  const mate = applyMove(pos, move);
  assert.equal(inCheck(mate), true);
  assert.equal(chooseMove(mate), null);
  assert.deepEqual(result(mate), { winner: "b", reason: "Checkmate" });
  assert.equal(result(mate, "w"), null);
  assert.ok(chooseMove(mate, true));
});

test("stalemate, insufficient material, repetition and fifty-move draws", () => {
  const stale = position({ a8: "bK", c6: "wK", b6: "wQ" }, "b");
  assert.deepEqual(result(stale), { winner: null, reason: "Stalemate" });
  assert.equal(result(stale, "b"), null);
  const bishops = position({ a1: "wK", c1: "wB", f8: "bB", h8: "bK" });
  assert.equal(result(bishops).reason, "Insufficient material");
  const repeated = play(initial(), "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8");
  assert.equal(result(repeated).reason, "Threefold repetition");
  assert.equal(result(play({ ...initial(), halfmove: 99 }, "g1f3")).reason, "Fifty-move rule");
});

test("unrestricted play reaches all 16 × 63 moves, including friendly captures", () => {
  const pos = play(initial(), "e2e4");
  const choices = new Set();
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 63; j++) {
      const move = chooseMove(pos, true, rolls((i + 0.5) / 16, (j + 0.5) / 63));
      assert.notEqual(move.from, move.to);
      assert.equal(pos.board[move.from][0], "b");
      choices.add(move.from + move.to);
    }
  }
  assert.equal(choices.size, 16 * 63);
  const move = chooseMove(pos, true, rolls(0.5, 48 / 63));
  assert.equal(notation(pos, move), "Ra8xa7");
  const next = applyMove(pos, move);
  assert.equal(next.board.a7, "bR");
  assert.equal(next.board.a8, undefined);
  assert.equal(next.castling, "KQk");
  assert.equal(next.ep, null);
});

test("a raw move may take either king and the human can capture an exposed king", () => {
  const start = position({ e1: "wK", d1: "wR", e8: "bK", d8: "bP" }, "b");
  for (const [to, winner] of [["e1", "b"], ["e8", "w"]]) {
    const next = applyMove(start, { from: "d8", to, unrestricted: true });
    assert.deepEqual(result(next, "b"), { winner, reason: "King captured" });
    assert.equal(chooseMove(next, true), null);
  }
  const exposed = applyMove(start, { from: "e8", to: "d5", unrestricted: true });
  assert.deepEqual(result(play(exposed, "d1d5"), "b"), { winner: "w", reason: "King captured" });
});
