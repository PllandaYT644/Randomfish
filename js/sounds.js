(() => {
  "use strict";

  const toggle = document.getElementById("sound");
  const preference = "randomfish.sound";
  const clips = {};
  let enabled = true;
  let resultTimer;

  // Local files and private windows may not have persistent storage.
  try { enabled = localStorage.getItem(preference) !== "off"; } catch {}
  toggle.setAttribute("aria-pressed", String(enabled));

  for (const name of ["Move", "Capture", "Confirmation", "GenericNotify"]) {
    const audio = new Audio();
    audio.preload = "auto";
    for (const [ext, type] of [["mp3", "audio/mpeg"], ["ogg", "audio/ogg"]]) {
      const source = document.createElement("source");
      source.src = "lichess%20stuff/standard/" + name + "." + ext;
      source.type = type;
      audio.append(source);
    }
    document.body.append(audio);
    clips[name] = audio;
  }

  function play(name) {
    if (!enabled) return;
    const clip = clips[name];
    clip.currentTime = 0;
    // A browser can deny playback without a user gesture. Keep the game playable.
    clip.play().catch(() => {});
  }

  function confirm() {
    clearTimeout(resultTimer);
    play("Confirmation");
  }

  toggle.onclick = () => {
    enabled = !enabled;
    toggle.setAttribute("aria-pressed", String(enabled));
    try { localStorage.setItem(preference, enabled ? "on" : "off"); } catch {}
    if (enabled) confirm();
    else {
      clearTimeout(resultTimer);
      for (const audio of Object.values(clips)) audio.pause();
    }
  };

  // The standard set uses the same notification for wins, losses and draws.
  globalThis.GameSounds = {
    confirm,
    move(capture, gameOver) {
      play(capture ? "Capture" : "Move");
      if (gameOver && enabled) resultTimer = setTimeout(() => play("GenericNotify"), 250);
    },
    result() { play("GenericNotify"); }
  };
})();
