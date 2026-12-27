/*! Chessground by the Lichess team, GPL-3.0-or-later. See vendor/chessground-LICENSE.txt. */
import { Chessground } from "@lichess-org/chessground";
import * as draw from "@lichess-org/chessground/draw";

// The existing board owns chess moves and keyboard focus. Chessground's transparent
// board owns the drawing state and SVG, with pointer events routed to its draw API.
window.createAnnotations = function (board) {
  const element = board.element;
  // Each move has its own position object, even when the same board repeats.
  const drawings = new WeakMap();
  const ground = Chessground(document.getElementById("annotations"), {
    fen: "8/8/8/8/8/8/8/8",
    viewOnly: true,
    coordinates: false,
    animation: { enabled: false },
    drawable: {
      enabled: true, visible: true, defaultSnapToValidMove: false,
      onChange(shapes) {
        if (shapes.length) drawings.set(board.position, shapes.slice());
        else drawings.delete(board.position);
      }
    }
  });
  const state = ground.state;
  const tools = document.getElementById("drawing-tools");
  const toggle = document.getElementById("draw-mode");
  const colors = tools.querySelectorAll("[data-brush]");
  let brush = "green";
  let pointer = null;
  let clearOnClick = false;

  function cancel() {
    pointer = null;
    draw.cancel(state);
  }

  function clear() {
    cancel();
    draw.clear(state);
  }

  function setMode(enabled) {
    cancel();
    if (enabled) board.select(null);
    element.classList.toggle("drawing", enabled);
    toggle.setAttribute("aria-pressed", String(enabled));
    tools.hidden = !enabled;
  }

  toggle.onclick = () => setMode(tools.hidden);
  document.getElementById("done-drawing").onclick = () => setMode(false);
  document.getElementById("clear-drawings").onclick = clear;
  for (const button of colors) {
    button.onclick = () => {
      brush = button.dataset.brush;
      for (const choice of colors) choice.setAttribute("aria-pressed", String(choice === button));
    };
  }

  element.addEventListener("contextmenu", e => e.preventDefault());
  element.addEventListener("pointerdown", e => {
    if (!e.isPrimary || board.drag || (e.button !== 2 && e.button !== 0)) return;
    const plainLeft = e.button === 0 && !e.shiftKey;
    if (plainLeft && tools.hidden) {
      clear();
      return;
    }
    e.stopImmediatePropagation();
    cancel();
    state.dom.bounds.clear();
    draw.start(state, e);
    if (!state.drawable.current) return;
    if (!tools.hidden && e.button === 0) state.drawable.current.brush = brush;
    // In drawing mode, wait for release to distinguish a click from an arrow drag.
    clearOnClick = plainLeft && e.pointerType === "mouse";
    pointer = e.pointerId;
    element.setPointerCapture(pointer);
  }, true);
  element.addEventListener("pointermove", e => {
    if (e.pointerId === pointer) draw.move(state, e);
  });
  element.addEventListener("pointerup", e => {
    if (e.pointerId !== pointer) return;
    const shape = state.drawable.current;
    // A fast click may finish before Chessground's next animation frame.
    const end = ground.getKeyAtDomPos([e.clientX, e.clientY]);
    if (clearOnClick && end === shape.orig) return clear();
    shape.mouseSq = end;
    shape.dest = end === shape.orig ? undefined : end;
    draw.end(state);
    pointer = null;
  });
  element.addEventListener("lostpointercapture", e => {
    if (pointer === e.pointerId) cancel();
  });
  window.addEventListener("blur", cancel);

  return {
    setMode,
    clear,
    escape() {
      if (pointer !== null) cancel();
      else if (!tools.hidden) setMode(false);
      else if (state.drawable.shapes.length) clear();
      else return false;
      return true;
    },
    sync(position, flipped) {
      if (position !== board.position) {
        cancel();
        ground.setShapes(drawings.get(position) ?? []);
      }
      if (flipped !== board.flipped) {
        cancel();
        ground.set({ orientation: flipped ? "black" : "white" });
      }
    }
  };
};
