import { tournamentRequest } from "./online.js?v=profile-form-fix-2";

const $ = id => document.getElementById(id);
const screen = $("tournament-screen");
const listNode = $("tournament-list");
const messageNode = $("tournament-message");
const leaderboardPanel = $("tournament-leaderboard");
const leaderboardTitle = $("tournament-leaderboard-title");
const leaderboardRows = $("tournament-leaderboard-rows");
const createPanel = $("tournament-create-panel");
const createForm = $("tournament-create-form");
const prizeRows = $("tournament-prize-rows");

let tournaments = [];
let isAdmin = false;
let hasDisplayName = false;
let onStartTournament = null;
let onStartBattle = null;
let battlesBusy = false;
let currentBattlePlayerId = null;

function message(text, isError = false) {
  messageNode.textContent = text;
  messageNode.classList.toggle("is-error", isError);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function statusLabel(tournament) {
  const now = Date.now();
  if (tournament.status === "cancelled") return "CANCELLED";
  if (tournament.status === "finalized") return "COMPLETED";
  if (tournament.status === "ended" || Date.parse(tournament.ends_at) <= now) return "ENDED";
  if (Date.parse(tournament.starts_at) > now) return "UPCOMING";
  return "LIVE";
}

function prizeSummary(prizes = {}) {
  const parts = [];
  for (const [key, label] of [["1", "1st"], ["2", "2nd"], ["3", "3rd"], ["4", "4th"], ["5", "5th"], ["participation", "Entry"]]) {
    if (prizes[key]) { const reward = prizes[key]; parts.push(label + ": " + Number(reward.coins || 0).toLocaleString() + " coins · " + Number(reward.gems || 0).toLocaleString() + " gems"); }
  }
  return parts.length ? parts.join(" · ") : "No prizes listed";
}

function makeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderTournaments() {
  listNode.replaceChildren();
  if (!tournaments.length) {
    listNode.append(makeElement("div", "tournament-empty", "No tournaments yet. Check back soon."));
    return;
  }

  const ordered = [...tournaments].sort((a, b) => {
    const rank = item => ({ LIVE: 0, UPCOMING: 1, ENDED: 2, COMPLETED: 3 }[statusLabel(item)] ?? 4);
    return rank(a) - rank(b) || Date.parse(a.starts_at) - Date.parse(b.starts_at);
  });

  for (const tournament of ordered) {
    const card = makeElement("article", "tournament-card tournament-list-row");
    const emblem = makeElement("div", "tournament-list-emblem", "◆");
    const copy = makeElement("div", "tournament-list-copy");
    const top = makeElement("div", "tournament-card-top");
    const status = makeElement("span", "tournament-status status-" + statusLabel(tournament).toLowerCase(), statusLabel(tournament));
    const time = makeElement("span", "tournament-date", statusLabel(tournament) === "UPCOMING" ? "STARTS " + formatDate(tournament.starts_at) : "ENDS " + formatDate(tournament.ends_at));
    top.append(status, time);
    const title = makeElement("h3", "tournament-card-title", tournament.title);
    const prizes = makeElement("p", "tournament-prizes", "GRAND PRIZE · " + prizeSummary(tournament.prizes).split(" · ")[0]);
    copy.append(top, title, prizes);
    const actions = makeElement("div", "tournament-card-actions");
    const detailsButton = makeElement("button", "button button-primary tournament-details-button", "DETAILS");
    detailsButton.type = "button";
    detailsButton.addEventListener("click", () => openTournamentDetails(tournament));
    actions.append(detailsButton);
    card.append(emblem, copy, actions);
    listNode.append(card);
  }
}

function openTournamentDetails(tournament) {
  const listSections = [...screen.children].filter(node => node.id !== "tournament-details-page" && node.id !== "tournament-info-popup");
  listSections.forEach(node => node.hidden = true);
  let page = $("tournament-details-page");
  if (!page) {
    page = makeElement("section", "tournament-details-page");
    page.id = "tournament-details-page";
    screen.insertBefore(page, prizeRows?.closest("#tournament-my-prizes") || null);
  }
  page.replaceChildren();
  const back = makeElement("button", "text-button tournament-detail-back", "◀ ALL TOURNAMENTS");
  back.type = "button";
  back.addEventListener("click", closeTournamentDetails);
  const hero = makeElement("header", "tournament-detail-hero");
  const info = makeElement("button", "tournament-info-button", "?");
  info.type = "button";
  info.setAttribute("aria-label", "More tournament information");
  info.addEventListener("click", () => openTournamentInfo(tournament));
  const status = makeElement("span", "tournament-status status-" + statusLabel(tournament).toLowerCase(), statusLabel(tournament));
  const title = makeElement("h1", "", tournament.title);
  const remaining = makeElement("p", "tournament-detail-remaining",
    statusLabel(tournament) === "UPCOMING" ? "STARTS " + formatDate(tournament.starts_at) :
    statusLabel(tournament) === "LIVE" ? "ENDS " + formatDate(tournament.ends_at) : formatDate(tournament.ends_at));
  hero.append(info, status, title, remaining);
  const description = makeElement("p", "tournament-detail-description", tournament.description || "A Mino Blitz tournament.");
  const rules = makeElement("div", "tournament-detail-rules");
  const scoring = tournament.scoring_mode === "tspins" ? "T-SPINS" : tournament.scoring_mode.toUpperCase();
  rules.append(
    makeElement("div", "tournament-detail-rule", tournament.round_time_seconds + " SEC ROUNDS"),
    makeElement("div", "tournament-detail-rule", tournament.attempts_per_player + " ATTEMPTS"),
    makeElement("div", "tournament-detail-rule", scoring + " SCORING")
  );
  const prizeSection = makeElement("section", "tournament-detail-prizes");
  prizeSection.append(makeElement("h2", "", "PLACEMENT PRIZES"));
  for (const [key,label] of [["1","1ST PLACE"],["2","2ND PLACE"],["3","3RD PLACE"],["participation","PARTICIPATION"]]) {
    const reward = tournament.prizes?.[key] || {};
    const row = makeElement("div", "tournament-detail-prize-row");
    row.append(makeElement("strong", "", label), makeElement("span", "", Number(reward.coins || 0).toLocaleString() + " COINS · " + Number(reward.gems || 0).toLocaleString() + " GEMS"));
    prizeSection.append(row);
  }
  const board = makeElement("section", "tournament-detail-board");
  const boardHeading = makeElement("div", "tournament-section-heading");
  boardHeading.append(makeElement("h2", "", "TOURNAMENT LEADERBOARD"));
  const boardRows = makeElement("div", "leaderboard-rows");
  board.append(boardHeading, boardRows);
  const actions = makeElement("div", "tournament-detail-actions");
  const play = makeElement("button", "button button-primary", statusLabel(tournament) === "LIVE" ? "PLAY TOURNAMENT ▶" : "TOURNAMENT NOT LIVE");
  play.type = "button";
  play.disabled = statusLabel(tournament) !== "LIVE" || !hasDisplayName;
  play.addEventListener("click", () => chooseTournament(tournament));
  actions.append(play);
  if (isAdmin && tournament.status === "scheduled") {
    const cancel = makeElement("button", "button button-danger tournament-admin-action", "CANCEL TOURNAMENT");
    cancel.type = "button";
    cancel.addEventListener("click", () => manageTournament(tournament, "cancel_tournament"));
    actions.append(cancel);
  } else if (isAdmin && tournament.status === "active") {
    const finish = makeElement("button", "button button-danger tournament-admin-action", "FINISH TOURNAMENT");
    finish.type = "button";
    finish.addEventListener("click", () => manageTournament(tournament, "finish_tournament"));
    actions.append(finish);
  }
  page.append(back, hero, description, rules, prizeSection, board, actions);
  loadTournamentLeaderboard(tournament, boardRows);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function closeTournamentDetails() {
  $("tournament-details-page")?.remove();
  [...screen.children].forEach(node => {
    if (node.id !== "tournament-details-page" && node.id !== "tournament-info-popup") node.hidden = false;
  });
}

function openTournamentInfo(tournament) {
  $("tournament-info-popup")?.remove();
  const overlay = makeElement("div", "tournament-info-popup");
  overlay.id = "tournament-info-popup";
  const panel = makeElement("div", "tournament-info-panel");
  const close = makeElement("button", "dialog-close", "×");
  close.type = "button";
  close.addEventListener("click", () => overlay.remove());
  panel.append(close, makeElement("p", "dialog-kicker", "TOURNAMENT RULEBOOK"), makeElement("h2", "", tournament.title));
  const sections = [
    ["ALLOWED POWER-UPS", tournament.allowed_powerups],
    ["REQUIRED POWER-UPS", tournament.required_powerups],
    ["ALLOWED FINISHERS", tournament.allowed_finishers],
    ["REQUIRED FINISHER", tournament.required_finisher ? [tournament.required_finisher] : []]
  ];
  for (const [heading, values] of sections) {
    panel.append(makeElement("h3", "", heading));
    panel.append(makeElement("p", "tournament-info-values", values?.length ? values.join(" · ") : "None"));
  }
  panel.append(makeElement("h3", "", "ADDITIONAL RULES"));
  panel.append(makeElement("p", "tournament-info-values",
    "Power-up spawn rate: " + Number(tournament.powerup_spawn_multiplier ?? 1) + "×. Power-up levels: " + (tournament.override_powerup_levels ? "All power-ups are set to Level " + tournament.powerup_level_override + "." : "Players use their own upgrade levels.") + " Round length: " + tournament.round_time_seconds + " seconds. Attempts per player: " + tournament.attempts_per_player + ". Scoring: " + tournament.scoring_mode + "."));
  panel.append(makeElement("h3", "", "4TH & 5TH PLACE PRIZES"));
  for (const [key,label] of [["4","4th place"],["5","5th place"]]) {
    const reward = tournament.prizes?.[key] || {};
    panel.append(makeElement("p", "tournament-info-values",
      label + ": " + Number(reward.coins || 0).toLocaleString() + " coins · " + Number(reward.gems || 0).toLocaleString() + " gems"));
  }
  overlay.addEventListener("click", event => { if (event.target === overlay) overlay.remove(); });
  overlay.append(panel);
  screen.append(overlay);
}

async function loadTournamentLeaderboard(tournament, target) {
  target.replaceChildren(makeElement("div", "tournament-empty", "Loading rankings..."));
  try {
    const result = await tournamentRequest("leaderboard", { tournament_id: tournament.id });
    target.replaceChildren();
    const rows = result.leaderboard || [];
    if (!rows.length) target.append(makeElement("div", "tournament-empty", "No submitted scores yet."));
    for (const player of rows) {
      const row = makeElement("div", "leaderboard-row");
      row.append(makeElement("strong", "leaderboard-place", "#" + player.placement),
        makeElement("span", "leaderboard-name", player.display_name),
        makeElement("strong", "leaderboard-score", Number(player.score).toLocaleString()));
      target.append(row);
    }
  } catch (error) {
    target.replaceChildren(makeElement("div", "tournament-empty", error.message || "Could not load leaderboard."));
  }
}

async function manageTournament(tournament, action) {
  const finishing = action === "finish_tournament";
  const verb = finishing ? "finish" : "cancel";
  const detail = finishing
    ? "This will stop the tournament immediately, void any attempts still in progress, and finalize placements from submitted scores. This cannot be undone."
    : "This will cancel the scheduled tournament. It will not start and no prizes will be awarded. This cannot be undone.";
  if (!window.confirm("Are you sure you want to " + verb + ' "' + tournament.title + '"?\\n\\n' + detail)) return;
  message(finishing ? "Finishing tournament..." : "Cancelling tournament...");
  try {
    const result = await tournamentRequest(action, { tournament_id: tournament.id });
    message(finishing
      ? "Tournament finished and placements finalized."
      : "Tournament cancelled.");
    leaderboardPanel.hidden = true;
    closeTournamentDetails();
    await loadTournaments();
  } catch (error) {
    message(error.message || "Could not " + verb + " the tournament.", true);
  }
}

function chooseTournament(tournament) {
  if (!onStartTournament) {
    message("Tournament gameplay is not ready yet. Refresh the page and try again.", true);
    return;
  }
  onStartTournament(tournament);
  screen.hidden = true;
}

async function loadMyPrizes() {
  if (!prizeRows) return;
  prizeRows.replaceChildren(makeElement("div", "tournament-empty", "Loading your prizes..."));
  try {
    const result = await tournamentRequest("my_prizes");
    prizeRows.replaceChildren();
    const prizes = result.prizes || [];
    if (!prizes.length) {
      prizeRows.append(makeElement("div", "tournament-empty", "No tournament prizes yet. Finalized prizes will appear here."));
      return;
    }
    for (const prize of prizes) {
      const card = makeElement("article", "tournament-card tournament-prize-card");
      const top = makeElement("div", "tournament-card-top");
      top.append(
        makeElement("span", "tournament-status " + (prize.claimed_at ? "status-completed" : "status-live"), prize.claimed_at ? "CLAIMED" : "READY TO CLAIM"),
        makeElement("span", "tournament-date", "PLACE #" + prize.placement)
      );
      const title = makeElement("h3", "tournament-card-title", prize.tournament?.title || "Tournament");
      const reward = makeElement("p", "tournament-prizes",
        Number(prize.coins || 0).toLocaleString() + " coins · " + Number(prize.gems || 0).toLocaleString() + " gems");
      card.append(top, title, reward);
      if (!prize.claimed_at) {
        const claim = makeElement("button", "button button-primary tournament-small-button", "CLAIM REWARD");
        claim.type = "button";
        claim.addEventListener("click", async () => {
          claim.disabled = true;
          claim.textContent = "CLAIMING...";
          try {
            await tournamentRequest("claim_prize", { result_id: prize.id });
            await loadMyPrizes();
            message("Tournament prize claimed and added to your wallet.");
          } catch (error) {
            claim.disabled = false;
            claim.textContent = "CLAIM REWARD";
            message(error.message || "Could not claim this prize.", true);
          }
        });
        card.append(claim);
      }
      prizeRows.append(card);
    }
  } catch (error) {
    prizeRows.replaceChildren(makeElement("div", "tournament-empty", error.message || "Could not load your prizes."));
  }
}

async function loadTournaments() {
  message("Loading tournaments...");
  listNode.replaceChildren(makeElement("div", "tournament-empty", "Connecting to tournament servers..."));
  try {
    const result = await tournamentRequest("list");
    const hideBefore = Date.now() - 2 * 24 * 60 * 60 * 1000;
    tournaments = (result.tournaments || []).filter(tournament => {
      if (tournament.status === "cancelled") return true;
      const endTime = Date.parse(tournament.ends_at);
      return !Number.isFinite(endTime) || endTime > hideBefore;
    });
    isAdmin = Boolean(result.is_admin);
    hasDisplayName = Boolean(result.display_name);
    createPanel.hidden = !isAdmin;
    renderTournaments();
    await loadMyPrizes();
    message(result.display_name
      ? "Connected as " + result.display_name + ". Enter a live tournament to start an attempt."
      : "Connect an online profile and choose a display name to enter tournaments.");
  } catch (error) {
    tournaments = [];
    renderTournaments();
    message(error.message || "Could not load tournaments.", true);
  }
}

async function loadLeaderboard(tournament) {
  leaderboardTitle.textContent = tournament.title + " · LEADERBOARD";
  leaderboardRows.replaceChildren(makeElement("div", "tournament-empty", "Loading rankings..."));
  leaderboardPanel.hidden = false;
  try {
    const result = await tournamentRequest("leaderboard", { tournament_id: tournament.id });
    leaderboardRows.replaceChildren();
    const rows = result.leaderboard || [];
    if (!rows.length) {
      leaderboardRows.append(makeElement("div", "tournament-empty", "No submitted scores yet."));
    } else {
      for (const player of rows) {
        const row = makeElement("div", "leaderboard-row");
        row.append(
          makeElement("strong", "leaderboard-place", "#" + player.placement),
          makeElement("span", "leaderboard-name", player.display_name),
          makeElement("strong", "leaderboard-score", Number(player.score).toLocaleString())
        );
        leaderboardRows.append(row);
      }
    }
  } catch (error) {
    leaderboardRows.replaceChildren(makeElement("div", "tournament-empty", error.message || "Could not load leaderboard."));
  }
}

const POWERUP_OPTIONS = ["Lasers","Time Shift","Magnet","Multiplier","Three Strikes","Super Seven","Amplifier","Repeater","Mini Popcorn","Nuke","Jubilee Flair"];
const FINISHER_OPTIONS = [["none","No Finisher"],["Mino Rain","Mino Rain"],["Inversion","Inversion"],["Popcorn","Popcorn"],["Starfall","Starfall"],["Gifting Tree","Gifting Tree"],["Lucky Spin","Lucky Spin"],["Birthday Cake","Birthday Cake"],["Elevate","Elevate"]];

function renderPowerupChoices() {
  const allowedNode = $("allowed-powerups-list");
  const requiredNode = $("required-powerups-list");
  if (!allowedNode || !requiredNode) return;
  const selectedAllowed = new Set([...allowedNode.querySelectorAll('input:checked')].map(input => input.value));
  const selectedRequired = new Set([...requiredNode.querySelectorAll('input:checked')].map(input => input.value));
  $("allowed-powerups-summary").textContent = selectedAllowed.size ? selectedAllowed.size + " selected" : "Choose allowed power-ups";
  $("required-powerups-summary").textContent = selectedRequired.size ? selectedRequired.size + " selected" : "Choose required power-ups";
  allowedNode.replaceChildren();
  for (const name of POWERUP_OPTIONS) {
    const label = makeElement("label", "tournament-checkbox");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = selectedAllowed.has(name);
    input.addEventListener("change", renderPowerupChoices);
    label.append(input, makeElement("span", "", name));
    allowedNode.append(label);
  }
  requiredNode.replaceChildren();
  const available = POWERUP_OPTIONS.filter(name => selectedAllowed.has(name));
  if (!available.length) {
    requiredNode.append(makeElement("small", "tournament-checkbox-empty", "Select allowed power-ups first."));
    return;
  }
  for (const name of available) {
    const label = makeElement("label", "tournament-checkbox");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = selectedRequired.has(name);
    label.append(input, makeElement("span", "", name));
    requiredNode.append(label);
  }
}

function renderFinisherChoices() {
  const allowedNode = $("allowed-finishers-list");
  const requiredSelect = $("required-finisher-select");
  if (!allowedNode || !requiredSelect) return;
  const selectedAllowed = new Set([...allowedNode.querySelectorAll("input:checked")].map(input => input.value));
  if (!allowedNode.dataset.initialized) selectedAllowed.add("none");
  allowedNode.dataset.initialized = "true";
  const previousRequired = requiredSelect.value;
  allowedNode.replaceChildren();
  for (const [value, labelText] of FINISHER_OPTIONS) {
    const label = makeElement("label", "tournament-checkbox");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = selectedAllowed.has(value);
    input.addEventListener("change", renderFinisherChoices);
    label.append(input, makeElement("span", "", labelText));
    allowedNode.append(label);
  }
  requiredSelect.replaceChildren();
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "No required finisher";
  requiredSelect.append(none);
  for (const [value, labelText] of FINISHER_OPTIONS.filter(([value]) => selectedAllowed.has(value))) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = labelText;
    requiredSelect.append(option);
  }
  requiredSelect.value = selectedAllowed.has(previousRequired) ? previousRequired : "";
  $("allowed-finishers-summary").textContent = selectedAllowed.size ? selectedAllowed.size + " selected" : "Choose allowed finishers";
}
function selectedFinishers() {
  return [...$("allowed-finishers-list").querySelectorAll("input:checked")].map(input => input.value);
}

function selectedPowerups(containerId) {
  return [...$(containerId).querySelectorAll('input:checked')].map(input => input.value);
}

function prizeObject(form) {
  const prizes = {};
  for (const key of ["1", "2", "3", "4", "5", "participation"]) {
    const coins = Number(form.elements[`reward-${key}-coins`].value || 0);
    const gems = Number(form.elements[`reward-${key}-gems`].value || 0);
    if (!Number.isSafeInteger(coins) || coins < 0 || coins > 1000000 || !Number.isSafeInteger(gems) || gems < 0 || gems > 1000000) {
      throw new Error("Coin and gem rewards must be whole numbers from 0 to 1,000,000.");
    }
    if (coins || gems) prizes[key] = { coins, gems };
  }
  return prizes;
}

const TOURNAMENT_SETTINGS_FORMAT = "mino-blitz-tournament-settings";
const TOURNAMENT_SETTINGS_VERSION = 1;
const MAX_SETTINGS_FILE_SIZE = 1024 * 1024;

function collectTournamentSettings() {
  const form = createForm;
  const startsAt = form.elements["starts-at"].value;
  const endsAt = form.elements["ends-at"].value;
  return {
    format: TOURNAMENT_SETTINGS_FORMAT,
    format_version: TOURNAMENT_SETTINGS_VERSION,
    exported_at: new Date().toISOString(),
    tournament: {
      title: form.elements.title.value,
      description: form.elements.description.value,
      starts_at: startsAt,
      ends_at: endsAt,
      round_time_seconds: Number(form.elements["round-time"].value),
      attempts_per_player: Number(form.elements.attempts.value),
      scoring_mode: form.elements["scoring-mode"].value,
      powerup_spawn_multiplier: Number(form.elements["powerup-multiplier"].value),
      override_powerup_levels: form.elements["override-powerup-levels"].checked,
      powerup_level_override: form.elements["override-powerup-levels"].checked
        ? Number(form.elements["powerup-level-override"].value) : null,
      allowed_powerups: selectedPowerups("allowed-powerups-list"),
      required_powerups: selectedPowerups("required-powerups-list"),
      allowed_finishers: selectedFinishers(),
      required_finisher: $("required-finisher-select").value || null,
      prizes: prizeObject(form)
    }
  };
}

function validateImportedSettings(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("This file is not a valid Mino Blitz settings file.");
  if (data.format !== TOURNAMENT_SETTINGS_FORMAT) throw new Error("This file is not a Mino Blitz tournament settings export.");
  if (data.format_version !== TOURNAMENT_SETTINGS_VERSION) throw new Error("This tournament settings version is not supported.");
  const t = data.tournament;
  if (!t || typeof t !== "object" || Array.isArray(t)) throw new Error("The file is missing its tournament settings.");

  const textValue = (value, max, label, required = false) => {
    if (typeof value !== "string" || value.length > max || (required && value.trim().length < 3)) {
      throw new Error("Invalid " + label + " in the settings file.");
    }
    return value;
  };
  const numberIn = (value, allowed, label) => {
    const n = Number(value);
    if (!Number.isFinite(n) || !allowed.includes(n)) throw new Error("Unsupported " + label + " in the settings file.");
    return n;
  };
  const validDate = value => {
    if (typeof value !== "string" || !value || Number.isNaN(new Date(value).getTime())) {
      throw new Error("The settings file contains an invalid tournament date.");
    }
    return value;
  };

  const allowedPowerups = Array.isArray(t.allowed_powerups) ? t.allowed_powerups : null;
  const requiredPowerups = Array.isArray(t.required_powerups) ? t.required_powerups : null;
  const allowedFinishers = Array.isArray(t.allowed_finishers) ? t.allowed_finishers : null;
  if (!allowedPowerups || !requiredPowerups || !allowedFinishers) throw new Error("Power-up and finisher settings must be lists.");
  if (allowedPowerups.some(x => !POWERUP_OPTIONS.includes(x)) || new Set(allowedPowerups).size !== allowedPowerups.length) throw new Error("The file contains an unknown or duplicate power-up.");
  if (requiredPowerups.some(x => !allowedPowerups.includes(x)) || new Set(requiredPowerups).size !== requiredPowerups.length) throw new Error("Required power-ups must also be allowed.");
  const validFinishers = FINISHER_OPTIONS.map(([value]) => value);
  if (!allowedFinishers.length || allowedFinishers.some(x => !validFinishers.includes(x)) || new Set(allowedFinishers).size !== allowedFinishers.length) throw new Error("The file contains an invalid allowed-finisher list.");
  if (t.required_finisher != null && (!validFinishers.includes(t.required_finisher) || !allowedFinishers.includes(t.required_finisher))) throw new Error("The required finisher must also be allowed.");

  if (typeof t.override_powerup_levels !== "boolean") throw new Error("Invalid power-up level override setting.");
  const level = t.powerup_level_override == null ? null : numberIn(t.powerup_level_override, [1,2,3,4,5], "power-up level");
  if (t.override_powerup_levels && level == null) throw new Error("Choose a power-up level for the override.");

  const prizes = t.prizes;
  if (!prizes || typeof prizes !== "object" || Array.isArray(prizes)) throw new Error("The file is missing reward settings.");
  const cleanPrizes = {};
  for (const key of ["1","2","3","4","5","participation"]) {
    const reward = prizes[key] ?? {};
    if (!reward || typeof reward !== "object" || Array.isArray(reward)) throw new Error("Invalid reward settings.");
    const coins = Number(reward.coins ?? 0);
    const gems = Number(reward.gems ?? 0);
    if (!Number.isSafeInteger(coins) || coins < 0 || coins > 1000000 || !Number.isSafeInteger(gems) || gems < 0 || gems > 1000000) {
      throw new Error("Rewards must be whole numbers from 0 to 1,000,000.");
    }
    if (coins || gems) cleanPrizes[key] = { coins, gems };
  }

  const roundTime = numberIn(t.round_time_seconds, [60,120,180,300,600], "round time");
  const attempts = numberIn(t.attempts_per_player, Array.from({length:20},(_,i)=>i+1), "attempt limit");
  const scoring = ["classic","lines","tspins"].includes(t.scoring_mode) ? t.scoring_mode : null;
  if (!scoring) throw new Error("Unsupported scoring mode in the settings file.");
  const multiplier = numberIn(t.powerup_spawn_multiplier, [0.5,0.75,1,1.5,2,3], "power-up spawn rate");
  const startsAt = validDate(t.starts_at);
  const endsAt = validDate(t.ends_at);
  if (new Date(endsAt) <= new Date(startsAt)) throw new Error("The tournament end date must be after its start date.");

  return {
    title: textValue(t.title,60,"tournament name",true),
    description: textValue(t.description ?? "",1000,"description"),
    starts_at: startsAt,
    ends_at: endsAt,
    round_time_seconds: roundTime,
    attempts_per_player: attempts,
    scoring_mode: scoring,
    powerup_spawn_multiplier: multiplier,
    override_powerup_levels: t.override_powerup_levels,
    powerup_level_override: level,
    allowed_powerups: allowedPowerups,
    required_powerups: requiredPowerups,
    allowed_finishers: allowedFinishers,
    required_finisher: t.required_finisher ?? null,
    prizes: cleanPrizes
  };
}

function applyTournamentSettings(t) {
  createForm.elements.title.value = t.title;
  createForm.elements.description.value = t.description;
  createForm.elements["starts-at"].value = t.starts_at.slice(0,16);
  createForm.elements["ends-at"].value = t.ends_at.slice(0,16);
  createForm.elements["round-time"].value = String(t.round_time_seconds);
  createForm.elements.attempts.value = String(t.attempts_per_player);
  createForm.elements["scoring-mode"].value = t.scoring_mode;
  createForm.elements["powerup-multiplier"].value = String(t.powerup_spawn_multiplier);
  createForm.elements["override-powerup-levels"].checked = t.override_powerup_levels;
  createForm.elements["powerup-level-override"].value = String(t.powerup_level_override ?? 1);
  createForm.elements["powerup-level-override"].disabled = !t.override_powerup_levels;

  const allowedPowerupSet = new Set(t.allowed_powerups);
  const requiredPowerupSet = new Set(t.required_powerups);
  $("allowed-powerups-list").replaceChildren();
  $("required-powerups-list").replaceChildren();
  for (const name of POWERUP_OPTIONS) {
    const allowedLabel = makeElement("label","tournament-checkbox");
    const allowedInput = document.createElement("input");
    allowedInput.type = "checkbox";
    allowedInput.value = name;
    allowedInput.checked = allowedPowerupSet.has(name);
    allowedInput.addEventListener("change",renderPowerupChoices);
    allowedLabel.append(allowedInput,makeElement("span","",name));
    $("allowed-powerups-list").append(allowedLabel);
  }
  for (const name of t.allowed_powerups) {
    const requiredLabel = makeElement("label","tournament-checkbox");
    const requiredInput = document.createElement("input");
    requiredInput.type = "checkbox";
    requiredInput.value = name;
    requiredInput.checked = requiredPowerupSet.has(name);
    requiredLabel.append(requiredInput,makeElement("span","",name));
    $("required-powerups-list").append(requiredLabel);
  }
  $("allowed-powerups-summary").textContent = t.allowed_powerups.length ? t.allowed_powerups.length + " selected" : "Choose allowed power-ups";
  $("required-powerups-summary").textContent = t.required_powerups.length ? t.required_powerups.length + " selected" : "Choose required power-ups";

  const allowedFinisherSet = new Set(t.allowed_finishers);
  $("allowed-finishers-list").replaceChildren();
  for (const [value,labelText] of FINISHER_OPTIONS) {
    const label = makeElement("label","tournament-checkbox");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = allowedFinisherSet.has(value);
    input.addEventListener("change",renderFinisherChoices);
    label.append(input,makeElement("span","",labelText));
    $("allowed-finishers-list").append(label);
  }
  $("allowed-finishers-list").dataset.initialized = "true";
  $("allowed-finishers-summary").textContent = t.allowed_finishers.length + " selected";
  renderFinisherChoices();
  $("required-finisher-select").value = t.required_finisher || "";

  for (const key of ["1","2","3","4","5","participation"]) {
    const reward = t.prizes[key] || {};
    createForm.elements["reward-" + key + "-coins"].value = reward.coins || "";
    createForm.elements["reward-" + key + "-gems"].value = reward.gems || "";
  }
}

function exportTournamentSettings() {
  try {
    const data = collectTournamentSettings();
    validateImportedSettings(data);
    const blob = new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "mino-blitz-tournament-settings.json";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    message("Tournament settings exported.");
  } catch (error) {
    message(error.message || "Could not export tournament settings.",true);
  }
}

async function importTournamentSettings(file) {
  if (!file) return;
  if (file.size > MAX_SETTINGS_FILE_SIZE) throw new Error("Settings files must be smaller than 1 MB.");
  const parsed = JSON.parse(await file.text());
  const settings = validateImportedSettings(parsed);
  const rewardCount = Object.keys(settings.prizes).length;
  const summary = "Import settings for “" + settings.title + "”?\n\n"
    + "Dates: " + new Date(settings.starts_at).toLocaleString() + " – " + new Date(settings.ends_at).toLocaleString() + "\n"
    + "Round: " + settings.round_time_seconds + " seconds · Attempts: " + settings.attempts_per_player + "\n"
    + "Scoring: " + settings.scoring_mode + " · Spawn rate: " + settings.powerup_spawn_multiplier + "×\n"
    + "Allowed power-ups: " + (settings.allowed_powerups.join(", ") || "None") + "\n"
    + "Required power-ups: " + (settings.required_powerups.join(", ") || "None") + "\n"
    + "Allowed finishers: " + settings.allowed_finishers.join(", ") + "\n"
    + "Reward tiers configured: " + rewardCount + "\n\n"
    + "This fills the tournament form only. It will not create or overwrite a tournament.";
  if (!window.confirm(summary)) return;
  applyTournamentSettings(settings);
  createForm.hidden = false;
  $("tournament-create-toggle").textContent = "− CLOSE FORM";
  message("Settings imported. Review the dates and configuration, then create the tournament when ready.");
}

async function createTournament(event) {
  event.preventDefault();
  const submit = $("tournament-create-submit");
  submit.disabled = true;
  submit.textContent = "CREATING...";
  message("Creating tournament...");
  try {
    const form = event.currentTarget;
    const startsAt = new Date(form.elements["starts-at"].value);
    const endsAt = new Date(form.elements["ends-at"].value);
    if (!form.elements["starts-at"].value || !form.elements["ends-at"].value) {
      throw new Error("Choose both a start date and an end date.");
    }
    const allowed = selectedPowerups("allowed-powerups-list");
    const required = selectedPowerups("required-powerups-list");
    const allowedFinishers = selectedFinishers();
    const requiredFinisher = $("required-finisher-select").value || null;
    if (!allowedFinishers.length) throw new Error("Choose at least one allowed finisher.");
    if (requiredFinisher && !allowedFinishers.includes(requiredFinisher)) throw new Error("The required finisher must also be allowed.");
    const result = await tournamentRequest("create_tournament", {
      tournament: {
        title: form.elements.title.value,
        description: form.elements.description.value,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        round_time_seconds: Number(form.elements["round-time"].value),
        attempts_per_player: Number(form.elements.attempts.value),
        scoring_mode: form.elements["scoring-mode"].value,
        powerup_spawn_multiplier: Number(form.elements["powerup-multiplier"].value),
        override_powerup_levels: form.elements["override-powerup-levels"].checked,
        powerup_level_override: form.elements["override-powerup-levels"].checked ? Number(form.elements["powerup-level-override"].value) : null,
        allowed_powerups: allowed,
        required_powerups: required,
        allowed_finishers: allowedFinishers,
        required_finisher: requiredFinisher,
        prizes: prizeObject(form)
      }
    });
    form.reset();
    const overrideLevel = form.elements["powerup-level-override"];
    if (overrideLevel) overrideLevel.disabled = true;
    message("Tournament created: " + result.tournament.title);
    await loadTournaments();
  } catch (error) {
    message(error.message || "Could not create tournament.", true);
  } finally {
    submit.disabled = false;
    submit.textContent = "CREATE TOURNAMENT";
  }
}


function battleMessage(text, isError = false) {
  const node = $("battles-message");
  if (!node) return;
  node.textContent = text;
  node.classList.toggle("is-error", isError);
}

function battleLoadoutSummary(attempt) {
  const loadout = attempt?.loadout || {};
  const powerups = Array.isArray(loadout.powerups) ? loadout.powerups : [];
  const finisher = typeof loadout.finisher === "string" && loadout.finisher !== "none" ? loadout.finisher : "No finisher";
  return (powerups.length ? powerups.join(" · ") : "No power-ups") + " · " + finisher;
}

function renderBattleCard(battle, isSeek = false) {
  const card = makeElement("article", "battle-card");
  const attempts = battle.attempts || [];
  const creator = attempts.find(item => item.seat === "creator");
  const opponent = attempts.find(item => item.seat === "opponent");
  const top = makeElement("div", "battle-card-top");
  top.append(
    makeElement("span", "battle-result-tag", isSeek ? "OPEN CHALLENGE" : String(battle.status || "BATTLE").toUpperCase()),
    makeElement("span", "", (Number(battle.round_time_seconds) || 120) + " SEC · " + String(battle.scoring_mode || "classic").toUpperCase())
  );
  const title = makeElement("h3", "battle-card-title",
    isSeek ? (creator?.player_display_name || "Mino Blitz player") + "'s Battle Seek" :
      (creator?.player_display_name || "Battle") + (opponent ? " vs " + opponent.player_display_name : ""));
  const details = makeElement("p", "battle-card-meta",
    creator ? Number(creator.score).toLocaleString() + " points · " + Number(creator.lines_cleared || 0).toLocaleString() + " lines" : "Creator's result unavailable");
  const setup = makeElement("p", "battle-card-meta", battleLoadoutSummary(creator));
  card.append(top, title, details, setup);
  if (battle.status === "open" && battle.expires_at) {
    const remaining = Math.max(0, Date.parse(battle.expires_at) - Date.now());
    const hours = Math.floor(remaining / 3600000);
    const minutes = Math.floor((remaining % 3600000) / 60000);
    card.append(makeElement("p", "battle-card-meta",
      remaining > 0 ? "EXPIRES IN " + hours + "H " + minutes + "M" : "EXPIRING / CLEANUP PENDING"));
  }
  if (opponent) {
    card.append(makeElement("p", "battle-card-meta",
      "Opponent: " + Number(opponent.score).toLocaleString() + " points · " + Number(opponent.lines_cleared || 0).toLocaleString() + " lines"));
  }
  if (battle.status === "completed") {
    const outcome = battle.winner_id
      ? (battle.winner_id === battle.created_by ? creator?.player_display_name : opponent?.player_display_name) + " won"
      : "It's a draw";
    card.append(makeElement("p", "battle-card-meta battle-result-tag", outcome));
  } else if (battle.status === "accepted" && !opponent) {
    card.append(makeElement("p", "battle-card-meta", "Waiting for the opponent's round."));
  }
  const actions = makeElement("div", "battle-card-actions");
  if (isSeek) {
    const accept = makeElement("button", "button button-primary", "ACCEPT CHALLENGE");
    accept.type = "button";
    accept.addEventListener("click", () => acceptBattleSeek(battle, accept));
    actions.append(accept);
  } else if (battle.status === "open" && battle.created_by === currentBattlePlayerId) {
    const cancel = makeElement("button", "button button-danger", "CANCEL SEEK");
    cancel.type = "button";
    cancel.addEventListener("click", () => cancelBattleSeek(battle, cancel));
    actions.append(cancel);
  } else if (battle.status === "accepted" && battle.opponent_id === currentBattlePlayerId) {
    // Only the opponent can launch the second round. The creator waits for it.
    const play = makeElement("button", "button button-primary",
      attempts.some(item => item.seat === "opponent") ? "RESULT RECORDED" : "PLAY BATTLE");
    play.type = "button";
    play.disabled = attempts.some(item => item.seat === "opponent") || !onStartBattle;
    if (battle.opponent_id && !attempts.some(item => item.seat === "opponent")) {
      play.addEventListener("click", () => onStartBattle?.(battle));
    }
    actions.append(play);
  }
  if (actions.childElementCount) card.append(actions);
  return card;
}

async function loadBattles() {
  if (battlesBusy) return;
  battlesBusy = true;
  const seeksNode = $("battle-seek-list");
  const mineNode = $("my-battle-list");
  if (!seeksNode || !mineNode) { battlesBusy = false; return; }
  seeksNode.replaceChildren(makeElement("div", "tournament-empty", "Loading Battle Seeks..."));
  mineNode.replaceChildren(makeElement("div", "tournament-empty", "Loading your battles..."));
  try {
    const result = await tournamentRequest("list_battles");
    currentBattlePlayerId = result.player_id || null;
    const rating = result.rating || {};
    $("battle-rating-value").textContent = Number(rating.rating ?? 1000).toLocaleString();
    $("battle-rating-record").textContent =
      Number(rating.wins || 0) + " W · " + Number(rating.losses || 0) + " L · " + Number(rating.draws || 0) + " D";
    seeksNode.replaceChildren();
    const seeks = result.seeks || [];
    if (!seeks.length) seeksNode.append(makeElement("div", "tournament-empty", "No open Battle Seeks right now. Check back later."));
    for (const battle of seeks) seeksNode.append(renderBattleCard(battle, true));
    mineNode.replaceChildren();
    const mine = result.my_battles || [];
    if (!mine.length) mineNode.append(makeElement("div", "tournament-empty", "Your battles will appear here after you create or accept a Seek."));
    for (const battle of mine) mineNode.append(renderBattleCard(battle, false));
    battleMessage("Battle data updated.");
  } catch (error) {
    seeksNode.replaceChildren(makeElement("div", "tournament-empty", error.message || "Could not load Battle Seeks."));
    mineNode.replaceChildren(makeElement("div", "tournament-empty", "Battle history could not be loaded."));
    battleMessage(error.message || "Could not load Battles.", true);
  } finally {
    battlesBusy = false;
  }
}

async function acceptBattleSeek(battle, button) {
  if (button) { button.disabled = true; button.textContent = "ACCEPTING..."; }
  try {
    const result = await tournamentRequest("accept_battle_seek", { battle_id: battle.id });
    const accepted = { ...battle, ...result.battle, id: result.battle?.battle_id || battle.id };
    battleMessage("Challenge accepted. Choose your setup and play your round.");
    if (onStartBattle) onStartBattle(accepted);
    else await loadBattles();
  } catch (error) {
    battleMessage(error.message || "Could not accept this Battle Seek.", true);
    await loadBattles();
  }
}

async function cancelBattleSeek(battle, button) {
  if (!window.confirm("Delete this Battle Seek? It will disappear completely and cannot be restored.")) return;
  if (button) { button.disabled = true; button.textContent = "DELETING..."; }
  try {
    await tournamentRequest("cancel_battle_seek", { battle_id: battle.id });
    battleMessage("Battle Seek deleted.");
    await loadBattles();
  } catch (error) {
    battleMessage(error.message || "Could not delete this Battle Seek.", true);
    await loadBattles();
  }
}

export function initTournamentUI(startTournamentHandler, startBattleHandler, startBattleSeekHandler) {
  if (!screen || !listNode || !createForm) return;
  onStartTournament = startTournamentHandler;
  onStartBattle = startBattleHandler;

  const battlesButton = $("battles-button");
  const battlesScreen = $("battles-screen");
  battlesButton?.addEventListener("click", async () => {
    battlesButton.disabled = true;
    const originalLabel = battlesButton.textContent;
    battlesButton.textContent = "CHECKING ACCESS...";
    try {
      // The tournament API's list response is the authoritative admin check.
      const access = await tournamentRequest("list");
      // Keep the profile gate in sync when Battles is opened directly,
      // without requiring the player to visit the Tournaments screen first.
      hasDisplayName = Boolean(access.display_name);
      if (!access.is_admin) {
        window.alert("Battles is currently available to administrators only.");
        return;
      }
      screen.hidden = true;
      $("home-screen").hidden = true;
      $("game-screen").hidden = true;
      $("loadout-screen").hidden = true;
      battlesScreen.hidden = false;
      await loadBattles();
    } catch (error) {
      window.alert(error.message || "Could not verify administrator access.");
    } finally {
      battlesButton.disabled = false;
      battlesButton.textContent = originalLabel;
    }
  });

  $("battles-back")?.addEventListener("click", () => {
    battlesScreen.hidden = true;
    $("home-screen").hidden = false;
  });
  $("battles-refresh")?.addEventListener("click", loadBattles);
  $("create-battle-seek-hub")?.addEventListener("click", () => {
    if (!hasDisplayName) {
      battleMessage("Create an online profile and choose a display name before posting a Battle Seek.", true);
      return;
    }
    if (startBattleSeekHandler) startBattleSeekHandler();
    else battleMessage("Battle Seek setup is unavailable. Refresh and try again.", true);
  });

  $("tournaments-button").addEventListener("click", () => {
    screen.hidden = false;
    $("home-screen").hidden = true;
    $("game-screen").hidden = true;
    $("loadout-screen").hidden = true;
    leaderboardPanel.hidden = true;
    $("tournament-details-page")?.remove();
    loadTournaments();
  });

  $("tournament-back").addEventListener("click", () => {
    screen.hidden = true;
    $("home-screen").hidden = false;
  });
  $("tournament-refresh").addEventListener("click", loadTournaments);
  $("tournament-prizes-refresh")?.addEventListener("click", loadMyPrizes);
  $("tournament-leaderboard-close").addEventListener("click", () => {
    leaderboardPanel.hidden = true;
  });
  $("tournament-create-toggle").addEventListener("click", () => {
    createForm.hidden = !createForm.hidden;
    $("tournament-create-toggle").textContent = createForm.hidden ? "＋ CREATE TOURNAMENT" : "− CLOSE FORM";
  });
  $("tournament-export-settings")?.addEventListener("click", exportTournamentSettings);
  const importButton = $("tournament-import-settings");
  const importFile = $("tournament-import-file");
  importButton?.addEventListener("click", () => importFile?.click());
  importFile?.addEventListener("change", async () => {
    const file = importFile.files?.[0];
    try {
      await importTournamentSettings(file);
    } catch (error) {
      message(error.message || "Could not import tournament settings.", true);
    } finally {
      importFile.value = "";
    }
  });
  renderPowerupChoices();
  renderFinisherChoices();
  const overrideToggle = createForm.elements["override-powerup-levels"];
  const overrideLevel = createForm.elements["powerup-level-override"];
  overrideToggle.addEventListener("change", () => { overrideLevel.disabled = !overrideToggle.checked; });
  createForm.addEventListener("submit", createTournament);
}
