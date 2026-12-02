/* NutriWise database add-on (Supabase). Upload next to index.html and load it with a <script> tag. */
function nwStart() {
  // ====== PASTE YOUR SUPABASE VALUES (Project Settings > API) ======
  const SUPABASE_URL = "https://ekkdslkpsobtpqilhuuo.supabase.co";
  const SUPABASE_KEY = "sb_publishable_xdHwVIUv2PwPyoBTxW0Sfg_iGwirpcU"; // publishable key (safe in browser)
  // =================================================================

  if (SUPABASE_URL.startsWith("YOUR_")) { console.warn("NutriWise: add your Supabase keys in db-addon.js"); return; }
  const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const $ = id => document.getElementById(id);
  let user = null;

  // ---------- Styles (reuse the site's colour variables) ----------
  const css = document.createElement("style");
  css.textContent = `
  #nwBar{background:var(--white);border-bottom:1.5px solid var(--border);padding:10px 5%;display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:.85rem}
  #nwBar input{width:auto;flex:1 1 160px;max-width:230px;padding:8px 12px}
  #nwBar button,#nwHistory button{font-family:'DM Sans',sans-serif;font-weight:600;font-size:.82rem;padding:8px 16px;border-radius:10px;border:0;cursor:pointer;background:var(--saffron);color:#fff}
  #nwBar button.alt,#nwHistory button.alt{background:transparent;color:var(--earth);border:1.5px solid var(--border)}
  #nwBar .grow{flex:1;color:var(--muted)}
  #nwMsg{font-size:.8rem;width:100%}
  #nwHistory{background:var(--white);border:1.5px solid var(--border);border-radius:20px;padding:20px 24px}
  #nwHistory h3{font-family:'Playfair Display',serif;color:var(--earth);font-size:1.05rem;margin-bottom:12px}
  .nwItem{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:.85rem}
  .nwItem:last-child{border:0}.nwItem small{display:block;color:var(--muted)}
  [hidden]{display:none!important}`;
  document.head.append(css);

  // ---------- Login bar ----------
  const bar = document.createElement("div");
  bar.id = "nwBar";
  bar.innerHTML = `
    <span class="grow" id="nwStatus">Log in to save your profile and diet plans.</span>
    <input id="nwEmail" type="email" placeholder="Email" autocomplete="email">
    <input id="nwPw" type="password" placeholder="Password (6+ characters)" autocomplete="current-password">
    <button id="nwLogin">Log in</button><button id="nwSignup" class="alt">Sign up</button>
    <button id="nwLogout" class="alt" hidden>Log out</button>
    <div id="nwMsg"></div>`;
  document.querySelector("header").after(bar);

  // ---------- History card ----------
  const hist = document.createElement("div");
  hist.id = "nwHistory"; hist.hidden = true;
  hist.innerHTML = `<h3>📁 My saved plans</h3><div id="nwList"></div>
    <p style="font-size:.75rem;color:var(--muted);margin-top:10px">Saved plans include the health details you enter. Only your account can read them.</p>`;
  $("resultOutput").after(hist);

  const msg = (t, bad) => { $("nwMsg").textContent = t; $("nwMsg").style.color = bad ? "#C0392B" : "var(--leaf)"; };

  // ---------- Auth ----------
  $("nwSignup").onclick = async () => {
    const { data, error } = await sb.auth.signUp({ email: $("nwEmail").value.trim(), password: $("nwPw").value });
    if (error) return msg(error.message, true);
    msg(data.session ? "Account created." : "Account created. Check your email to confirm, then log in.");
  };
  $("nwLogin").onclick = async () => {
    const { error } = await sb.auth.signInWithPassword({ email: $("nwEmail").value.trim(), password: $("nwPw").value });
    if (error) msg(error.message, true); else msg("");
  };
  $("nwLogout").onclick = () => sb.auth.signOut();

  async function refresh(session) {
    user = session ? session.user : null;
    ["nwEmail", "nwPw", "nwLogin", "nwSignup"].forEach(id => $(id).hidden = !!user);
    $("nwLogout").hidden = !user; hist.hidden = !user;
    $("nwStatus").textContent = user ? "Logged in as " + user.email : "Log in to save your profile and diet plans.";
    if (user) { await loadProfile(); await loadPlans(); } else $("nwList").replaceChildren();
  }

  // ---------- Profile ----------
  const FIELDS = { name: "full_name", age: "age", gender: "gender", weight: "weight_kg", height: "height_cm",
                   dietType: "diet_type", activity: "activity_level", region: "region", conditions: "conditions" };

  async function loadProfile() {
    const { data, error } = await sb.from("profiles").select("*").maybeSingle();
    if (error) return msg(error.message, true);
    if (!data) return;
    for (const [id, col] of Object.entries(FIELDS)) if (data[col] != null && $(id)) $(id).value = data[col];
    if (typeof calcBMI === "function") calcBMI();
  }

  // ---------- Save a generated plan (called from buildResult) ----------
  async function savePlan(p) {
    if (!user) return msg("Log in to save this plan and your profile.", true);
    const profile = { user_id: user.id, full_name: p.name, age: +p.age || null, gender: p.gender || null,
      weight_kg: +p.weight, height_cm: +p.height, diet_type: p.dietType, activity_level: p.activity || null,
      region: p.region, conditions: p.conditions || null, updated_at: new Date().toISOString() };
    const plan = { user_id: user.id, weight_kg: +p.weight, height_cm: +p.height, bmi: +p.bmi, bmi_category: p.bmiCat,
      diet_type: p.dietType, region: p.region, deficiencies: p.deficiencies, allergies: p.allergies,
      intolerances: p.intolerances, other_allergy: p.otherAllergy || null, severity: p.severity, conditions: p.conditions || null };
    const r1 = await sb.from("profiles").upsert(profile);
    const r2 = await sb.from("diet_plans").insert(plan);
    if (r1.error || r2.error) return msg((r1.error || r2.error).message, true);
    msg("Plan saved to your account."); loadPlans();
  }

  // ---------- History ----------
  async function loadPlans() {
    const { data, error } = await sb.from("diet_plans").select("*").order("created_at", { ascending: false }).limit(20);
    if (error) return msg(error.message, true);
    const list = $("nwList");
    if (!data.length) { list.textContent = "No saved plans yet. Generate a plan and it will appear here."; return; }
    list.replaceChildren(...data.map(p => {
      const row = document.createElement("div"); row.className = "nwItem";
      const info = document.createElement("div");
      const names = p.deficiencies.map(d => (typeof deficiencyData !== "undefined" && deficiencyData[d]?.name) || d).join(", ");
      info.textContent = new Date(p.created_at).toLocaleDateString() + " · BMI " + p.bmi + " (" + p.bmi_category + ")";
      const sub = document.createElement("small");
      sub.textContent = names + (p.allergies.length ? " · " + p.allergies.length + " allergy" : "");
      info.append(sub);
      const del = document.createElement("button"); del.className = "alt"; del.textContent = "Delete";
      del.onclick = async () => { const { error } = await sb.from("diet_plans").delete().eq("id", p.id); if (error) msg(error.message, true); else loadPlans(); };
      row.append(info, del); return row;
    }));
  }

  // Hook into the page's buildResult so every generated plan is saved automatically (no edits to index.html needed)
  const hook = () => {
    if (typeof buildResult !== "function") return;
    const orig = buildResult;
    window.buildResult = function (name, age, gender, weight, height, dietType, region, conditions, deficiencies) {
      orig.apply(this, arguments);
      const vals = sel => [...document.querySelectorAll(sel)].map(c => c.value);
      const bmi = +(weight / ((height / 100) ** 2)).toFixed(1);
      savePlan({ name, age, gender, weight, height, dietType, region, conditions, deficiencies, bmi,
        bmiCat: bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese",
        allergies: vals(".allergy-chip input:checked"), intolerances: vals(".intolerance-chip input:checked"),
        severity: (document.querySelector('input[name="severity"]:checked') || {}).value || "mild",
        otherAllergy: $("otherAllergy").value.trim(), activity: $("activity").value });
    };
  };
  if (document.readyState === "complete") hook(); else window.addEventListener("load", hook);

  window.NW = { savePlan };
  sb.auth.onAuthStateChange((_e, s) => refresh(s));
  sb.auth.getSession().then(({ data }) => refresh(data.session));
}

// Load the Supabase library automatically, then start (so index.html needs only ONE script line)
(function () {
  if (window.supabase) return nwStart();
  const s = document.createElement("script");
  s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  s.onload = nwStart;
  s.onerror = () => console.error("NutriWise: could not load the Supabase library");
  document.head.append(s);
})();
