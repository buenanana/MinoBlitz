// STACK BLITZ AUDIO
// Preload effect voices early so the first trigger does not have to fetch its file.
const TRACKS = {
  menu: new URL("../assets/MenuMusic.mp3", import.meta.url).href,
  game: new URL("../assets/gameplayLoop_OLD.mp3", import.meta.url).href,
  frenzy: new URL("../assets/frenzy_OLD.mp3", import.meta.url).href
};

const EFFECTS = {
  hold: new URL("../assets/hold.wav", import.meta.url).href,
  buttonPress: new URL("../assets/button press.wav", import.meta.url).href,
  equipPowerup: new URL("../assets/equip powerup.wav", import.meta.url).href,
  unequipPowerup: new URL("../assets/unequip powerup.wav", import.meta.url).href,
  selectFinisher: new URL("../assets/select finisher.wav", import.meta.url).href,
  purchaseFinisher: new URL("../assets/purchase finisher.wav", import.meta.url).href,
  powerupActivate: new URL("../assets/powerup_activate.wav", import.meta.url).href,
  lasers: new URL("../assets/lazers.wav", import.meta.url).href,
  magnet: new URL("../assets/magnet.wav", import.meta.url).href,
  timeShift: new URL("../assets/time_shift.wav", import.meta.url).href,
  allLineClears: new URL("../assets/all_lineclears.wav", import.meta.url).href,
  cascadeCombo1: new URL("../assets/cascade_chain/cascadecombo_1.wav", import.meta.url).href,
  cascadeCombo2: new URL("../assets/cascade_chain/cascadecombo_2.wav", import.meta.url).href,
  cascadeCombo3: new URL("../assets/cascade_chain/cascadecombo_3.wav", import.meta.url).href,
  cascadeCombo4: new URL("../assets/cascade_chain/cascadecombo_4.wav", import.meta.url).href,
  cascadeCombo5: new URL("../assets/cascade_chain/cascadecombo_5.wav", import.meta.url).href,
  cascadeCombo6: new URL("../assets/cascade_chain/cascadecombo_6.wav", import.meta.url).href,
  cascadeCombo7: new URL("../assets/cascade_chain/cascadecombo_7.wav", import.meta.url).href,
  cascadeCombo8: new URL("../assets/cascade_chain/cascadecombo_8.wav", import.meta.url).href,
  popcornPopping: new URL("../assets/popcorn-popping.wav", import.meta.url).href,
  pieceLock: new URL("../assets/Piece-Lock.mp3", import.meta.url).href,
  cycle: new URL("../assets/cycle.wav", import.meta.url).href,
  tspin: new URL("../assets/Tspin.mp3", import.meta.url).href,
  allClear: new URL("../assets/AllClear.wav", import.meta.url).href,
  countdown: new URL("../assets/LAST_10_SEC_CLICK.wav", import.meta.url).href,
  timeout: new URL("../assets/time_out.wav", import.meta.url).href,
  loadingScreen: new URL("../assets/loadingscreen.wav", import.meta.url).href,
  roundIntro321: new URL("../assets/321.wav", import.meta.url).href,
  roundIntroTimeAppear: new URL("../assets/timeanim_sequence_1.wav", import.meta.url).href,
  roundIntroTimeFly: new URL("../assets/timeanim_sequence_2.wav", import.meta.url).href,
  topout: new URL("../assets/topout.wav", import.meta.url).href,
  lineSingle: new URL("../assets/lineclear/single.mp3", import.meta.url).href,
  lineDouble: new URL("../assets/lineclear/double.mp3", import.meta.url).href,
  lineTriple: new URL("../assets/lineclear/triple.mp3", import.meta.url).href,
  lineQuad: new URL("../assets/lineclear/quad.mp3", import.meta.url).href,
  lineQuadPlus: new URL("../assets/lineclear/quadplus.mp3", import.meta.url).href,
  lucky7_1: new URL("../assets/superseven/SFX_Lucky7_Mino_land_1.mp3", import.meta.url).href,
  lucky7_2: new URL("../assets/superseven/SFX_Lucky7_Mino_land_2.mp3", import.meta.url).href,
  lucky7_3: new URL("../assets/superseven/SFX_Lucky7_Mino_land_3.mp3", import.meta.url).href,
  lucky7_4: new URL("../assets/superseven/SFX_Lucky7_Mino_land_4.mp3", import.meta.url).href,
  lucky7_5: new URL("../assets/superseven/SFX_Lucky7_Mino_land_5.mp3", import.meta.url).href,
  lucky7_6: new URL("../assets/superseven/SFX_Lucky7_Mino_land_6.mp3", import.meta.url).href,
  lucky7_7: new URL("../assets/superseven/SFX_Lucky7_Mino_land_7.mp3", import.meta.url).href,
};

// Only a T-spin recording currently exists. Keep the other spin categories
// separate so they never accidentally play the T-spin recording.
const SPIN_EFFECTS = {
  "t-spin": "tspin",
  "t-spin-mini": "tspin",
  "all-spin": "tspin",
  "all-spin-mini": "tspin"
};

class AudioManager {
  constructor() {
    this.track = null;
    this.trackName = null;
    this.unlocked = false;
    this.muted = false;
    this.effects = new Map();
    this.lastCountdownSecond = null;
    this.musicVolume = 0.72;
    this.effectsVolume = 0.9;

    for (const [name, src] of Object.entries(EFFECTS)) {
      const voices = Array.from({ length: 3 }, () => {
        const audio = new Audio(src);
        audio.preload = "auto";
        audio.volume = this.effectsVolume;
        audio.load();
        return audio;
      });
      this.effects.set(name, { voices, nextVoice: 0 });
    }
  }

  setMusicVolume(value) {
    this.musicVolume = Math.max(0, Math.min(1, Number(value) || 0));
    if (this.track) this.track.volume = this.muted ? 0 : this.musicVolume;
  }

  setEffectsVolume(value) {
    this.effectsVolume = Math.max(0, Math.min(1, Number(value) || 0));
    for (const { voices } of this.effects.values()) {
      for (const voice of voices) voice.volume = this.effectsVolume;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.track) this.track.volume = this.muted ? 0 : this.musicVolume;
  }

  unlock() {
    this.unlocked = true;
    if (this.track && !this.muted) this.track.play().catch(() => {});
  }

  playTrack(name) {
    const src = TRACKS[name];
    if (!src || this.trackName === name) return;
    const next = new Audio(src);
    next.loop = true;
    next.preload = "auto";
    next.volume = 0;
    next.load();

    const previous = this.track;
    this.track = next;
    this.trackName = name;
    if (this.unlocked && !this.muted) next.play().catch(() => {});

    const started = performance.now();
    const fade = () => {
      const progress = Math.min(1, (performance.now() - started) / 450);
      next.volume = this.muted ? 0 : this.musicVolume * progress;
      if (previous) previous.volume = this.muted ? 0 : this.musicVolume * (1 - progress);
      if (progress < 1) requestAnimationFrame(fade);
      else if (previous) {
        previous.pause();
        previous.removeAttribute("src");
        previous.load();
      }
    };
    requestAnimationFrame(fade);
  }

  stopTrack() {
    if (!this.track) return;
    this.track.pause();
    this.track.currentTime = 0;
    this.track = null;
    this.trackName = null;
  }

  playEffect(name) {
    const entry = this.effects.get(name);
    if (!entry || this.muted || !this.unlocked) return;

    const { voices } = entry;
    let voice = voices.find(candidate => candidate.paused || candidate.ended);
    if (!voice) {
      voice = voices[entry.nextVoice];
      entry.nextVoice = (entry.nextVoice + 1) % voices.length;
    }

    try {
      voice.pause();
      voice.currentTime = 0;
    } catch {}
    voice.play().catch(() => {});
    return voice;
  }

  playLineClear(count, includeShared = true) {
    if (count <= 0) return;
    const name = count === 1 ? "lineSingle"
      : count === 2 ? "lineDouble"
      : count === 3 ? "lineTriple"
      : count === 4 ? "lineQuad" : "lineQuadPlus";
    if (includeShared) this.playEffect("allLineClears");
    this.playEffect(name);
  }

  playCascadeCombo(chain) {
    const level = chain > 8 ? 6 + Math.floor(Math.random() * 3) : Math.max(1, Math.min(8, Math.floor(chain)));
    this.playEffect(`cascadeCombo${level}`);
  }

  playLuckySevenLanding(index) {
    const safeIndex = Math.max(1, Math.min(7, index));
    this.playEffect(`lucky7_${safeIndex}`);
  }

  playSpin(spin) {
    const effectName = SPIN_EFFECTS[spin];
    if (effectName) this.playEffect(effectName);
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
