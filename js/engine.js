// Positions and moves are plain data so the UI can retain earlier positions for replay.
(function () {
  "use strict";

  const files = "abcdefgh";
  const squares = Array.from({ length: 64 }, (_, i) => files[i % 8] + (1 + Math.floor(i / 8)));
  const other = color => color === "w" ? "b" : "w";
  const kingOf = (board, color) => squares.find(sq => board[sq] === color + "K");
  const home = { a1: "Q", e1: "KQ", h1: "K", a8: "q", e8: "kq", h8: "k" };
  const straight = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const directions = [...straight, ...diagonal];
  const jumps = [[1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]];

  function step(sq, dx, dy) {
    const file = files[files.indexOf(sq[0]) + dx];
    const rank = Number(sq[1]) + dy;
    return file && rank >= 1 && rank <= 8 ? file + rank : null;
  }

  // Cache board geometry once. Each ray is ordered from nearest to farthest.
  const paths = {};
  for (const sq of squares) {
    const rays = directions.map(([dx, dy]) => {
      const line = [];
      for (let to = step(sq, dx, dy); to; to = step(to, dx, dy)) line.push(to);
      return line;
    });
    paths[sq] = {
      R: rays.slice(0, 4), B: rays.slice(4), Q: rays,
      N: jumps.map(([dx, dy]) => step(sq, dx, dy)).filter(Boolean),
      K: rays.map(line => line[0]).filter(Boolean)
    };
  }

  function initial() {
    const board = {};
    for (const [i, file] of [...files].entries()) {
      board[file + "1"] = "w" + "RNBQKBNR"[i];
      board[file + "2"] = "wP";
      board[file + "7"] = "bP";
      board[file + "8"] = "b" + "RNBQKBNR"[i];
    }
    const position = { board, turn: "w", castling: "KQkq", ep: null, halfmove: 0 };
    position.history = [key(position)];
    return position;
  }

  function attacked(board, sq, by) {
    const dy = by === "w" ? -1 : 1;
    if (board[step(sq, -1, dy)] === by + "P" || board[step(sq, 1, dy)] === by + "P") return true;
    if (paths[sq].N.some(to => board[to] === by + "N")) return true;
    if (paths[sq].K.some(to => board[to] === by + "K")) return true;
    for (const type of ["R", "B"]) {
      for (const ray of paths[sq][type]) {
        for (const to of ray) {
          const piece = board[to];
          if (!piece) continue;
          if (piece === by + type || piece === by + "Q") return true;
          break;
        }
      }
    }
    return false;
  }

  function inCheck(position, color = position.turn) {
    const king = kingOf(position.board, color);
    return !!king && attacked(position.board, king, other(color));
  }

  function pawnMoves({ board, turn, ep }, from, moves) {
    const dy = turn === "w" ? 1 : -1;
    const add = to => {
      if (to[1] === "1" || to[1] === "8") {
        for (const promotion of "QRBN") moves.push({ from, to, promotion });
      } else {
        moves.push({ from, to });
      }
    };
    const forward = step(from, 0, dy);
    if (forward && !board[forward]) {
      add(forward);
      const double = step(forward, 0, dy);
      if (from[1] === (turn === "w" ? "2" : "7") && !board[double]) add(double);
    }
    for (const dx of [-1, 1]) {
      const to = step(from, dx, dy);
      if (!to) continue;
      if (board[to]?.[0] === other(turn)) add(to);
      if (to === ep && !board[to] && board[to[0] + from[1]] === other(turn) + "P") {
        moves.push({ from, to, enPassant: true });
      }
    }
  }

  function castlingMoves({ board, turn, castling }, from, moves) {
    const rank = turn === "w" ? "1" : "8";
    if (!castling || from !== "e" + rank || attacked(board, from, other(turn))) return;
    for (const castle of ["K", "Q"]) {
      const right = turn === "w" ? castle : castle.toLowerCase();
      const kingSide = castle === "K";
      if (!castling.includes(right)) continue;
      if (board[(kingSide ? "h" : "a") + rank] !== turn + "R") continue;
      if ([...(kingSide ? "fg" : "bcd")].some(file => board[file + rank])) continue;
      if (attacked(board, (kingSide ? "f" : "d") + rank, other(turn))) continue;
      moves.push({ from, to: (kingSide ? "g" : "c") + rank, castle });
    }
  }

  function candidates(position) {
    const { board, turn } = position;
    const moves = [];
    for (const from of squares) {
      const piece = board[from];
      if (piece?.[0] !== turn) continue;
      const type = piece[1];
      if (type === "P") {
        pawnMoves(position, from, moves);
      } else if (type === "K" || type === "N") {
        for (const to of paths[from][type]) {
          if (board[to]?.[0] !== turn) moves.push({ from, to });
        }
        if (type === "K") castlingMoves(position, from, moves);
      } else {
        for (const ray of paths[from][type]) {
          for (const to of ray) {
            if (board[to]?.[0] !== turn) moves.push({ from, to });
            if (board[to]) break;
          }
        }
      }
    }
    return moves;
  }

  function movedBoard(board, { from, to, promotion, enPassant, castle }) {
    const next = { ...board };
    delete next[from];
    if (enPassant) delete next[to[0] + from[1]];
    if (castle) {
      const rook = (castle === "K" ? "h" : "a") + from[1];
      next[(castle === "K" ? "f" : "d") + from[1]] = board[rook];
      delete next[rook];
    }
    next[to] = promotion ? board[from][0] + promotion : board[from];
    return next;
  }

  function legalMoves(position) {
    const { board, turn } = position;
    const king = kingOf(board, turn);
    if (!king || !kingOf(board, other(turn))) return [];
    return candidates(position).filter(move => {
      const target = move.from === king ? move.to : king;
      return !attacked(movedBoard(board, move), target, other(turn));
    });
  }

  function key(position) {
    // En passant changes a repetition only when the capture is actually legal.
    const ep = position.ep && legalMoves(position).some(m => m.enPassant) ? position.ep : "-";
    const layout = squares.map(sq => position.board[sq] || "-").join("");
    return [layout, position.turn, position.castling, ep].join(" ");
  }

  // Accept moves returned by legalMoves or chooseMove. Never mutate a saved position.
  function applyMove(position, move) {
    const { board, turn, castling = "", halfmove = 0, history = [] } = position;
    const { from, to } = move;
    const pawn = board[from][1] === "P";
    const double = pawn && !move.unrestricted && Math.abs(from[1] - to[1]) === 2;
    const lost = (home[from] || "") + (home[to] || "");
    const next = {
      board: movedBoard(board, move),
      turn: other(turn),
      castling: [...castling].filter(right => !lost.includes(right)).join(""),
      ep: double ? from[0] + (turn === "w" ? "3" : "6") : null,
      halfmove: pawn || board[to] ? 0 : halfmove + 1
    };
    next.history = [...history, key(next)];
    return next;
  }

  function chooseMove(position, unrestricted = false, rng = Math.random) {
    const pick = list => list[Math.floor(rng() * list.length)];
    if (unrestricted) {
      // A teleport may land on a friendly piece or either king. No special moves apply.
      const { board, turn } = position;
      if (!kingOf(board, turn) || !kingOf(board, other(turn))) return null;
      const from = pick(squares.filter(sq => board[sq]?.[0] === turn));
      const to = pick(squares.filter(sq => sq !== from));
      return { from, to, unrestricted: true };
    }
    const moves = legalMoves(position);
    if (!moves.length) return null;
    // Choose the piece, then the square. Promotions must not give a square four votes.
    const from = pick([...new Set(moves.map(m => m.from))]);
    const options = moves.filter(m => m.from === from);
    const to = pick([...new Set(options.map(m => m.to))]);
    const choices = options.filter(m => m.to === to);
    return choices.length === 1 ? choices[0] : pick(choices);
  }

  function insufficient(board) {
    const pieces = squares.filter(sq => board[sq] && board[sq][1] !== "K");
    if (!pieces.length) return true;
    if (pieces.length === 1 && board[pieces[0]][1] === "N") return true;
    const parity = sq => (files.indexOf(sq[0]) + Number(sq[1])) % 2;
    return pieces.every(sq => board[sq][1] === "B" && parity(sq) === parity(pieces[0]));
  }

  function result(position, freeColor = null) {
    const { board, turn, history = [] } = position;
    for (const color of ["w", "b"]) {
      if (!kingOf(board, color)) return { winner: other(color), reason: "King captured" };
    }
    if (turn === freeColor) return null;
    if (!legalMoves(position).length) {
      return inCheck(position)
        ? { winner: other(turn), reason: "Checkmate" }
        : { winner: null, reason: "Stalemate" };
    }
    if (freeColor) return null;
    if (insufficient(board)) return { winner: null, reason: "Insufficient material" };
    if (position.halfmove >= 100) return { winner: null, reason: "Fifty-move rule" };
    if (history.filter(k => k === history[history.length - 1]).length >= 3) {
      return { winner: null, reason: "Threefold repetition" };
    }
    return null;
  }

  function notation(position, move, freeColor = null) {
    const { from, to, promotion, castle, enPassant, unrestricted } = move;
    const piece = position.board[from];
    const capture = !!position.board[to] || enPassant;
    const symbol = piece[1] === "P" ? "" : piece[1];
    let text;
    if (unrestricted) {
      text = symbol + from + (capture ? "x" : "–") + to;
    } else if (castle) {
      text = castle === "K" ? "O-O" : "O-O-O";
    } else {
      text = symbol;
      if (!symbol && capture) text = from[0];
      if (symbol && symbol !== "K") {
        const rivals = legalMoves(position).filter(m =>
          m.to === to && m.from !== from && position.board[m.from] === piece
        );
        if (rivals.length) {
          if (!rivals.some(m => m.from[0] === from[0])) text += from[0];
          else if (!rivals.some(m => m.from[1] === from[1])) text += from[1];
          else text += from;
        }
      }
      text += (capture ? "x" : "") + to;
      if (promotion) text += "=" + promotion;
      if (enPassant) text += " e.p.";
    }
    // An unrestricted capture of either king ends the game without a check.
    if (position.board[to]?.[1] === "K") return text;
    const next = applyMove(position, move);
    if (inCheck(next)) text += next.turn !== freeColor && !legalMoves(next).length ? "#" : "+";
    return text;
  }

  const api = { initial, legalMoves, chooseMove, applyMove, notation, inCheck, result };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.RandomfishChess = api;
})();
