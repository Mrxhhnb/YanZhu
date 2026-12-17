// 浏览器内本地存储：用 localStorage 模拟 SQLite，承载全部业务表。
// 键结构：单条 yanzhu.db 存整个 JSON；刷新令牌单独持久化，访问令牌只活在内存里。

const DB_KEY = "yanzhu_db_v1";
const REFRESH_KEY = "yanzhu_refresh_tokens_v1";

function freshDb() {
  return {
    users: [], // {id, username, password_hash, quota_gen_daily, quota_chat_daily, quota_gen_used, quota_chat_used, quota_reset_at, created_at, primary_scene, scene_changed_at, tone_json, primary_persona_id}
    personas: [], // {id, user_id, name, keywords, brief, spec, skeleton_id, theme, status, scene_id, created_at, updated_at}
    conversations: [], // {id, persona_id, user_id, title, created_at, updated_at}
    messages: [], // {id, conversation_id, role, content, tokens, created_at}
    pets: [], // {persona_id, user_id, name, species, mood, energy, streak, best_streak, last_fed_at, last_checkin, created_at, updated_at}
    pet_checkins: [], // {persona_id, checkin_date, created_at}
    persona_memories: [], // {id, persona_id, fact, created_at}
    scene_switches: [], // {id, user_id, from_scene, to_scene, switched_at, undone_at}
    user_corpus: [], // {id, user_id, title, content, entry_count, created_at}
    llm_calls: [], // {id, user_id, purpose, adapter, model, latency_ms, status, error, created_at}
    code_versions: [], // {id, user_id, persona_id, title, summary, patch, report, model, status, created_at}
    seq: { message: 0, memory: 0, llm: 0, sceneSwitch: 0 },
  };
}

let db = null;
let refreshTokens = null; // token -> userId（持久化）
const accessTokens = new Map(); // token -> userId（内存）

function load() {
  if (db) return db;
  try {
    db = JSON.parse(localStorage.getItem(DB_KEY));
  } catch {
    db = null;
  }
  if (!db || typeof db !== "object" || !Array.isArray(db.users)) {
    db = freshDb();
  }
  // 兜底补齐缺失字段，避免老结构报错
  db = Object.assign(freshDb(), db);
  try {
    refreshTokens = JSON.parse(localStorage.getItem(REFRESH_KEY)) || {};
  } catch {
    refreshTokens = {};
  }
  return db;
}

export function save() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch (e) {
    // 头像/摆件 base64 可能把 localStorage 塞爆；降级为只删体积大的图片字段重试一次
    console.warn("[yanzhu] 存储失败，尝试精简后重试", e);
    try {
      const slim = JSON.parse(JSON.stringify(db));
      for (const p of slim.personas || []) {
        if (p.spec?.avatar?.image) p.spec.avatar.image = null;
        if (Array.isArray(p.spec?.decorations)) {
          p.spec.decorations = p.spec.decorations.map((d) => ({ ...d, image: null }));
        }
      }
      localStorage.setItem(DB_KEY, JSON.stringify(slim));
      db = slim;
    } catch {
      console.warn("[yanzhu] 精简后仍无法持久化");
    }
  }
}

function saveRefresh() {
  try {
    localStorage.setItem(REFRESH_KEY, JSON.stringify(refreshTokens));
  } catch {
    /* ignore */
  }
}

// ---- 通用工具 ----
let counter = 0;
export function uid() {
  counter = (counter + 1) % 0xffff;
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}${counter.toString(36)}${rnd}`;
}

export function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

// 本地自然日（YYYY-MM-DD），与后端 user_today 语义一致
export function todayStr() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// 从 UTC 时间戳反算本地自然日（localtime.date_of_utc_ts）
export function dateOfUtcTs(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function nextId(kind) {
  db.seq[kind] = (db.seq[kind] || 0) + 1;
  return db.seq[kind];
}

// ---- 鉴权 ----
function simpleHash(pwd) {
  // 演示级哈希：仅用于本地 mock，不涉及真实安全边界
  let h = 5381;
  const s = `yanzhu::${pwd}`;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `h${(h >>> 0).toString(36)}`;
}

export function hashPassword(pwd) {
  return simpleHash(pwd);
}
export function verifyPassword(pwd, hash) {
  return simpleHash(pwd) === hash;
}

export function issueTokens(userId) {
  const access = `at-${uid()}`;
  const refresh = `rt-${uid()}`;
  accessTokens.set(access, userId);
  refreshTokens[refresh] = userId;
  saveRefresh();
  return { access_token: access, refresh_token: refresh, token_type: "bearer" };
}

export function refreshUser(refreshToken) {
  const userId = refreshTokens[refreshToken];
  if (!userId) return null;
  // 轮换：旧 refresh 作废
  delete refreshTokens[refreshToken];
  saveRefresh();
  return issueTokens(userId);
}

export function userByAccess(accessToken) {
  if (!accessToken) return null;
  const userId = accessTokens.get(accessToken);
  if (!userId) return null;
  return db.users.find((u) => u.id === userId) || null;
}

// ---- 种子：演示账号（demo.py ensure_demo_user）----
export function ensureDemoUser() {
  load();
  const DEMO = { username: "demo", password: "yanzhu2026", quotaGen: 200, quotaChat: 2000, scene: "care" };
  let u = db.users.find((x) => x.username === DEMO.username);
  if (!u) {
    u = {
      id: uid(),
      username: DEMO.username,
      password_hash: hashPassword(DEMO.password),
      quota_gen_daily: DEMO.quotaGen,
      quota_chat_daily: DEMO.quotaChat,
      quota_gen_used: 0,
      quota_chat_used: 0,
      quota_reset_at: todayStr(),
      created_at: nowIso(),
      primary_scene: DEMO.scene,
      scene_changed_at: nowIso(),
      tone_json: "{}",
      primary_persona_id: null,
    };
    db.users.push(u);
  } else {
    u.quota_gen_daily = DEMO.quotaGen;
    u.quota_chat_daily = DEMO.quotaChat;
  }
  save();
  return u;
}

export function resetQuotaIfNewDay(user) {
  if (user.quota_reset_at !== todayStr()) {
    user.quota_gen_used = 0;
    user.quota_chat_used = 0;
    user.quota_reset_at = todayStr();
    save();
  }
  return user;
}

export function consumeQuota(user, kind) {
  resetQuotaIfNewDay(user);
  if (kind === "gen") user.quota_gen_used += 1;
  else user.quota_chat_used += 1;
  save();
}

export function quotaExceeded(user, kind) {
  resetQuotaIfNewDay(user);
  const daily = kind === "gen" ? user.quota_gen_daily : user.quota_chat_daily;
  const used = kind === "gen" ? user.quota_gen_used : user.quota_chat_used;
  return used >= daily;
}

export function logLlmCall(userId, purpose, adapter, model, latencyMs, status, error = "") {
  db.llm_calls.push({
    id: nextId("llm"), user_id: userId, purpose, adapter, model, latency_ms: latencyMs,
    status, error, created_at: nowIso(),
  });
  // 只保留最近 400 条，避免无限增长
  if (db.llm_calls.length > 400) db.llm_calls = db.llm_calls.slice(-400);
  save();
}

export function getDb() {
  return load();
}
