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
    if (isAdmin && tournament.status === "scheduled") {
      const cancelButton = makeElement("button", "button button-danger tournament-small-button tournament-admin-action", "CANCEL TOURNAMENT");
      cancelButton.type = "button";
      cancelButton.addEventListener("click", () => manageTournament(tournament, "cancel_tournament"));
      actions.append(cancelButton);
    } else if (isAdmin && tournament.status === "active") {
      const finishButton = makeElement("button", "button button-danger tournament-small-button tournament-admin-action", "FINISH TOURNAMENT");
      finishButton.type = "button";
      finishButton.addEventListener("click", () => manageTournament(tournament, "finish_tournament"));
      actions.append(finishButton);
    }

    if (statusLabel(tournament) === "LIVE") {
      const enterButton = makeElement("button", "button button-primary tournament-small-button tournament-enter-button", "ENTER TOURNAMENT");
      enterButton.type = "button";
      enterButton.disabled = !hasDisplayName;
      enterButton.title = hasDisplayName ? "Start a tracked tournament attempt" : "Connect an online profile and choose a display name first";
      enterButton.addEventListener("click", () => chooseTournament(tournament));
      actions.append(enterButton);
    }

    card.append(top, title, description, settings, prizes, actions);
    listNode.append(card);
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
    tournaments = result.tournaments || [];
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

const POWERUP_OPTIONS = ["Lasers","Time Shift","Magnet","Multiplier","Three Strikes","Super Seven","Amplifier"];
const FINISHER_OPTIONS = [["none","No Finisher"],["Mino Rain","Mino Rain"],["Inversion","Inversion"],["Popcorn","Popcorn"],["Starfall","Starfall"],["Gifting Tree","Gifting Tree"],["Lucky Spin","Lucky Spin"],["Birthday Cake","Birthday Cake"]];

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
        allowed_powerups: allowed,
        required_powerups: required,
        allowed_finishers: allowedFinishers,
        required_finisher: requiredFinisher,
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
  $("tournament-prizes-refresh")?.addEventListener("click", loadMyPrizes);
  $("tournament-leaderboard-close").addEventListener("click", () => {
    leaderboardPanel.hidden = true;
  });
  $("tournament-create-toggle").addEventListener("click", () => {
    createForm.hidden = !createForm.hidden;
    $("tournament-create-toggle").textContent = createForm.hidden ? "＋ CREATE TOURNAMENT" : "− CLOSE FORM";
  });
  renderPowerupChoices();
  renderFinisherChoices();
  createForm.addEventListener("submit", createTournament);
}
