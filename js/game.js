(() => {
  "use strict";

  const chess = RandomfishChess;
  const $ = id => document.getElementById(id);
  const board = new Chessboard($("board"), chooseHumanMove);
  const annotations = createAnnotations(board);
  const game = document.querySelector(".game");
  const dialogs = [...document.querySelectorAll("dialog")];
  const illegal = $("illegal");
  const history = $("history");

  let human, bot, flipped, timeline, view, outcome, timer, startTime;
  const current = () => timeline.at(-1).position;
  const latest = () => timeline.length - 1;
  const freeColor = () => illegal.checked ? bot : null;
  const reviewing = () => view !== latest();

  function start(color) {
    annotations.setMode(false);
    human = color;
    bot = color === "w" ? "b" : "w";
    flipped = human === "b";
    timeline = [{ position: chess.initial() }];
    view = 0;
    outcome = null;
    startTime = Date.now();
    history.replaceChildren();
    $("white-name").textContent = human === "w" ? "Anonymous" : "Randomfish";
    $("black-name").textContent = human === "b" ? "Anonymous" : "Randomfish";
    $("side").textContent = "You play the " + (human === "w" ? "white" : "black") + " pieces";
    $("prompt").textContent = human === "w" ? "It’s your turn!" : "Randomfish is thinking…";
    updateTime();
    update();
  }

  function updateTime() {
    const minutes = Math.floor((Date.now() - startTime) / 60000);
    $("when").textContent = minutes ? minutes + (minutes === 1 ? " minute ago" : " minutes ago") : "right now";
  }

  function chooseHumanMove(options, dragged) {
    if (options.length === 1) {
      play(options[0], dragged);
      return;
    }
    choosePromotion(board, options, human, move => play(move, dragged));
  }

  function play(move, dragged = false) {
    const captured = current().board[move.enPassant ? move.to[0] + move.from[1] : move.to];
    const position = chess.applyMove(current(), move);
    const notation = chess.notation(current(), move, freeColor());
    timeline.push({ position, move, captured });
    view = latest();
    addNotation(notation, move);
    outcome = chess.result(position, freeColor());
    update(dragged ? null : move);
    GameSounds.move(!!captured, !!outcome);
  }

  // Cancel pending replies on navigation, restarts, mode changes and takebacks.
  function scheduleReply() {
    clearTimeout(timer);
    if (outcome || reviewing() || current().turn === human || dialogs.some(d => d.open)) return;
    timer = setTimeout(() => {
      const move = chess.chooseMove(current(), illegal.checked);
      if (move) play(move);
    }, 540);
  }

  function takeBack() {
    // Remove the most recent human move and any reply that followed it.
    const count = current().turn === human ? 2 : 1;
    if (latest() < count) return;
    timeline.splice(-count);
    view = latest();
    while (history.lastElementChild?.dataset.ply > view || history.lastElementChild?.classList.contains("number")) {
      history.lastElementChild.remove();
    }
    outcome = chess.result(current(), freeColor());
    update();
    GameSounds.confirm();
  }

  function goTo(ply) {
    if (ply < 0 || ply > latest() || ply === view) return;
    const animate = ply === view + 1 ? timeline[ply].move : null;
    view = ply;
    update(animate);
  }

  function addNotation(text, move) {
    if (view % 2 === 1) {
      const number = document.createElement("span");
      number.className = "number";
      number.textContent = Math.ceil(view / 2);
      history.append(number);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.dataset.ply = view;
    button.title = move.from + " to " + move.to;
    if (move.unrestricted) {
      button.className = "free";
      button.title += " (illegal moves enabled)";
    }
    history.append(button);
  }

  function renderHistory() {
    $("intro").hidden = latest() > 0 || !!outcome;
    history.hidden = latest() === 0;
    document.querySelector(".log").hidden = !!outcome && latest() === 0;
    history.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const button = history.querySelector('[data-ply="' + view + '"]');
    if (button) {
      button.setAttribute("aria-current", "step");
      const top = button.offsetTop - history.offsetTop;
      if (top < history.scrollTop) history.scrollTop = top;
      else if (top + button.offsetHeight > history.scrollTop + history.clientHeight) {
        history.scrollTop = top + button.offsetHeight - history.clientHeight;
      }
    } else {
      history.scrollTop = 0;
    }
    $("first").disabled = $("previous").disabled = !view;
    $("last").disabled = $("next").disabled = !reviewing();
  }

  function showMaterial(position) {
    const values = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
    const names = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };
    // Score the current board (including promotions), but never cancel out traded pieces.
    let score = 0;
    for (const piece of Object.values(position.board)) {
      score += (piece[0] === human ? 1 : -1) * values[piece[1]];
    }
    const losses = { w: [], b: [] };
    for (let ply = 1; ply <= view; ply++) {
      const piece = timeline[ply].captured;
      if (piece) losses[piece[0]].push(piece[1]);
    }
    for (const color of ["w", "b"]) {
      const row = $(color === human ? "bot-material" : "human-material");
      row.replaceChildren();
      const sorted = losses[color].sort((a, b) => values[a] - values[b] || a.localeCompare(b));
      for (const [index, type] of sorted.entries()) {
        const icon = new Image();
        icon.src = Chessboard.pieceUrl(color + type);
        icon.alt = (color === "w" ? "White " : "Black ") + names[type];
        if (sorted[index - 1] === type) icon.dataset.same = "";
        row.append(icon);
      }
    }
    if (score) {
      const diff = document.createElement("span");
      diff.textContent = "+" + Math.abs(score);
      $(score > 0 ? "human-material" : "bot-material").append(diff);
    }
  }

  function renderStatus() {
    const canUndo = latest() >= (human === "w" ? 1 : 2);
    $("abort").hidden = canUndo;
    $("takeback").hidden = !canUndo;
    $("draw").disabled = $("resign").disabled = !canUndo;
    $("actions").hidden = !!outcome;
    $("ending").hidden = !outcome;
    game.classList.toggle("reviewing", reviewing());
    $("resume").hidden = !reviewing();
    $("rules-button").textContent = illegal.checked ? "No rules" : "Standard";

    let status;
    if (reviewing()) {
      status = view ? "Move " + Math.ceil(view / 2) + " of " + Math.ceil(latest() / 2) : "Starting position";
      $("resume").textContent = outcome ? "Show result" : "Return to game";
    } else if (outcome) {
      const { winner, reason } = outcome;
      const aborted = reason === "Game aborted";
      $("outcome").textContent = aborted ? reason : !winner ? "Draw" : winner === human ? "You win" : "Randomfish wins";
      $("reason").textContent = aborted ? "" : reason;
      status = "Game over";
    } else if (current().turn === human) {
      status = chess.inCheck(current()) ? "Your turn. You’re in check!" : "Your turn";
    } else {
      status = "Waiting for opponent";
    }
    $("turn").textContent = status;
    game.classList.toggle("waiting", !reviewing() && !outcome && current().turn === bot);
  }

  function update(animate = null) {
    const { position, move } = timeline[view];
    annotations.sync(position, flipped);
    const playable = !reviewing() && !outcome && position.turn === human;
    board.render(position, {
      flipped, lastMove: move, animate, moves: playable ? chess.legalMoves(position) : []
    });
    renderHistory();
    showMaterial(position);
    renderStatus();
    scheduleReply();
  }

  function toggleMenu(open) {
    if (open) annotations.setMode(false);
    $("menu").hidden = !open;
    $("menu-button").setAttribute("aria-expanded", String(open));
  }

  function openDialog(id) {
    toggleMenu(false);
    clearTimeout(timer);
    const dialog = $(id);
    dialog.returnValue = "";
    dialog.showModal();
  }

  function confirmEnd(label, text, result) {
    $("confirm-title").textContent = label + "?";
    $("confirm-text").textContent = text;
    $("confirm").textContent = label;
    $("confirm-dialog").onclose = () => {
      if ($("confirm-dialog").returnValue === "yes") {
        outcome = result;
        update();
        if (result.reason === "Game aborted") GameSounds.confirm();
        else GameSounds.result();
      }
    };
    openDialog("confirm-dialog");
  }

  for (const dialog of dialogs) {
    dialog.querySelector(".dismiss")?.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", scheduleReply);
  }

  illegal.onchange = () => {
    if (!outcome) {
      outcome = chess.result(current(), freeColor());
      if (outcome) GameSounds.result();
    }
    update();
  };
  $("flip").onclick = () => { flipped = !flipped; update(); };
  $("first").onclick = () => goTo(0);
  $("previous").onclick = () => goTo(view - 1);
  $("next").onclick = () => goTo(view + 1);
  $("last").onclick = $("resume").onclick = () => goTo(latest());
  history.onclick = event => {
    if (event.target.dataset.ply) goTo(Number(event.target.dataset.ply));
  };
  $("menu-button").onclick = () => toggleMenu($("menu").hidden);
  $("draw-mode").addEventListener("click", () => toggleMenu(false));
  document.addEventListener("click", event => {
    if (!event.target.closest(".toolbar")) toggleMenu(false);
  });
  $("new-game").onclick = $("rematch").onclick = () => openDialog("new-dialog");
  $("rules-button").onclick = $("how-to").onclick = () => openDialog("rules-dialog");
  for (const option of ["white", "random", "black"]) {
    $("play-" + option).onclick = () => {
      $("new-dialog").close();
      GameSounds.confirm();
      start(option === "random" ? (Math.random() < .5 ? "w" : "b") : option[0]);
    };
  }
  for (const id of ["hints", "coords"]) {
    $(id).onclick = () => {
      const hidden = $("board").classList.toggle("no-" + id);
      $(id).setAttribute("aria-pressed", String(!hidden));
    };
  }
  $("abort").onclick = () => confirmEnd("Abort game", "This game will end without a result.", { winner: null, reason: "Game aborted" });
  $("takeback").onclick = takeBack;
  $("draw").onclick = () => confirmEnd("Offer a draw", "Randomfish always accepts a draw.", { winner: null, reason: "By agreement" });
  $("resign").onclick = () => confirmEnd("Resign", "Randomfish will win this game.", { winner: bot, reason: "By resignation" });

  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey || dialogs.some(d => d.open)) return;
    if (event.key === "Escape") {
      if (!$("menu").hidden) {
        toggleMenu(false);
        $("menu-button").focus();
      } else if (!annotations.escape() && reviewing()) goTo(latest());
      return;
    }
    const key = { ArrowLeft: "previous", ArrowRight: "next", Home: "first", End: "last", f: "flip", d: "draw-mode" }[event.key];
    if (key) {
      event.preventDefault();
      $(key).click();
    }
  });

  const grip = $("resize");
  grip.onpointerdown = event => {
    const size = $("board").offsetWidth;
    const start = event.clientY;
    grip.setPointerCapture(event.pointerId);
    grip.onpointermove = move => game.style.setProperty("--requested", size + move.clientY - start + "px");
  };
  grip.onlostpointercapture = () => { grip.onpointermove = null; };
  grip.ondblclick = () => game.style.removeProperty("--requested");

  start("w");
  setInterval(updateTime, 30000);
})();
