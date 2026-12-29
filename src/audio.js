// STACK BLITZ AUDIO
// Tracks and effects are replaceable files in /assets.
const TRACKS = {
  menu: new URL("../assets/MenuMusic.mp3", import.meta.url).href,
  game: new URL("../assets/gameplayLoop_OLD.mp3", import.meta.url).href,
  frenzy: new URL("../assets/frenzy_OLD.mp3", import.meta.url).href
};
const EFFECTS = {
  hold: new URL("../assets/hold.wav", import.meta.url).href,
  cycle: new URL("../assets/cycle.wav", import.meta.url).href,
  tspin: new URL("../assets/Tspin.mp3", import.meta.url).href,
  allClear: new URL("../assets/AllClear.wav", import.meta.url).href,
  countdown: new URL("../assets/LAST_10_SEC_CLICK.wav", import.meta.url).href,
  timeout: new URL("../assets/time_out.wav", import.meta.url).href,
  topout: new URL("../assets/topout.wav", import.meta.url).href
};

class AudioManager {
  constructor() {
    this.track = null;
    this.trackName = null;
    this.unlocked = false;
    this.muted = false;
    this.effects = new Map();
    this.lastCountdownSecond = null;
    this.volume = 0.72;
  }

  unlock() {
    this.unlocked = true;
    if (this.track) this.track.play().catch(() => {});
  }

  playTrack(name) {
    const src = TRACKS[name];
    if (!src || this.trackName === name) return;
    const next = new Audio(src);
    next.loop = true;
    next.preload = "auto";
    next.volume = 0;
    const previous = this.track;
    this.track = next;
    this.trackName = name;
    if (this.unlocked && !this.muted) next.play().catch(() => {});
    const started = performance.now();
    const fade = () => {
      const progress = Math.min(1, (performance.now() - started) / 650);
      next.volume = this.muted ? 0 : this.volume * progress;
      if (previous) previous.volume = this.muted ? 0 : this.volume * (1 - progress);
      if (progress < 1) requestAnimationFrame(fade);
      else if (previous) { previous.pause(); previous.src = ""; }
    };
    requestAnimationFrame(fade);
  }

  stopTrack() {
    if (this.track) {
      this.track.pause();
      this.track.currentTime = 0;
    }
    this.track = null;
    this.trackName = null;
  }

  playEffect(name) {
    const src = EFFECTS[name];
    if (!src || this.muted || !this.unlocked) return;
    const now = performance.now();
    const previous = this.effects.get(name);
    if (previous && !previous.ended && now - (previous._startedAt || 0) < 90) return;
    const effect = new Audio(src);
    effect.volume = 0.9;
    effect._startedAt = now;
    this.effects.set(name, effect);
    effect.play().catch(() => {});
  }

  countdown(timeLeft) {
    const second = Math.ceil(timeLeft);
    if (second <= 10 && second > 0 && second !== this.lastCountdownSecond) {
      this.lastCountdownSecond = second;
      this.playEffect("countdown");
    }
    if (second > 10) this.lastCountdownSecond = null;
  }
}

export const audio = new AudioManager();
