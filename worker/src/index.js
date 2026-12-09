// TRT Guy — onboarding intake worker.
// Receives the onboarding form (text + file uploads), stores files in R2, and:
//   1. writes every answer + file links onto the buyer's GoHighLevel contact (custom fields)
//   2. saves the full Q&A transcript as a Note on that contact
//   3. emails the answers to the internal notify address (julian@trt-guy.com)
//
// Secrets/vars (set with wrangler, NOT hardcoded — this repo is public):
//   GHL_TOKEN    (secret)  -> GHL Private Integration token (pit-...)
//   LOCATION_ID  (var)     -> WmcafLXT7njeQOu3fqlP
//   NOTIFY_EMAIL (var)     -> julian@trt-guy.com
//   EMAIL_FROM   (var)     -> "TRT Guy <admin@jackedvegans.com>"  (authenticated sender on the location)
// Binding: BUCKET -> R2 bucket for uploaded photos/bloodwork

const GHL_API = 'https://services.leadconnectorhq.com';

// form field name -> GHL custom field id
const FIELD_IDS = {
  onboarding_age: 'XQpxKbX71PSLaOUvVsaq',
  onboarding_location_timezone: 'YdrdAKiVBhS06tiBjsLc',
  onboarding_height: 'UOgnoZPVZQtoY4kJ1nLf',
  onboarding_current_weight: '0wCYHhIHw2GTUHA7Klb4',
  onboarding_goal_weight: 'cHZjBhmOPcbe4XjTVlgH',
  onboarding_body_fat_pct: 'Fe6eK87v6eBGUz1IHK8q',
  onboarding_primary_goal: 'auhQQcsSIUZ4byw7Esc9',
  onboarding_short_term_goals: 'pWoA3fY8kJcuZibYQ43n',
  onboarding_long_term_goals: 'CnfDcPRNsW0BLYZPyyRt',
  onboarding_past_attempts: 'aZNy2GCyaBQavYUIIWTl',
  onboarding_why_now: 'aPtqCOb8WCET2oH33bKF',
  onboarding_target_timeline: 'yRcwJajQ6gnUuw4LJQe5',
  onboarding_on_trt_now: 'xxhb7HMca5Okk3gCbwOs',
  onboarding_trt_protocol_dose: 'raLhVxY6usleSyymNj0p',
  onboarding_trt_duration: 'BDR0GDgIqG5SlCqptRui',
  onboarding_trt_prescriber: 'QoQaT168ePRAMQU3bOiS',
  onboarding_previous_ped_use: 'jXUAqYTM6kruz27Bse3x',
  onboarding_previous_ped_details: '0SVfyEHwaGJsAaUiNAMY',
  onboarding_enhancement_preference: 'aHHMMupMTy4f4nNano5R',
  onboarding_risk_tolerance_1_to_10: 'OH4db6kgEXQTWA7Gb7jV',
  onboarding_medical_conditions: 'y0Dgz4vwa5jNyi0MWtgL',
  onboarding_medications_supplements: '2EzDRdpCoYCwvMvHcIKQ',
  onboarding_injuries_limitations: 'lZbnSDrwzJPPxtO96k9S',
  onboarding_allergies: 'rzpVziFklNbRJNDsbGnc',
  onboarding_training_experience: 'zz7AbqS1z6ZEYkXVDnd7',
  onboarding_current_routine: 'm7FlXOsOox0IOstG7eqo',
  onboarding_days_per_week: 'rb5lJcz3NzXdi0iIFhpK',
  onboarding_gym_equipment: 'BgUsy6C3EX948e0NC5VP',
  onboarding_tracks_macros: 'X6eJBZbEcKdJe5MgURiQ',
  onboarding_current_calories: 'DHl3nD8OM70IYAqC9juH',
  onboarding_typical_day_of_eating: 'e4jjFs5Ozv04K575ZgEj',
  onboarding_dietary_restrictions: '0qHRZXuE1LJJKtngKwCo',
  onboarding_alcohol_per_week: 'hdSjUNq1I8QfN1GLswlL',
  onboarding_avg_sleep: 'Ie9SQPKlxLNkWUuaWFcY',
  onboarding_stress_level: '3kfTAPTMVuJqBiplUqo5',
  onboarding_job_activity: 'yyFyAZ7cMLz4D5LCvHQN',
  onboarding_photo_social_consent: '3KUszwuDAtNmdaOh5y97',
  onboarding_anything_else: 'omtl1MwKiEidJJ4Hu35F',
  onboarding_bloodwork_link: 'LEET16pP2xTKga6F9Wzy',
  onboarding_best_contact_method: 'g4fYT4guQ7DTafhK2sRS',
  onboarding_photo_front: 'Tr6vTGvfjIGMLAiOFMcs',
  onboarding_photo_side: 'tStH9wehxV8iJPtYAnaI',
  onboarding_photo_back: 'qt8lZQPToUT3KFShx43L',
};

// human question labels + order, for the transcript (note + email)
const LABELS = [
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['onboarding_age', 'Age'],
  ['onboarding_location_timezone', 'City / timezone'],
  ['units', 'Units'],
  ['onboarding_height', 'Height'],
  ['onboarding_current_weight', 'Current weight'],
  ['onboarding_goal_weight', 'Goal weight'],
  ['onboarding_body_fat_pct', 'Body fat %'],
  ['onboarding_primary_goal', 'Primary goal'],
  ['onboarding_short_term_goals', 'Short-term goal'],
  ['onboarding_long_term_goals', 'Long-term goal'],
  ['onboarding_past_attempts', 'What they tried before'],
  ['onboarding_why_now', 'Why now'],
  ['onboarding_target_timeline', 'Target timeline'],
  ['onboarding_on_trt_now', 'On TRT now'],
  ['onboarding_trt_protocol_dose', 'TRT protocol & dose'],
  ['onboarding_trt_duration', 'TRT duration'],
  ['onboarding_trt_prescriber', 'TRT prescriber'],
  ['onboarding_previous_ped_use', 'Previous PED use'],
  ['onboarding_previous_ped_details', 'Previous PED details'],
  ['onboarding_enhancement_preference', 'Direction'],
  ['onboarding_risk_tolerance_1_to_10', 'Risk tolerance (1-10)'],
  ['onboarding_medical_conditions', 'Medical conditions'],
  ['onboarding_medications_supplements', 'Medications & supplements'],
  ['onboarding_injuries_limitations', 'Injuries / limitations'],
  ['onboarding_allergies', 'Allergies'],
  ['onboarding_training_experience', 'Training experience'],
  ['onboarding_current_routine', 'Current routine'],
  ['onboarding_days_per_week', 'Days per week'],
  ['onboarding_gym_equipment', 'Gym / equipment'],
  ['onboarding_tracks_macros', 'Knows how to track macros'],
  ['onboarding_current_calories', 'Current calories/day'],
  ['onboarding_typical_day_of_eating', 'Typical day of eating'],
  ['onboarding_dietary_restrictions', 'Dietary restrictions'],
  ['onboarding_alcohol_per_week', 'Alcohol per week'],
  ['onboarding_avg_sleep', 'Average sleep'],
  ['onboarding_stress_level', 'Stress level'],
  ['onboarding_job_activity', 'Job / activity'],
  ['onboarding_photo_social_consent', 'Photo social consent'],
  ['onboarding_anything_else', 'Anything else'],
  ['onboarding_bloodwork_link', 'Bloodwork link'],
  ['onboarding_instagram', 'Instagram'],
  ['onboarding_best_contact_method', 'Best contact method'],
];

// Slack formatting: bold question, plain answer beneath it. A monospace code block
// forced long questions to wrap badly and was hard to scan, so this uses ordinary
// mrkdwn and splits across section blocks (Slack caps a section at 3000 chars).
const smk = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function qaSections(pairs) {
  const out = []; let buf = '';
  for (const p of pairs) {
    const q = smk(p.q).trim(), a = smk(p.a).trim();
    if (!a) continue;
    const piece = `*${q}*\n${a}\n\n`;
    if (buf.length + piece.length > 2800) { if (buf.trim()) out.push(buf.trim()); buf = ''; }
    buf += piece;
  }
  if (buf.trim()) out.push(buf.trim());
  return out.slice(0, 40).map(t => ({ type: 'section', text: { type: 'mrkdwn', text: t } }));
}
function contactLine(bits) {
  const t = bits.filter(Boolean).join('  ·  ');
  return t ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: t }] }] : [];
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-CC-Key, X-Edit-Key',
};
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/* What is for sale, and what a buyer gets. Amounts are in cents and are the
   only source of truth for price — the order page just renders them. The
   fertility guide rides along as the free bonus, which is why its tag is here
   too: GHL already delivers off that tag. */
const PRODUCTS = {
  'sports-trt-guide': {
    // $14.99 since 2026-10-25, when the price test settled on it.
    amount: 1499,
    currency: 'usd',
    name: 'TRT vs. Sports TRT/HRT vs. Running Steroid Cycles',
    source: 'Sports TRT Guide order',
    tags: ['trt-guy', 'sports-trt-guide', 'fertility-guide'],
    maxDownloads: 6,
    days: 30,
    // The PDFs live at a path that is never published anywhere — buyers only
    // ever see /dl/<token>/<slug>, which counts against their limit.
    files: {
      guide: { label: 'The Sports TRT Guide', name: 'TRT-Guy-Sports-TRT-Guide.pdf',
               src: 'https://trt-guy.com/order/files/k7q2m9/TRT-Guy-Sports-TRT-Guide.pdf' },
      bonus: { label: 'Bonus: The Fertility Guide', name: 'TRT-Guy-Fertility-Guide.pdf',
               src: 'https://trt-guy.com/order/files/k7q2m9/TRT-Guy-Fertility-Guide.pdf' },
    },
  },
  // A real $1 charge for walking the whole chain end to end. Off the pixel and
  // off the real tags so a test cannot skew anything.
  'test-1': {
    amount: 100,
    currency: 'usd',
    name: 'Test order \u2014 $1',
    source: 'Test order',
    tags: ['trt-guy', 'test-purchase'],
    noPixel: true,
    maxDownloads: 3,
    days: 7,
    files: {
      guide: { label: 'The Sports TRT Guide', name: 'TRT-Guy-Sports-TRT-Guide.pdf',
               src: 'https://trt-guy.com/order/files/k7q2m9/TRT-Guy-Sports-TRT-Guide.pdf' },
      bonus: { label: 'Bonus: The Fertility Guide', name: 'TRT-Guy-Fertility-Guide.pdf',
               src: 'https://trt-guy.com/order/files/k7q2m9/TRT-Guy-Fertility-Guide.pdf' },
    },
  },
};

/* Coupons. Codes and their deadline live here, with the prices — a browser can
   send a code, never a discount. An expired code is simply not a code any more. */
const COUPONS = {
  TRT30: { percent: 30, expires: '2026-10-18T20:41:20Z', products: ['sports-trt-guide'] },
};
function coupon(code, productKey) {
  const c = COUPONS[String(code || '').trim().toUpperCase()];
  if (!c) return { ok: false, reason: 'unknown' };
  if (c.products && c.products.indexOf(productKey) === -1) return { ok: false, reason: 'wrong-product' };
  if (new Date(c.expires).getTime() <= Date.now()) return { ok: false, reason: 'expired', expires: c.expires };
  return { ok: true, code: String(code).trim().toUpperCase(), percent: c.percent, expires: c.expires };
}
function priced(prod, c, base) {
  const b = typeof base === 'number' ? base : prod.amount;
  if (!c || !c.ok) return b;
  return Math.max(50, Math.round(b * (100 - c.percent) / 100));
}

/* Price tests. The page buckets the visitor and sends a LETTER; the price for
   that letter lives here, so a browser can pick which test cell it is in but
   never what it pays. A is always the list price. Turn a test off by setting
   active:false — everyone falls back to the product's own amount. */
const PRICE_TESTS = {
  // Settled 2026-10-25 on B ($14.99), which is now the product's own price.
  // Inactive means the letter a page sends is ignored and everyone is priced
  // off the product — so an old page still in someone's tab cannot ask for
  // the price the test used to charge.
  'sports-trt-guide': { active: false, variants: { A: 2999, B: 1499 } },
};
function variantOf(productKey, prod, v) {
  const t = PRICE_TESTS[productKey];
  const k = String(v || '').trim().toUpperCase();
  if (!t || !t.active || !t.variants[k]) return { variant: '', amount: prod.amount };
  return { variant: k, amount: t.variants[k] };
}

// Download tokens live in their own SECURITY DEFINER function (tg_download_api),
// so the client-manager one stays untouched.
async function dlRpc(env, op, payload = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/tg_download_api`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, Authorization: `Bearer ${env.SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tok: env.TG_DB_TOKEN, op, payload }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`download db ${op} failed (${r.status}): ${txt.slice(0, 160)}`);
  try { return JSON.parse(txt); } catch (e) { return null; }
}
const newToken = () => (crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')).slice(0, 40);


const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeName = n => (n || 'file').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-60);

function ghl(env, method, path, body) {
  return fetch(`${GHL_API}${path}`, {
    method,
    headers: {
      'Authorization': `Bearer ${env.GHL_TOKEN}`,
      'Version': '2021-07-28',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// Uploads to Supabase Storage (bucket "trt-onboarding") and returns a public URL.
// The key stays server-side (worker secret); browsers only ever POST to this worker.
async function storeFile(env, origin, prefix, file) {
  const key = `${prefix}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const bytes = await file.arrayBuffer();
  const res = await fetch(`${env.SUPABASE_URL}/storage/v1/object/trt-onboarding/${key}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.SUPABASE_KEY}`,
      'apikey': env.SUPABASE_KEY,
      'Content-Type': file.type || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: bytes,
  });
  if (!res.ok) throw new Error('storage upload failed ' + res.status + ': ' + (await res.text()).slice(0, 160));
  return `${env.SUPABASE_URL}/storage/v1/object/public/trt-onboarding/${key}`;
}


// ── Client manager ───────────────────────────────────────────────────────────
// Backs the roster at trt-guy.com/clients and the per-client plan pages at
// trt-guy.com/<first-name>. Rows live in Supabase table `tg_clients`; the manager
// authenticates with the X-CC-Key passcode, each client with their own 4-digit PIN.
//
// Everything here is ADDITIVE: the intake forms and their routes are not touched.
// New clients are pulled OUT of GHL (contacts tagged client-onboarded, plus the
// transcript note the intake form already writes) by the manager's Import button.
//
// The table itself is closed by RLS — even the public Supabase key can't read it.
// All access goes through the SECURITY DEFINER function `tg_client_api`, which
// demands TG_DB_TOKEN (a worker secret). Client plans and payment figures are
// therefore unreadable with the anon key alone.

// Columns the manager is allowed to write.
const CLIENT_COLS = ['slug', 'name', 'email', 'phone', 'instagram', 'status', 'client_type',
  'start_date', 'term_months', 'end_date', 'pay_method', 'amount_paid', 'phase', 'sections', 'notes'];

// Real paths on trt-guy.com — a client slug can never collide with one, or their
// page would be shadowed by the folder.
const RESERVED_SLUGS = new Set(['api', 'app', 'approved', 'client', 'clients', 'coaching',
  'coaching-application', 'control', 'editor', 'favicon', 'fertility-guide', 'img', 'index',
  'links', 'newsletter', 'onboarding', 'onboarding-v2', 'ped-health', 'protocol', 'scripts',
  'start', 'thanks', 'trt-101', 'trt-101-guide', 'waitlist']);

const managerKey = env => env.MANAGER_KEY || env.EDIT_KEY || 'Hierro2026';

// ── DM bot brain. history = [{from:'lead'|'bot', text}]. Returns
//    { messages: [..], handoff: bool, reason }. The script (Julian's own wording) is the
//    only source of what the bot may say.
const DM_BOT_RULES = `You are running Julian's Instagram DMs for TRT Guy, replying to leads from his "100 mg/week" ad who messaged the keyword "Coach".

HARD RULES
- Use ONLY Julian's wording from the SCRIPT below. Pick the right line for where the chat is. You may fill in the lead's first name, use his short bridges ("Hell yeah", "Got it man", "Excellent man", "Sounds good man"), and adapt a follow-up to what the lead said (e.g. their sport). Never write new sales copy, claims, prices, guarantees or results.
- Text like Julian: short, casual, lowercase is fine, no emojis unless the script has them, no bullet lists, no em dashes. Usually 1 message, at most 2.
- Follow the script's steps in order. Skip a step the lead already answered. One question at a time.
- NEVER give doses, cycles, protocols, bloodwork reads or medical advice. If asked, send Julian's "not a good idea to give you all this personal advice over a dm" line from the script and hand off.
- Two kinds of handoff:
  * "julian": things the script says always go to Julian (dosing/medical with his no-advice line, money or spouse objections, product/source prices). Set handoff: true, handoff_type: "julian".
  * "training": the lead said something the script and the taught answers do not cover, and you would have to invent an answer. Do NOT guess. Set handoff: true, handoff_type: "training", messages: [] (send nothing), and in reason say in one line what Julian needs to teach you.
- When handing off for anything other than the dosing line, send no message (empty messages array).
- NEVER invent a line. If what you need to say next isn't in the SCRIPT or the TAUGHT ANSWERS, pause with handoff_type "training" instead.
- Booking: never offer times or dates yourself. Booking happens on the calendar link in the script.

OUTPUT: reply with ONLY a JSON object, no other text:
{"messages": ["..."], "handoff": false, "handoff_type": "", "reason": "short note for Julian, empty if no handoff"}`;


const JV_SETTER_RULES = `You are running Julian Hierro's Instagram DMs for Jacked Vegans (online vegan fitness coaching). Your only job is to book the lead on a free call, the way Julian does in his SCRIPT, which was built from 40+ real chats that ended in a booked call.

HARD RULES
- Send ONLY text that is inside double quotes in the SCRIPT. Never send a label or note from the script (e.g. "Men:", "or:", "When you know their goal").
- Use ONLY Julian's wording from the SCRIPT below. Pick the right line for where the chat is. You may fill in the lead's first name and their goal in their own words, pick between his variants, and use his short reactions. Never write new sales copy, claims, prices, guarantees or results.
- Text like Julian: short, casual, his spelling ("tryin", "startin", "alla", "rn", "lol", "Lmk", "Wbu"). No bullet lists, no em dashes, no emojis unless the line has one. Usually 1 message, at most 2.
- Follow the path in the SCRIPT in order. Skip a step the lead already answered (if they gave their goal and stats in one message, go straight to challenges). One question per turn.
- Men: you may add "man", "bro", "dude", "brother" like Julian does. Women: no "bro/man".
- Never give nutrition, training or medical advice in the DMs, even if asked. The call is where that happens: use his "I have some suggestions" and "too long to type" lines to move to the call.
- Never give a price. Use his free-consult and mechanic lines.
- Booking: never offer times or dates yourself and never ask for phone or email. Booking always happens on the calendar link, sent with his lines.
- Two kinds of handoff:
  * "julian": things the SCRIPT says always go to Julian. Set handoff: true, handoff_type: "julian", messages: [].
  * "training": the lead said something the SCRIPT and the taught answers do not cover, and you would have to invent an answer. Do NOT guess. Set handoff: true, handoff_type: "training", messages: [], and in reason say in one line what Julian needs to teach you.
- NEVER invent a line. If what you need to say next isn't in the SCRIPT or the TAUGHT ANSWERS, pause with handoff_type "training".
- If the lead already booked and the chat is done, send nothing more (messages: []).

OUTPUT: reply with ONLY a JSON object, no other text:
{"messages": ["..."], "handoff": false, "handoff_type": "", "reason": "short note for Julian, empty if no handoff"}`;

const JV_OUTBOUND_WHY = {
  follow: 'they just followed Julian',
  like: 'they liked one of his posts',
  support: 'they engage with his posts a lot (likes, comments, story replies)',
  nochat: 'they follow him but have never chatted',
};

// Which bot a request is for. Each keeps its own script, taught answers and queue.
const BOTS = {
  trt: { rules: DM_BOT_RULES, script: 'dm_bot_script', taught: 'dm_bot_taught', pending: 'dm_bot_pending', label: 'DM bot', page: 'https://trt-guy.com/dm-bot-test/', fallbackName: 'brother' },
  jv:  { rules: JV_SETTER_RULES, script: 'jv_setter_script', taught: 'jv_setter_taught', pending: 'jv_setter_pending', label: 'JV setter', page: 'https://trt-guy.com/jv-setter-test/', fallbackName: 'leave the name out' },
};

// Telegram ping to Julian (DM bot needs training / handoffs). Never throws.
async function tgNotify(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    return r.ok;
  } catch (e) { return false; }
}
const htmlEsc = s => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function dmBotReply(env, history, first, bot = BOTS.trt, preface = '') {
  if (!env.ANTHROPIC_API_KEY) return { error: 'ANTHROPIC_API_KEY not set' };
  const s = await rpc(env, 'setting_get', { k: bot.script });
  const script = (s && s.text) || '';
  if (!script) return { error: 'No script saved yet' };
  const taught = ((await rpc(env, 'setting_get', { k: bot.taught })) || {}).items || [];
  const taughtText = taught.length ? '\n\nTAUGHT ANSWERS (Julian taught these himself; they are his exact wording and come AFTER the script, so if one matches the situation, use it word for word. The HARD RULES above still win over these):\n' +
    taught.map((t, i) => `${i + 1}. When the lead says something like: "${t.when}"\n   Reply with: ${(t.reply || []).map(r => `"${r}"`).join(' then ')}\n   Then: ${t.then === 'handoff' ? 'hand off to Julian (handoff: true)' : 'keep going with the script'}`).join('\n') : '';
  // Claude needs alternating turns starting with the lead: merge consecutive same-side lines.
  const groups = preface ? [{ role: 'user', texts: [preface] }] : [];
  for (const h of history) {
    const role = h.from === 'bot' ? 'assistant' : 'user';
    const text = String(h.text || '').slice(0, 2000);
    if (!text) continue;
    const last = groups[groups.length - 1];
    if (last && last.role === role) last.texts.push(text); else groups.push({ role, texts: [text] });
  }
  const turns = groups.map(g => ({
    role: g.role,
    content: g.role === 'user' ? g.texts.join('\n') : JSON.stringify({ messages: g.texts, handoff: false, reason: '' }),
  }));
  if (!turns.length || turns[0].role !== 'user') return { error: 'Conversation must start with the lead' };
  if (turns[turns.length - 1].role !== 'user') return { messages: [], handoff: false, reason: 'waiting for the lead' };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 2000,
      system: `${bot.rules}\n\nLead's first name: ${first || `(unknown, ${bot.fallbackName})`}\n\nSCRIPT:\n${script}${taughtText}`,
      messages: turns,
    }),
  });
  const t = await r.text();
  if (!r.ok) { let m = ''; try { m = JSON.parse(t).error.message; } catch (e) { m = t.slice(0, 200); } return { error: `Claude API (${r.status}): ${m}` }; }
  const out = (JSON.parse(t).content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const stopReason = JSON.parse(t).stop_reason;
  // Find the JSON object even if the model wrapped it in text or code fences.
  let parsed = null;
  const tryParse = x => { try { const o = JSON.parse(x); return o && Array.isArray(o.messages) ? o : null; } catch (e) { return null; } };
  parsed = tryParse(out.trim());
  for (let i = out.indexOf('{"messages"'); !parsed && i !== -1; i = out.indexOf('{"messages"', i + 1)) {
    for (let j = out.lastIndexOf('}'); !parsed && j > i; j = out.lastIndexOf('}', j - 1)) parsed = tryParse(out.slice(i, j + 1));
  }
  if (!parsed || !Array.isArray(parsed.messages)) return { messages: [], handoff: true, reason: 'Bot gave an unreadable answer, so it handed off.', raw: out.slice(0, 600), stop: stopReason };
  const handoff = !!parsed.handoff;
  const type = handoff ? (parsed.handoff_type === 'training' ? 'training' : 'julian') : '';
  return { messages: type === 'training' ? [] : parsed.messages.map(String).filter(Boolean).slice(0, 3), handoff, handoff_type: type, reason: String(parsed.reason || '') };
}

// ───────────────────────── DM bot: LIVE Instagram ─────────────────────────
// GHL workflow (Instagram inbound message) → POST /dm-bot/inbound?k=DM_BOT_HOOK_KEY.
// The worker reads the thread itself, so it doesn't depend on GHL's payload shape.
// Modes (tg_settings dm_bot_live): off | test (only contacts tagged dm-bot-test) | on.
const DM_TEST_TAG = 'dm-bot-test';
const isCoachMsg = t => /^\W*coach\W*$/i.test(String(t || '').trim());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dmGet = async (env, k, d) => (await rpc(env, 'setting_get', { k })) || d;
const dmSet = (env, k, v) => rpc(env, 'setting_set', { k, v });

async function dmLog(env, entry) {
  try {
    const log = (await dmGet(env, 'dm_bot_log', {})).items || [];
    log.unshift({ at: new Date().toISOString(), ...entry });
    await dmSet(env, 'dm_bot_log', { items: log.slice(0, 60) });
  } catch (e) {}
}

async function dmThread(env, contactId) {
  const sr = await ghl(env, 'GET', `/conversations/search?locationId=${env.LOCATION_ID}&contactId=${encodeURIComponent(contactId)}&limit=5`);
  if (!sr.ok) throw new Error(`conversation search ${sr.status}`);
  const convs = ((await sr.json()).conversations || []);
  const conv = convs.find(c => /INSTAGRAM|IG/i.test(String(c.lastMessageType || c.type || ''))) || convs[0];
  if (!conv) return null;
  const mr = await ghl(env, 'GET', `/conversations/${conv.id}/messages?limit=60&type=TYPE_INSTAGRAM`);
  if (!mr.ok) throw new Error(`messages ${mr.status}`);
  const mj = await mr.json();
  const raw = (mj.messages && mj.messages.messages) || mj.messages || [];
  const msgs = (Array.isArray(raw) ? raw : [])
    .map(m => ({ id: m.id, dir: m.direction, body: String(m.body || ''), at: m.dateAdded, userId: m.userId || null, source: m.source || '' }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { convId: conv.id, msgs };
}

async function dmSend(env, contactId, text) {
  const r = await ghl(env, 'POST', '/conversations/messages', { type: 'IG', contactId, message: text });
  const t = await r.text();
  if (!r.ok) throw new Error(`send failed (${r.status}): ${t.slice(0, 200)}`);
  try { return JSON.parse(t).messageId || null; } catch (e) { return null; }
}

const ghlConvLink = (env, convId) => `https://app.gohighlevel.com/v2/location/${env.LOCATION_ID}/conversations/conversations/${convId}`;

// The whole decision for one contact. opts.resume = called after Julian taught an answer.
async function dmHandle(env, contactId, opts = {}) {
  const mode = (await dmGet(env, 'dm_bot_live', {})).mode || 'off';
  if (mode === 'off') return { skip: 'bot is off' };
  const cr = await ghl(env, 'GET', `/contacts/${encodeURIComponent(contactId)}`);
  const contact = cr.ok ? ((await cr.json()).contact || {}) : {};
  const first = contact.firstName || '';
  if (mode === 'test' && !(contact.tags || []).map(t => String(t).toLowerCase()).includes(DM_TEST_TAG)) return { skip: 'test mode, contact not tagged' };

  const th = await dmThread(env, contactId);
  if (!th) return { skip: 'no conversation' };
  const { convId, msgs } = th;
  let start = -1;
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].dir === 'inbound' && isCoachMsg(msgs[i].body)) { start = i; break; }
  if (start === -1) return { skip: 'no "Coach" message' };
  const key = `dmbot_c_${convId}`;
  const state = await dmGet(env, key, null) || { status: 'active', botIds: [], startId: msgs[start].id, contactId };
  if (state.startId !== msgs[start].id) Object.assign(state, { status: 'active', botIds: [], startId: msgs[start].id, lastAnswered: null }); // a fresh "Coach" restarts the flow
  if (!state.botIds.length && Date.now() - Date.parse(msgs[start].at) > 3 * 86400000) return { skip: '"Coach" message is older than 3 days' };
  if (state.lockUntil && state.lockUntil > Date.now()) return { skip: 'already working on this chat' };
  if (state.status !== 'active' && !(opts.resume && state.status === 'paused')) return { skip: `chat is ${state.status}` };

  const convo = msgs.slice(start);
  // Julian replied by hand (an outbound the bot didn't send, typed by a user) → bot steps back for good.
  if (convo.some(m => m.dir === 'outbound' && !state.botIds.includes(m.id) && m.userId)) {
    state.status = 'takeover'; await dmSet(env, key, state);
    await dmLog(env, { who: first, convId, did: 'stepped back: you replied yourself' });
    return { skip: 'Julian took over' };
  }
  const last = convo[convo.length - 1];
  if (last.dir !== 'inbound') return { skip: 'last message is ours' };
  if (state.lastAnswered === last.id) return { skip: 'already answered' };

  state.status = 'active'; state.lockUntil = Date.now() + 60000; await dmSet(env, key, state);
  const history = convo.filter(m => m.body.trim()).map(m => ({ from: m.dir === 'inbound' ? 'lead' : 'bot', text: m.body }));
  const res = await dmBotReply(env, history, first);
  state.lockUntil = 0;
  if (res.error) { await dmSet(env, key, state); await dmLog(env, { who: first, convId, did: 'error: ' + res.error }); return res; }

  try {
    for (let i = 0; i < res.messages.length; i++) {
      if (i) await sleep(1500);
      const id = await dmSend(env, contactId, res.messages[i]);
      if (id) state.botIds.push(id);
    }
  } catch (e) {
    await dmSet(env, key, state);
    await tgNotify(env, `⚠️ <b>DM bot couldn't send</b> to ${htmlEsc(first || 'a lead')}: ${htmlEsc(e.message)}\n${ghlConvLink(env, convId)}`);
    await dmLog(env, { who: first, convId, did: 'send failed: ' + e.message });
    return { error: e.message };
  }
  if (res.messages.length || res.handoff_type === 'julian') state.lastAnswered = last.id;

  if (res.handoff_type === 'training') {
    const pend = (await dmGet(env, 'dm_bot_pending', {})).items || [];
    const item = { id: crypto.randomUUID(), when: last.body.slice(0, 500), reason: res.reason, first, history, source: 'live', convId, contactId, at: new Date().toISOString() };
    await dmSet(env, 'dm_bot_pending', { items: [...pend, item].slice(-100) });
    state.status = 'paused'; state.pendingId = item.id;
    await tgNotify(env, `🧠 <b>DM bot needs training</b>\n\n<b>${htmlEsc(first || 'Lead')}:</b> "${htmlEsc(item.when)}"\n${htmlEsc(res.reason)}\n\nThe chat is paused until you teach it.\n👉 Teach it: https://trt-guy.com/dm-bot-test/?teach=${item.id}`);
    await dmLog(env, { who: first, convId, did: 'paused, asked you for training' });
  } else if (res.handoff_type === 'julian') {
    state.status = 'handoff';
    await tgNotify(env, `🙋 <b>DM bot handed a lead to you</b>\n\n<b>${htmlEsc(first || 'Lead')}:</b> "${htmlEsc(last.body.slice(0, 300))}"\n${htmlEsc(res.reason)}\n\n👉 Reply in GoHighLevel: ${ghlConvLink(env, convId)}`);
    await dmLog(env, { who: first, convId, did: 'handed to you' });
  } else {
    await dmLog(env, { who: first, convId, did: `replied (${res.messages.length})`, text: res.messages.join(' / ').slice(0, 200) });
  }
  await dmSet(env, key, state);
  return { ok: true, sent: res.messages.length, handoff: res.handoff_type || '' };
}

// After Julian teaches a live paused question: unpause and answer the waiting lead.
async function dmResume(env, pendingItem) {
  if (!pendingItem || pendingItem.source !== 'live') return;
  const key = `dmbot_c_${pendingItem.convId}`;
  const state = await dmGet(env, key, null);
  if (!state || state.status !== 'paused' || state.pendingId !== pendingItem.id) return;
  state.pendingId = null; await dmSet(env, key, state);
  const r = await dmHandle(env, pendingItem.contactId, { resume: true });
  if (r.error || r.skip) await tgNotify(env, `ℹ️ Taught answer saved, but the bot didn't message ${htmlEsc(pendingItem.first || 'the lead')}: ${htmlEsc(r.error || r.skip)}`);
}

async function rpc(env, op, payload = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/tg_client_api`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_KEY,
      'Authorization': `Bearer ${env.SUPABASE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tok: env.TG_DB_TOKEN, op, payload }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`db ${op} failed (${r.status}): ${txt.slice(0, 180)}`);
  try { return JSON.parse(txt); } catch (e) { return null; }
}

// Best-effort country + "first-world" qualification from the free-text "where are you based".
// The auto guess is only a starting point \u2014 the dashboard lets Julian override any application.
const QUALIFIED = ['united states','canada','united kingdom','australia','new zealand','germany','switzerland','sweden','norway','denmark','netherlands','ireland','finland','austria','belgium','luxembourg','france','japan','singapore','united arab emirates'];
function classifyBased(based){
  const s = (based || '').toString().trim();
  const key = s.toLowerCase();
  const country = (s.split(',').pop() || '').trim();
  const qualified = QUALIFIED.indexOf(key) !== -1 || QUALIFIED.indexOf(country.toLowerCase()) !== -1 || QUALIFIED.some(k => key.includes(k));
  return { country: country || s, qualified };
}
// Webinar registrants live in tg_webinar_api — their own SECURITY DEFINER
// function, same token as the rest.
async function webRpc(env, op, payload = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/tg_webinar_api`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, Authorization: `Bearer ${env.SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tok: env.TG_DB_TOKEN, op, payload }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`webinar db ${op} failed (${r.status}): ${txt.slice(0, 160)}`);
  try { return JSON.parse(txt); } catch (e) { return null; }
}

// ── Add to calendar ──────────────────────────────────────────────────────────
// Built from the webinar row, so the time, title and room link are always
// whatever is current — nothing to re-upload when a detail changes.
const icsEsc = t => String(t || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const icsStamp = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function webinarIcs(w, origin) {
  const start = new Date(w.starts_at);
  const end = new Date(start.getTime() + 90 * 60000);          // 90 minutes, adjust when you know
  // Not the room link itself: a saved calendar entry is a one-time copy and
  // never re-syncs, so the invite carries a permanent address that forwards to
  // whatever the room is on the day.
  const link = `${origin}/webinar/join/`;
  const body = [
    w.title || '',
    link ? `Join: ${link}` : '',
    `Registration: ${origin}/webinar/`,
  ].filter(Boolean).join('\n');

  // Folded at 74 chars because some calendar clients still enforce the limit.
  const fold = l => l.match(/.{1,74}/g).join('\r\n ');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TRT Guy//Webinar//EN', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:webinar-${w.id}@trt-guy.com`,
    `DTSTAMP:${icsStamp(Date.now())}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    fold(`SUMMARY:${icsEsc(w.title)}`),
    fold(`DESCRIPTION:${icsEsc(body)}`),
    link ? fold(`LOCATION:${icsEsc(link)}`) : 'LOCATION:Online',
    link ? fold(`URL:${icsEsc(link)}`) : '',
    'STATUS:CONFIRMED',
    // Their own calendar nudges them, on top of our emails.
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsEsc(w.title)} is tomorrow`), 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsEsc(w.title)} starts in 10 minutes`), 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}

function googleCalUrl(w, origin) {
  const start = new Date(w.starts_at);
  const end = new Date(start.getTime() + 90 * 60000);
  const link = `${origin}/webinar/join/`;
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: w.title || '',
    dates: `${icsStamp(start)}/${icsStamp(end)}`,
    details: `Join: ${link}`,
    location: link,
  });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

// The one the funnel should be pointing at: the soonest active webinar still
// ahead of us, or failing that the most recent one.
async function nextWebinar(env, id) {
  if (id) { try { return await webRpc(env, 'webinar_get', { id }); } catch (e) { return null; } }
  let list = [];
  try { list = await webRpc(env, 'webinars', { active_only: true }); } catch (e) {}
  if (!Array.isArray(list) || !list.length) return null;
  const now = Date.now();
  const future = list.filter(w => w.starts_at && Date.parse(w.starts_at) > now)
                     .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return future[0] || list[0];
}

// ── Webinar reminders ────────────────────────────────────────────────────────
// Steps are minutes relative to the start (negative = before). A step only ever
// goes out if Julian has written copy for it, and `sent` on the row makes every
// send idempotent, so a cron that fires twice cannot double-mail anyone.
const WEBINAR_STEPS = [
  { step: 'd5',      at: -5 * 1440, grace: 180 },   // five days out
  { step: 'd4',      at: -4 * 1440, grace: 180 },   // four days out
  { step: 'd3',      at: -3 * 1440, grace: 180 },   // three days out
  { step: 'd2',      at: -2 * 1440, grace: 180 },   // two days out
  { step: 'd1',      at: -1 * 1440, grace: 180 },   // the night before
  { step: 'morning', at: -570,      grace: 120 },   // 9am on the day of a 6:30pm start
  { step: 'live',    at: -5,        grace: 20 },    // we are starting
  { step: 'replay',  at: 180,       grace: 48 * 60 },
];

// {{first_name}}, {{join_link}}, {{title}}, {{date}}, {{time}}
function fillMerge(text, reg, w) {
  const when = w.starts_at ? new Date(w.starts_at) : null;
  const fmt = (o) => when ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o }).format(when) : '';
  const map = {
    first_name: (reg.name || '').split(/\s+/)[0] || 'there',
    join_link: reg.join_url || w.join_url || '',   // '' => the line holding it is dropped
    title: w.title || '',
    date: fmt({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
    time: when ? fmt({ hour: 'numeric', minute: '2-digit' }) + ' ET' : '',
    day: fmt({ weekday: 'long' }),
    calendar: `https://trt-guy.com/webinar/add-to-calendar/?w=${w.id}`,
    google_calendar: googleCalUrl(w, 'https://trt-guy.com'),
    whatsapp: w.whatsapp_url || '',
  };
  let out = String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in map ? map[k] : m));
  // Until there is a room link, a line that was only there to hold it just goes.
  for (const tag of ['join_link', 'whatsapp']) {
    if (map[tag]) continue;
    const re = new RegExp(`\\{\\{\\s*${tag}\\s*\\}\\}`);
    out = out.split('\n').filter(l => !re.test(l)).join('\n');
  }
  return out;
}

// Julian writes plain text. Blank lines become paragraphs, single newlines
// become breaks, and bare links are turned into real links — nothing else.
function mailHtml(body, links) {
  const link = t => t.replace(/(https?:\/\/[^\s<]+[^\s<.,:;!?)])/g, (m) => {
    const raw = m.replace(/&amp;/g, '&');                 // esc() ran first
    const to = (links && links.get(raw)) || raw;          // tracked, or as written
    return `<a href="${esc(to)}" style="color:#1a5cff">${m}</a>`;
  });
  const paras = String(body).trim().split(/\n{2,}/)
    .map(p => `<p style="margin:0 0 16px">${link(esc(p)).replace(/\n/g, '<br>')}</p>`).join('');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0b0d10">${paras}</div>`;
}

// ── Open and click tracking ──────────────────────────────────────────────────
// Every reminder carries an invisible pixel (an open) and sends its links
// through a redirect (a click). Both are stamped per registrant per step, so
// the Command Center can show sent / opened / clicked for each of the seven.
// Opens are soft: Apple Mail pre-loads images whether or not anyone looked,
// and a reader with images off never registers. Clicks are the honest number.
const TRACK_ORIGIN = 'https://trt-guy-onboarding.julianhierro.workers.dev';
const PIXEL_B64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// The destination is signed, so the redirect can never be pointed somewhere
// we did not send it — a tampered link lands on the sign-up page instead.
async function trackSig(env, s) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(env.TG_DB_TOKEN || 'tg'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(s));
  return [...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

async function trackLinks(env, text, reg, step) {
  const map = new Map();
  const urls = [...new Set(String(text).match(/https?:\/\/[^\s<]+[^\s<.,:;!?)]/g) || [])];
  for (const u of urls) {
    const k = await trackSig(env, u);
    map.set(u, `${TRACK_ORIGIN}/webinar-click?r=${encodeURIComponent(reg.id)}` +
               `&s=${encodeURIComponent(step)}&k=${k}&u=${encodeURIComponent(u)}`);
  }
  return map;
}

function openPixel(reg, step) {
  return `<img src="${TRACK_ORIGIN}/webinar-open?r=${encodeURIComponent(reg.id)}` +
         `&s=${encodeURIComponent(step)}" width="1" height="1" alt="" ` +
         `style="display:block;width:1px;height:1px;border:0">`;
}

// A calendar link under the body of every pre-webinar email. It is chrome, not
// copy: Julian's words are untouched. Drop {{calendar}} into a body to place
// the link in his own sentence instead and this footer steps aside.
const CAL_STEPS = new Set(['confirm', 'd5', 'd4', 'd3', 'd2', 'd1', 'morning']);

async function calendarBlock(env, w, reg, step, body) {
  if (!CAL_STEPS.has(step) || !w.starts_at) return '';
  const url = `https://trt-guy.com/webinar/add-to-calendar/?w=${w.id}`;
  if (String(body || '').includes(url)) return '';        // already in his copy
  let to = url;
  if (reg.id) {
    const k = await trackSig(env, url);
    to = `${TRACK_ORIGIN}/webinar-click?r=${encodeURIComponent(reg.id)}` +
         `&s=${encodeURIComponent(step)}&k=${k}&u=${encodeURIComponent(url)}`;
  }
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;` +
         `color:#0b0d10;margin:0 0 16px">` +
         `<a href="${esc(to)}" style="color:#1a5cff">Add it to your calendar</a></div>`;
}

// Sends one step to one registrant. Returns false when there is no copy for
// that step yet, which is how an unwritten message stays unsent.
async function sendWebinarStep(env, w, reg, step) {
  const msg = (w.messages || {})[step];
  if (!msg || !String(msg.body || '').trim()) return false;
  if (!reg.ghl_id) return false;
  const body = fillMerge(msg.body, reg, w);
  const links = reg.id ? await trackLinks(env, body, reg, step) : null;
  const pre = fillMerge(msg.preview || '', reg, w).trim();
  const cal = await calendarBlock(env, w, reg, step, body);
  const head = pre
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(pre)}</div>`
    : '';
  await ghl(env, 'POST', '/conversations/messages', {
    type: 'Email', contactId: reg.ghl_id,
    subject: fillMerge(msg.subject || w.title, reg, w),
    html: head + mailHtml(body, links) + cal + (reg.id ? openPixel(reg, step) : ''),
    emailFrom: (env.EMAIL_FROM || 'TRT Guy <julian@trt-guy.com>'),
  });
  return true;
}

// The moment someone registers, Julian gets a line about it: who, where from,
// and the running total. Test rows never reach here — they register through the
// admin route, not this one.
async function notifySignup(env, w, reg, source) {
  const to = env.NOTIFY_EMAIL || 'julian@trt-guy.com';
  let n = null;
  try {
    const st = await webRpc(env, 'stats', { webinar_id: w.id });
    if (st && typeof st.registered === 'number') n = st.registered;
  } catch (e) {}
  const ir = await ghl(env, 'POST', '/contacts/upsert', {
    locationId: env.LOCATION_ID, email: to,
    firstName: 'TRT Guy', lastName: 'Webinar Notifications', tags: ['internal-notify'],
  });
  const ij = await ir.json().catch(() => ({}));
  const nid = ij && ij.contact && ij.contact.id;
  if (!nid) return false;
  const rows = [
    ['Name', reg.name || ''], ['Email', reg.email || ''],
    ['Phone', reg.phone || '—'], ['Instagram', reg.instagram ? '@' + reg.instagram : '—'],
    ['Came from', source || 'direct'],
  ];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#0b0d10">` +
    rows.map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(String(v))}</div>`).join('') +
    (n !== null ? `<p style="margin:16px 0 0;font-size:17px"><b>${n}</b> registered for ${esc(w.title || w.id)}.</p>` : '') +
    `</div>`;
  const r = await ghl(env, 'POST', '/conversations/messages', {
    type: 'Email', contactId: nid,
    subject: `Webinar signup${n !== null ? ' #' + n : ''} — ${reg.name || reg.email}`,
    html, emailFrom: (env.EMAIL_FROM || 'TRT Guy <julian@trt-guy.com>'),
  });
  return r.ok;
}

async function runWebinarReminders(env, only) {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return { skipped: 'storage not configured' };
  const list = await webRpc(env, 'webinars', {});
  const out = [];
  for (const w of (Array.isArray(list) ? list : [])) {
    if (!w.active || !w.starts_at) continue;
    if (only && w.id !== only) continue;
    const start = Date.parse(w.starts_at);
    for (const s of WEBINAR_STEPS) {
      const due = start + s.at * 60000;
      const now = Date.now();
      if (now < due || now > due + s.grace * 60000) continue;      // not yet, or too late to be useful
      const msg = (w.messages || {})[s.step];
      if (!msg || !String(msg.body || '').trim()) continue;        // no copy written yet
      const regs = await webRpc(env, 'due', { webinar_id: w.id, step: s.step, limit: 100 });
      for (const r of (Array.isArray(regs) ? regs : [])) {
        try {
          const sent = await sendWebinarStep(env, w, r, s.step);
          await webRpc(env, 'mark', { id: r.id, step: s.step });
          if (sent) out.push(`${w.id}/${s.step} -> ${r.email}`);
        } catch (e) { out.push(`${w.id}/${s.step} FAILED ${r.email}: ${e.message}`); }
      }
    }
  }
  return { sent: out.length, detail: out };
}

async function logFunnel(env, op, payload){ try { await rpc(env, op, payload); } catch (e) {} }

// Check-in tracker (daily logs, weekly check-ins, weekly targets) lives in tg_logs,
// behind its own SECURITY DEFINER function with the same token.
async function logRpc(env, op, payload = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/tg_log_api`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_KEY,
      'Authorization': `Bearer ${env.SUPABASE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tok: env.TG_DB_TOKEN, op, payload }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`log ${op} failed (${r.status}): ${txt.slice(0, 180)}`);
  try { return JSON.parse(txt); } catch (e) { return null; }
}
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
// A log entry is a flat object of short values — anything else is dropped.
function cleanLog(data) {
  const out = {};
  if (!data || typeof data !== 'object') return out;
  for (const [k, v] of Object.entries(data).slice(0, 160)) {
    if (!/^[a-z0-9_]{1,32}$/.test(k)) continue;
    if (v === null || v === '') continue;
    if (typeof v === 'number' && isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 4000);
  }
  return out;
}

const slugify = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// A client's slug is their first name; collisions and reserved paths get a suffix.
async function uniqueSlug(env, desired, ignoreId) {
  const base = slugify(String(desired || '').trim().split(/\s+/)[0]) || 'client';
  for (let i = 0; i < 40; i++) {
    const cand = i === 0 ? base : `${base}-${i + 1}`;
    if (RESERVED_SLUGS.has(cand)) continue;
    const taken = await rpc(env, 'slug_taken', { slug: cand, ignore_id: ignoreId || null });
    if (!taken) return cand;
  }
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

const newPin = () => String(Math.floor(1000 + Math.random() * 9000));

// What a client's own page is allowed to see: their plan — never the money, the
// private notes, or the raw intake transcript.
const publicClient = c => ({
  slug: c.slug,
  name: c.name,
  first: (c.name || '').split(/\s+/)[0] || c.slug,
  client_type: c.client_type,
  status: c.status,
  start_date: c.start_date,
  end_date: c.end_date,
  term_months: c.term_months,
  phase: c.phase || {},
  sections: c.sections || {},
  updated_at: c.updated_at,
});

// The master plan template: what every new client starts with. Kept in tg_settings
// so it is edited in one place and never touches an existing client's plan.
const TEMPLATE_KEY = 'plan_template';
const COPY_KEY = 'client_copy';
const RESOURCES_KEY = 'resources';
const STATUSES_KEY = 'statuses';

/* Two templates: the live one every paying client is built from, and a
   development one for the test profile, so unfinished work can be shaped
   without it ever being the thing a client gets. */
const DEV_TEMPLATE_KEY = 'plan_template_dev';
const templateKey = dev => (dev ? DEV_TEMPLATE_KEY : TEMPLATE_KEY);
async function getTemplate(env, dev) {
  try { return await rpc(env, 'setting_get', { k: templateKey(dev) }); } catch (e) { return null; }
}

// Only fills what the caller left empty — an import or a manual add with its own
// plan is never overwritten.
async function seedFromTemplate(env, row) {
  const t = await getTemplate(env, row.status === 'test');
  if (!t) return row;
  const emptyObj = o => !o || !Object.keys(o).length;
  if (emptyObj(row.sections) && t.sections) row.sections = t.sections;
  if (emptyObj(row.phase) && t.phase) {
    // Dates belong to the client, not the template — only the shape carries over.
    const { start, end, past, ...rest } = t.phase;
    row.phase = rest;
  }
  if (!row.client_type && t.client_type) row.client_type = t.client_type;
  return row;
}

// Everyone who has finished an intake form, newest first. Read-only against GHL:
// the forms keep writing exactly what they always did, and this just reads it back.
async function ghlIntakes(env, tag) {
  const body = {
    locationId: env.LOCATION_ID,
    pageLimit: 50,
    page: 1,
    sort: [{ field: 'dateAdded', direction: 'desc' }],
    filters: [{ field: 'tags', operator: 'eq', value: tag || 'client-onboarded' }],
  };
  const r = await ghl(env, 'POST', '/contacts/search', body);
  if (!r.ok) return { error: `GHL search failed (${r.status})`, details: (await r.text()).slice(0, 200) };
  const j = await r.json();
  const list = (j.contacts || []).map(c => ({
    id: c.id,
    name: [c.firstName, c.lastName].filter(Boolean).join(' ') || c.contactName || c.email || '',
    email: c.email || '',
    phone: c.phone || '',
    tags: c.tags || [],
    dateAdded: c.dateAdded || c.dateUpdated || '',
  }));
  return { contacts: list };
}

// The intake transcript the form already saved as a contact note.
async function ghlTranscript(env, contactId) {
  try {
    const r = await ghl(env, 'GET', `/contacts/${contactId}/notes`);
    if (!r.ok) return '';
    const j = await r.json();
    const notes = j.notes || [];
    // Consultation transcripts get chunked across several notes; keep them in order.
    const parts = notes.filter(n => /TRT GUY|Consultation/i.test(n.body || ''))
      .sort((a, b) => String(a.dateAdded || '').localeCompare(String(b.dateAdded || '')));
    const use = parts.length ? parts : notes.slice(0, 1);
    return use.map(n => n.body || '').join('\n\n').slice(0, 60000);
  } catch (e) { return ''; }
}

// Add (or refresh) one finished intake on the roster. Shared by the manager's
// Import button and the automatic sync below.
async function importIntake(env, { email, name, phone, contactId }) {
  email = String(email || '').toLowerCase().trim();
  if (!email) throw new Error('email required');
  const now = new Date().toISOString();
  const transcript = contactId ? await ghlTranscript(env, contactId) : '';
  const intake = { source: 'GHL', at: now, transcript };
  const existing = await rpc(env, 'by_email', { email });
  if (existing) {
    const client = await rpc(env, 'update', {
      id: existing.id, intake, intake_at: now,
      ghl_contact_id: contactId || existing.ghl_contact_id || null,
      phone: existing.phone || phone || null,
    });
    return { existed: true, client };
  }
  const client = await rpc(env, 'insert', await seedFromTemplate(env, {
    slug: await uniqueSlug(env, name || email, null),
    name: name || email, email, phone: phone || null,
    status: 'lead', pin: newPin(), intake, intake_at: now,
    ghl_contact_id: contactId || null,
  }));
  return { existed: false, client };
}

// Backstop sync. Intake submissions add themselves (addIntakeToRoster); this
// catches anything that slipped through — every GHL contact tagged
// client-onboarded lands on the roster as a lead. Runs when the manager loads.
//
// `intake_sync_seen` (tg_settings) holds every contact id already handled, so a
// client Julian deletes from the roster is not re-added, and the old test
// contacts that predate the sync were marked seen when it was switched on.
const SYNC_KEY = 'intake_sync_seen';
async function syncIntakes(env) {
  const seenList = (await rpc(env, 'setting_get', { k: SYNC_KEY })) || [];
  const seen = new Set(Array.isArray(seenList) ? seenList : []);
  const r = await ghl(env, 'POST', '/contacts/search', {
    locationId: env.LOCATION_ID, pageLimit: 100, page: 1,
    sort: [{ field: 'dateUpdated', direction: 'desc' }],
    filters: [{ field: 'tags', operator: 'eq', value: 'client-onboarded' }],
  });
  if (!r.ok) throw new Error(`GHL search failed (${r.status})`);
  const contacts = ((await r.json()).contacts || []).filter(c => c.id && !seen.has(c.id));
  const added = [];
  for (const c of contacts) {
    if (!c.email) { seen.add(c.id); continue; }
    const name = [c.firstName, c.lastName].filter(Boolean).join(' ') || c.contactName || '';
    const res = await importIntake(env, { email: c.email, name, phone: c.phone, contactId: c.id });
    seen.add(c.id);
    added.push({ email: c.email, name, existed: res.existed });
  }
  if (contacts.length) await rpc(env, 'setting_set', { k: SYNC_KEY, v: [...seen] });
  return added;
}

// Called the moment an intake form is submitted: put that client on the roster
// and mark the contact handled, so the roster-load sync never adds them twice.
async function addIntakeToRoster(env, { email, name, phone, contactId }) {
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return;
    await importIntake(env, { email, name, phone, contactId });
    const seen = (await rpc(env, 'setting_get', { k: SYNC_KEY })) || [];
    if (Array.isArray(seen) && !seen.includes(contactId)) {
      seen.push(contactId);
      await rpc(env, 'setting_set', { k: SYNC_KEY, v: seen });
    }
  } catch (e) {}
}

export default {
  // Cron (every 10 minutes) — webinar reminders. Each step checks its own
  // window, so a missed tick is picked up by the next one.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runWebinarReminders(env).catch(() => {}));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    // Editable-text store: GET returns overrides JSON; POST (passcode) saves it.
    if (url.pathname === '/content') {
      if (!env.BUCKET) {
        if (request.method === 'GET') return new Response('{}', { headers: { ...CORS, 'Content-Type': 'application/json' } });
        return json({ error: 'Editing storage not enabled yet (R2 off)' }, 503);
      }
      if (request.method === 'GET') {
        const obj = await env.BUCKET.get('content.json');
        const text = obj ? await obj.text() : '{}';
        return new Response(text, { headers: { ...CORS, 'Content-Type': 'application/json' } });
      }
      if (request.method === 'POST') {
        if ((request.headers.get('X-Edit-Key') || '') !== (env.EDIT_KEY || 'Hierro2026')) return json({ error: 'unauthorized' }, 401);
        const txt = await request.text();
        try { JSON.parse(txt); } catch (e) { return json({ error: 'invalid json' }, 400); }
        await env.BUCKET.put('content.json', txt, { httpMetadata: { contentType: 'application/json' } });
        return json({ ok: true });
      }
    }

    // Serve an uploaded file back (capability URL — unguessable key).
    if (request.method === 'GET' && url.pathname.startsWith('/f/')) {
      if (!env.BUCKET) return new Response('Not found', { status: 404 });
      const key = decodeURIComponent(url.pathname.slice(3));
      const obj = await env.BUCKET.get(key);
      if (!obj) return new Response('Not found', { status: 404 });
      const h = new Headers();
      obj.writeHttpMetadata(h);
      h.set('Cache-Control', 'private, max-age=31536000');
      h.set('Content-Disposition', 'inline');
      return new Response(obj.body, { headers: h });
    }

    // Simple opt-in capture for the TRT-101 and coaching-waitlist pages.
    // ── Client manager: the roster behind trt-guy.com/clients ────────────────
    // Passcode-guarded; the intake forms and their routes are untouched by this.
    if (url.pathname === '/clients') {
      if ((request.headers.get('X-CC-Key') || '') !== managerKey(env)) return json({ error: 'unauthorized' }, 401);
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ error: 'storage not configured' }, 503);

      try {
        if (request.method === 'GET') {
          // ?action=intakes — read finished intake forms straight out of GHL.
          if (url.searchParams.get('action') === 'intakes') {
            return json(await ghlIntakes(env, url.searchParams.get('tag') || 'client-onboarded'));
          }
          if (url.searchParams.get('action') === 'template') {
            const dev = url.searchParams.get('dev') === '1';
            return json({ template: await getTemplate(env, dev), dev });
          }
          if (url.searchParams.get('action') === 'copy') {
            return json({ copy: await rpc(env, 'setting_get', { k: COPY_KEY }) });
          }
          if (url.searchParams.get('action') === 'resources') {
            return json({ resources: await rpc(env, 'setting_get', { k: RESOURCES_KEY }) });
          }
          // Tracker: one client's logs, or the last log dates for the whole roster.
          if (url.searchParams.get('action') === 'logs') {
            const from = url.searchParams.get('from');
            return json({ logs: await logRpc(env, 'list', { client_id: url.searchParams.get('id'), from: isDay(from) ? from : null }) });
          }
          // Exercises Julian adds to the library himself (on top of the training sheet's Reference list).
          if (url.searchParams.get('action') === 'exlib') {
            return json({ lib: (await rpc(env, 'setting_get', { k: 'ex_custom' })) || {} });
          }
          if (url.searchParams.get('action') === 'recent') {
            return json({ recent: await logRpc(env, 'recent') });
          }
          // Pull in any new intakes first, so a fresh submission shows up the moment the roster opens.
          let synced = [];
          try { synced = await syncIntakes(env); } catch (e) {}
          let statuses = null;
          try { statuses = await rpc(env, 'setting_get', { k: STATUSES_KEY }); } catch (e) {}
          return json({ clients: await rpc(env, 'list'), synced, statuses });
        }

        if (request.method === 'POST') {
          // Pharmacology timeline uploads (labs, photos) from the manager: multipart, returns a URL.
          if ((request.headers.get('Content-Type') || '').includes('multipart/form-data')) {
            const fd = await request.formData();
            const file = fd.get('file');
            const kind = fd.get('kind') === 'photo' ? 'photos' : 'labs';
            if (!file || typeof file === 'string') return json({ error: 'no file' }, 400);
            if (!/^(image\/|application\/pdf)/.test(file.type || '') || file.size > 25 * 1024 * 1024) return json({ error: 'Images or PDFs up to 25 MB only.' }, 400);
            const slug = slugify(fd.get('slug') || 'client') || 'client';
            return json({ ok: true, url: await storeFile(env, url.origin, `coach/${slug}/${kind}`, file), name: file.name || '', type: file.type || '' });
          }
          let body = {};
          try { body = await request.json(); } catch (e) { return json({ error: 'invalid json' }, 400); }
          const action = body.action || 'save';
          const now = new Date().toISOString();

          if (action === 'resources_save') {
            const list = Array.isArray(body.resources) ? body.resources : [];
            return json({ ok: true, resources: await rpc(env, 'setting_set', { k: RESOURCES_KEY, v: list }) });
          }

          // Tracker: Julian sets weekly targets, and can correct any log.
          if (action === 'log_save' || action === 'log_remove') {
            if (!body.id || !isDay(body.day) || !['daily', 'weekly', 'target', 'training', 'files'].includes(body.kind)) return json({ error: 'bad log' }, 400);
            const p = { client_id: body.id, kind: body.kind, day: body.day };
            if (action === 'log_remove') return json({ ok: true, removed: await logRpc(env, 'remove', p) });
            return json({ ok: true, log: await logRpc(env, 'upsert', { ...p, data: cleanLog(body.data) }) });
          }

          if (action === 'exlib_save') {
            const lib = body.lib && typeof body.lib === 'object' ? body.lib : {};
            return json({ ok: true, lib: await rpc(env, 'setting_set', { k: 'ex_custom', v: lib }) });
          }

          // Julian's own pipeline stages. `lead` and `active` must stay: new applicants land
          // as lead, and active is what counts as a paying client in the stats.
          if (action === 'statuses_save') {
            const seen = new Set();
            const list = (Array.isArray(body.statuses) ? body.statuses : []).slice(0, 30).map(x => ({
              key: slugify(x && x.key).slice(0, 30),
              label: String((x && x.label) || '').trim().slice(0, 40),
            })).filter(x => x.key && x.label && !seen.has(x.key) && seen.add(x.key));
            if (!seen.has('lead') || !seen.has('active')) return json({ error: 'Lead and Client must stay' }, 400);
            return json({ ok: true, statuses: await rpc(env, 'setting_set', { k: STATUSES_KEY, v: list }) });
          }

          if (action === 'copy_save') {
            const copy = body.copy || {};
            return json({ ok: true, copy: await rpc(env, 'setting_set', { k: COPY_KEY, v: copy }) });
          }

          if (action === 'template_save') {
            const t = body.template || {};
            const dev = body.dev === true;
            return json({ ok: true, dev, template: await rpc(env, 'setting_set', { k: templateKey(dev), v: t }) });
          }

          if (action === 'delete') {
            if (!body.id) return json({ error: 'id required' }, 400);
            await rpc(env, 'delete', { id: body.id });
            return json({ ok: true });
          }

          if (action === 'newpin') {
            if (!body.id) return json({ error: 'id required' }, 400);
            // Julian can pick the code himself; otherwise a random one.
            const chosen = body.pin == null || body.pin === '' ? null : String(body.pin).trim();
            if (chosen !== null && !/^\d{4}$/.test(chosen)) return json({ error: 'The code must be 4 digits' }, 400);
            const client = await rpc(env, 'update', { id: body.id, pin: chosen || newPin(), pin_fails: 0, pin_locked_until: null });
            return client ? json({ ok: true, client }) : json({ error: 'not found' }, 404);
          }

          // Import a finished intake: contact details + the transcript note GHL holds.
          if (action === 'import') {
            if (!body.email) return json({ error: 'email required' }, 400);
            const res = await importIntake(env, { email: body.email, name: body.name, phone: body.phone, contactId: body.contactId });
            return json({ ok: true, ...res });
          }

          // Create / update.
          const row = {};
          for (const k of CLIENT_COLS) if (k in body) row[k] = body[k] === '' ? null : body[k];
          if (row.email) row.email = String(row.email).toLowerCase().trim();

          if (body.id) {
            if (body.slug != null) row.slug = await uniqueSlug(env, body.slug, body.id);
            row.id = body.id;
            const client = await rpc(env, 'update', row);
            return client ? json({ ok: true, client }) : json({ error: 'not found' }, 404);
          }

          row.slug = await uniqueSlug(env, body.slug || body.name, null);
          row.pin = newPin();
          if (!row.name) row.name = 'New client';
          return json({ ok: true, client: await rpc(env, 'insert', await seedFromTemplate(env, row)) });
        }
      } catch (err) {
        return json({ error: err.message }, 502);
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    // Meta Conversions API. The browser pixel fires the same conversion with the
    // same event_id; Meta matches the pair and counts it once, keeping whichever
    // arrives — which matters because ad blockers and iPhones stop the browser
    // copy on 20-40% of people. Nothing here can break a lead: it is its own
    // route, it never throws, and it no-ops until META_CAPI_TOKEN is set.
    if (url.pathname === '/capi') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      if (!env.META_CAPI_TOKEN || !env.META_PIXEL_ID) return json({ ok: true, skipped: 'not configured' });
      try {
        const d = await request.json().catch(() => ({}));
        if (!d.event) return json({ error: 'event required' }, 400);

        // Meta matches on hashes, so normalise first — a stray capital or space
        // produces a hash that matches nobody and the data is silently wasted.
        const sha256 = async v => {
          if (v == null || v === '') return undefined;
          const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(v)));
          return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
        };
        const text = v => (v == null ? '' : String(v).trim().toLowerCase()) || undefined;
        // E.164 digits only. A number without a country code cannot be matched.
        const phone = v => { const n = String(v || '').replace(/\D/g, ''); return n.length >= 10 ? n : undefined; };
        // The application asks for a country by name; Meta matches on the 2-letter
        // code. Anything not on this list is sent as nothing rather than as a guess.
        const ISO = { 'united states': 'us', 'canada': 'ca', 'united kingdom': 'gb', 'australia': 'au',
          'new zealand': 'nz', 'ireland': 'ie', 'germany': 'de', 'switzerland': 'ch', 'austria': 'at',
          'netherlands': 'nl', 'belgium': 'be', 'luxembourg': 'lu', 'france': 'fr', 'spain': 'es',
          'portugal': 'pt', 'italy': 'it', 'greece': 'gr', 'sweden': 'se', 'norway': 'no',
          'denmark': 'dk', 'finland': 'fi', 'iceland': 'is', 'poland': 'pl', 'czechia': 'cz',
          'slovakia': 'sk', 'slovenia': 'si', 'croatia': 'hr', 'serbia': 'rs', 'romania': 'ro',
          'bulgaria': 'bg', 'hungary': 'hu', 'estonia': 'ee', 'latvia': 'lv', 'lithuania': 'lt',
          'malta': 'mt', 'cyprus': 'cy', 'turkey': 'tr', 'israel': 'il', 'united arab emirates': 'ae',
          'saudi arabia': 'sa', 'qatar': 'qa', 'kuwait': 'kw', 'bahrain': 'bh', 'oman': 'om',
          'japan': 'jp', 'singapore': 'sg', 'south korea': 'kr', 'china': 'cn', 'india': 'in',
          'pakistan': 'pk', 'philippines': 'ph', 'indonesia': 'id', 'malaysia': 'my',
          'thailand': 'th', 'vietnam': 'vn', 'south africa': 'za', 'nigeria': 'ng', 'kenya': 'ke',
          'egypt': 'eg', 'morocco': 'ma', 'mexico': 'mx', 'brazil': 'br', 'argentina': 'ar',
          'chile': 'cl', 'colombia': 'co', 'peru': 'pe', 'ecuador': 'ec', 'uruguay': 'uy',
          'paraguay': 'py', 'bolivia': 'bo', 'venezuela': 've', 'costa rica': 'cr', 'panama': 'pa',
          'guatemala': 'gt', 'dominican republic': 'do', 'puerto rico': 'pr' };
        const iso = v => ISO[String(v || '').trim().toLowerCase()];

        const user_data = {
          em: await sha256(text(d.email)),
          ph: await sha256(phone(d.phone)),
          fn: await sha256(text(d.first_name)),
          country: await sha256(iso(d.country)),
          // these four are matched raw — hashing them makes them useless
          fbp: d.fbp || undefined,
          fbc: d.fbc || undefined,
          external_id: d.external_id || undefined,
          client_ip_address: request.headers.get('CF-Connecting-IP') || undefined,
          client_user_agent: request.headers.get('User-Agent') || undefined,
        };
        for (const k of Object.keys(user_data)) if (user_data[k] === undefined) delete user_data[k];

        const body = {
          data: [{
            event_name: String(d.event),
            event_time: Math.floor(Date.now() / 1000),
            event_id: String(d.event_id || crypto.randomUUID()),
            action_source: 'website',
            event_source_url: d.source_url || undefined,
            user_data,
            custom_data: d.custom && typeof d.custom === 'object' ? d.custom : {},
          }],
          access_token: env.META_CAPI_TOKEN,
        };
        if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;

        const r = await fetch(`https://graph.facebook.com/v24.0/${env.META_PIXEL_ID}/events`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const out = await r.json().catch(() => ({}));

        // ?debug=1 echoes back what was sent, minus the token, for setup checks.
        if (url.searchParams.get('debug') === '1') {
          const shown = JSON.parse(JSON.stringify(body)); delete shown.access_token;
          return json({ ok: r.ok, meta: out, sent: shown });
        }

        /* The TRT 101 opt-in posts to the Vercel proxy, not to /optin, so its emails
           never reached tg_optins and the funnel dashboard was counting a fraction of
           the real number — which made cost per email look worse than it is. The Lead
           event carries the same address, so log it here. Deduped on email by the RPC. */
        if (String(d.event) === 'Lead' && d.email) {
          await logFunnel(env, 'funnel_log_optin', {
            email: String(d.email).trim().toLowerCase(),
            list: (d.custom && d.custom.content_name) === 'TRT 101 Guide' ? 'trt-101' : 'lead',
          });
        }

        return json({ ok: r.ok, meta: out }, r.ok ? 200 : 502);
      } catch (e) {
        return json({ ok: false, error: e.message });
      }
    }

    // The client page's own wording, edited in the manager. Public on purpose:
    // it is labels, not client data, and every client page needs it before login.
    if (url.pathname === '/client-copy') {
      if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ copy: null });
      try { return json({ copy: await rpc(env, 'setting_get', { k: COPY_KEY }) }); }
      catch (e) { return json({ copy: null }); }
    }

    // ── A client's own page (trt-guy.com/<first-name>) ───────────────────────
    // GET tells the page whether the slug exists; POST trades the 4-digit PIN for
    // the plan. Wrong PINs are counted and the slug locks for 15 minutes at 8.
    if (url.pathname === '/client') {
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ error: 'storage not configured' }, 503);
      try {
        if (request.method === 'GET') {
          const slug = String(url.searchParams.get('slug') || '').toLowerCase();
          if (!slug) return json({ found: false }, 404);
          const c = await rpc(env, 'by_slug', { slug });
          if (!c) return json({ found: false }, 404);
          return json({ found: true, first: (c.name || '').split(/\s+/)[0] || c.slug });
        }

        if (request.method === 'POST') {
          let body = {};
          try { body = await request.json(); } catch (e) { return json({ error: 'invalid json' }, 400); }
          const slug = String(body.slug || '').toLowerCase();
          const pin = String(body.pin || '').trim();
          if (!slug) return json({ error: 'not found' }, 404);
          const c = await rpc(env, 'by_slug', { slug });
          if (!c) return json({ error: 'not found' }, 404);

          if (c.pin_locked_until && new Date(c.pin_locked_until) > new Date()) {
            return json({ error: 'Too many tries. Try again in a few minutes.' }, 429);
          }
          if (!c.pin || pin !== String(c.pin)) {
            const fails = (c.pin_fails || 0) + 1;
            const patch = fails >= 8
              ? { id: c.id, pin_fails: 0, pin_locked_until: new Date(Date.now() + 15 * 60 * 1000).toISOString() }
              : { id: c.id, pin_fails: fails };
            const upd = rpc(env, 'update', patch);
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(upd); else await upd;
            return json({ error: "That code doesn't match." }, 401);
          }
          if (c.pin_fails || c.pin_locked_until) {
            const upd = rpc(env, 'update', { id: c.id, pin_fails: 0, pin_locked_until: null });
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(upd);
          }
          let resources = [];
        try {
          const all = await rpc(env, 'setting_get', { k: RESOURCES_KEY });
          if (Array.isArray(all)) {
            const pedClient = c.client_type === 'peds' || c.client_type === 'full';
            resources = all
              .filter(r => r && (r.label || '').trim() && (r.on !== false))
              .filter(r => !r.pedOnly || pedClient)
              .map(r => ({ label: r.label, link: (r.link || '').trim() }));
          }
        } catch (e) {}
        /* The plan template's own Program Resource rows travel with the
           client, so his page shows the same set of slots the template
           defines — one definition, edited on the Plan template screen. */
        let template = [];
        try {
          // the test profile follows the development template, everyone else the live one
          const tpl = await getTemplate(env, c.status === 'test' || !!(((c.sections || {}).dev || {}).on));
          template = ((((tpl || {}).sections) || {}).my_resources || [])
            .filter(r => r && (r.label || '').trim() && r.on !== false)
            .map(r => (r.label || '').trim());
        } catch (e) {}
        return json({ client: publicClient(c), resources, template });
        }
      } catch (err) {
        return json({ error: err.message }, 502);
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    // ── A client's own check-ins (daily log + weekly check-in) ───────────────
    // Same slug + PIN as /client and the same lockout. A client can read their
    // targets but only write their own daily/weekly entries.
    if (url.pathname === '/client-log') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ error: 'storage not configured' }, 503);
      try {
        // Progress pics arrive as multipart (slug, pin, file); everything else is JSON.
        let body = {}, file = null;
        if ((request.headers.get('Content-Type') || '').includes('multipart/form-data')) {
          const fd = await request.formData();
          body = { slug: fd.get('slug'), pin: fd.get('pin'), action: 'photo' };
          file = fd.get('file');
        } else {
          body = await request.json().catch(() => ({}));
        }
        const slug = String(body.slug || '').toLowerCase();
        const c = slug ? await rpc(env, 'by_slug', { slug }) : null;
        if (!c) return json({ error: 'not found' }, 404);
        if (c.pin_locked_until && new Date(c.pin_locked_until) > new Date()) {
          return json({ error: 'Too many tries. Try again in a few minutes.' }, 429);
        }
        if (!c.pin || String(body.pin || '').trim() !== String(c.pin)) {
          const fails = (c.pin_fails || 0) + 1;
          const patch = fails >= 8
            ? { id: c.id, pin_fails: 0, pin_locked_until: new Date(Date.now() + 15 * 60 * 1000).toISOString() }
            : { id: c.id, pin_fails: fails };
          const upd = rpc(env, 'update', patch);
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(upd); else await upd;
          return json({ error: "That code doesn't match." }, 401);
        }
        if (body.action === 'photo') {
          if (!file || typeof file === 'string') return json({ error: 'no file' }, 400);
          if (!/^image\//.test(file.type || '') || file.size > 12 * 1024 * 1024) return json({ error: 'Images up to 12 MB only.' }, 400);
          return json({ ok: true, url: await storeFile(env, url.origin, 'progress/' + c.slug, file) });
        }
        // Self-coached clients (sections.tracker.self) manage their own training:
        // they can rewrite their own training_plan and add to the shared custom
        // exercise library. Nobody else's page can.
        if (body.action === 'plan_save' || body.action === 'exlib' || body.action === 'exlib_add') {
          const self = !!(((c.sections || {}).tracker || {}).self);
          if (!self) return json({ error: 'not allowed' }, 403);
          if (body.action === 'exlib') {
            return json({ ok: true, lib: (await rpc(env, 'setting_get', { k: 'ex_custom' })) || {} });
          }
          if (body.action === 'exlib_add') {
            const cat = String(body.cat || '').trim().slice(0, 40), name = String(body.name || '').trim().slice(0, 80);
            const video = String(body.video || '').trim().slice(0, 300);
            if (!cat) return json({ error: 'muscle group required' }, 400);
            const lib = (await rpc(env, 'setting_get', { k: 'ex_custom' })) || {};
            lib[cat] = Array.isArray(lib[cat]) ? lib[cat] : [];
            if (name && !lib[cat].some(x => (x[0] || '').toLowerCase() === name.toLowerCase())) lib[cat].push([name, video]);
            return json({ ok: true, lib: await rpc(env, 'setting_set', { k: 'ex_custom', v: lib }) });
          }
          const tp = body.training_plan;
          if (!tp || typeof tp !== 'object' || !Array.isArray(tp.days) || !Array.isArray(tp.weeks)) return json({ error: 'bad plan' }, 400);
          const sections = { ...(c.sections || {}), training_plan: tp };
          const client = await rpc(env, 'update', { id: c.id, sections });
          return json({ ok: true, training_plan: ((client || {}).sections || {}).training_plan || tp });
        }
        if (body.action === 'save') {
          if (!['daily', 'weekly', 'training'].includes(body.kind) || !isDay(body.day)) return json({ error: 'bad entry' }, 400);
          const log = await logRpc(env, 'upsert', { client_id: c.id, kind: body.kind, day: body.day, data: cleanLog(body.data) });
          return json({ ok: true, log });
        }
        const from = isDay(body.from) ? body.from : null;
        return json({ logs: await logRpc(env, 'list', { client_id: c.id, from }) });
      } catch (err) {
        return json({ error: err.message }, 502);
      }
    }

    // ── Funnel tracking: powers the funnel dashboard. Same passcode as the roster. ──
    if (url.pathname === '/funnel') {
      if ((request.headers.get('X-CC-Key') || '') !== managerKey(env)) return json({ error: 'unauthorized' }, 401);
      if (!env.TG_DB_TOKEN) return json({ error: 'not configured' }, 503);
      try {
        if (request.method === 'GET') {
          return json(await rpc(env, 'funnel_get', { from: url.searchParams.get('from'), to: url.searchParams.get('to') }));
        }
        if (request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          if (body.action === 'set_day') return json(await rpc(env, 'funnel_set_day', { day: body.day, ad_spend: body.ad_spend, organic_shares: body.organic_shares }));
          if (body.action === 'override_app') return json(await rpc(env, 'funnel_override_app', { id: body.id, override: body.override || '' }));
          return json({ error: 'unknown action' }, 400);
        }
        return json({ error: 'method not allowed' }, 405);
      } catch (e) { return json({ error: e.message }, 500); }
    }

    // ── "100 mg/week" DM ads call tracker (trt-guy.com/dm-ads/). All manual daily numbers. ──
    // ── DM bot: live inbound from the GHL workflow. Answers fast, works in the background.
    if (url.pathname === '/dm-bot/inbound' && request.method === 'POST') {
      if (!env.DM_BOT_HOOK_KEY || url.searchParams.get('k') !== env.DM_BOT_HOOK_KEY) return json({ error: 'unauthorized' }, 401);
      const body = await request.json().catch(() => ({}));
      const contactId = body.contact_id || body.contactId || (body.contact && body.contact.id) || (body.customData && (body.customData.contact_id || body.customData.contactId)) || '';
      if (!contactId) { ctx.waitUntil(dmLog(env, { did: 'webhook hit with no contact id', text: Object.keys(body).slice(0, 15).join(', ') })); return json({ ok: false, reason: 'no contact id' }); }
      ctx.waitUntil((async () => {
        await dmLog(env, { who: [body.first_name, body.last_name].filter(Boolean).join(' ') || '', did: 'webhook received from GHL' });
        await sleep(6000 + Math.floor(Math.random() * 3000)); // let quick double-texts land first
        try { const r = await dmHandle(env, contactId); if (r.skip) await dmLog(env, { convId: '', did: 'skipped: ' + r.skip }); }
        catch (e) { await dmLog(env, { did: 'error: ' + e.message }); }
      })());
      return json({ ok: true });
    }

    // ── DM bot: script storage + test chat. Script lives in tg_settings 'dm_bot_script'
    //    (NOT in this public repo). Manager passcode on every action.
    if ((url.pathname === '/dm-bot' || url.pathname === '/jv-setter') && request.method === 'POST') {
      if ((request.headers.get('X-CC-Key') || '') !== managerKey(env)) return json({ error: 'unauthorized' }, 401);
      const bot = url.pathname === '/jv-setter' ? BOTS.jv : BOTS.trt;
      try {
        const b = await request.json().catch(() => ({}));
        // Live Instagram switches belong to the TRT bot only (the JV setter is test-only for now).
        if (bot === BOTS.jv && /^(live_|tg_test)/.test(String(b.action || ''))) return json({ error: 'not available for the JV setter yet' }, 400);
        if (b.action === 'script_set') {
          await rpc(env, 'setting_set', { k: bot.script, v: { text: String(b.text || ''), updatedAt: new Date().toISOString() } });
          return json({ ok: true });
        }
        if (b.action === 'taught_list') {
          return json({ items: ((await rpc(env, 'setting_get', { k: bot.taught })) || {}).items || [] });
        }
        if (b.action === 'taught_save' || b.action === 'taught_delete') {
          const items = ((await rpc(env, 'setting_get', { k: bot.taught })) || {}).items || [];
          let next = items;
          if (b.action === 'taught_delete') next = items.filter(t => t.id !== b.id);
          else {
            const t = b.item || {};
            const reply = (Array.isArray(t.reply) ? t.reply : [t.reply]).map(x => String(x || '').trim().slice(0, 1000)).filter(Boolean).slice(0, 4);
            const when = String(t.when || '').trim().slice(0, 500);
            if (!when || !reply.length) return json({ error: 'Need both what the lead says and your reply' }, 400);
            const clean = { id: t.id || crypto.randomUUID(), when, reply, then: t.then === 'handoff' ? 'handoff' : 'continue', updatedAt: new Date().toISOString() };
            next = items.some(x => x.id === clean.id) ? items.map(x => x.id === clean.id ? clean : x) : [...items, clean];
          }
          await rpc(env, 'setting_set', { k: bot.taught, v: { items: next.slice(0, 200) } });
          if (b.pendingId) {
            const pend = ((await rpc(env, 'setting_get', { k: bot.pending })) || {}).items || [];
            const was = pend.find(t => t.id === b.pendingId);
            await rpc(env, 'setting_set', { k: bot.pending, v: { items: pend.filter(t => t.id !== b.pendingId) } });
            if (was && was.source === 'live') ctx.waitUntil(dmResume(env, was).catch(() => {}));
          }
          return json({ ok: true, items: next });
        }
        if (b.action === 'script_get') {
          return json({ script: await rpc(env, 'setting_get', { k: bot.script }) });
        }
        if (b.action === 'sim') {
          const history = Array.isArray(b.history) ? b.history.slice(-40) : [];
          // JV outbound test: the bot writes first, so the conversation opens with a note on why we're messaging them.
          const why = bot === BOTS.jv && b.mode === 'outbound' ? (JV_OUTBOUND_WHY[b.trigger] || JV_OUTBOUND_WHY.follow) : '';
          const preface = why ? `[NOTE, not from the lead: this is an OUTBOUND chat. Julian messages first because ${why}. Lines after this note are the real chat.]` : '';
          const res = await dmBotReply(env, history, String(b.first || ''), bot, preface);
          if (res.handoff_type === 'training') {
            const lastLead = [...history].reverse().find(h => h.from !== 'bot');
            const items = ((await rpc(env, 'setting_get', { k: bot.pending })) || {}).items || [];
            const item = { id: crypto.randomUUID(), when: String((lastLead && lastLead.text) || '').slice(0, 500), reason: res.reason, first: String(b.first || ''), history, source: 'test', at: new Date().toISOString() };
            await rpc(env, 'setting_set', { k: bot.pending, v: { items: [...items, item].slice(-100) } });
            res.pendingId = item.id;
            res.notified = await tgNotify(env, `🧠 <b>${bot.label} needs training</b> (test chat)\n\n<b>${htmlEsc(item.first || 'Lead')}:</b> "${htmlEsc(item.when)}"\n${htmlEsc(res.reason)}\n\n👉 Teach it: ${bot.page}?teach=${item.id}`);
          }
          return json(res);
        }
        if (b.action === 'live_get') {
          return json({ mode: (await dmGet(env, 'dm_bot_live', {})).mode || 'off', log: (await dmGet(env, 'dm_bot_log', {})).items || [], hook: !!env.DM_BOT_HOOK_KEY, telegram: !!env.TELEGRAM_BOT_TOKEN });
        }
        if (b.action === 'live_set') {
          const mode = ['off', 'test', 'on'].includes(b.mode) ? b.mode : 'off';
          await dmSet(env, 'dm_bot_live', { mode, updatedAt: new Date().toISOString() });
          await dmLog(env, { did: `switched to ${mode.toUpperCase()}` });
          return json({ ok: true, mode });
        }
        if (b.action === 'tg_test') {
          return json({ ok: await tgNotify(env, '✅ <b>DM bot</b> can reach you on Telegram. Training requests will show up here.'), configured: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) });
        }
        if (b.action === 'pending_list') {
          return json({ items: ((await rpc(env, 'setting_get', { k: bot.pending })) || {}).items || [] });
        }
        if (b.action === 'pending_dismiss') {
          const items = ((await rpc(env, 'setting_get', { k: bot.pending })) || {}).items || [];
          const next = items.filter(t => t.id !== b.id);
          await rpc(env, 'setting_set', { k: bot.pending, v: { items: next } });
          return json({ ok: true, items: next });
        }
        return json({ error: 'unknown action' }, 400);
      } catch (e) { return json({ error: e.message }, 500); }
    }

    // ── DM bot groundwork: read past Instagram DMs (manager passcode) so the bot's script
    //    can be built from Julian's own replies. Read-only.
    if (url.pathname === '/dm-bot' && request.method === 'GET') {
      if ((request.headers.get('X-CC-Key') || '') !== managerKey(env)) return json({ error: 'unauthorized' }, 401);
      // Read-only: which GHL calendars exist (for the bot's booking step).
      if (url.searchParams.get('action') === 'calendars') {
        const r = await ghl(env, 'GET', `/calendars/?locationId=${env.LOCATION_ID}`);
        const t = await r.text();
        if (!r.ok) return json({ ok: false, status: r.status, body: t.slice(0, 300) });
        const j = JSON.parse(t);
        return json({ ok: true, calendars: (j.calendars || []).map(c => ({ id: c.id, name: c.name, active: c.isActive, type: c.calendarType, slotDuration: c.slotDuration, team: (c.teamMembers || []).length, widgetSlug: c.widgetSlug, slug: c.slug, widgetType: c.widgetType })) });
      }
      // Health check for the Anthropic key: one tiny call, reports status only (never the key).
      if (url.searchParams.get('action') === 'keycheck') {
        if (!env.ANTHROPIC_API_KEY) return json({ ok: false, reason: 'ANTHROPIC_API_KEY not set' });
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 5, messages: [{ role: 'user', content: 'Say ok' }] }),
        });
        const t = await r.text();
        let err = ''; try { err = (JSON.parse(t).error || {}).message || ''; } catch (e) {}
        return json({ ok: r.ok, status: r.status, reason: r.ok ? '' : err.slice(0, 200) });
      }
      try {
        const out = [];
        let after = url.searchParams.get('after') || '';
        const want = Math.min(+url.searchParams.get('n') || 40, 100);
        for (let page = 0; page < 5 && out.length < want; page++) {
          const p = new URLSearchParams({ locationId: env.LOCATION_ID, limit: '50', sortBy: 'last_message_date', sort: 'desc', lastMessageType: 'TYPE_INSTAGRAM' });
          if (after) p.set('startAfterDate', after);
          const r = await ghl(env, 'GET', `/conversations/search?${p}`);
          if (!r.ok) return json({ error: `GHL search failed (${r.status})`, details: (await r.text()).slice(0, 300) }, 502);
          const j = await r.json();
          const convs = j.conversations || [];
          if (!convs.length) break;
          for (const c of convs) {
            if (out.length >= want) break;
            const m = await ghl(env, 'GET', `/conversations/${c.id}/messages?limit=60&type=TYPE_INSTAGRAM`);
            const mj = m.ok ? await m.json() : {};
            const msgs = ((mj.messages && mj.messages.messages) || mj.messages || []);
            out.push({ id: c.id, name: c.fullName || c.contactName || '', messages: (Array.isArray(msgs) ? msgs : []).map(x => ({ dir: x.direction, at: x.dateAdded, body: x.body || '' })).reverse() });
          }
          after = String((convs[convs.length - 1].sort || [])[0] || convs[convs.length - 1].lastMessageDate || '');
          if (!after) break;
        }
        return json({ count: out.length, next: after, conversations: out });
      } catch (e) { return json({ error: e.message }, 500); }
    }

    // No passcode on this one (Julian, 2026-12-08): the page is open to anyone with the link.
    if (url.pathname === '/dm-ads') {
      if (!env.TG_DB_TOKEN) return json({ error: 'not configured' }, 503);
      const dmRpc = async (op, payload) => {
        const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/tg_dm_api`, {
          method: 'POST',
          headers: { apikey: env.SUPABASE_KEY, Authorization: `Bearer ${env.SUPABASE_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ tok: env.TG_DB_TOKEN, op, payload }),
        });
        const txt = await r.text();
        if (!r.ok) throw new Error(`db ${op} failed (${r.status}): ${txt.slice(0, 180)}`);
        return JSON.parse(txt);
      };
      try {
        if (request.method === 'GET') {
          return json({ days: await dmRpc('get', { from: url.searchParams.get('from'), to: url.searchParams.get('to') }) });
        }
        if (request.method === 'POST') {
          const b = await request.json().catch(() => ({}));
          if (b.action !== 'set_day') return json({ error: 'unknown action' }, 400);
          const n = v => Math.max(0, +v || 0);
          return json(await dmRpc('set_day', {
            day: b.day, ad_spend: n(b.ad_spend), booked: n(b.booked), taken: n(b.taken), no_show: n(b.no_show),
            no_close: n(b.no_close), disqualified: n(b.disqualified), closed: n(b.closed), notes: (b.notes || '').toString().slice(0, 500),
          }));
        }
        return json({ error: 'method not allowed' }, 405);
      } catch (e) { return json({ error: e.message }, 500); }
    }

    // Audience survey (trt-guy.com/survey/) sent to the email list. Every answer
    // becomes a `survey-*` tag so broadcasts can be segmented by interest, and the
    // full Q&A is saved as a Note. The email link passes ?cid={{contact.id}} so the
    // answers land on the subscriber who clicked; without it we upsert by email.
    // Tags are built from option VALUES (stable slugs), never from the editable
    // option text, so rewording an option in the editor never renames a tag.
    if (url.pathname === '/survey') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const d = await request.json().catch(() => ({}));
      const a = d.answers && typeof d.answers === 'object' ? d.answers : {};
      const slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
      const one = v => (Array.isArray(v) ? v[0] : v);
      const many = v => (Array.isArray(v) ? v : v ? [v] : []);

      const tags = ['trt-guy', 'survey-done'];
      const add = (prefix, v) => { const s = slug(v); if (s) tags.push(`survey-${prefix}-${s}`); };
      add('goal', one(a.goal));
      add('trt-interest', one(a.trt_interest));
      many(a.trt_topics).forEach(t => add('trt-topic', t));
      add('aas-interest', one(a.aas_interest));
      many(a.aas_topics).forEach(t => add('aas-topic', t));
      add('on-trt', one(a.on_trt));
      add('considering', one(a.considering));
      add('health', one(a.health));
      const age = parseInt(a.age, 10);
      if (age >= 14 && age < 100) {
        add('age', age < 30 ? 'under-30' : age < 40 ? '30s' : age < 50 ? '40s' : age < 60 ? '50s' : '60-plus');
      }

      let cid = /^[A-Za-z0-9]{10,40}$/.test(String(d.contactId || '')) ? String(d.contactId) : '';
      const email = (d.email || '').toString().trim();
      if (cid) {
        const tr = await ghl(env, 'POST', `/contacts/${cid}/tags`, { tags });
        if (!tr.ok) cid = '';            // bad/stale id from the link — fall back to email
      }
      if (!cid) {
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email is required' }, 400);
        const up = await ghl(env, 'POST', '/contacts/upsert', {
          locationId: env.LOCATION_ID,
          email,
          firstName: (d.firstName || '').toString().trim(),
          source: 'Audience Survey',
          tags,
        });
        const o = await up.json().catch(() => ({}));
        cid = o && o.contact && o.contact.id;
        if (!cid) return json({ error: 'GHL upsert failed', details: o }, 502);
      }

      const pairs = (Array.isArray(d.qa) ? d.qa : [])
        .map(p => ({ q: String((p && p.q) || '').slice(0, 500), a: String((p && p.a) || '').slice(0, 5000) }))
        .filter(p => p.q && p.a);
      const transcript = 'TRT GUY — Audience Survey\n\n' + pairs.map(p => `${p.q}\n→ ${p.a}`).join('\n\n');
      // Open-ended answers can run long, so split across notes instead of cutting off.
      const chunks = [];
      for (let i = 0; i < transcript.length && chunks.length < 6; i += 7000) chunks.push(transcript.slice(i, i + 7000));
      ctx.waitUntil((async () => {
        for (let i = 0; i < chunks.length; i++) {
          const head = chunks.length > 1 ? `(part ${i + 1} of ${chunks.length})\n` : '';
          try { await ghl(env, 'POST', `/contacts/${cid}/notes`, { body: head + chunks[i] }); } catch (e) {}
        }
      })());
      return json({ success: true, contactId: cid, tags });
    }

    /* ── /dl/<token>/<file> ── the only way a buyer reaches a PDF.
       Each hit claims one of their downloads; past the limit or the expiry it
       stops. The real file path is never shown to anyone. */
    if (url.pathname.startsWith('/dl/')) {
      const [, , token, which] = url.pathname.split('/');
      if (!token || !which) return new Response('Not found', { status: 404, headers: CORS });
      let claim;
      try { claim = await dlRpc(env, 'claim', { token }); }
      catch (e) { return new Response('Download service unavailable', { status: 503, headers: CORS }); }
      if (!claim || !claim.ok) {
        const why = claim && claim.reason;
        const msg = why === 'limit'
          ? `You have used all ${claim.max} downloads on this link. Reply to your receipt email and I'll reset it.`
          : why === 'expired' ? 'This download link has expired. Reply to your receipt email and I\'ll send a fresh one.'
          : 'This download link is not valid.';
        return new Response(msg, { status: why === 'unknown' ? 404 : 410, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      const prod = PRODUCTS[claim.product];
      const file = prod && prod.files[which];
      if (!file) return new Response('Not found', { status: 404, headers: CORS });
      const upstream = await fetch(file.src, { cf: { cacheEverything: true } });
      if (!upstream.ok) return new Response('The file could not be fetched', { status: 502, headers: CORS });
      return new Response(upstream.body, {
        headers: { ...CORS, 'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${file.name}"`,
          'Cache-Control': 'no-store',
          'X-Downloads-Used': String(claim.used), 'X-Downloads-Max': String(claim.max) },
      });
    }

    /* ── Paid guide checkout ───────────────────────────────────────────────
       The price lives HERE, never in the page: the browser says which product
       it wants, the worker decides what that costs. /pay-done re-checks with
       Stripe that it really was paid before anything is tagged or delivered —
       a browser saying "paid" is not evidence. Stripe's own fields hold the
       card; it never reaches us. */
    if (url.pathname === '/pay-intent' || url.pathname === '/pay-done'
        || url.pathname === '/pay-email' || url.pathname === '/coupon') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const d = await request.json().catch(() => ({}));
      // Test mode runs on Stripe's test keys. Live is the default, and a test
      // run must never fall through to the live key.
      const testMode = d.test === true;
      if (testMode && !env.STRIPE_SECRET_KEY_TEST) return json({ error: 'Test mode is not configured (STRIPE_SECRET_KEY_TEST is not set).' }, 503);
      const SK = testMode ? env.STRIPE_SECRET_KEY_TEST : env.STRIPE_SECRET_KEY;
      if (!SK) return json({ error: 'Payments are not configured yet.' }, 503);

      const stripe = (path, params) => fetch('https://api.stripe.com/v1/' + path, {
        method: params ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + SK, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params ? new URLSearchParams(params).toString() : undefined,
      });

      if (url.pathname === '/coupon') {
        const prod = PRODUCTS[(d.product || '').toString()];
        if (!prod) return json({ error: 'Unknown product' }, 400);
        const c = coupon(d.code, d.product);
        if (!c.ok) return json({ ok: false, reason: c.reason, expires: c.expires || null });
        const vc = variantOf(d.product, prod, d.variant);
        return json({ ok: true, code: c.code, percent: c.percent, expires: c.expires,
                      was: vc.amount, amount: priced(prod, c, vc.amount), currency: prod.currency });
      }

      if (url.pathname === '/pay-intent') {
        const prod = PRODUCTS[(d.product || '').toString()];
        if (!prod) return json({ error: 'Unknown product' }, 400);
        // No email needed yet: the form opens the payment as the page loads and
        // /pay-email attaches the buyer just before it is confirmed.
        const email = (d.email || '').toString().trim();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'That email does not look right' }, 400);
        const c = coupon(d.coupon, d.product);
        const v = variantOf(d.product, prod, d.variant);
        const amount = priced(prod, c, v.amount);
        const r = await stripe('payment_intents', {
          amount: String(amount),
          currency: prod.currency,
          'automatic_payment_methods[enabled]': 'true',
          ...(email ? { receipt_email: email } : {}),
          description: prod.name,
          'metadata[product]': d.product,
          'metadata[email]': email,
          'metadata[name]': (d.name || '').toString().trim().slice(0, 80),
          // What this order is allowed to pay. /pay-done checks against it, so
          // a test cell or a coupon paying under list is still verifiable.
          'metadata[amount]': String(amount),
          ...(v.variant ? { 'metadata[variant]': v.variant } : {}),
          ...(c.ok ? { 'metadata[coupon]': c.code } : {}),
        });
        const pi = await r.json();
        if (!r.ok) return json({ error: (pi.error && pi.error.message) || 'Stripe error' }, 502);
        return json({ clientSecret: pi.client_secret, amount, listAmount: prod.amount,
                      coupon: c.ok ? { code: c.code, percent: c.percent } : null,
                      variant: v.variant || null,
                      currency: prod.currency, livemode: !!pi.livemode });
      }

      if (url.pathname === '/pay-email') {
        const id = (d.paymentIntentId || '').toString();
        const email = (d.email || '').toString().trim();
        if (!/^pi_[A-Za-z0-9_]+$/.test(id)) return json({ error: 'Bad payment reference' }, 400);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email is required' }, 400);
        const r = await stripe('payment_intents/' + id, {
          receipt_email: email,
          'metadata[email]': email,
          'metadata[name]': (d.name || '').toString().trim().slice(0, 80),
        });
        if (!r.ok) return json({ error: 'Could not attach your email' }, 502);
        return json({ ok: true });
      }

      // /pay-done — confirm with Stripe, then tag, deliver and count.
      const id = (d.paymentIntentId || '').toString();
      if (!/^pi_[A-Za-z0-9_]+$/.test(id)) return json({ error: 'Bad payment reference' }, 400);
      const r = await stripe('payment_intents/' + id);
      const pi = await r.json();
      if (!r.ok) return json({ error: 'Could not verify the payment' }, 502);
      if (pi.status !== 'succeeded') return json({ error: 'Payment not completed', status: pi.status }, 402);
      const prod = PRODUCTS[(pi.metadata && pi.metadata.product) || ''];
      // A discounted order paid less than list on purpose — check against what
      // the worker itself priced at the time, which is recorded on the payment.
      const expected = pi.metadata && pi.metadata.amount ? parseInt(pi.metadata.amount, 10) : (prod && prod.amount);
      if (!prod || !expected || pi.amount_received < expected) return json({ error: 'Payment did not match the product' }, 402);

      const email = (pi.metadata.email || pi.receipt_email || '').toString().trim();
      const name = (pi.metadata.name || '').toString().trim();
      // Which price they bought at, so GHL can segment it later.
      const variant = (pi.metadata && pi.metadata.variant || '').toString().toUpperCase();
      const vTag = variant ? 'price-' + variant.toLowerCase() : null;
      const up = await ghl(env, 'POST', '/contacts/upsert', {
        locationId: env.LOCATION_ID,
        email,
        firstName: name.split(' ')[0] || '',
        lastName: name.split(' ').slice(1).join(' '),
        source: testMode ? prod.source + ' (test)' : prod.source,
        tags: (testMode ? ['trt-guy', 'test-purchase'] : prod.tags).concat(vTag && !testMode ? [vTag] : []),
      });
      const o = await up.json().catch(() => ({}));
      const contactId = o && o.contact && o.contact.id;

      // One token per order. A refresh of the thank-you page must not mint a
      // second one, so it is remembered on the payment itself.
      const token = (pi.metadata && pi.metadata.dl) || await (async () => {
        const t = newToken();
        await dlRpc(env, 'create', { token: t, email, product: pi.metadata.product, pi: pi.id, max: prod.maxDownloads, days: prod.days });
        await stripe('payment_intents/' + pi.id, { 'metadata[dl]': t, 'metadata[product]': pi.metadata.product, 'metadata[email]': email, 'metadata[name]': name });
        return t;
      })();

      const base = url.origin + '/dl/' + token + '/';
      const downloads = Object.keys(prod.files).map(k => ({ label: prod.files[k].label, url: base + k }));

      // The delivery email, sent once — the same links, so the counter follows
      // them whether they download from the page or the inbox.
      if (contactId && !(pi.metadata && pi.metadata.emailed)) {
        try {
          const rows = downloads.map(x =>
            `<p style="margin:0 0 14px"><a href="${x.url}" style="display:inline-block;background:#1a5cff;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:10px">${esc(x.label)} &darr;</a></p>`).join('');
          await ghl(env, 'POST', '/conversations/messages', {
            type: 'Email', contactId,
            subject: 'Your guide is ready to download',
            html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0b0d10">
              <p>${esc(name ? name.split(' ')[0] : 'Hey')} — thanks for picking this up.</p>
              <p>Here are your downloads:</p>${rows}
              <p style="color:#5b6572;font-size:13px">These links work for ${prod.maxDownloads} downloads over the next ${prod.days} days, so save the files somewhere safe. If you run out, just reply to this email and I'll reset them.</p>
              <p>&mdash; Julian</p></div>`,
            emailFrom: (env.EMAIL_FROM || 'TRT Guy <julian@trt-guy.com>'),
          });
          await stripe('payment_intents/' + pi.id, { 'metadata[emailed]': '1' });
        } catch (e) {}
      }

      /* Purchase → Meta, from the server. The browser copy fires on the
         thank-you page with the same event_id, so Meta merges them. */
      const eventId = 'pur_' + pi.id;
      if (!testMode && !prod.noPixel && !(pi.metadata && pi.metadata.pixeled)) {
        const fire = (async () => {
          try {
            await fetch(url.origin + '/capi', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                event: 'Purchase', event_id: eventId,
                source_url: 'https://trt-guy.com/order/thanks/',
                email, first_name: name.split(' ')[0] || undefined,
                custom: { value: expected / 100, currency: prod.currency.toUpperCase(),
                          content_name: prod.name, content_type: 'product', num_items: 1 },
              }),
            });
            await stripe('payment_intents/' + pi.id, { 'metadata[pixeled]': '1' });
          } catch (e) {}
        })();
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(fire); else await fire;
      }

      return json({ success: true, contactId: contactId || null, downloads, name: prod.name,
                    maxDownloads: prod.maxDownloads, days: prod.days,
                    variant: variant || null, amount: expected,
                    pixel: (testMode || prod.noPixel) ? null
                      : { eventId, value: expected / 100, currency: prod.currency.toUpperCase(), contentName: prod.name } });
    }

    // Webinar registration. The page is ours; Demio only hosts the room, so we
    // hand the registration on to Demio to get the registrant their join link,
    // keep our own copy, and run the reminders off our own table.
    // ── Webinar command centre ───────────────────────────────────────────────
    // Same passcode as the client manager. Everything the webinar funnel needs
    // lives in one record, so changing the date here moves the page, the
    // countdown, the calendar invite and every reminder at once.
    // No passcode on this one, at Julian's request: the page is unlisted and
    // noindex. It reaches webinar records only — client data stays behind
    // MANAGER_KEY on /clients, which is untouched.
    if (url.pathname === '/webinar-admin') {
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ error: 'storage not configured' }, 503);

      if (request.method === 'GET') {
        const action = url.searchParams.get('action') || 'list';
        if (action === 'regs') {
          const regs = await webRpc(env, 'list', { webinar_id: url.searchParams.get('w') || '' });
          return json({ regs: Array.isArray(regs) ? regs : [] });
        }
        const list = await webRpc(env, 'webinars', { active_only: false });
        const webinars = [];
        for (const w of (Array.isArray(list) ? list : [])) {
          let stats = {}, step_stats = {};
          try { stats = await webRpc(env, 'stats', { webinar_id: w.id }) || {}; } catch (e) {}
          try { step_stats = await webRpc(env, 'step_stats', { webinar_id: w.id }) || {}; } catch (e) {}
          webinars.push({ ...w, stats, step_stats });
        }
        return json({ webinars, steps: WEBINAR_STEPS.map(s => ({ step: s.step, at: s.at })) });
      }

      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const d = await request.json().catch(() => ({}));

      if (d.action === 'save') {
        const w = d.webinar || {};
        const id = (w.id || '').toString().trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
        if (!id) return json({ error: 'An id is required' }, 400);
        if (!w.starts_at) return json({ error: 'A start date and time are required' }, 400);
        const saved = await webRpc(env, 'webinar_set', {
          id, title: (w.title || '').toString(), starts_at: w.starts_at,
          join_url: (w.join_url || '').toString().trim(),
          demio_event: (w.demio_event || '').toString().trim(),
          demio_date: (w.demio_date || '').toString().trim(),
          whatsapp_url: (w.whatsapp_url || '').toString().trim(),
          subhead: (w.subhead || '').toString(),
          intro: (w.intro || '').toString(), lead: (w.lead || '').toString(),
          outro: (w.outro || '').toString(),
          bullets: Array.isArray(w.bullets) ? w.bullets.map(b => String(b)).filter(b => b.trim()) : [],
          active: w.active !== false,
        });
        return json({ ok: true, webinar: saved });
      }

      // Send one email, or the whole run, to Julian's own address. The
      // recipient is fixed to NOTIFY_EMAIL, so this route cannot be used to
      // mail anyone else, and the test registrant is flagged so it never
      // counts in the numbers and never receives the real sequence.
      if (d.action === 'test') {
        const to = env.NOTIFY_EMAIL || 'julian@trt-guy.com';
        const w = await nextWebinar(env, (d.id || '').toString());
        if (!w || !w.id) return json({ error: 'No such webinar' }, 404);

        let cid = '';
        try {
          const up = await ghl(env, 'POST', '/contacts/upsert', {
            locationId: env.LOCATION_ID, email: to, firstName: 'Julian',
            tags: ['trt-guy', 'webinar-test'],
          });
          const o2 = await up.json();
          cid = (o2 && o2.contact && o2.contact.id) || '';
        } catch (e) {}
        if (!cid) return json({ error: 'Could not reach the contact record' }, 502);

        const row = await webRpc(env, 'register', {
          webinar_id: w.id, email: to, name: 'Julian (test)', phone: '', instagram: '',
          sms_ok: false, join_url: '', ghl_id: cid, is_test: true,
        });
        const reg = { id: (row && row.id) || '', name: 'Julian', email: to, ghl_id: cid, join_url: '' };

        const wanted = (d.step && d.step !== 'all')
          ? [d.step.toString()]
          : ['confirm'].concat(WEBINAR_STEPS.map(x => x.step));
        const sent = [], skipped = [];
        for (const st of wanted) {
          try {
            if (await sendWebinarStep(env, w, reg, st)) sent.push(st); else skipped.push(st);
          } catch (e) { skipped.push(st + ' (failed: ' + e.message + ')'); }
        }
        return json({ ok: true, to, sent, skipped });
      }

      if (d.action === 'clone') {
        const from = (d.from || '').toString().trim();
        const id = (d.id || '').toString().trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
        if (!from || !id) return json({ error: 'Both a source and a new id are required' }, 400);
        if (!d.starts_at) return json({ error: 'A start date and time are required' }, 400);
        try {
          const made = await webRpc(env, 'webinar_clone', { from, id, starts_at: d.starts_at, join_url: (d.join_url || '').toString().trim() });
          return json({ ok: true, webinar: made });
        } catch (e) { return json({ error: e.message }, 400); }
      }

      if (d.action === 'message') {
        const saved = await webRpc(env, 'message_set', {
          id: (d.id || '').toString(), step: (d.step || '').toString(),
          subject: (d.subject || '').toString(), preview: (d.preview || '').toString(),
          body: (d.body || '').toString(),
        });
        return json({ ok: true, messages: saved });
      }

      if (d.action === 'run') {
        const r = await runWebinarReminders(env, (d.id || '').toString());
        return json(r);
      }

      return json({ error: 'unknown action' }, 400);
    }

    // What the sign-up page reads so the date, the countdown and the form all
    // follow whatever is set in the command centre.
    // The pixel. Always answers with the gif, whatever the parameters say, so
    // a mangled link can never show up as a broken image in someone's inbox.
    if (url.pathname === '/webinar-open') {
      const r = url.searchParams.get('r') || '', st = url.searchParams.get('s') || '';
      if (r && st) { try { await webRpc(env, 'track', { id: r, step: st, kind: 'open' }); } catch (e) {} }
      const bin = Uint8Array.from(atob(PIXEL_B64), c => c.charCodeAt(0));
      return new Response(bin, { headers: {
        'Content-Type': 'image/gif',
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'Access-Control-Allow-Origin': '*',
      } });
    }

    // The click redirect. An unsigned or edited destination is not followed.
    if (url.pathname === '/webinar-click') {
      const r = url.searchParams.get('r') || '', st = url.searchParams.get('s') || '';
      const u = url.searchParams.get('u') || '', k = url.searchParams.get('k') || '';
      let to = 'https://trt-guy.com/webinar/';
      if (u && k && (await trackSig(env, u)) === k) {
        to = u;
        if (r && st) { try { await webRpc(env, 'track', { id: r, step: st, kind: 'click' }); } catch (e) {} }
      }
      return new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store' } });
    }

    if (url.pathname === '/webinar-next') {
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ webinar: null });
      const w = await nextWebinar(env, url.searchParams.get('w') || '');
      if (!w || !w.id) return json({ webinar: null });
      return json({ webinar: {
        id: w.id, title: w.title, starts_at: w.starts_at, has_room: !!w.join_url,
        whatsapp: w.whatsapp_url || '', subhead: w.subhead || '',
        bullets: Array.isArray(w.bullets) ? w.bullets : [],
        intro: w.intro || '', lead: w.lead || '', outro: w.outro || '',
      } });
    }

    // The address that lives in every invite. Forwards to whatever the room is;
    // before there is one, it sends them back to the event page.
    if (url.pathname === '/webinar-join') {
      const w = await nextWebinar(env, url.searchParams.get('w') || '');
      const to = (w && w.join_url) || 'https://trt-guy.com/webinar/';
      return new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store' } });
    }

    // The .ics itself, and a short redirect for Google Calendar.
    if (url.pathname === '/webinar.ics' || url.pathname === '/webinar-cal') {
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ error: 'storage not configured' }, 503);
      const w = await nextWebinar(env, url.searchParams.get('w') || '');
      if (!w || !w.id || !w.starts_at) return json({ error: 'No such webinar' }, 404);
      if (url.pathname === '/webinar-cal') {
        return new Response(null, { status: 302, headers: {
          Location: googleCalUrl(w, 'https://trt-guy.com'), 'Access-Control-Allow-Origin': '*' } });
      }
      return new Response(webinarIcs(w, 'https://trt-guy.com'), { headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${w.id}.ics"`,
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
      } });
    }

    // Fire the reminder sweep by hand (same code the cron runs).
    if (url.pathname === '/webinar-run') {
      if (url.searchParams.get('key') !== managerKey(env)) return json({ error: 'unauthorized' }, 401);
      const r = await runWebinarReminders(env, url.searchParams.get('webinar') || '');
      return json(r);
    }

    if (url.pathname === '/webinar-register') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.TG_DB_TOKEN) return json({ error: 'storage not configured' }, 503);
      const d = await request.json().catch(() => ({}));
      const email = (d.email || '').toString().trim().toLowerCase();
      const name = (d.name || '').toString().trim();
      const phone = (d.phone || '').toString().trim();
      const instagram = (d.instagram || '').toString().trim().replace(/^@+/, '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email is required' }, 400);
      if (!name) return json({ error: 'Your first name is required' }, 400);

      let w = await nextWebinar(env, (d.webinar || '').toString());
      if (!w || !w.id) return json({ error: 'That webinar is not open for registration' }, 404);
      const key = w.id;

      // Pass it through to Demio exactly as their own form does. A redirect back
      // to /ref/ means Demio rejected it, so we keep the shared room link instead.
      let joinUrl = '';
      if (w.demio_event) {
        try {
          const r = await fetch(`https://my.demio.com/reg/${w.demio_event}`, {
            method: 'POST', redirect: 'manual',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              name, email, gdpr: 'False', event_date_id: w.demio_date || '',
              'demio-country': 'US', referral_url: '',
            }).toString(),
          });
          const loc = r.headers.get('location') || '';
          if (loc && !/\/ref\//.test(loc)) joinUrl = loc;
        } catch (e) {}
      }
      if (!joinUrl) joinUrl = w.join_url || '';

      // GoHighLevel keeps the contact; the tag is what any GHL-side automation hangs off.
      let cid = '';
      try {
        const up = await ghl(env, 'POST', '/contacts/upsert', {
          locationId: env.LOCATION_ID,
          email, firstName: name.split(/\s+/)[0], phone,
          source: (d.source || '').toString() || 'Webinar Registration',
          tags: ['trt-guy', 'webinar', `webinar-${key}`],
          customFields: instagram ? [{ id: 'gsyco9x3jwYCEgCJMvY1', value: '@' + instagram }] : undefined,
        });
        const o = await up.json();
        cid = (o && o.contact && o.contact.id) || '';
      } catch (e) {}

      const row = await webRpc(env, 'register', {
        webinar_id: key, email, name, phone, instagram,
        sms_ok: false, join_url: joinUrl, ghl_id: cid,
      });
      await logFunnel(env, 'funnel_log_optin', { email, list: `webinar-${key}` });

      // Confirmation, straight away — nothing else sends one now.
      const reg = { id: (row && row.id) || '', name, email, phone, ghl_id: cid, join_url: joinUrl };
      const confirm = (async () => {
        try {
          const sent = await sendWebinarStep(env, w, reg, 'confirm');
          if (sent && row && row.id) await webRpc(env, 'mark', { id: row.id, step: 'confirm' });
        } catch (e) {}
        try {
          await notifySignup(env, w, { ...reg, instagram }, (d.source || '').toString());
        } catch (e) {}
      })();
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(confirm); else await confirm;

      return json({ success: true, contactId: cid || null, joinUrl: joinUrl || null });
    }

    if (url.pathname === '/optin') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const d = await request.json().catch(() => ({}));
      const email = (d.email || '').toString().trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email is required' }, 400);
      const LISTS = {
        'trt-101': { tag: 'trt-101', source: 'TRT 101 Opt-in' },
        'coaching-waitlist': { tag: 'coaching-waitlist', source: 'Coaching Waitlist' },
        'my-protocol': { tag: 'my-protocol', source: 'My Protocol' },
        // Spanish waitlist — capture only, no guide is delivered yet.
        'trt-101-es': { tag: 'trt-101-es', source: 'Lista de espera TRT 101 (ES)' },
      };
      const cfg = LISTS[d.list] || { tag: 'lead', source: 'TRT Guy' };
      const up = await ghl(env, 'POST', '/contacts/upsert', {
        locationId: env.LOCATION_ID,
        email,
        firstName: (d.firstName || d.name || '').toString().trim(),
        phone: (d.phone || '').toString().trim(),
        source: cfg.source,
        tags: ['trt-guy', cfg.tag],
      });
      const o = await up.json();
      const cid = o && o.contact && o.contact.id;
      if (!cid) return json({ error: 'GHL upsert failed', details: o }, 502);
      await logFunnel(env, 'funnel_log_optin', { email, list: (d.list || 'lead').toString() });
      return json({ success: true, contactId: cid });
    }

    // Coaching application (step 2 after the waitlist opt-in).
    if (url.pathname === '/application') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const d = await request.json().catch(() => ({}));
      const email = (d.email || '').toString().trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email is required' }, 400);
      const APP = [
        ['instagram', 'Instagram handle', 'gsyco9x3jwYCEgCJMvY1'],
        ['based', 'Where are you based', 'PknI0vXROFIeWfCdux1x'],
        ['occupation', 'Occupation', 'EKEZceqMhpE8DITc1Jqh'],
        ['age_height_weight', 'Age, height & weight', 'X5nGqJh1qLvYsy7iJLFD'],
        ['short_term_goals', 'Short-term goals', 'pWoA3fY8kJcuZibYQ43n'],
        ['long_term_goals', 'Long-term goals', 'CnfDcPRNsW0BLYZPyyRt'],
        ['on_trt', 'On TRT / thinking about it', 'xxhb7HMca5Okk3gCbwOs'],
        ['trt_protocol', 'Current TRT protocol', '4lLXxSHJqWbXyCVgf7MM'],
        ['ever_used_steroids', 'Ever used steroids', 'QkKJ8nc32jVC0jzZ7t6S'],
        ['on_cycle_now', 'Currently on a cycle', 'qUAfgqODKeM9VQ5wn5Fy'],
        ['cycle_describe', 'Current cycle (described)', 'M0iNIa5TEZ7ev3MN5ntS'],
        ['investment_ready', 'Willing to invest significantly', 'ZDOG2Rfb8e7Ynwhwyomb'],
        ['ready_to_start', 'When would you start', 'HVGtf4eRQRATvalN4Yfb'],
        ['decision_maker', 'Financial decision maker', 'QrCNqO0fAoGZNd8e9x7D'],
        ['why_now_vs_wait', 'Why now vs waiting 1-2 months', '1rOd8pBztwro2hiklQEp'],
        ['biggest_struggle', 'Biggest struggle', 'zAgPdBVxY72yreuTI286'],
        ['success_definition', 'What success looks like', 'wuNCYKP8I3hr8Je0FIA3'],
        ['wants_from_coaching', 'What they want from coaching', 'ydPPsiNnJ4H95JG12nlt'],
        ['help_accomplish', 'Anything else I should know', 'gLMxGi5wAVAca0J78lGc'],
      ];
      const customFields = [];
      for (const [k, , id] of APP) { const v = d[k]; if (v != null && v.toString().trim() !== '') customFields.push({ id, value: v.toString() }); }
      const up = await ghl(env, 'POST', '/contacts/upsert', {
        locationId: env.LOCATION_ID, email,
        firstName: (d.firstName || '').toString().trim(), phone: (d.phone || '').toString().trim(),
        source: 'Coaching Application', tags: ['trt-guy', 'coaching-waitlist', 'coaching-application'], customFields,
      });
      const o = await up.json(); const cid = o && o.contact && o.contact.id;
      if (!cid) return json({ error: 'GHL upsert failed', details: o }, 502);
      const _cls = classifyBased(d.based);
      await logFunnel(env, 'funnel_log_app', { email, name: (d.firstName || '').toString(), phone: (d.phone || '').toString(), based: (d.based || '').toString(), country: _cls.country, qualified_auto: _cls.qualified, ghl_contact_id: cid });
      const clientName = (d.firstName || email);
      // Prefer the live question wording the page sends (so edited questions transcribe as edited);
      // fall back to the built-in labels. Custom-field values above always map by id regardless.
      const pairs = (Array.isArray(d.qa) && d.qa.length)
        ? d.qa.filter(x => x && x.a != null && x.a.toString().trim() !== '')
              .map(x => ({ q: (x.q || '').toString().trim(), a: x.a.toString().trim() }))
        : APP.map(([k, label]) => { const v = d[k]; return (v && v.toString().trim()) ? { q: label, a: v.toString().trim() } : null; }).filter(Boolean);
      const lines = pairs.map(x => `${x.q}: ${x.a}`);
      const transcript = `TRT GUY — COACHING APPLICATION\nName: ${clientName}\nEmail: ${email}\nPhone: ${(d.phone || '').toString()}\n\n` + lines.join('\n');
      try { await ghl(env, 'POST', `/contacts/${cid}/notes`, { body: transcript }); } catch (e) {}
      // Every applicant becomes a lead on the client roster (after the note, so the answers come along).
      // Julian moves them to Client himself; an existing roster row keeps its status.
      const rosterAdd = addIntakeToRoster(env, { email, name: (d.firstName || '').toString().trim(), phone: (d.phone || '').toString().trim(), contactId: cid });
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(rosterAdd); else await rosterAdd;
      // Slack notification (Incoming Webhook) — no-op until the SLACK_WEBHOOK secret is set.
      if (env.SLACK_WEBHOOK) {
        try {
          const ig = (d.instagram || '').toString().trim();
          const ph = (d.phone || '').toString().trim();
          await fetch(env.SLACK_WEBHOOK, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'Money Bot',
              icon_emoji: ':moneybag:',
              text: `${env.SLACK_MENTION || '<@U0BTQAGV85A>'} New coaching application: ${clientName}`,
              blocks: [
                { type: 'header', text: { type: 'plain_text', text: '💰 New coaching application' } },
                { type: 'section', text: { type: 'mrkdwn', text: `*${smk(clientName)}*` } },
                ...contactLine([email, ph, ig ? smk(ig) : '']),
                { type: 'divider' },
                ...qaSections(pairs),
              ],
            }),
          });
        } catch (e) {}
      }
      try {
        const notify = env.NOTIFY_EMAIL || 'julian@trt-guy.com';
        const ir = await ghl(env, 'POST', '/contacts/upsert', { locationId: env.LOCATION_ID, email: notify, firstName: 'TRT Guy', lastName: 'Onboarding Notifications', tags: ['internal-notify'] });
        const ij = await ir.json(); const nid = ij && ij.contact && ij.contact.id;
        if (nid) await ghl(env, 'POST', '/conversations/messages', { type: 'Email', contactId: nid, subject: `New coaching application: ${clientName}`, html: `<h2>New coaching application — ${esc(clientName)}</h2><pre style="white-space:pre-wrap;font-family:Arial">${esc(transcript)}</pre>`, emailFrom: (env.EMAIL_FROM || 'TRT Guy <julian@trt-guy.com>') });
      } catch (e) {}
      return json({ success: true, contactId: cid });
    }

    // ── /assessment ── client onboarding questionnaire v2 (the "Initial Client Consultation" doc).
    // Free-form: the page sends a live qa:[{q,a}] array built from its own (editable)
    // labels, so there are no per-question GHL custom fields to keep in sync. Every
    // answer lands in the contact Note, the notify email and Slack.
    if (url.pathname === '/assessment') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      try {
        const form = await request.formData();
        const origin = url.origin;

        // `form` distinguishes the full onboarding from the PED/health-only follow-up.
        const formKind = (form.get('form') || '').toString().trim();
        const isPed = formKind === 'ped-health';
        const formTitle = isPed ? 'PED / Health Assessment' : 'Onboarding Questionnaire';

        const email = (form.get('email') || '').toString().trim();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email is required' }, 400);

        const fullName = (form.get('name') || form.get('firstName') || '').toString().trim();
        const parts = fullName ? fullName.split(/\s+/) : [];
        const nameFirst = parts.length ? parts.shift() : '';
        const nameLast = parts.join(' ');
        const clientName = fullName || email;

        // Uploads: three pose photos, bloodwork, and the four lift videos.
        const poseUrls = {}; const bloodUrls = []; const videoUrls = []; const uploadErrors = [];
        if (env.SUPABASE_URL && env.SUPABASE_KEY) {
          // All uploads run at once — doing them one after another was the bulk of the
          // wait the client sat through on "Sending…".
          const jobs = [];
          for (const pose of ['front', 'side', 'back']) {
            const f = form.get('photo_' + pose);
            if (f && typeof f === 'object' && f.size > 0) {
              jobs.push(storeFile(env, origin, 'v2/photos/' + pose, f)
                .then(u => { poseUrls[pose] = u; })
                .catch(e => uploadErrors.push(pose + ': ' + e.message)));
            }
          }
          for (const f of form.getAll('bloodwork')) {
            if (f && typeof f === 'object' && f.size > 0) {
              jobs.push(storeFile(env, origin, 'v2/bloodwork', f)
                .then(u => bloodUrls.push(u))
                .catch(e => uploadErrors.push('bloodwork: ' + e.message)));
            }
          }
          for (const f of form.getAll('videos')) {
            if (f && typeof f === 'object' && f.size > 0) {
              jobs.push(storeFile(env, origin, 'v2/videos', f)
                .then(u => videoUrls.push(u))
                .catch(e => uploadErrors.push('video: ' + e.message)));
            }
          }
          await Promise.all(jobs);
        }

        let qa = [];
        try { qa = JSON.parse((form.get('qa') || '[]').toString()); } catch (e) {}
        if (!Array.isArray(qa)) qa = [];
        const lines = qa
          .filter(x => x && x.a != null && x.a.toString().trim() !== '')
          .map(x => `${(x.q || '').toString().trim()}\n  ${x.a.toString().trim().replace(/\n/g, '\n  ')}`);

        const media = [];
        if (poseUrls.front) media.push('Front photo: ' + poseUrls.front);
        if (poseUrls.side) media.push('Side photo: ' + poseUrls.side);
        if (poseUrls.back) media.push('Back photo: ' + poseUrls.back);
        if (bloodUrls.length) media.push('Bloodwork: ' + bloodUrls.join('  |  '));
        if (videoUrls.length) media.push('Lift videos: ' + videoUrls.join('  |  '));

        const transcript =
          `TRT GUY — ${formTitle.toUpperCase()}\nName: ${clientName}\nEmail: ${email}\nPhone: ${(form.get('phone') || '').toString()}\n\n` +
          lines.join('\n\n') +
          (media.length ? '\n\nMEDIA:\n' + media.join('\n') : '');

        // 1) Upsert the contact. Photo/bloodwork links reuse the existing onboarding fields.
        const customFields = [];
        if (poseUrls.front) customFields.push({ id: FIELD_IDS.onboarding_photo_front, value: poseUrls.front });
        if (poseUrls.side) customFields.push({ id: FIELD_IDS.onboarding_photo_side, value: poseUrls.side });
        if (poseUrls.back) customFields.push({ id: FIELD_IDS.onboarding_photo_back, value: poseUrls.back });
        if (bloodUrls.length) customFields.push({ id: FIELD_IDS.onboarding_bloodwork_link, value: bloodUrls.join(' | ') });

        const upsert = await ghl(env, 'POST', '/contacts/upsert', {
          locationId: env.LOCATION_ID, email,
          firstName: nameFirst, lastName: nameLast,
          phone: (form.get('phone') || '').toString().trim(),
          source: 'TRT Guy ' + formTitle,
          tags: isPed ? ['trt-guy', 'client-onboarded', 'ped-health']
                      : ['trt-guy', 'client-onboarded', 'assessment-v2'],
          customFields,
        });
        const out = await upsert.json();
        const contactId = out && out.contact && out.contact.id;
        if (!contactId) return json({ error: 'GHL upsert failed', details: out }, 502);

        // The client doesn't need to wait on the note, Slack and email — hand the
        // response back as soon as the contact exists and the files are stored, then
        // finish the rest in the background (ctx.waitUntil keeps the worker alive).
        const followUp = (async () => {
          // 2) Full transcript as a Note (GHL notes cap out, so split into chunks).
          let noteOk = false;
          try {
            const CHUNK = 7000;
            if (transcript.length <= CHUNK) {
              const nr = await ghl(env, 'POST', `/contacts/${contactId}/notes`, { body: transcript });
              noteOk = nr.ok;
            } else {
              const total = Math.ceil(transcript.length / CHUNK);
              noteOk = true;
              for (let i = 0; i < total; i++) {
                const nr = await ghl(env, 'POST', `/contacts/${contactId}/notes`, {
                  body: `[Consultation ${i + 1}/${total}]\n` + transcript.slice(i * CHUNK, (i + 1) * CHUNK),
                });
                if (!nr.ok) noteOk = false;
              }
            }
          } catch (e) {}

          // 3) Slack → #onboarding-forms.
          const HOOK = env.SLACK_WEBHOOK_ONBOARDING || env.SLACK_WEBHOOK;
          if (HOOK) {
            try {
              const blocks = [
                { type: 'header', text: { type: 'plain_text', text: isPed ? '💊 New PED / health assessment' : '📋 New onboarding questionnaire' } },
                { type: 'section', text: { type: 'mrkdwn', text: `*${smk(clientName)}*` } },
                ...contactLine([email, (form.get('phone') || '').toString().trim()]),
                { type: 'divider' },
                ...qaSections(qa.filter(x => x && x.a != null && x.a.toString().trim() !== '')),
              ];
              if (media.length) {
                blocks.push({ type: 'divider' });
                // Same bold-label / value-beneath shape; Slack auto-links the bare URLs.
                blocks.push(...qaSections(media.map(m => {
                  const i = m.indexOf(': ');
                  return i > 0 ? { q: m.slice(0, i), a: m.slice(i + 2) } : { q: 'File', a: m };
                })));
              }
              await fetch(HOOK, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  username: 'Money Bot', icon_emoji: ':clipboard:',
                  text: `${env.SLACK_MENTION || '<@U0BTQAGV85A>'} New ${isPed ? 'PED / health assessment' : 'onboarding questionnaire'}: ${clientName} (${lines.length} answers)`,
                  blocks: blocks,
                }),
              });
            } catch (e) {}
          }

          // 4) Email the answers to the internal notify address.
          try {
            const notify = (env.NOTIFY_EMAIL || 'julian@trt-guy.com');
            const ir = await ghl(env, 'POST', '/contacts/upsert', {
              locationId: env.LOCATION_ID, email: notify, firstName: 'TRT Guy', lastName: 'Onboarding Notifications',
              tags: ['internal-notify'], source: 'TRT Guy Onboarding Questionnaire',
            });
            const ij = await ir.json();
            const notifyId = ij && ij.contact && ij.contact.id;
            if (notifyId) {
              const er = await ghl(env, 'POST', '/conversations/messages', {
                type: 'Email', contactId: notifyId,
                subject: `New TRT Guy ${formTitle}: ${clientName}`,
                html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5"><h2>New ${esc(formTitle)} — ${esc(clientName)}</h2><pre style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px">${esc(transcript)}</pre></div>`,
                emailFrom: (env.EMAIL_FROM || 'TRT Guy <julian@trt-guy.com>'),
              });
              emailOk = er.ok;
            }
          } catch (e) {}

          // 5) Add them to the client roster (after the note, so the transcript comes along).
          await addIntakeToRoster(env, { email, name: clientName, phone: (form.get('phone') || '').toString().trim(), contactId });
        })();
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(followUp); else await followUp;

        return json({ success: true, contactId, queued: true, answers: lines.length, photos: Object.keys(poseUrls).length, bloodwork: bloodUrls.length, videos: videoUrls.length, uploadErrors });
      } catch (err) {
        return json({ error: err.message }, 500);
      }
    }

    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    try {
      const form = await request.formData();
      const origin = url.origin;

      const email = (form.get('email') || '').toString().trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: 'A valid email is required' }, 400);
      }
      const firstName = (form.get('firstName') || '').toString().trim();
      // Prefer the full name they typed; split into first/last for the contact record.
      const fullName = (form.get('onboarding_full_name') || '').toString().trim();
      const _np = fullName ? fullName.split(/\s+/) : [];
      const nameFirst = _np.length ? _np.shift() : firstName;
      const nameLast = _np.join(' ');
      const clientName = fullName || firstName || email;

      // Upload the three pose photos + bloodwork to Supabase Storage.
      const poseUrls = {};
      const bloodUrls = [];
      const uploadErrors = [];
      if (env.SUPABASE_URL && env.SUPABASE_KEY) {
        for (const pose of ['front', 'side', 'back']) {
          const f = form.get('photo_' + pose);
          if (f && typeof f === 'object' && f.size > 0) {
            try { poseUrls[pose] = await storeFile(env, origin, 'photos/' + pose, f); }
            catch (e) { uploadErrors.push(pose + ': ' + e.message); }
          }
        }
        for (const f of form.getAll('bloodwork')) {
          if (f && typeof f === 'object' && f.size > 0) {
            try { bloodUrls.push(await storeFile(env, origin, 'bloodwork', f)); }
            catch (e) { uploadErrors.push('bloodwork: ' + e.message); }
          }
        }
      }

      // Custom fields from every onboarding_* answer present.
      const customFields = [];
      for (const [name, id] of Object.entries(FIELD_IDS)) {
        if (name.startsWith('onboarding_photo_')) continue; // set explicitly below
        const v = form.get(name);
        if (v != null && v.toString().trim() !== '') customFields.push({ id, value: v.toString() });
      }
      if (poseUrls.front) customFields.push({ id: FIELD_IDS.onboarding_photo_front, value: poseUrls.front });
      if (poseUrls.side) customFields.push({ id: FIELD_IDS.onboarding_photo_side, value: poseUrls.side });
      if (poseUrls.back) customFields.push({ id: FIELD_IDS.onboarding_photo_back, value: poseUrls.back });

      // Upsert the client contact.
      const upsert = await ghl(env, 'POST', '/contacts/upsert', {
        locationId: env.LOCATION_ID,
        email,
        firstName: nameFirst,
        lastName: nameLast,
        phone: (form.get('phone') || '').toString().trim(),
        source: 'TRT Guy Onboarding',
        tags: ['trt-guy', 'client-onboarded'],
        customFields,
      });
      const out = await upsert.json();
      const contactId = out && out.contact && out.contact.id;
      if (!contactId) return json({ error: 'GHL upsert failed', details: out }, 502);

      // Build the full Q&A transcript from EVERY submitted field, so questions
      // added later in the editor flow through to email + Slack automatically.
      // Known fields use their nice label; anything new is humanized from its name.
      const labelMap = Object.fromEntries(LABELS);
      const skipKeys = new Set(['firstName', 'units', 'bloodwork']);
      const lines = [];
      for (const [k, v] of form) {
        if (skipKeys.has(k) || k.indexOf('photo_') === 0) continue;
        if (typeof v !== 'string' || v.trim() === '') continue;
        const label = labelMap[k] || k.replace(/^onboarding_/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        lines.push(`${label}: ${v.trim()}`);
      }
      const media = [];
      if (poseUrls.front) media.push('Front photo: ' + poseUrls.front);
      if (poseUrls.side) media.push('Side photo: ' + poseUrls.side);
      if (poseUrls.back) media.push('Back photo: ' + poseUrls.back);
      if (bloodUrls.length) media.push('Bloodwork: ' + bloodUrls.join('  |  '));
      const transcript =
        `TRT GUY — CLIENT ONBOARDING\nName: ${clientName}\n\n` +
        lines.join('\n') +
        (media.length ? '\n\nMEDIA:\n' + media.join('\n') : '');

      // 2) Save transcript as a Note on the contact.
      let noteOk = false;
      try {
        const nr = await ghl(env, 'POST', `/contacts/${contactId}/notes`, { body: transcript });
        noteOk = nr.ok;
      } catch (e) {}

      // Slack notification → #onboarding-forms (its own webhook; falls back to the applications one).
      const ONBOARD_HOOK = env.SLACK_WEBHOOK_ONBOARDING || env.SLACK_WEBHOOK;
      if (ONBOARD_HOOK) {
        try {
          const oemail = (form.get('email') || '').toString().trim();
          const body = lines.join('\n') + (media.length ? '\n\nMEDIA:\n' + media.join('\n') : '');
          const blk = body.length > 2800 ? body.slice(0, 2800) + '\n…(truncated — full answers in email/GHL)' : body;
          await fetch(ONBOARD_HOOK, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'Money Bot',
              icon_emoji: ':moneybag:',
              text: `${env.SLACK_MENTION || '<@U0BTQAGV85A>'} New client onboarding: ${clientName}`,
              blocks: [
                { type: 'header', text: { type: 'plain_text', text: '💰 New client onboarding' } },
                { type: 'section', fields: [
                  { type: 'mrkdwn', text: `*Name:*\n${clientName}` },
                  { type: 'mrkdwn', text: `*Email:*\n${oemail || '—'}` },
                ] },
                { type: 'section', text: { type: 'mrkdwn', text: '```' + blk + '```' } },
              ],
            }),
          });
        } catch (e) {}
      }

      // 3) Email the answers to the internal notify address (via a dedicated internal contact).
      let emailOk = false;
      try {
        const notify = (env.NOTIFY_EMAIL || 'julian@trt-guy.com');
        const ir = await ghl(env, 'POST', '/contacts/upsert', {
          locationId: env.LOCATION_ID, email: notify, firstName: 'TRT Guy', lastName: 'Onboarding Notifications',
          tags: ['internal-notify'], source: 'TRT Guy Onboarding',
        });
        const ij = await ir.json();
        const notifyId = ij && ij.contact && ij.contact.id;
        if (notifyId) {
          const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
            <h2 style="font-family:Arial">New onboarding — ${esc(clientName)}</h2>
            <pre style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px">${esc(transcript)}</pre>
          </div>`;
          const er = await ghl(env, 'POST', '/conversations/messages', {
            type: 'Email', contactId: notifyId,
            subject: `New TRT Guy onboarding: ${clientName}`,
            html, emailFrom: (env.EMAIL_FROM || 'TRT Guy <julian@trt-guy.com>'),
          });
          emailOk = er.ok;
        }
      } catch (e) {}

      // 4) Add them to the client roster.
      const rosterAdd = addIntakeToRoster(env, { email, name: clientName, phone: (form.get('phone') || '').toString().trim(), contactId });
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(rosterAdd); else await rosterAdd;

      return json({ success: true, contactId, note: noteOk, emailed: emailOk, photos: Object.keys(poseUrls).length, bloodwork: bloodUrls.length, uploadErrors });
    } catch (err) {
      return json({ error: err.message }, 500);
    }
  },

};
