(() => {
  "use strict";

  const files = "abcdefgh";
  const pieces = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };
  const colors = { w: "White", b: "Black" };

  class Chessboard {
    static pieceUrl(piece) {
      return "lichess%20stuff/cburnett/" + piece + ".svg";
    }

    constructor(element, onMove) {
      this.element = element;
      this.onMove = onMove;
      this.cells = {};
      this.moves = [];
      this.focus = "e2";
      element.addEventListener("pointerdown", event => this.press(event));
      element.addEventListener("pointermove", event => this.hover(event));
      element.addEventListener("pointerup", event => this.release(event));
      element.addEventListener("lostpointercapture", () => this.clearDrag());
      element.addEventListener("focusout", () => element.classList.remove("pointer"));
      element.addEventListener("keydown", event => this.keydown(event));
      // Some mobile browsers also give a touch-generated click zero detail.
      element.addEventListener("click", event => {
        const cell = event.target.closest(".square");
        if (cell && event.detail === 0 && !event.pointerType && !event.sourceCapabilities?.firesTouchEvents) {
          this.activate(cell.dataset.square);
        }
      });
    }

    layout(flipped) {
      this.flipped = flipped;
      this.element.replaceChildren();
      for (let i = 0; i < 64; i++) {
        const index = flipped ? 63 - i : i;
        const col = index % 8;
        const row = Math.floor(index / 8);
        const square = files[col] + (8 - row);
        const cell = document.createElement("button");
        cell.type = "button";
        cell.dataset.square = square;
        cell.className = "square " + ((row + col) % 2 ? "dark" : "light");
        cell.tabIndex = square === this.focus ? 0 : -1;
        if (i % 8 === 7) cell.append(this.label("rank", square[1]));
        if (i >= 56) cell.append(this.label("file", square[0]));
        this.element.append(cell);
        this.cells[square] = cell;
      }
    }

    label(type, text) {
      const span = document.createElement("span");
      span.className = type;
      span.textContent = text;
      return span;
    }

    render(position, { flipped, moves, lastMove, animate }) {
      this.clearDrag();
      if (flipped !== this.flipped) this.layout(flipped);
      this.moves = moves;
      this.position = position;
      const checked = RandomfishChess.inCheck(position);
      const movable = new Set(moves.map(move => move.from));
      for (const [square, cell] of Object.entries(this.cells)) {
        const piece = position.board[square];
        const image = cell.querySelector("img");
        if (image?.dataset.piece !== piece) {
          image?.remove();
          if (piece) {
            const img = new Image();
            img.className = "piece";
            img.alt = "";
            img.draggable = false;
            img.dataset.piece = piece;
            img.src = Chessboard.pieceUrl(piece);
            cell.append(img);
          }
        }
        const name = piece ? colors[piece[0]] + " " + pieces[piece[1]] : "empty";
        cell.setAttribute("aria-label", square + ", " + name);
        cell.classList.toggle("playable", movable.has(square));
        cell.classList.toggle("latest", square === lastMove?.from || square === lastMove?.to);
        cell.classList.toggle("check", checked && piece === position.turn + "K");
      }
      this.select(null);
      if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this.slide(animate.from, animate.to);
        if (animate.castle) {
          const rank = animate.from[1];
          const kingSide = animate.castle === "K";
          this.slide((kingSide ? "h" : "a") + rank, (kingSide ? "f" : "d") + rank);
        }
      }
    }

    slide(from, to) {
      const piece = this.cells[to].querySelector("img");
      const dir = this.flipped ? -100 : 100;
      const x = (files.indexOf(from[0]) - files.indexOf(to[0])) * dir;
      const y = (to[1] - from[1]) * dir;
      piece.animate([
        { transform: "translate(" + x + "%," + y + "%)", zIndex: 3 },
        { transform: "translate(0,0)", zIndex: 3 }
      ], { duration: 185, easing: "ease-out" });
    }

    select(square) {
      this.selected = square;
      const targets = new Set(this.moves.filter(m => m.from === square).map(m => m.to));
      for (const [name, cell] of Object.entries(this.cells)) {
        cell.classList.toggle("selected", name === square);
        cell.classList.toggle("target", targets.has(name));
        cell.classList.toggle("capture", targets.has(name) && !!this.position.board[name]);
        cell.setAttribute("aria-pressed", String(name === square));
      }
    }

    activate(square, dragged = false) {
      const options = this.moves.filter(m => m.from === this.selected && m.to === square);
      if (options.length) {
        this.select(null);
        this.onMove(options, dragged);
      } else {
        const selectable = this.cells[square]?.classList.contains("playable");
        this.select(selectable && square !== this.selected ? square : null);
      }
    }

    focusSquare(square) {
      this.cells[this.focus].tabIndex = -1;
      this.focus = square;
      this.cells[square].tabIndex = 0;
      this.cells[square].focus({ preventScroll: true });
    }

    keydown(event) {
      this.element.classList.remove("pointer");
      if (event.key === "Escape") {
        this.clearDrag();
        this.select(null);
        return;
      }
      const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key];
      if (!offset) return;
      event.preventDefault();
      event.stopPropagation();
      const cells = [...this.element.children];
      const index = cells.indexOf(event.target);
      if ((offset === -1 && index % 8 === 0) || (offset === 1 && index % 8 === 7)) return;
      const next = cells[index + offset];
      if (next) this.focusSquare(next.dataset.square);
    }

    press(event) {
      if (event.button !== 0 || !event.isPrimary || this.drag) return;
      const cell = event.target.closest(".square");
      if (!cell) return;
      event.preventDefault();
      const from = cell.dataset.square;
      this.focusSquare(from);
      this.element.classList.add("pointer");
      if (!cell.classList.contains("playable")) {
        this.activate(from);
        return;
      }
      this.drag = {
        from, id: event.pointerId, x: event.clientX, y: event.clientY,
        wasSelected: this.selected === from
      };
      this.select(from);
      this.element.setPointerCapture(event.pointerId);
    }

    underPointer(event) {
      const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest(".square");
      return cell?.dataset.square;
    }

    hover(event) {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      const { clientX: x, clientY: y } = event;
      if (!drag.ghost) {
        if (Math.hypot(x - drag.x, y - drag.y) < 5) return;
        const source = this.cells[drag.from];
        source.classList.add("dragging");
        drag.ghost = source.querySelector("img").cloneNode();
        drag.ghost.className = "drag-piece";
        drag.size = source.offsetWidth * (event.pointerType === "touch" ? 1.25 : 1);
        drag.ghost.style.width = drag.size + "px";
        document.body.append(drag.ghost);
      }
      drag.ghost.style.transform = "translate(" + (x - drag.size / 2) + "px," + (y - drag.size / 2) + "px)";
      drag.hovered?.classList.remove("hovered");
      drag.hovered = this.cells[this.underPointer(event)];
      drag.hovered?.classList.add("hovered");
    }

    release(event) {
      const drag = this.drag;
      if (!drag || drag.id !== event.pointerId) return;
      const to = this.underPointer(event);
      this.clearDrag();
      if (drag.ghost && to !== drag.from) this.activate(to, true);
      else if (drag.wasSelected) this.select(null);
    }

    clearDrag() {
      if (!this.drag) return;
      this.cells[this.drag.from].classList.remove("dragging");
      this.drag.ghost?.remove();
      this.drag.hovered?.classList.remove("hovered");
      this.drag = null;
    }
  }

  globalThis.Chessboard = Chessboard;
})();
