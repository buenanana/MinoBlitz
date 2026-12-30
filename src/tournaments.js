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

let tournaments = [];
let isAdmin = false;
let hasDisplayName = false;
let onStartTournament = null;
let pendingTournament = null;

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
    const card = makeElement("article", "tournament-card");
    const top = makeElement("div", "tournament-card-top");
    const status = makeElement("span", "tournament-status status-" + statusLabel(tournament).toLowerCase(), statusLabel(tournament));
    const time = makeElement("span", "tournament-date", statusLabel(tournament) === "UPCOMING" ? "STARTS " + formatDate(tournament.starts_at) : "ENDS " + formatDate(tournament.ends_at));
    top.append(status, time);

    const title = makeElement("h3", "tournament-card-title", tournament.title);
    const description = makeElement("p", "tournament-card-description", tournament.description || "A Stack Blitz tournament.");
    const settings = makeElement("div", "tournament-card-settings");
    settings.append(
      makeElement("span", "", tournament.attempts_per_player + " ATTEMPTS"),
      makeElement("span", "", Math.round(tournament.round_time_seconds / 60 * 10) / 10 + " MIN ROUND"),
      makeElement("span", "", tournament.scoring_mode.toUpperCase() + " SCORING")
    );
    const prizes = makeElement("p", "tournament-prizes", prizeSummary(tournament.prizes));
    const actions = makeElement("div", "tournament-card-actions");
    const leaderboardButton = makeElement("button", "button button-secondary tournament-small-button", "LEADERBOARD");
    leaderboardButton.type = "button";
    leaderboardButton.addEventListener("click", () => loadLeaderboard(tournament));
    actions.append(leaderboardButton);
    if (statusLabel(tournament) === "LIVE") {
      const enterButton = makeElement("button", "button button-primary tournament-small-button tournament-enter-button", "ENTER TOURNAMENT");
      enterButton.type = "button";
      enterButton.disabled = !hasDisplayName;
      enterButton.title = hasDisplayName ? "Start a tracked tournament attempt" : "Connect an online profile and choose a display name first";
      enterButton.addEventListener("click", () => openTournamentLoadout(tournament));
      actions.append(enterButton);
    }

    card.append(top, title, description, settings, prizes, actions);
    listNode.append(card);
  }
}

function openTournamentLoadout(tournament) {
  if (!onStartTournament) {
    message("Tournament gameplay is not ready yet. Refresh the page and try again.", true);
    return;
  }
  pendingTournament = tournament;
  const allowed = tournament.allowed_powerups || [];
  const required = new Set(tournament.required_powerups || []);
  $("tournament-loadout-title").textContent = tournament.title + " · LOADOUT";
  $("tournament-loadout-description").textContent = "Choose which allowed power-ups you want in this run. You can select any combination permitted by the tournament.";
  const choices = $("tournament-loadout-choices");
  choices.replaceChildren();
  if (!allowed.length) {
    choices.append(makeElement("p", "tournament-loadout-empty", "This tournament has no power-ups enabled. Your run will use the standard piece set."));
  }
  for (const name of allowed) {
    const label = makeElement("label", "tournament-loadout-choice");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = required.has(name);
    input.disabled = required.has(name);
    label.append(input, makeElement("span", "", name));
    if (required.has(name)) label.append(makeElement("small", "tournament-required-tag", "REQUIRED"));
    choices.append(label);
  }
  $("tournament-loadout").hidden = false;
  $("tournament-leaderboard").hidden = true;
  $("tournament-loadout").scrollIntoView({ behavior: "smooth", block: "start" });
  message("Choose your tournament power-ups before starting. No attempt has been used yet.");
}

async function enterTournament() {
  const tournament = pendingTournament;
  if (!tournament) return;
  const button = $("tournament-loadout-start");
  const selected = [...$("tournament-loadout-choices").querySelectorAll('input:checked')].map(input => input.value);
  const required = tournament.required_powerups || [];
  if (required.some(name => !selected.includes(name))) {
    message("All required power-ups must be included.", true);
    return;
  }
  button.disabled = true;
  button.textContent = "STARTING...";
  message("Starting your tournament attempt...");
  try {
    const result = await tournamentRequest("start_attempt", { tournament_id: tournament.id });
    if (!result.attempt?.attempt_id) throw new Error("The server did not return a valid tournament attempt.");
    message("Attempt started. Good luck!");
    $("tournament-loadout").hidden = true;
    screen.hidden = true;
    onStartTournament(tournament, { ...tournament, ...result.attempt, selected_powerups: selected });
    pendingTournament = null;
  } catch (error) {
    message(error.message || "Could not enter this tournament.", true);
    button.disabled = false;
    button.textContent = "START TOURNAMENT";
  }
}

async function loadTournaments() {
  message("Loading tournaments...");
  listNode.replaceChildren(makeElement("div", "tournament-empty", "Connecting to tournament servers..."));
  try {
    const result = await tournamentRequest("list");
    tournaments = result.tournaments || [];
    isAdmin = Boolean(result.is_admin);
    hasDisplayName = Boolean(result.display_name);
    createPanel.hidden = !isAdmin;
    renderTournaments();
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

const POWERUP_OPTIONS = ["Lasers","Time Shift","Magnet","Multiplier","Three Strikes","Super Seven","Amplifier"];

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
        allowed_powerups: allowed,
        required_powerups: required,
        prizes: prizeObject(form)
      }
    });
    form.reset();
    message("Tournament created: " + result.tournament.title);
    await loadTournaments();
  } catch (error) {
    message(error.message || "Could not create tournament.", true);
  } finally {
    submit.disabled = false;
    submit.textContent = "CREATE TOURNAMENT";
  }
}

export function initTournamentUI(startTournamentHandler) {
  if (!screen || !listNode || !createForm) return;
  onStartTournament = startTournamentHandler;

  $("tournaments-button").addEventListener("click", () => {
    screen.hidden = false;
    $("home-screen").hidden = true;
    $("game-screen").hidden = true;
    $("loadout-screen").hidden = true;
    leaderboardPanel.hidden = true;
    loadTournaments();
  });

  $("tournament-back").addEventListener("click", () => {
    screen.hidden = true;
    $("home-screen").hidden = false;
  });
  $("tournament-refresh").addEventListener("click", loadTournaments);
  $("tournament-loadout-cancel").addEventListener("click", () => {
    pendingTournament = null;
    $("tournament-loadout").hidden = true;
  });
  $("tournament-loadout-start").addEventListener("click", enterTournament);
  $("tournament-leaderboard-close").addEventListener("click", () => {
    leaderboardPanel.hidden = true;
  });
  $("tournament-create-toggle").addEventListener("click", () => {
    createForm.hidden = !createForm.hidden;
    $("tournament-create-toggle").textContent = createForm.hidden ? "＋ CREATE TOURNAMENT" : "− CLOSE FORM";
  });
  renderPowerupChoices();
  createForm.addEventListener("submit", createTournament);
}
