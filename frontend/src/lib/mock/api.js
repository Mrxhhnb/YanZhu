// standalone 模式的 API 路由 + SSE 事件流模拟。
// 复刻 backend/app/routers/*.py 的契约；调用方为 lib/api.js（request / streamSSE）。

import {
  ensureDemoUser, getDb, save, nowIso, todayStr, dateOfUtcTs, nextId, uid,
  issueTokens, refreshUser, userByAccess, hashPassword, verifyPassword,
  consumeQuota, quotaExceeded, logLlmCall,
} from "./store.js";
import {
  SKELETONS, SKELETON_NAMES, SKELETON_PRESETS, PRESET_BY_ID, DEFAULT_PRESET_ID, AGENT_STEPS,
} from "./data.js";
import {
  normalizeBrief, enrichBrief, sceneOf, getPreset, hasScene,
  pickSkeleton, rulePlan, scan, redactPii, guardSpec, injectSafety, specText,
  engineerSpec, normalizeCopyTheme, fallbackSpec,
  retrieve, buildQuery, formatForPrompt, knowledgeStats,
  fallbackQuestions, autoTitle, extractFact,
  petStage, petDict, petClause, petCalendar, memoryClause, petMoodFromText,
  decorate, wantsUnchangedTheme, stickerFromRequest,
  fallbackPatch, validatePatch, renderPreview,
  mockReply, toneClause, mbtiOf, MBTI_STYLES,
} from "./logic.js";
import { runAgentReply, generateWithLlm } from "../agent/index.js";

// ============ 基础工具 ============
function ApiError(status, code, message, extra) {
  const e = new Error(message || code || "HTTP_ERROR");
  e.status = status;
  e.code = code || "HTTP_ERROR";
  e.extra = extra;
  return e;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 随机种子：每次生成流程注入，让「相同限定词」也能随机出不同骨架/名字
function randSeed() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function owns(conn, personaId, userId) {
  return conn.personas.find((p) => p.id === personaId && p.user_id === userId);
}
function ensureActive(persona) {
  if (persona && persona.status === "archived") {
    throw ApiError(409, "PERSONA_ARCHIVED", "这个人格已归档，只能回看历史对话");
  }
}

function avatarOf(spec) {
  const av = spec?.avatar;
  if (av && ["auto", "hidden", "image"].includes(av.mode)) return { mode: av.mode, image: av.image ?? null };
  return { mode: "auto", image: null };
}

function personaSummary(p) {
  return {
    id: p.id,
    name: p.name,
    avatar: avatarOf(p.spec),
    skeleton_id: p.skeleton_id,
    skeleton_name: SKELETON_NAMES[p.skeleton_id] || p.skeleton_id,
    scene_id: p.scene_id,
    scene_name: (PRESET_BY_ID[p.scene_id] || {}).name || "自由创作",
    archived_at: p.status === "archived" ? p.updated_at : null,
    theme: p.theme,
    keywords: p.keywords,
    status: p.status,
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

function personaDetail(conn, personaId, userId) {
  const p = owns(conn, personaId, userId);
  if (!p) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
  const data = personaSummary(p);
  data.spec = p.spec;
  data.brief = p.brief;
  data.keywords = p.keywords;
  return data;
}

function patchPersona(conn, user, personaId, body) {
  const p = owns(conn, personaId, user.id);
  if (!p) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
  ensureActive(p);
  const spec = p.spec || {};
  let touched = false;

  if (body.name) {
    p.name = body.name;
    const oldName = spec.name || "";
    let prompt = spec.system_prompt || "";
    if (oldName && oldName !== body.name) prompt = prompt.split(oldName).join(body.name);
    if (!prompt.includes(body.name)) prompt = `你的名字是${body.name}。` + prompt;
    spec.name = body.name;
    spec.system_prompt = prompt.slice(0, 1500);
    touched = true;
  }

  let theme = body.theme;
  if (body.skeleton_id && !theme) {
    const preset = SKELETON_PRESETS[body.skeleton_id];
    if (preset) {
      theme = preset.theme;
      const pageCopy = spec.page_copy || {};
      pageCopy.input_placeholder = preset.placeholder;
      spec.page_copy = pageCopy;
    }
  }
  if (body.skeleton_id) {
    p.skeleton_id = body.skeleton_id;
    spec.skeleton_id = body.skeleton_id;
    touched = true;
  }
  if (theme) {
    p.theme = theme;
    spec.theme = theme;
    touched = true;
  }
  if (body.avatar != null) {
    spec.avatar = body.avatar;
    touched = true;
  }
  if (body.decorations != null) {
    spec.decorations = body.decorations;
    touched = true;
  }
  if (body.pet_ui != null) {
    spec.pet_ui = body.pet_ui;
    touched = true;
  }
  if (body.extra_prompt != null) {
    const oldBlock = spec.extra_prompt_block || "";
    let prompt = spec.system_prompt || "";
    if (oldBlock && prompt.includes(oldBlock)) prompt = prompt.replace(oldBlock, "");
    const extra = String(body.extra_prompt).trim();
    const block = extra ? `【补充人格设定】${extra}` : "";
    if (block) prompt = `${prompt.trim()}\n${block}`.trim().slice(0, 1500);
    else prompt = prompt.trim();
    spec.extra_prompt = extra;
    spec.extra_prompt_block = block;
    spec.system_prompt = prompt;
    touched = true;
  }

  if (touched) {
    p.spec = spec;
    p.updated_at = nowIso();
  }
  if (body.set_primary) {
    user.primary_persona_id = personaId;
  }
  save();
  return personaDetail(conn, personaId, user.id);
}

// ============ 场景 / 用户视图（scenes.py）============
function toneOf(user) {
  let raw = {};
  try { raw = JSON.parse(user.tone_json || "{}"); } catch { raw = {}; }
  return { calm: !!raw.calm, brief: !!raw.brief, no_exclaim: !!raw.no_exclaim };
}

function isDemo(user) {
  return user.username === "demo";
}
function sceneOfUser(user) {
  return user.primary_scene || DEFAULT_PRESET_ID;
}
function nextSwitchAt(user) {
  if (isDemo(user)) return null;
  if (!user.scene_changed_at) return null;
  const changed = new Date(user.scene_changed_at);
  const next = new Date(changed.getTime() + 30 * 86400000);
  return next.toISOString().replace(/\.\d{3}Z$/, "+00:00");
}
function canSwitch(user) {
  const nxt = nextSwitchAt(user);
  if (!nxt) return true;
  return Date.now() >= new Date(nxt).getTime();
}
function undoState(conn, user) {
  if (isDemo(user)) return { can_undo: false, undo_from: null, undo_until: null };
  const row = [...conn.scene_switches]
    .filter((s) => s.user_id === user.id && !s.undone_at)
    .sort((a, b) => (a.switched_at < b.switched_at ? 1 : -1))[0];
  if (!row || row.to_scene !== sceneOfUser(user)) return { can_undo: false, undo_from: null, undo_until: null };
  const until = new Date(new Date(row.switched_at).getTime() + 24 * 3600000);
  if (Date.now() >= until.getTime()) return { can_undo: false, undo_from: null, undo_until: null };
  return { can_undo: true, undo_from: row.from_scene, undo_until: until.toISOString().replace(/\.\d{3}Z$/, "+00:00") };
}
function sceneProfile(conn, user) {
  const sceneId = sceneOfUser(user);
  return {
    primary_scene: user.primary_scene,
    scene_id: sceneId,
    scene_name: (PRESET_BY_ID[sceneId] || {}).name || "",
    scene_chosen: !!user.primary_scene,
    can_switch: canSwitch(user),
    next_switch_at: nextSwitchAt(user),
    is_demo: isDemo(user),
    cooldown_days: 30,
    ...undoState(conn, user),
  };
}

function ensurePrimaryPersona(conn, user) {
  if (user.primary_persona_id) return user.primary_persona_id;
  const row = conn.personas
    .filter((p) => p.user_id === user.id && p.status !== "archived")
    .sort((a, b) => (a.created_at > b.created_at ? 1 : -1))[0];
  if (!row) return null;
  user.primary_persona_id = row.id;
  save();
  return row.id;
}

// ============ 语气 ============
function updateTone(conn, user, patch) {
  const tone = toneOf(user);
  for (const k of ["calm", "brief", "no_exclaim"]) {
    if (patch[k] != null) tone[k] = !!patch[k];
  }
  user.tone_json = JSON.stringify(tone);
  save();
  return tone;
}

// ============ 宠物（pets.py / routers/pets.py）============
function loadPet(conn, personaId) {
  return conn.pets.find((p) => p.persona_id === personaId) || null;
}
function ensurePet(conn, personaId, userId) {
  let row = loadPet(conn, personaId);
  if (row) return row;
  const now = nowIso();
  row = {
    persona_id: personaId, user_id: userId, name: "团子", species: "猫",
    mood: "quiet", energy: 70, streak: 0, best_streak: 0,
    last_fed_at: null, last_checkin: null, created_at: now, updated_at: now,
  };
  conn.pets.push(row);
  save();
  return row;
}
function recordCheckin(conn, personaId, userId) {
  const row = ensurePet(conn, personaId, userId);
  const today = todayStr();
  if (dateOfUtcTs(row.last_checkin) === today) return { row, checked_in: false, recalled: false, missed_days: 0 };
  const last = dateOfUtcTs(row.last_checkin);
  const gap = last ? Math.round((new Date(today) - new Date(last)) / 86400000) : 999;
  const streak = gap <= 1 ? row.streak + 1 : 1;
  const recalled = gap >= 2 && row.streak > 0;
  const best = Math.max(streak, row.best_streak || 0);
  const now = nowIso();
  row.streak = streak;
  row.best_streak = best;
  row.last_checkin = now;
  row.mood = recalled || gap <= 1 ? "happy" : row.mood;
  row.updated_at = now;
  if (!conn.pet_checkins.some((c) => c.persona_id === personaId && c.checkin_date === today)) {
    conn.pet_checkins.push({ persona_id: personaId, checkin_date: today, created_at: now });
  }
  save();
  return { row, checked_in: true, recalled, missed_days: recalled ? gap - 1 : 0 };
}
// 团子的心情由对话自动生成：用户聊什么情绪，它就有什么反应（不再由用户手选）
function applyPetMood(conn, personaId, userText) {
  const mood = petMoodFromText(userText);
  if (!mood) return;
  const row = conn.pets.find((p) => p.persona_id === personaId);
  if (!row) return;
  row.mood = mood;
  // 情绪事件也微微影响活力：开心+2，低落-2，其余不动
  if (mood === "happy") row.energy = Math.min(100, (row.energy || 70) + 2);
  if (mood === "missing") row.energy = Math.max(20, (row.energy || 70) - 2);
  row.updated_at = nowIso();
}

function petPayload(conn, personaId, extra = {}) {  const row = loadPet(conn, personaId);
  const data = row ? petDict(row) : {};
  data.prompt_clause = petClause(row);
  data.calendar = petCalendar(conn.pet_checkins.filter((c) => c.persona_id === personaId));
  // 全部签到日期：前端翻看任意年月的月历时本地计算
  data.checkin_dates = conn.pet_checkins.filter((c) => c.persona_id === personaId).map((c) => c.checkin_date);
  return { ...data, ...extra };
}

// ============ 记忆（memory.py）============
function listFacts(conn, personaId) {
  return conn.persona_memories
    .filter((m) => m.persona_id === personaId)
    .sort((a, b) => a.id - b.id)
    .map((m) => ({ id: m.id, fact: m.fact, created_at: m.created_at }));
}
function recordFact(conn, personaId, userText) {
  const fact = extractFact(userText);
  if (!fact) return false;
  if (conn.persona_memories.some((m) => m.persona_id === personaId && m.fact === fact)) return false;
  conn.persona_memories.push({ id: nextId("memory"), persona_id: personaId, fact, created_at: nowIso() });
  const rows = conn.persona_memories.filter((m) => m.persona_id === personaId).sort((a, b) => a.id - b.id);
  if (rows.length > 10) {
    for (const r of rows.slice(0, rows.length - 10)) {
      const i = conn.persona_memories.indexOf(r);
      if (i >= 0) conn.persona_memories.splice(i, 1);
    }
  }
  save();
  return true;
}

// ============ 私有语料（private_corpus.py 简版）============
const _HEADING = /^#{1,4}\s+(.+)$/gm;
function splitMarkdown(text) {
  const clean = (text || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const chunks = [];
  const matches = [...clean.matchAll(_HEADING)];
  if (matches.length) {
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const end = i + 1 < matches.length ? matches[i + 1].index : clean.length;
      const body = clean.slice(m.index + m[0].length, end).trim();
      if (body) chunks.push([m[1].trim().slice(0, 40), body.slice(0, 20000)]);
    }
  } else {
    for (const block of clean.split(/\n\s*\n/)) {
      const b = block.trim();
      if (b) chunks.push([b.split("\n", 1)[0].slice(0, 40), b.slice(0, 20000)]);
    }
  }
  let digest = 0;
  for (const ch of clean) digest = ((digest << 5) - digest + ch.codePointAt(0)) | 0;
  return chunks.slice(0, 50).map(([title, body], i) => ({
    id: `private-${Math.abs(digest).toString(16)}-${i}`,
    title,
    text: body,
    tags: ["私有语料", title],
  }));
}
function privateEntriesOf(conn, userId) {
  const out = [];
  for (const r of conn.user_corpus.filter((c) => c.user_id === userId)) {
    out.push(...splitMarkdown(r.content));
  }
  return out;
}

// ============ 导入复刻（import_spec.py）============
function extractSpec(raw) {
  const text = (raw || "").trim();
  if (!text || text.length > 2000000) throw ApiError(400, "IMPORT_TOO_LARGE", "文件为空或超过 2MB，无法复刻");
  let data;
  if (text.startsWith("{")) {
    try { data = JSON.parse(text); } catch { throw ApiError(400, "IMPORT_PARSE_FAILED", "JSON 解析失败，请检查文件内容"); }
  } else {
    if (!text.includes("<") || !text.includes(">")) throw ApiError(400, "IMPORT_PARSE_FAILED", "这不是导出的 HTML 页面");
    const m = /<script[^>]*\bid=["']yanzhu-spec["'][^>]*>([\s\S]*?)<\/script\s*>/i.exec(text);
    if (!m) throw ApiError(400, "IMPORT_NO_SPEC", "这个 HTML 里没有找到言筑 spec，无法复刻");
    try { data = JSON.parse(m[1].trim()); } catch { throw ApiError(400, "IMPORT_PARSE_FAILED", "页面里的 spec 已损坏，无法复刻"); }
  }
  if (!data || typeof data !== "object") throw ApiError(400, "IMPORT_PARSE_FAILED", "spec 格式不正确");
  return data;
}
function sanitizeSpec(rawSpec, sceneId, safetyLevel) {
  const piiHits = [];
  const dropped = [];
  const out = { ...rawSpec };
  for (const key of ["avatar", "decorations", "pet_ui", "extra_prompt", "extra_prompt_block", "memories"]) {
    if (key in out) { dropped.push(key); delete out[key]; }
  }
  const scrub = (v) => {
    const { out: cleaned, hits } = redactPii(v);
    piiHits.push(...hits);
    return cleaned;
  };
  for (const key of ["system_prompt", "opening_message"]) {
    if (key in out) out[key] = scrub(String(out[key] || ""));
  }
  if (out.page_copy && typeof out.page_copy === "object") {
    for (const key of ["title", "greeting", "input_placeholder"]) {
      if (key in out.page_copy) out.page_copy[key] = scrub(String(out.page_copy[key] || ""));
    }
  }
  let prompt = String(out.system_prompt || "");
  if (prompt.includes("【安全边界·必须遵守】")) {
    prompt = prompt.split("【安全边界·必须遵守】", 1)[0].trimEnd();
    dropped.push("source_safety");
  }
  out.system_prompt = prompt;
  delete out.id; delete out.user_id; delete out.created_at; delete out.updated_at;
  const name = String(out.name || "").trim();
  if (!name || name.length > 20) out.name = "复刻的朋友";
  if (String(out.system_prompt || "").length < 20) {
    out.system_prompt = `你是${out.name}，一个温和、认真倾听的人。用自然的短句回应，不承认自己是 AI，不跳出人设。`;
  }
  if (!String(out.opening_message || "").trim()) out.opening_message = `你好，我是${out.name}。今天想聊点什么？`;
  if (!out.page_copy || typeof out.page_copy !== "object") out.page_copy = {};
  const pageFallback = {
    title: `${out.name}的对话框`,
    greeting: `你好，我是${out.name}`,
    input_placeholder: "说点什么吧…",
  };
  for (const [k, fb] of Object.entries(pageFallback)) {
    if (!String(out.page_copy[k] || "").trim()) out.page_copy[k] = fb;
  }
  const spec = injectSafety(out, safetyLevel, sceneId);
  const report = {
    pii_redacted: [...new Set(piiHits)].sort(),
    dropped_fields: [...new Set(dropped)].sort(),
    safety_reinjected_for_scene: sceneId,
  };
  return { spec, report };
}

// ============ 语气 ============
function composeSystemPrompt(conn, persona, user) {
  const spec = persona.spec;
  const pieces = [spec.system_prompt];
  const facts = listFacts(conn, persona.id);
  const mem = memoryClause(facts);
  if (mem) pieces.push(mem);
  const pet = petClause(loadPet(conn, persona.id));
  if (pet) pieces.push(pet);
  const tone = toneOf(user);
  if (tone.calm || tone.brief || tone.no_exclaim) {
    const clause = toneClause(tone);
    if (clause) pieces.push(clause);
  }
  return pieces.join("\n");
}

// ============ 聊天 SSE（chat.py _reply_events）============
function buildChatMessages(conn, conversationId, persona, user, limit = 20) {
  const history = conn.messages
    .filter((m) => m.conversation_id === conversationId)
    .sort((a, b) => b.id - a.id)
    .slice(0, limit);
  const messages = [{ role: "system", content: composeSystemPrompt(conn, persona, user) }];
  for (const h of history.reverse()) messages.push({ role: h.role, content: h.content });
  return messages;
}

// 「建议吧 / 找人说话呢」两分支识别：短句且命中关键词时切换会话的对话模式，
// 之后每轮沿用该模式，直到用户再次点另一个分支按钮。
function detectBranch(text) {
  const t = String(text || "").trim();
  if (t.length <= 10 && /建议/.test(t)) return "advice";
  if (t.length <= 12 && /找人说话|说说话|倾诉|陪我聊|聊聊天|想聊天/.test(t)) return "companion";
  return null;
}

async function* replyStreamEvents(conn, conversationId, user, persona, lastUser, variant) {
  const spec = persona.spec;
  const name = spec.name || "伙伴";
  const skeletonId = persona.skeleton_id || "minimal";
  // 对话上文：最后一条是刚写入的 lastUser（stream）或被删掉的旧回复（regenerate），去掉它再取最近几轮。
  const history = conn.messages
    .filter((m) => m.conversation_id === conversationId)
    .sort((a, b) => a.id - b.id)
    .slice(0, -1)
    .slice(-8);
  const mbti = persona.spec?.mbti && MBTI_STYLES[persona.spec.mbti]
    ? { type: persona.spec.mbti, ...MBTI_STYLES[persona.spec.mbti] }
    : mbtiOf(persona.keywords?.tags || [], persona.keywords?.free_text || "");

  // 对话分支模式：用户点「建议吧 / 找人说话呢」后设置，后续每轮沿用直到再次切换
  const convRow = conn.conversations.find((c) => c.id === conversationId);
  const branch = detectBranch(lastUser);
  if (branch && convRow) convRow.chat_mode = branch;
  const chatMode = (convRow && convRow.chat_mode) || "companion";

  // 危机兜底：扫用户输入，两种模式都跑，命中即推资源卡
  let report = null;
  try { report = scan(lastUser); } catch { report = null; }
  if (report && report.flags.includes("crisis_expression")) {
    yield { event: "safety_card", data: { resources: report.resources, summary: report.summary } };
  }

  // ===== 模式一：LLM 核心推理基座（本地 LM Studio，经 Python 中转 llm_server.py）=====
  // 智能体组装上下文（角色设定 + 多轮历史 + 分支模式）→ 中转 → LM Studio；
  // LM Studio 没启动 / 模型没加载 / 超时 → 中转返回中文错误 → 浮层提示并回落模拟模式。
  if (variant === 0) {
    yield { event: "agent_step", data: { tool: "llm", tool_cn: "本地模型", input: chatMode === "advice" ? "建议模式" : "倾诉陪伴模式", ok: true, output: "理解与生成中…" } };
    let acc = "";
    let llmError = null;
    const queue = [];
    let streamDone = false;
    const p = generateWithLlm({
      persona,
      history,
      userText: lastUser,
      mode: chatMode,
      onDelta: (d) => queue.push(d),
    })
      .catch((e) => { llmError = e; })
      .finally(() => { streamDone = true; });
    // 队列桥接：把 LLM 的增量回调转成 SSE token 事件（真流式）
    while (!streamDone || queue.length) {
      if (queue.length) {
        const d = queue.shift();
        acc += d;
        yield { event: "token", data: { text: d } };
      } else {
        await sleep(16);
      }
    }
    await p.catch(() => {});
    if (acc.trim()) {
      // 成功（或中途断流但已有部分输出）：直接落库收尾
      const now = nowIso();
      const tokens = Math.max(1, Math.floor(acc.length / 2));
      const msgId = nextId("message");
      conn.messages.push({ id: msgId, conversation_id: conversationId, role: "assistant", content: acc, tokens, created_at: now });
      const conv = conn.conversations.find((c) => c.id === conversationId);
      if (conv) conv.updated_at = now;
      consumeQuota(user, "chat");
      recordCheckin(conn, persona.id, user.id);
      applyPetMood(conn, persona.id, lastUser);
      save();
      yield { event: "done", data: { assistant_message: { id: msgId, role: "assistant", content: acc, tokens, created_at: now }, quota: { chat_used: user.quota_chat_used, chat_daily: user.quota_chat_daily } } };
      yield { event: "suggestions", data: { questions: fallbackQuestions(lastUser).slice(0, 3) } };
      return;
    }
    // 第一个 delta 之前就失败 → 浮层提示原因（LM Studio 没启动 / 模型没加载），落到下面的模拟模式
    if (llmError) {
      const msg = String(llmError.message || llmError);
      yield { event: "agent_step", data: { tool: "llm_offline", tool_cn: "本地模型", input: "LM Studio", ok: false, output: msg.length > 44 ? `${msg.slice(0, 44)}…` : msg } };
      await sleep(150);
    }
  }

  // ===== 模式二：模拟回复模式（LLM 未配置 / 不可用时自动切换）=====
  // 统一智能体：五板块工具全量合并（任何人格都能触发计算/复盘/拆解/翻译……）+ 话题引擎。
  const ag = variant === 0 ? runAgentReply({ text: lastUser, conn, user, mbti, conversationId, persona }) : null;
  const reply = ag ? ag.reply : mockReply({ name, skeletonId, lastUser, variant, history, mbti });

  if (ag) {
    for (const st of ag.steps) {
      yield { event: "agent_step", data: st };
      await sleep(160);
    }
    const toolQs = ag.followups || ["接着聊"];
    yield { event: "suggestions", data: { questions: toolQs.slice(0, 3) } };
  }

  // token 流
  const step = 2;
  for (let i = 0; i < reply.length; i += step) {
    yield { event: "token", data: { text: reply.slice(i, i + step) } };
    await sleep(12);
  }
  const now = nowIso();
  const tokens = Math.max(1, Math.floor(reply.length / 2));
  const msgId = nextId("message");
  conn.messages.push({ id: msgId, conversation_id: conversationId, role: "assistant", content: reply, tokens, created_at: now });
  const conv = conn.conversations.find((c) => c.id === conversationId);
  if (conv) conv.updated_at = now;
  consumeQuota(user, "chat");
  recordCheckin(conn, persona.id, user.id);
  applyPetMood(conn, persona.id, lastUser);
  save();
  const freshQuota = { chat_used: user.quota_chat_used, chat_daily: user.quota_chat_daily };
  yield { event: "done", data: { assistant_message: { id: msgId, role: "assistant", content: reply, tokens, created_at: now }, quota: freshQuota } };
  // Agent 接管时追问按钮已在上面发过（工具相关跟进），不再用聊天式追问覆盖
  if (!ag) yield { event: "suggestions", data: { questions: fallbackQuestions(lastUser).slice(0, 3) } };
}

// ============ 五步 Agent SSE（agent.py / routers/agent.py）============
const TOOL_NAMES = [
  "retrieve_scene_knowledge", "screen_text", "pick_skeleton",
  "plan_generation", "generate_spec", "validate_spec", "repair_spec", "fallback_spec", "generate_code_patch",
];

function shortArgs(args) {
  const out = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (v && typeof v === "object") out[k] = `<${Array.isArray(v) ? "array" : "object"} len=${Array.isArray(v) ? v.length : Object.keys(v).length}>`;
    else if (typeof v === "string" && v.length > 80) out[k] = v.slice(0, 80) + "…";
    else out[k] = v;
  }
  return out;
}

function toolSummary(name, result) {
  if (name === "retrieve_scene_knowledge") {
    return `命中 ${result.count} 条证据：${(result.top_ids || []).join(" / ") || "无"}`;
  }
  if (name === "screen_text") return result.summary || "扫描完成";
  if (name === "pick_skeleton") return `骨架倾向 ${result.picked}（${result.name}）`;
  if (name === "plan_generation") {
    const p = result.plan || {};
    return `规划来源 ${result.source}；语气 ${p.tone || ""}；骨架 ${p.skeleton_hint || ""}`;
  }
  if (name === "generate_spec") {
    const s = result.spec || {};
    return `${result.adapter} 产出 spec：${s.name || ""} / ${s.skeleton_id || ""}`;
  }
  if (name === "validate_spec") {
    const g = result.guard || {};
    return `valid=${result.valid}；边界注入=${result.safety_injected}；${g.summary || ""}`;
  }
  if (name === "fallback_spec") return "已构造确定性兜底 spec，标记 needs_review";
  if (name === "repair_spec") {
    const s = result.spec || {};
    return `定向修复来源 ${result.source}：${s.name || ""} / ${s.skeleton_id || ""}`;
  }
  return "工具调用完成";
}

async function* runAgent(conn, user, brief, userQuery) {
  const scene = sceneOf(brief);
  const level = scene.safety_level || "normal";
  const sceneId = scene.preset_id || null;
  // 本次流程的随机种子：规划与生成共用，保证五步内骨架一致、不同次之间随机
  if (!brief._run_seed) brief._run_seed = randSeed();

  const started = Date.now();
    const trace = [];
    const toolsCalled = [];
    yield { event: "start", data: {
      steps: AGENT_STEPS,
      preset: scene.preset_id || "free",
      safety_level: level,
      engineer_adapter: "mock",
      persona_adapter: "mock",
      tools: TOOL_NAMES,
    } };

    // 1 retrieve
    const t0 = Date.now();
    yield { event: "step", data: { id: "retrieve", name: "检索", tool: "retrieve_scene_knowledge", status: "running", summary: "正在检索场景证据…", elapsed_ms: Date.now() - t0 } };
    await sleep(120);
    const query = buildQuery(brief, userQuery || brief.free_text || "");
    const hits = retrieve(query, 3, scene.preset_id || "free");
    const evidence = hits;
    const retrieveResult = { count: hits.length, top_ids: hits.map((h) => h.id), hits };
    toolsCalled.push("retrieve_scene_knowledge");
    yield { event: "tool", data: { tool: "retrieve_scene_knowledge", args: shortArgs({ query, top_k: 3, preset_id: scene.preset_id || "free" }), summary: toolSummary("retrieve_scene_knowledge", retrieveResult) } };

    const inputText = [userQuery || "", brief.free_text || "", (brief.tags || []).join(" ")].join(" ");
    const inputGuard = scan(inputText, level, sceneId);
    toolsCalled.push("screen_text");
    yield { event: "tool", data: { tool: "screen_text", args: shortArgs({ text: inputText, level, scene: sceneId }), summary: toolSummary("screen_text", inputGuard) } };
    yield { event: "guard", data: { phase: "input", level: inputGuard.level, flags: inputGuard.flags, resources: inputGuard.resources, summary: inputGuard.summary } };
    yield { event: "step", data: { id: "retrieve", name: "检索", tool: "retrieve_scene_knowledge", status: "done", summary: `取回 ${evidence.length} 条证据，输入护栏：${inputGuard.summary}`, elapsed_ms: Date.now() - t0, evidence_ids: evidence.map((h) => h.id) } };
    trace.push({ id: "retrieve", name: "检索", status: "done", summary: `取回 ${evidence.length} 条证据`, elapsed_ms: Date.now() - t0 });

    // 2 plan
    const t1 = Date.now();
    yield { event: "step", data: { id: "plan", name: "规划", tool: "plan_generation", status: "running", summary: "正在规划语气与安全策略…", elapsed_ms: Date.now() - t1 } };
    await sleep(100);
    const sk = pickSkeleton(brief.tags || [], scene.skeleton_hint || "", brief._run_seed || "");
    toolsCalled.push("pick_skeleton");
    yield { event: "tool", data: { tool: "pick_skeleton", args: shortArgs({ tags: brief.tags, hint: scene.skeleton_hint || "" }), summary: toolSummary("pick_skeleton", sk) } };
    const plan = rulePlan(brief, evidence, inputGuard);
    const planResult = { plan, source: "rule", note: "未配置人格模型，使用确定性规划" };
    toolsCalled.push("plan_generation");
    yield { event: "tool", data: { tool: "plan_generation", args: shortArgs({ brief, evidence, guard: inputGuard }), summary: toolSummary("plan_generation", planResult) } };
    plan.skeleton_candidates = sk.candidates;
    yield { event: "step", data: { id: "plan", name: "规划", tool: "plan_generation", status: "done", summary: `规划完成（rule）：${plan.tone}`, elapsed_ms: Date.now() - t1, plan, plan_source: "rule" } };
    trace.push({ id: "plan", name: "规划", status: "done", summary: `规划完成（rule）`, elapsed_ms: Date.now() - t1 });

    // 3 generate
    const t2 = Date.now();
    yield { event: "step", data: { id: "generate", name: "生成", tool: "generate_spec", status: "running", summary: "工程师 AI 正在产出结构化 spec…", elapsed_ms: Date.now() - t2 } };
    await sleep(140);
    let spec = engineerSpec(brief, plan, evidence);
    const genResult = { spec, needs_review: false, adapter: "mock", model: "mock" };
    toolsCalled.push("generate_spec");
    yield { event: "tool", data: { tool: "generate_spec", args: shortArgs({ brief, evidence, plan }), summary: toolSummary("generate_spec", genResult) } };
    yield { event: "step", data: { id: "generate", name: "生成", tool: "generate_spec", status: "done", summary: `spec 已生成：${spec.name} / ${spec.skeleton_id}`, elapsed_ms: Date.now() - t2 } };
    trace.push({ id: "generate", name: "生成", status: "done", summary: `spec 已生成：${spec.name}`, elapsed_ms: Date.now() - t2 });

    // 4 validate
    const t3 = Date.now();
    yield { event: "step", data: { id: "validate", name: "校验", tool: "validate_spec", status: "running", summary: "校验结构并注入安全边界…", elapsed_ms: Date.now() - t3 } };
    await sleep(100);
    let outputGuard = guardSpec(spec, level, sceneId);
    spec = injectSafety(spec, level, sceneId);
    let valid = !outputGuard.blocked;
    const validateResult = { valid, guard: outputGuard, spec, safety_injected: spec.system_prompt.includes("【安全边界"), scene_clause: !!sceneId };
    toolsCalled.push("validate_spec");
    yield { event: "tool", data: { tool: "validate_spec", args: shortArgs({ spec: specText(spec), level, scene: sceneId }), summary: toolSummary("validate_spec", validateResult) } };
    yield { event: "guard", data: { phase: "output", level: outputGuard.level, flags: outputGuard.flags, resources: outputGuard.resources, summary: outputGuard.summary, blocked: outputGuard.blocked } };
    yield { event: "step", data: { id: "validate", name: "校验", tool: "validate_spec", status: "done", summary: validateResult ? `valid=${valid}；边界注入=${validateResult.safety_injected}；${outputGuard.summary}` : "", elapsed_ms: Date.now() - t3, valid, safety_injected: validateResult.safety_injected } };
    trace.push({ id: "validate", name: "校验", status: "done", summary: outputGuard.summary, elapsed_ms: Date.now() - t3 });

    // 5 fallback
    const t4 = Date.now();
    let needsReview = !valid;
    yield { event: "step", data: { id: "fallback", name: "兜底", tool: "fallback_spec", status: "running", summary: needsReview ? "检测到越界，正在构造兜底…" : "检查是否需要兜底…", elapsed_ms: Date.now() - t4 } };
    await sleep(80);
    if (needsReview) {
      spec = injectSafety(fallbackSpec(brief), level, sceneId);
      needsReview = true;
      toolsCalled.push("fallback_spec");
      yield { event: "tool", data: { tool: "fallback_spec", args: shortArgs({ brief, level, scene: sceneId }), summary: toolSummary("fallback_spec", {}) } };
      yield { event: "step", data: { id: "fallback", name: "兜底", tool: "fallback_spec", status: "done", summary: "兜底已启用：确定性 spec + 待复核标记", elapsed_ms: Date.now() - t4, used: true } };
    } else {
      yield { event: "step", data: { id: "fallback", name: "兜底", tool: "fallback_spec", status: "skipped", summary: "兜底未触发（五步链路完整走通）", elapsed_ms: Date.now() - t4, used: false } };
      trace.push({ id: "fallback", name: "兜底", status: "skipped", summary: "兜底未触发", elapsed_ms: Date.now() - t4 });
    }

    yield { event: "result", data: {
      needs_review: needsReview,
      plan,
      plan_source: "rule",
      evidence: formatForPrompt(evidence),
      input_guard: inputGuard,
      output_guard: outputGuard,
      repair_attempted: false,
      repair: { attempted: false, source: null, needs_review: false, note: null },
      trace,
      tools_called: toolsCalled,
      elapsed_ms: Date.now() - started,
    } };

    // 落库
    if (brief.name) spec = { ...spec, name: brief.name };
    spec = normalizeCopyTheme(spec);
    const storedBrief = {
      ...brief,
      preset_id: scene.preset_id || sceneId,
      agent: {
        trace,
        tools_called: toolsCalled,
        plan_source: "rule",
        evidence_ids: evidence.map((h) => h.id),
        guard_flags: outputGuard.flags || [],
        elapsed_ms: Date.now() - started,
      },
    };
    const row = {
      keywords: { tags: brief.tags, free_text: brief.free_text },
      brief: storedBrief,
      status: needsReview ? "needs_review" : "active",
      name: spec.name,
      skeleton_id: spec.skeleton_id,
      spec,
      theme: spec.theme,
    };
    const now = nowIso();
    let persona;
    const target = brief._target_persona_id;
    if (target) {
      persona = owns(conn, target, user.id);
      if (!persona) { yield { event: "error", data: { message: "人格不存在" } }; return; }
      ensureActive(persona);
      Object.assign(persona, row, { updated_at: now });
    } else {
      const pid = uid();
      persona = {
        id: pid, user_id: user.id, scene_id: sceneOfUser(user),
        created_at: now, updated_at: now,
        ...row,
      };
      conn.personas.push(persona);
      if (!user.primary_persona_id) user.primary_persona_id = pid;
    }
    consumeQuota(user, "gen");
    logLlmCall(user.id, "engineer", "mock", "mock", Date.now() - started, needsReview ? "fallback" : "ok", "");
    const detail = personaDetail(conn, persona.id, user.id);
    yield { event: "done", data: {
      persona: detail,
      quota: { gen_used: user.quota_gen_used, gen_daily: user.quota_gen_daily },
      agent: storedBrief.agent,
    } };
}

// ============ 路由 ============
export async function handleRequest(method, path, body, accessToken) {
  const conn = getDb();
  // 拆掉查询串：路由匹配只看 pathname，否则 ?limit=50 会粘在最后一个段上导致匹配失败
  const qIndex = path.indexOf("?");
  const pathname = qIndex >= 0 ? path.slice(0, qIndex) : path;
  const qs = new URLSearchParams(qIndex >= 0 ? path.slice(qIndex + 1) : "");
  const seg = pathname.split("/").filter(Boolean); // e.g. ["auth","me"]
  const head = seg[0];

  // 需要登录的接口统一在这里解析用户
  const authRequired = !(
    (head === "auth" && ["login", "register", "refresh"].includes(seg[1])) ||
    head === "meta"
  );
  let user = null;
  if (authRequired) {
    user = userByAccess(accessToken);
    if (!user) throw ApiError(401, "UNAUTHORIZED", "请先登录");
  }

  // ---- auth ----
  if (head === "auth") {
    const op = seg[1];
    if (op === "login" && method === "POST") {
      // 区分两种失败：用户不存在 / 密码错误，给出不同的提示文案
      const username = String(body.username || "").trim();
      const u = conn.users.find((x) => x.username === username);
      if (!u) throw ApiError(401, "USER_NOT_FOUND", `用户「${username || "　"}」不存在，请先注册或检查用户名`);
      if (!verifyPassword(body.password, u.password_hash)) {
        throw ApiError(401, "PASSWORD_WRONG", "密码错误，请再试一次");
      }
      return { status: 200, data: issueTokens(u.id) };
    }
    if (op === "register" && method === "POST") {
      // 注册上限 1000 人：满员后不再允许新用户注册
      if (conn.users.length >= 1000) {
        throw ApiError(403, "REGISTER_FULL", "注册人数已达上限（1000 人），暂时无法接受新用户");
      }
      // 用户名留空 → 按注册顺序自动编号：1、2、3……直到 1000
      let username = String(body.username || "").trim();
      const password = String(body.password || "");
      if (!username) {
        const used = new Set(conn.users.map((x) => x.username));
        let n = 1;
        while (used.has(String(n)) && n <= 1000) n += 1;
        username = String(n);
      }
      if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{1,20}$/.test(username)) throw ApiError(400, "INVALID_USERNAME", "用户名需为 1-20 位字母数字下划线或中文（留空则自动编号）");
      if (password.length < 6 || password.length > 64) throw ApiError(400, "INVALID_PASSWORD", "密码需 6-64 位");
      if (conn.users.some((x) => x.username === username)) throw ApiError(409, "USERNAME_TAKEN", `用户名「${username}」已被注册，换一个或留空自动编号`);
      const u = {
        id: uid(), username, password_hash: hashPassword(password),
        quota_gen_daily: 20, quota_chat_daily: 100,
        quota_gen_used: 0, quota_chat_used: 0, quota_reset_at: todayStr(),
        created_at: nowIso(), primary_scene: null, scene_changed_at: null,
        tone_json: "{}", primary_persona_id: null,
      };
      conn.users.push(u);
      save();
      return { status: 201, data: { ...issueTokens(u.id), username: u.username } };
    }
    if (op === "refresh" && method === "POST") {
      const tokens = refreshUser(body.refresh_token);
      if (!tokens) throw ApiError(401, "INVALID_REFRESH", "刷新令牌无效或已过期");
      return { status: 200, data: tokens };
    }
    if (op === "me" && method === "GET") {
      return { status: 200, data: {
        id: user.id, username: user.username,
        quota_gen_daily: user.quota_gen_daily, quota_chat_daily: user.quota_chat_daily,
        quota_gen_used: user.quota_gen_used, quota_chat_used: user.quota_chat_used,
        quota_reset_at: user.quota_reset_at, created_at: user.created_at,
        ...sceneProfile(conn, user),
        tone: toneOf(user),
        primary_persona_id: ensurePrimaryPersona(conn, user),
      } };
    }
    if (op === "scene" && method === "POST") return { status: 200, data: chooseScene(conn, user, body.scene, body.confirm) };
    if (op === "scene" && seg[2] === "undo" && method === "POST") return { status: 200, data: undoScene(conn, user) };
    if (op === "usage" && method === "GET") return { status: 200, data: usageStats(conn, user) };
    if (op === "tone" && method === "PATCH") return { status: 200, data: { tone: updateTone(conn, user, body) } };
  }

  // ---- meta（公开）----
  if (head === "meta") {
    const op = seg[1];
    if (op === "skeletons") {
      return { status: 200, data: { items: SKELETONS.map((s) => ({ ...s, theme: SKELETON_PRESETS[s.id].theme, placeholder: SKELETON_PRESETS[s.id].placeholder })) } };
    }
    if (op === "presets") {
      return { status: 200, data: { default: DEFAULT_PRESET_ID, items: PRESET_BY_ID ? Object.values(PRESET_BY_ID).map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== "retrieve_anchors"))) : [] } };
    }
    if (op === "demo-account") {
      return { status: 200, data: { enabled: true, username: "demo", password: "yanzhu2026", note: "演示账号，配额已调高，可直接登录体验" } };
    }
    if (op === "tools") {
      return { status: 200, data: { protocol: "MCP-style tool descriptors / JSON Schema", count: TOOL_NAMES.length, tools: TOOL_NAMES.map((t) => ({ name: t, description: "确定性工具", inputSchema: { type: "object", properties: {} } })) } };
    }
    if (op === "knowledge") {
      const out = { stats: knowledgeStats() };
      return { status: 200, data: out };
    }
  }

  // ---- personas ----
  if (head === "personas") {
    // GET /personas?scope=
    if (seg.length === 1 && method === "GET") {
      const scope = qs.get("scope") || "active";
      if (scope !== "active" && scope !== "archived") throw ApiError(400, "INVALID_SCOPE", "scope 只能是 active 或 archived");
      const primary = user.primary_persona_id;
      const archived = conn.personas.filter((p) => p.user_id === user.id && p.status === "archived");
      const active = conn.personas.filter((p) => p.user_id === user.id && p.status !== "archived");
      const rows = scope === "archived"
        ? archived.slice().sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
        : active.slice().sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
      const items = rows.map(personaSummary);
      for (const it of items) it.is_primary = scope === "active" && it.id === primary;
      return { status: 200, data: { items, scope, primary_persona_id: primary, active_count: active.length, archived_count: archived.length } };
    }
    // POST /personas
    if (seg.length === 1 && method === "POST") {
      if (quotaExceeded(user, "gen")) throw ApiError(429, "QUOTA_EXCEEDED", "今日生成次数已用尽，明天再来吧");
      if (!(body.tags || []).length && !String(body.free_text || "").trim()) throw ApiError(400, "EMPTY_BRIEF", "请至少选择一个标签或填写描述");
      const sceneId = sceneOfUser(user);
      const brief = enrichBrief(normalizeBrief(body.tags, body.free_text, body.name), sceneId);
      brief._run_seed = randSeed();
      let spec = engineerSpec(brief, null, null);
      if (brief.name) spec = { ...spec, name: brief.name };
      if (hasScene(sceneId)) {
        spec = injectSafety(spec, (brief.scene || {}).safety_level || "normal", sceneId);
      }
      spec = normalizeCopyTheme(spec);
      const now = nowIso();
      const pid = uid();
      const persona = {
        id: pid, user_id: user.id, name: spec.name,
        keywords: { tags: brief.tags, free_text: brief.free_text },
        brief, spec, skeleton_id: spec.skeleton_id, theme: spec.theme,
        status: "active", scene_id: sceneId, created_at: now, updated_at: now,
      };
      conn.personas.push(persona);
      consumeQuota(user, "gen");
      if (!user.primary_persona_id) user.primary_persona_id = pid;
      save();
      return { status: 201, data: personaDetail(conn, pid, user.id) };
    }

    const personaId = seg[1];
    // GET /personas/:id
    if (seg.length === 2 && method === "GET") {
      return { status: 200, data: personaDetail(conn, personaId, user.id) };
    }
    // PATCH /personas/:id
    if (seg.length === 2 && method === "PATCH") {
      return { status: 200, data: patchPersona(conn, user, personaId, body) };
    }
    // DELETE /personas/:id
    if (seg.length === 2 && method === "DELETE") {
      const p = owns(conn, personaId, user.id);
      if (!p) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
      const convIds = conn.conversations.filter((c) => c.persona_id === personaId).map((c) => c.id);
      conn.messages = conn.messages.filter((m) => !convIds.includes(m.conversation_id));
      conn.conversations = conn.conversations.filter((c) => c.persona_id !== personaId);
      conn.personas = conn.personas.filter((x) => x.id !== personaId);
      if (user.primary_persona_id === personaId) {
        const nxt = conn.personas.filter((x) => x.user_id === user.id && x.status !== "archived").sort((a, b) => (a.created_at > b.created_at ? 1 : -1))[0];
        user.primary_persona_id = nxt ? nxt.id : null;
      }
      save();
      return { status: 204, data: null };
    }
    // POST /personas/:id/regenerate
    if (seg[2] === "regenerate" && method === "POST") {
      const p = owns(conn, personaId, user.id);
      if (!p) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
      ensureActive(p);
      if (quotaExceeded(user, "gen")) throw ApiError(429, "QUOTA_EXCEEDED", "今日生成次数已用尽");
      const sceneId = sceneOfUser(user);
      const brief = enrichBrief(normalizeBrief(body.tags, body.free_text, body.name), sceneId);
      brief._run_seed = randSeed();
      let spec = engineerSpec(brief, null, null);
      if (brief.name) spec = { ...spec, name: brief.name };
      if (hasScene(sceneId)) spec = injectSafety(spec, (brief.scene || {}).safety_level || "normal", sceneId);
      spec = normalizeCopyTheme(spec);
      Object.assign(p, {
        name: spec.name, keywords: { tags: brief.tags, free_text: brief.free_text },
        brief, spec, skeleton_id: spec.skeleton_id, theme: spec.theme, updated_at: nowIso(),
      });
      consumeQuota(user, "gen");
      save();
      return { status: 200, data: personaDetail(conn, personaId, user.id) };
    }
    // GET/PATCH /personas/:id/pet, POST /personas/:id/pet/checkin
    if (seg[2] === "pet") {
      if (!owns(conn, personaId, user.id)) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
      if (seg[3] === "checkin" && method === "POST") {
        const r = recordCheckin(conn, personaId, user.id);
        return { status: 200, data: petPayload(conn, personaId, { checked_in: r.checked_in, recalled: r.recalled, missed_days: r.missed_days }) };
      }
      if (method === "GET") {
        ensurePet(conn, personaId, user.id);
        return { status: 200, data: petPayload(conn, personaId) };
      }
      if (method === "PATCH") {
        const row = ensurePet(conn, personaId, user.id);
        for (const key of ["name", "species", "mood", "energy", "streak"]) {
          if (body[key] != null) {
            row[key] = body[key];
            if (key === "streak") row.best_streak = Math.max(body[key], row.best_streak || 0);
          }
        }
        if (body.feed) {
          row.energy = Math.min(100, row.energy + 25);
          row.last_fed_at = nowIso();
          if (body.mood == null) row.mood = "happy";
        }
        row.updated_at = nowIso();
        save();
        return { status: 200, data: petPayload(conn, personaId) };
      }
    }
    // GET /personas/:id/memories, DELETE /personas/:id/memories/:fid
    if (seg[2] === "memories") {
      if (!owns(conn, personaId, user.id)) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
      if (method === "GET") {
        const items = listFacts(conn, personaId);
        return { status: 200, data: { items, count: items.length } };
      }
      if (seg[3] && method === "DELETE") {
        const fid = Number(seg[3]);
        const i = conn.persona_memories.findIndex((m) => m.persona_id === personaId && m.id === fid);
        if (i < 0) throw ApiError(404, "MEMORY_NOT_FOUND", "这条记忆不存在");
        conn.persona_memories.splice(i, 1);
        save();
        return { status: 204, data: null };
      }
    }
    // GET/POST /personas/:id/conversations
    if (seg[2] === "conversations") {
      const persona = owns(conn, personaId, user.id);
      if (!persona) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
      if (method === "GET") {
        const rows = conn.conversations.filter((c) => c.user_id === user.id && c.persona_id === personaId).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
        return { status: 200, data: { items: rows.map((r) => ({ id: r.id, title: r.title, created_at: r.created_at, updated_at: r.updated_at })) } };
      }
      if (method === "POST") {
        ensureActive(persona);
        const cid = uid();
        const now = nowIso();
        const title = String(body.title || "").trim() || "新会话";
        conn.conversations.push({ id: cid, persona_id: personaId, user_id: user.id, title, created_at: now, updated_at: now });
        conn.messages.push({ id: nextId("message"), conversation_id: cid, role: "assistant", content: persona.spec.opening_message, tokens: 0, created_at: now });
        save();
        return { status: 201, data: { id: cid, title, created_at: now, updated_at: now } };
      }
    }
  }

  // ---- conversations ----
  if (head === "conversations") {
    const convId = seg[1];
    const conv = conn.conversations.find((c) => c.id === convId && c.user_id === user.id);
    if (!conv) throw ApiError(404, "CONVERSATION_NOT_FOUND", "会话不存在");
    // DELETE /conversations/:id
    if (seg.length === 2 && method === "DELETE") {
      conn.messages = conn.messages.filter((m) => m.conversation_id !== convId);
      conn.conversations = conn.conversations.filter((c) => c.id !== convId);
      save();
      return { status: 204, data: null };
    }
    // GET /conversations/:id/messages
    if (seg[2] === "messages" && seg.length === 3 && method === "GET") {
      const limit = Math.min(100, Math.max(1, Number(qs.get("limit")) || 50));
      const rows = conn.messages.filter((m) => m.conversation_id === convId).sort((a, b) => b.id - a.id).slice(0, limit);
      return { status: 200, data: { items: rows.reverse().map((r) => ({ id: r.id, role: r.role, content: r.content, tokens: r.tokens, created_at: r.created_at })) } };
    }
    // POST /conversations/:id/messages (非流式)
    if (seg[2] === "messages" && seg.length === 3 && method === "POST") {
      const persona = owns(conn, conv.persona_id, user.id);
      ensureActive(persona);
      if (quotaExceeded(user, "chat")) throw ApiError(429, "QUOTA_EXCEEDED", "今日对话次数已用尽，明天再聊吧");
      const now = nowIso();
      const umId = nextId("message");
      conn.messages.push({ id: umId, conversation_id: convId, role: "user", content: body.content, tokens: 0, created_at: now });
      const userMsg = { id: umId, role: "user", content: body.content, tokens: 0, created_at: now };
      const title = applyAutoTitle(conn, conv, body.content);
      recordFact(conn, conv.persona_id, body.content);
      const name = persona.spec.name || "伙伴";
      const history = conn.messages
        .filter((m) => m.conversation_id === convId)
        .sort((a, b) => a.id - b.id)
        .slice(0, -1)
        .slice(-8);
      const mbti = persona.spec?.mbti && MBTI_STYLES[persona.spec.mbti]
        ? { type: persona.spec.mbti, ...MBTI_STYLES[persona.spec.mbti] }
        : mbtiOf(persona.keywords?.tags || [], persona.keywords?.free_text || "");
      // LLM 核心基座优先：提交上下文给本地模型（经 Python 中转）；失败 → 模拟模式
      const convRow = conn.conversations.find((c) => c.id === convId);
      const branch = detectBranch(body.content);
      if (branch && convRow) convRow.chat_mode = branch;
      const chatMode = (convRow && convRow.chat_mode) || "companion";
      let reply = null;
      let ag = null;
      try {
        reply = await generateWithLlm({ persona, history, userText: body.content, mode: chatMode });
      } catch {
        reply = null; // LM Studio 不可用，自动切换模拟回复
      }
      if (reply === null) {
        ag = runAgentReply({ text: body.content, conn, user, mbti, conversationId: convId, persona });
        reply = ag ? ag.reply : mockReply({ name, skeletonId: persona.skeleton_id, lastUser: body.content, variant: 0, history, mbti });
      }
      const now2 = nowIso();
      const amId = nextId("message");
      conn.messages.push({ id: amId, conversation_id: convId, role: "assistant", content: reply, tokens: Math.max(1, Math.floor(reply.length / 2)), created_at: now2 });
      conv.updated_at = now2;
      consumeQuota(user, "chat");
      recordCheckin(conn, conv.persona_id, user.id);
      applyPetMood(conn, conv.persona_id, body.content);
      save();
      return { status: 200, data: {
        user_message: userMsg, title,
        assistant_message: { id: amId, role: "assistant", content: reply, tokens: Math.max(1, Math.floor(reply.length / 2)), created_at: now2, ...(ag ? { tools: ag.steps } : {}) },
      } };
    }
  }

  // ---- decorate ----
  if (head === "decorate" && method === "POST") {
    const result = decorate(body);
    logLlmCall(user.id, "decorate", "mock", "mock", 0, "ok");
    return { status: 200, data: result };
  }

  // ---- codegen ----
  if (head === "codegen") {
    const op = seg[1];
    const personaId = qs.get("persona_id") || body?.persona_id;
    if (op === "build" && method === "POST") {
      if (quotaExceeded(user, "gen")) throw ApiError(429, "QUOTA_EXCEEDED", "今日生成次数已用尽");
      const persona = owns(conn, personaId, user.id);
      if (!persona) throw ApiError(404, "PERSONA_NOT_FOUND", "人格不存在");
      ensureActive(persona);
      const patch = fallbackPatch(persona.spec);
      const { valid, report } = validatePatch(patch);
      const versionId = uid();
      const now = nowIso();
      conn.code_versions.push({
        id: versionId, user_id: user.id, persona_id: personaId,
        title: patch.title, summary: patch.summary, patch, report,
        model: "mock", status: "draft", created_at: now,
      });
      consumeQuota(user, "gen");
      logLlmCall(user.id, "codegen", "mock", "mock", 0, "fallback");
      save();
      return { status: 200, data: { version_id: versionId, needs_review: true, report, model: "mock", patch, preview_html: renderPreview(patch) } };
    }
    if (op === "list" && method === "GET") {
      const rows = conn.code_versions.filter((v) => v.user_id === user.id && v.persona_id === personaId).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 30);
      return { status: 200, data: { items: rows.map(publicVersion) } };
    }
    if (op === "current" && method === "GET") {
      const row = conn.code_versions.filter((v) => v.user_id === user.id && v.persona_id === personaId && v.status === "adopted").sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
      return { status: 200, data: { current: row ? publicVersion(row) : null } };
    }
    if (op === "adopt" && method === "POST") {
      const target = conn.code_versions.find((v) => v.id === body.version_id && v.user_id === user.id && v.persona_id === personaId);
      if (!target) throw ApiError(404, "VERSION_NOT_FOUND", "补丁版本不存在");
      const { valid, report } = validatePatch(target.patch);
      if (!valid) throw ApiError(422, "INVALID_PATCH", "补丁未通过静态校验，不能采用", { violations: report.violations });
      for (const v of conn.code_versions) if (v.persona_id === personaId && v.status === "adopted" && v.id !== body.version_id) v.status = "archived";
      target.status = "adopted";
      const persona = owns(conn, personaId, user.id);
      persona.spec = { ...persona.spec, code_patch: target.patch };
      persona.updated_at = nowIso();
      save();
      return { status: 200, data: { ok: true, version: publicVersion(target), persona: personaDetail(conn, personaId, user.id) } };
    }
    if (op === "rollback" && method === "POST") {
      for (const v of conn.code_versions) if (v.persona_id === personaId && v.status === "adopted") v.status = "archived";
      const persona = owns(conn, personaId, user.id);
      delete persona.spec.code_patch;
      persona.updated_at = nowIso();
      save();
      return { status: 200, data: { ok: true, current: null } };
    }
  }

  // ---- corpus ----
  if (head === "corpus") {
    if (seg.length === 1 && method === "GET") {
      return { status: 200, data: { items: conn.user_corpus.filter((c) => c.user_id === user.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((c) => ({ id: c.id, title: c.title, entry_count: c.entry_count, created_at: c.created_at })), max: 3, max_chars: 20000 } };
    }
    if (seg.length === 1 && method === "POST") {
      const clean = String(body.content || "").trim();
      if (!clean || clean.length > 20000) throw ApiError(400, "CORPUS_INVALID", `语料需为 1-20000 字的 markdown 文本`);
      const entries = splitMarkdown(clean);
      if (!entries.length) throw ApiError(400, "CORPUS_INVALID", "没有解析到有效段落");
      if (conn.user_corpus.filter((c) => c.user_id === user.id).length >= 3) throw ApiError(409, "CORPUS_LIMIT", "最多只能存 3 份私有语料，请先删除一份");
      const docId = uid();
      const title = String(body.title || "我的语料").trim().slice(0, 40);
      const now = nowIso();
      conn.user_corpus.push({ id: docId, user_id: user.id, title, content: clean, entry_count: entries.length, created_at: now });
      save();
      return { status: 201, data: { id: docId, title, entry_count: entries.length, created_at: now } };
    }
    if (seg[1] === "search" && method === "GET") {
      const q = qs.get("q") || "";
      const topK = Math.min(8, Math.max(1, Number(qs.get("top_k")) || 3));
      const hits = retrieve(q, topK, qs.get("preset_id") || null);
      return { status: 200, data: { query: q, count: hits.length, hits } };
    }
    if (seg.length === 2 && method === "DELETE") {
      const i = conn.user_corpus.findIndex((c) => c.id === seg[1] && c.user_id === user.id);
      if (i < 0) throw ApiError(404, "CORPUS_NOT_FOUND", "语料不存在");
      conn.user_corpus.splice(i, 1);
      save();
      return { status: 200, data: { deleted: true } };
    }
  }

  // ---- imports ----
  if (head === "imports") {
    if (seg[1] === "preview" && method === "POST") {
      const data = extractSpec(body.raw);
      const sceneId = sceneOfUser(user);
      const preset = getPreset(sceneId);
      const { spec: sanitized, report } = sanitizeSpec(data, sceneId, preset.safety_level);
      const spec = body.name ? { ...sanitized, name: body.name } : sanitized;
      return { status: 200, data: { spec, report } };
    }
    if (seg[1] === "replicate" && method === "POST") {
      const data = extractSpec(body.raw);
      const sceneId = sceneOfUser(user);
      const preset = getPreset(sceneId);
      const { spec: sanitized, report } = sanitizeSpec(data, sceneId, preset.safety_level);
      const spec = body.name ? { ...sanitized, name: body.name } : sanitized;
      const name = spec.name;
      const brief = normalizeBrief([], `由朋友分享的页面复刻：${name}`, name);
      const pid = uid();
      const now = nowIso();
      const persona = {
        id: pid, user_id: user.id, name,
        keywords: brief, brief, spec, skeleton_id: spec.skeleton_id, theme: spec.theme,
        status: "active", scene_id: sceneId, created_at: now, updated_at: now,
      };
      conn.personas.push(persona);
      if (!user.primary_persona_id) user.primary_persona_id = pid;
      save();
      return { status: 201, data: { id: pid, name, skeleton_id: spec.skeleton_id, scene_id: sceneId, report, safety_marked: spec.system_prompt.includes("【安全边界"), spec } };
    }
  }

  throw ApiError(404, "NOT_FOUND", `未实现的接口 ${method} ${path}`);
}

// ---- 场景切换 ----
function chooseScene(conn, user, scene, confirm) {
  if (!PRESET_BY_ID[scene]) throw ApiError(400, "SCENE_UNKNOWN", `未知场景 ${scene}`, { scenes: Object.keys(PRESET_BY_ID) });
  const current = user.primary_scene;
  let archived = 0;
  if (current && current !== scene) {
    if (!confirm) throw ApiError(409, "SCENE_CONFIRM_REQUIRED", "切换场景会归档当前场景下的所有人格，需要确认", { from: current, to: scene });
    if (!canSwitch(user)) {
      const nxt = nextSwitchAt(user);
      throw ApiError(409, "SCENE_COOLDOWN", `场景切换有冷却期，${nxt} 之后可再切换`, { next_switch_at: nxt, cooldown_days: 30 });
    }
    const now = nowIso();
    for (const p of conn.personas) {
      if (p.user_id === user.id && p.status !== "archived") { p.status = "archived"; p.updated_at = now; archived += 1; }
    }
    user.primary_persona_id = null;
  }
  if (current !== scene) {
    const now = nowIso();
    user.primary_scene = scene;
    user.scene_changed_at = now;
    if (current) {
      conn.scene_switches.push({ id: nextId("sceneSwitch"), user_id: user.id, from_scene: current, to_scene: scene, switched_at: now, undone_at: null });
    }
  }
  save();
  const out = sceneProfile(conn, user);
  out.switched = !!current && current !== scene;
  out.archived_personas = archived;
  return out;
}

function undoScene(conn, user) {
  if (isDemo(user)) throw ApiError(409, "UNDO_DEMO", "演示账号可随时切换场景，无需反悔");
  const st = undoState(conn, user);
  if (!st.can_undo) throw ApiError(409, "UNDO_EXPIRED", "24 小时反悔窗口已过或没有可反悔的切换");
  const row = conn.scene_switches.filter((s) => s.user_id === user.id && !s.undone_at).sort((a, b) => (a.switched_at < b.switched_at ? 1 : -1))[0];
  const now = nowIso();
  let restored = 0;
  for (const p of conn.personas) {
    if (p.user_id === user.id && p.status === "archived" && p.scene_id === row.from_scene && p.updated_at === row.switched_at) {
      p.status = "active";
      p.updated_at = now;
      restored += 1;
    }
  }
  user.primary_scene = row.from_scene;
  row.undone_at = now;
  save();
  const out = sceneProfile(conn, user);
  out.undone = true;
  out.restored_personas = restored;
  return out;
}

function usageStats(conn, user) {
  const today = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }
  const buckets = Object.fromEntries(days.map((d) => [d, {}]));
  const cutoff = days[0];
  for (const r of conn.llm_calls) {
    if (r.user_id !== user.id) continue;
    const d = dateOfUtcTs(r.created_at);
    if (!d || !(d in buckets)) continue;
    const b = buckets[d];
    const slot = b[r.purpose] || (b[r.purpose] = { ok: 0, error: 0 });
    slot[r.status === "ok" ? "ok" : "error"] += 1;
  }
  return {
    days: days.map((d) => ({ date: d, purposes: buckets[d] })),
    total: Object.values(buckets).reduce((s, b) => s + Object.values(b).reduce((x, v) => x + v.ok + v.error, 0), 0),
  };
}

function publicVersion(row) {
  return {
    id: row.id,
    persona_id: row.persona_id,
    title: row.patch.title || "",
    summary: row.patch.summary || "",
    status: row.status,
    model: row.model,
    valid: row.report?.valid ?? false,
    created_at: row.created_at,
    patch: row.patch,
    preview_html: renderPreview(row.patch),
  };
}

function applyAutoTitle(conn, conv, content) {
  if (conv.title !== "新会话") return null;
  const title = autoTitle(content);
  if (title === "新会话") return null;
  conv.title = title;
  return title;
}

// ============ SSE 入口 ============
export async function handleSSE(path, body, onEvent, accessToken) {
  const conn = getDb();
  const seg = path.split("/").filter(Boolean);
  const user = userByAccess(accessToken);
  if (!user) {
    onEvent("error", { message: "请先登录" });
    return;
  }

  // ---- /agent/build ----
  if (path === "/agent/build") {
    if (quotaExceeded(user, "gen")) {
      onEvent("error", { message: "今日生成次数已用尽，明天再来吧" });
      return;
    }
    if (!(body.tags || []).length && !String(body.free_text || "").trim()) {
      onEvent("error", { message: "请至少选择一个标签或填写描述" });
      return;
    }
    const sceneId = sceneOfUser(user);
    if (body.preset_id && body.preset_id !== sceneId) {
      onEvent("error", { message: `当前账号的场景是 ${sceneId}，不能按 ${body.preset_id} 生成` });
      return;
    }
    const brief = enrichBrief(normalizeBrief(body.tags, body.free_text, body.name), sceneId);
    brief._target_persona_id = body.target_persona_id || null;
    try {
      for await (const ev of runAgent(conn, user, brief, body.user_query || "")) {
        onEvent(ev.event, ev.data);
      }
    } catch (e) {
      onEvent("error", { message: e.message || "Agent 链路失败" });
    }
    return;
  }

  // ---- /conversations/:id/messages/stream & /regenerate ----
  const isStream = /^\/conversations\/[^/]+\/messages\/stream$/.test(path);
  const isRegen = /^\/conversations\/[^/]+\/messages\/regenerate$/.test(path);
  if (isStream || isRegen) {
    const convId = seg[1];
    const conv = conn.conversations.find((c) => c.id === convId && c.user_id === user.id);
    if (!conv) { onEvent("error", { message: "会话不存在" }); return; }
    const persona = owns(conn, conv.persona_id, user.id);
    if (!persona) { onEvent("error", { message: "人格不存在" }); return; }
    if (persona.status === "archived") { onEvent("error", { message: "这个人格已归档，只能回看历史对话" }); return; }
    if (quotaExceeded(user, "chat")) { onEvent("error", { message: "今日对话次数已用尽，明天再聊吧" }); return; }

    if (isStream) {
      const now = nowIso();
      const umId = nextId("message");
      conn.messages.push({ id: umId, conversation_id: convId, role: "user", content: body.content, tokens: 0, created_at: now });
      const userMsg = { id: umId, role: "user", content: body.content, tokens: 0, created_at: now };
      const title = applyAutoTitle(conn, conv, body.content);
      recordFact(conn, conv.persona_id, body.content);
      save();
      onEvent("meta", { user_message: userMsg, title, tone: toneOf(user) });
      for await (const ev of replyStreamEvents(conn, convId, user, persona, body.content, 0)) {
        onEvent(ev.event, ev.data);
      }
      save();
      return;
    }

    // regenerate
    const msgs = conn.messages.filter((m) => m.conversation_id === convId).sort((a, b) => b.id - a.id);
    const last = msgs[0];
    const hasUser = msgs.some((m) => m.role === "user");
    if (!last || last.role !== "assistant" || !hasUser) {
      onEvent("error", { message: "当前没有可重新生成的回复" });
      return;
    }
    const old = { ...last };
    conn.messages = conn.messages.filter((m) => m.id !== last.id);
    const lastUser = msgs.find((m) => m.role === "user")?.content || "";
    const variant = conn.seq.message || 1;
    onEvent("meta", { regenerate: true, replaced_message_id: old.id, tone: toneOf(user) });
    for await (const ev of replyStreamEvents(conn, convId, user, persona, lastUser, variant)) {
      onEvent(ev.event, ev.data);
    }
    save();
    return;
  }

  onEvent("error", { message: `未实现的流接口 ${path}` });
}

// 初始化：播种演示账号
ensureDemoUser();
