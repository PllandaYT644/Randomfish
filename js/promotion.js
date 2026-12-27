(() => {
  "use strict";

  const dialog = document.getElementById("promotion-dialog");
  const choices = document.getElementById("promotions");
  const names = { Q: "Queen", N: "Knight", R: "Rook", B: "Bishop" };

  globalThis.choosePromotion = function (board, options, human, onChoose) {
    const { from, to } = options[0];
    const source = board.cells[from];
    const target = board.cells[to];
    const atBottom = (to[1] === "1") !== board.flipped;
    const file = "abcdefgh".indexOf(to[0]);
    choices.style.left = (board.flipped ? 7 - file : file) * 12.5 + "%";
    choices.classList.toggle("bottom", atBottom);
    choices.replaceChildren();
    for (const [kind, name] of Object.entries(names)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.kind = kind;
      button.setAttribute("aria-label", name);
      button.setAttribute("aria-keyshortcuts", kind);
      const image = new Image();
      image.src = Chessboard.pieceUrl(human + kind);
      image.alt = "";
      image.draggable = false;
      button.append(image);
      choices.append(button);
    }

    // The modal is in the browser's top layer. Keep its edges on the board.
    function align() {
      const { left, top, width, height } = board.element.getBoundingClientRect();
      Object.assign(dialog.style, {
        left: left + "px", top: top + "px", width: width + "px", height: height + "px"
      });
    }
    const observer = new ResizeObserver(align);
    observer.observe(board.element);
    window.addEventListener("resize", align);
    window.addEventListener("scroll", align);
    align();
    source.classList.add("promoting");
    target.classList.add("promoting");

    function finish(kind) {
      observer.disconnect();
      window.removeEventListener("resize", align);
      window.removeEventListener("scroll", align);
      source.classList.remove("promoting");
      target.classList.remove("promoting");
      dialog.close();
      const move = options.find(option => option.promotion === kind);
      if (move) onChoose(move);
    }

    // A tap can open the picker on pointerdown, before its click arrives.
    let pressed = false;
    dialog.onpointerdown = () => { pressed = true; };
    dialog.onpointercancel = () => { pressed = false; };
    dialog.onclick = event => {
      if (!pressed && (event.detail || event.pointerType || event.sourceCapabilities?.firesTouchEvents)) return;
      finish(event.target.closest("button")?.dataset.kind);
    };
    dialog.oncancel = event => {
      event.preventDefault();
      finish();
    };
    dialog.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const kind = event.key.toUpperCase();
      if (names[kind]) {
        event.preventDefault();
        finish(kind);
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const buttons = [...choices.children];
        const step = (event.key === "ArrowDown") !== atBottom ? 1 : -1;
        buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length].focus();
      }
    };
    dialog.showModal();
  };
})();
