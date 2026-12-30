// Stack Blitz online identity: optional anonymous Supabase account + hCaptcha.
const SUPABASE_URL = "https://pgoscwwiggvepboyzavo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4w8Yd2DPG8WI4wN-HnAUHQ_f2ySr82L";
const HCAPTCHA_SITE_KEY = "3fc8d780-dab4-468a-91f0-454a75f2a8ee";

const $online = id => document.getElementById(id);
function setHidden(id, hidden) {
  const node = $online(id);
  if (!node) {
    console.warn(`Stack Blitz: expected online UI element #${id} was not found.`);
    return false;
  }
  node.hidden = hidden;
  return true;
}
let client = null;
let captchaApiPromise = null;
let captchaWidgetId = null;
let signingIn = false;
let initializationPromise = null;

function setOnlineMessage(message, isError = false) {
  const node = $online("online-message");
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-error", isError);
}

function setConnectedUI(profile) {
  const name = profile?.display_name || "";
  $online("online-status").textContent = name
    ? `Connected as ${name}`
    : "Connected. Choose a display name to appear on tournament leaderboards.";
  setHidden("online-connect-button", true);
  setHidden("online-captcha", true);
  const profileFields = $online("online-profile-form");
  if (profileFields) {
    profileFields.hidden = false;
    profileFields.removeAttribute("hidden");
    profileFields.style.display = "grid";
  }
  const nameInput = $online("online-display-name");
  if (nameInput) nameInput.value = name;
}

async function loadProfile(user) {
  const { data, error } = await client
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .single();

  if (error) {
    console.error("Stack Blitz: could not load online profile", error);
    const status = $online("online-status");
    if (status) status.textContent = "Connected, but your profile could not be loaded.";
    setOnlineMessage(error.message || "Profile loading failed.", true);
    return;
  }
  setConnectedUI(data);
  setOnlineMessage("");
  void refreshWallet().catch(error => console.warn("Stack Blitz: wallet could not be loaded", error));
}

function loadHCaptcha() {
  if (window.hcaptcha) return Promise.resolve(window.hcaptcha);
  if (captchaApiPromise) return captchaApiPromise;

  captchaApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.hcaptcha.com/1/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => window.hcaptcha
      ? resolve(window.hcaptcha)
      : reject(new Error("hCaptcha loaded without its API."));
    script.onerror = () => reject(new Error("Could not load hCaptcha. Check your connection and try again."));
    document.head.append(script);
  });
  return captchaApiPromise;
}

async function finishAnonymousSignIn(captchaToken) {
  if (signingIn) return;
  signingIn = true;
  const button = $online("online-connect-button");
  if (button) {
    button.disabled = true;
    button.textContent = "CONNECTING...";
  }

  try {
    const { data, error } = await client.auth.signInAnonymously({
      options: { captchaToken }
    });
    if (error) throw error;
    if (!data.user) throw new Error("Supabase did not return a player identity.");

    if (captchaWidgetId !== null && window.hcaptcha) {
      window.hcaptcha.reset(captchaWidgetId);
      window.hcaptcha.remove(captchaWidgetId);
      captchaWidgetId = null;
    }
    setHidden("online-captcha", true);
    await loadProfile(data.user);
  } catch (error) {
    console.error("Stack Blitz: anonymous sign-in failed", error);
    setOnlineMessage(error.message || "Online sign-in failed. Please try again.", true);
    setHidden("online-connect-button", false);
    if (button) {
      button.disabled = false;
      button.textContent = "TRY AGAIN";
    }
    if (captchaWidgetId !== null && window.hcaptcha) {
      window.hcaptcha.reset(captchaWidgetId);
    }
  } finally {
    signingIn = false;
  }
}

async function connectOnline() {
  if (!client) {
    setOnlineMessage("The online service could not load. The game still works offline.", true);
    return;
  }

  $online("online-connect-button").disabled = true;
  $online("online-connect-button").textContent = "LOADING CAPTCHA...";
  setOnlineMessage("Complete the hCaptcha check to create your online player identity.");

  try {
    const hcaptcha = await loadHCaptcha();
    const container = $online("online-captcha");
    if (!container) throw new Error("The CAPTCHA container is missing from the page. Reload Stack Blitz and try again.");
    setHidden("online-captcha", false);
    $online("online-connect-button").textContent = "COMPLETE THE CHECK ABOVE";

    if (captchaWidgetId !== null) {
      hcaptcha.reset(captchaWidgetId);
      return;
    }

    captchaWidgetId = hcaptcha.render(container, {
      sitekey: HCAPTCHA_SITE_KEY,
      callback: token => finishAnonymousSignIn(token),
      "expired-callback": () => setOnlineMessage("The CAPTCHA expired. Complete it again."),
      "error-callback": () => setOnlineMessage("hCaptcha reported an error. Please retry.", true)
    });
  } catch (error) {
    console.error("Stack Blitz: hCaptcha initialization failed", error);
    setOnlineMessage(error.message || "Could not start hCaptcha.", true);
    $online("online-connect-button").disabled = false;
    $online("online-connect-button").textContent = "CONNECT ONLINE";
  }
}

async function saveDisplayName(event) {
  event.preventDefault();
  const input = $online("online-display-name");
  const displayName = input.value.trim();

  if (displayName.length < 3 || displayName.length > 20) {
    setOnlineMessage("Display names must be 3 to 20 characters.", true);
    return;
  }

  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError || !user) {
    setOnlineMessage("Your online session expired. Reconnect to continue.", true);
    return;
  }

  const button = $online("online-save-name");
  button.disabled = true;
  button.textContent = "SAVING...";
  try {
    const { data, error } = await client
      .from("profiles")
      .update({ display_name: displayName })
      .eq("id", user.id)
      .select("display_name")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new Error("That display name is already taken. Try another one.");
      }
      throw error;
    }
    setConnectedUI(data);
    setOnlineMessage("Display name saved.");
  } catch (error) {
    setOnlineMessage(error.message || "Could not save your display name.", true);
  } finally {
    button.disabled = false;
    button.textContent = "SAVE DISPLAY NAME";
  }
}

export async function refreshWallet() {
  if (!client) return null;
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!userData?.user) return null;

  const { data, error } = await client
    .from("wallets")
    .select("coins, gems")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const coins = document.getElementById("wallet-coins");
  const gems = document.getElementById("wallet-gems");
  if (coins) coins.textContent = Number(data.coins || 0).toLocaleString();
  if (gems) gems.textContent = Number(data.gems || 0).toLocaleString();
  return data;
}

export async function tournamentRequest(action, payload = {}) {
  if (!client) await initOnlineProfile();
  if (!client) throw new Error("Online services could not initialize. Open Settings → Online Profile and check the connection status.");
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error("Connect your online profile first.");

  const { data, error } = await client.functions.invoke("tournament-api", {
    body: { action, ...payload }
  });

  if (error) {
    let message = error.message || "Tournament request failed.";
    try {
      const details = await error.context?.json();
      if (details?.error) message = details.error;
    } catch {
      // Keep the original Functions error when the response has no JSON body.
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function shopRequest(action, payload = {}) {
  return tournamentRequest(action, payload);
}

export async function initOnlineProfile() {
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    const connectButton = $online("online-connect-button");
    if (connectButton) connectButton.addEventListener("click", connectOnline);
    const profileForm = $online("online-profile-form");
    if (profileForm) profileForm.addEventListener("submit", saveDisplayName);

    try {
    if (!window.supabase?.createClient) {
      throw new Error("Supabase client library did not load.");
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false
      }
    });

    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (data.session?.user) {
      await loadProfile(data.session.user);
    } else {
      const status = $online("online-status");
      if (status) status.textContent = "Not connected. Your game and local records work without an online account.";
    }
  } catch (error) {
    console.error("Stack Blitz: online services unavailable", error);
    const status = $online("online-status");
    if (status) status.textContent = "Online services are unavailable. You can still play offline.";
    setOnlineMessage(error.message || "Could not initialize online services.", true);
    if (connectButton) connectButton.disabled = true;
    }
  })();
  return initializationPromise;
}
