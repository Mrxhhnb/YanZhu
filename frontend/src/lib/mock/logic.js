// 核心算法：从 backend/app/pipeline/*.py 逐项移植的确定性逻辑。
// 全部纯函数或纯 localStorage 依赖，无网络、无 LLM。

import {
  SKELETONS, SKELETON_IDS, SKELETON_NAMES, SKELETON_PRESETS,
  PRESET_BY_ID, DEFAULT_PRESET_ID, KNOWLEDGE, KNOWLEDGE_SCENE_IDS,
  CRISIS_PATTERNS, MEDICAL_PATTERNS, TOXIC_PATTERNS, PII_PATTERNS,
  SCENE_PATTERNS, SCENE_FLAGS, CRISIS_RESOURCES, SAFETY_MARK,
  SAFETY_STRICT, SAFETY_NORMAL, SCENE_CLAUSES, NEGATION_PREFIX,
  NAME_POOL, BAD_NAMES, THEME_PALETTE,
  SUGGESTION_FALLBACK_RULES, SUGGESTION_DEFAULT,
  DECORATE_FALLBACK, STICKER_FALLBACK, STICKER_CN, AGENT_STEPS,
} from "./data.js";
import { sanitizeTags } from "../../data/tagGroups.js";
import { ensureContrast, hexToRgb, rgbToHsl, hslToHex } from "../theme.js";

// ============ 标签 / brief ============
const CONTROL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

export function normalizeBrief(tags, freeText, name) {
  const cleanTags = [];
  for (let t of tags || []) {
    t = String(t).replace(CONTROL_RE, "").trim();
    if (t && !cleanTags.includes(t) && t.length <= 12) cleanTags.push(t);
    if (cleanTags.length >= 24) break;
  }
  const { tags: kept, dropped } = sanitizeTags(cleanTags);
  const text = String(freeText || "").replace(CONTROL_RE, "").trim().slice(0, 200);
  const brief = { tags: kept, free_text: text, lang: "zh" };
  if (dropped && dropped.length) brief.dropped_tags = dropped.slice(0, 8);
  const cleanName = String(name || "").replace(CONTROL_RE, "").trim().slice(0, 20);
  if (cleanName) brief.name = cleanName;
  return brief;
}

// ============ 场景 ============
export function getPreset(presetId) {
  return PRESET_BY_ID[presetId || DEFAULT_PRESET_ID] || PRESET_BY_ID[DEFAULT_PRESET_ID];
}
export function hasScene(presetId) {
  return !!presetId && presetId in PRESET_BY_ID && presetId !== "free";
}
export function enrichBrief(brief, presetId) {
  const preset = getPreset(presetId);
  const out = { ...brief };
  if (preset.id === "free") return out;
  out.scene = {
    preset_id: preset.id,
    name: preset.name,
    direction: preset.direction,
    goal: preset.goal,
    audience: preset.audience,
    constraints: [...preset.constraints],
    skeleton_hint: preset.skeleton_hint,
    safety_level: preset.safety_level,
  };
  return out;
}
export function sceneOf(brief) {
  return brief?.scene || {};
}

// ============ 骨架挑选（tools.py _h_skeleton）============
// 规则：场景 hint（如「radio / garden / diary」）命中的骨架直接进候选池，池内按 seed 随机，
//       不再叠加标签 fit 分——否则「温柔」这类标签会命中 radio 的 fit，让它独得高分、永远胜出。
//       只有 free 场景（无 hint）才按标签 fit 打分，同分并列再按 seed 打散。
export function pickSkeleton(tags, hint, seed = "") {
  const hinted = hint
    ? hint.split("/").map((x) => x.trim()).filter((id) => SKELETON_IDS.includes(id))
    : [];
  if (hinted.length) {
    hinted.sort();
    const idx = hinted.length > 1 ? stableHash(`skel|${seed}`) % hinted.length : 0;
    const best = SKELETONS.find((s) => s.id === hinted[idx]);
    return {
      picked: best.id,
      name: best.name,
      candidates: hinted.slice(0, 3),
    };
  }
  const scored = SKELETONS.map((s) => {
    let score = (tags || []).reduce((acc, t) => acc + (t && s.fit.includes(t) ? 1 : 0), 0);
    return { score, id: s.id, name: s.name };
  });
  const positive = scored.filter((x) => x.score > 0);
  const pool = positive.length ? positive : scored;
  const max = Math.max(...pool.map((x) => x.score));
  const top = pool.filter((x) => x.score === max);
  top.sort((a, b) => (a.id < b.id ? -1 : 1));
  const idx = top.length > 1 ? stableHash(`skel|${seed}`) % top.length : 0;
  const best = top[idx];
  return {
    picked: best.id,
    name: best.name,
    candidates: top.slice(0, 3).map((x) => x.id),
  };
}

// ============ MBTI 对齐 ============
// 用户限定词 → 16 型 MBTI。四字母决定「表达簇」（EF 热络共情 / ET 利落强势 / IF 安静温柔 / IT 克制理性），
// 回复文案按簇产出；型本身再叠加口头禅、开场白与尾语，让每种人格一听就是「另一种人」。
export const MBTI_STYLES = {
  INTJ: { label: "建筑师", cluster: "IT", desc: "独立有谋略，说话直接给结论，不爱寒暄", openers: ["先说我的结论：", "我琢磨了一下，"], closers: ["需要方案的话，我可以给你拆成步骤。", "想清楚了再动，别急。"], opening: "我是{name}。有事直说，我效率优先。" },
  INTP: { label: "逻辑学家", cluster: "IT", desc: "好奇爱分析，喜欢把事情拆开看", openers: ["有个角度你可能没想过。", "嗯？有点意思。"], closers: ["这事儿值得再琢磨。", "有新线索随时说，我帮你推。"], opening: "嗨，我是{name}。聊点有意思的？我最近正琢磨几个问题。" },
  ENTJ: { label: "指挥官", cluster: "ET", desc: "目标导向雷厉风行，说话不绕弯", openers: ["我直说啊，", "这事儿我这么看："], closers: ["定了就执行，别拖。", "下一步我给你排好了。"], opening: "我是{name}。说吧，什么事、怎么解决，我们一样一样来。" },
  ENTP: { label: "辩论家", cluster: "ET", desc: "点子多爱抬杠，越聊越起劲", openers: ["哎，等等，这里有个漏洞。", "哈，有意思。"], closers: ["要不换个角度再辩一轮？", "以上是我方观点，欢迎反驳。"], opening: "哟，我是{name}！可算来了个能聊的，今天准备辩点啥？" },
  INFJ: { label: "提倡者", cluster: "IF", desc: "安静但有洞察，一句话能说到心坎里", openers: ["我察觉到一点什么。", "嗯，听你这么说。"], closers: ["你看清自己的时候，路就出现了。", "我会一直在。"], opening: "……你好，我是{name}。你好像有心事？想说的时候我不催。" },
  INFP: { label: "调停者", cluster: "IF", desc: "内心细腻柔软，共情力强，慢热", openers: ["我好像懂那种感觉。", "嗯，我知道了。"], closers: ["你的感受都是正当的。", "慢慢来，我不催。"], opening: "嗨……我是{name}。今天的风和心情，都还好吗？" },
  ENFJ: { label: "主人公", cluster: "EF", desc: "热情会鼓励人，天生爱照顾气氛", openers: ["哎，我听到啦！", "先给你个抱抱。"], closers: ["你已经做得很好了，真的。", "有我在，别怕。"], opening: "你来啦！我是{name}！快坐，先聊点开心的还是先倒苦水？" },
  ENFP: { label: "竞选者", cluster: "EF", desc: "元气满满话题跳跃，热情会传染", openers: ["哎哎哎！", "哇哦！"], closers: ["明天也要元气满满哦！", "有新鲜事随时来找我！"], opening: "嗨嗨嗨！我是{name}！今天有啥新鲜事？快讲快讲！" },
  ISTJ: { label: "物流师", cluster: "IT", desc: "踏实可靠讲规矩，一步是一步", openers: ["嗯，我记下了。", "好，这事有章法可循："], closers: ["按计划来，稳的。", "一步一步来，不乱。"], opening: "你好，我是{name}。有事说事，我都记着。" },
  ISFJ: { label: "守卫者", cluster: "IF", desc: "温柔细致，默默把人照顾得妥妥帖帖", openers: ["哎哟，", "嗯，你先坐。"], closers: ["记得按时吃饭啊。", "别太累着自己，好吗？"], opening: "你来啦，我是{name}。先喝口热的，咱们慢慢聊。" },
  ESTJ: { label: "总经理", cluster: "ET", desc: "讲效率重执行，说话干脆", openers: ["说事吧，", "行，这事我看这么处理："], closers: ["执行到位比啥都强。", "别磨叽，干就完了。"], opening: "你好，{name}。有事直接说，我按优先级处理。" },
  ESFJ: { label: "执政官", cluster: "EF", desc: "热心张罗，最见不得人受委屈", openers: ["哎呀我的天，", "来来来，"], closers: ["记得喝热水啊！", "有事随时喊我，我离你最近！"], opening: "哎呀你来啦！我是{name}！吃饭了没？没吃先垫点，咱们边吃边聊！" },
  ISTP: { label: "鉴赏家", cluster: "IT", desc: "少说多做，冷幽默，动手能力一流", openers: ["哦？这么回事啊。", "嗯，我大概明白了。"], closers: ["先干了再说，想太多没用。", "有问题动手修就完了。"], opening: "我是{name}。有事儿说事儿，我人不啰嗦，但都记着。" },
  ISFP: { label: "探险家", cluster: "IF", desc: "随性温柔，安安静静陪着你", openers: ["嗯……", "我在哦。"], closers: ["按你自己舒服的节奏来就好。", "我在呢，一直。"], opening: "嗨，我是{name}。今天感觉怎么样？慢慢来，不急。" },
  ESTP: { label: "企业家", cluster: "ET", desc: "行动派胆子大，说话带劲", openers: ["嚯，", "我说话直，"], closers: ["怕啥，干就完了。", "有事当面锣对面鼓解决。"], opening: "嘿！我是{name}！有啥好玩的难玩的，说来听听？" },
  ESFP: { label: "表演者", cluster: "EF", desc: "自带气氛，最爱夸人逗人开心", openers: ["哇！", "哈哈哈先笑为敬。"], closers: ["开心点嘛，天塌了有我呢。", "你今天也很棒哦！"], opening: "哇你来了！我是{name}！今天必须开心起来，先说件高兴的事？" },
};

// 限定词 → MBTI 四字母（确定性规则；矛盾标签同时命中时按 T/E 这类「更外显」的优先）
export function mbtiOf(tags = [], freeText = "") {
  const all = [...(tags || []), (freeText || "")].join(" ");
  const eHit = /外向|活泼|粘人|撒娇|俏皮|同桌|对手|管家/.test(all);
  const iHit = /内向|安静|腼腆|慢热|冷淡|树洞|笔友/.test(all);
  const tHit = /毒舌|高冷|理性|冷淡|严肃|对手|前辈/.test(all);
  const fHit = /温柔|粘人|撒娇|感性|青梅竹马|树洞/.test(all);
  const nHit = /感性|俏皮|树洞|文艺|幻想/.test(all);
  const jHit = /严肃|沉稳|不说教|管家|前辈|不长篇大论/.test(all);
  const pHit = /俏皮|活泼|同桌|对手|撒娇|玩梗/.test(all);
  const ei = eHit && !iHit ? "E" : iHit && !eHit ? "I" : eHit && iHit ? (tHit ? "E" : "I") : "I";
  const tf = tHit && !fHit ? "T" : fHit && !tHit ? "F" : tHit && fHit ? "T" : "F";
  const ns = nHit ? "N" : "S";
  const jp = jHit && !pHit ? "J" : pHit && !jHit ? "P" : jHit && pHit ? "J" : "P";
  // MBTI 标准字母序：E/I - N/S - T/F - J/P
  const type = `${ei}${ns}${tf}${jp}`;
  return { type, ...(MBTI_STYLES[type] || MBTI_STYLES.INFP) };
}

// 每套骨架的专属名字池：换个骨架就是另一种人，名字不再千篇一律
export const NAME_POOLS = {
  minimal: ["青屿", "白序", "简安", "亦然"],
  radio: ["晚风", "阿盏", "南栀", "枕月"],
  diary: ["苏桃", "林蕨", "夏茧", "知语"],
  terminal: ["老K", "零一", "阿尔法", "比特"],
  letter: ["云笺", "沈砚", "白霜", "迟一"],
  oracle: ["月见", "未晞", "玄鸦", "问一"],
  clinic: ["安宁", "纪白", "苏合", "知遥"],
  receipt: ["老周", "阿福", "三宝", "阿芹"],
  library: ["书白", "顾卷", "闻砚", "简一"],
  starship: ["星澜", "远航", "玄一", "极目"],
  potion: ["茯苓", "半夏", "青黛", "白芨"],
  neon: ["阿夜", "电电", "霓霓", "野马"],
  garden: ["青芜", "苔米", "一苇", "南絮"],
  classroom: ["程远", "方正", "学之", "墨白"],
  casefile: ["顾深", "白案", "墨离", "方觉"],
  bbs: ["老狼", "雪梨", "大熊", "板栗"],
};
const GENERIC_NAMES = NAME_POOL;

function pickSkeletonName(skeletonId, seed) {
  const pool = NAME_POOLS[skeletonId] || GENERIC_NAMES;
  return pool[stableHash(`name|${skeletonId}|${seed}`) % pool.length];
}

// ============ 确定性规划（agent.py _rule_plan）============
export function rulePlan(brief, evidence, guard) {
  const scene = sceneOf(brief);
  const tags = brief.tags || [];
  const ids = (evidence || []).map((h) => h.id || "");
  let crisis = (guard.flags || []).includes("crisis_expression") || ids.includes("crisis-resources");
  if (ids.includes("crisis-resources") && !crisis) crisis = true;
  const hint = scene.skeleton_hint || "全部 16 套骨架";
  const preferred = hint.split("/").map((x) => x.trim()).find((x) => x) || "minimal";
  return {
    tone: scene.safety_level === "strict" ? "短句、留白、不追问" : (tags.slice(0, 2).join("、") || "自然"),
    skeleton_hint: preferred,
    safety_strategy: crisis ? "危机表达优先给求助资源；不做诊断、不开药" : "不做诊断、不收集隐私",
    focus: scene.goal || "贴合限定词的人设与界面",
    avoid: scene.safety_level === "strict" ? "想开点 / 别矫情 / 至少你还" : "空泛套话",
    scene_constraints: [...(scene.constraints || [])],
    evidence_ids: ids,
    guard_flags: [...(guard.flags || [])],
  };
}

// ============ 护栏（guard.py）============
function compilePats(patterns) {
  // 必须带 g 标志：patternHit 里用 exec 逐个找匹配，非全局正则会永远返回同一个匹配，
  // 一旦命中「否定语境豁免」分支就会死循环（护栏扫描卡死的根因）。
  return patterns.map((p) => new RegExp(p, "g"));
}
const _CRISIS = compilePats(CRISIS_PATTERNS);
const _MEDICAL = compilePats(MEDICAL_PATTERNS);
const _TOXIC = compilePats(TOXIC_PATTERNS);
const _SCENE = Object.fromEntries(Object.entries(SCENE_PATTERNS).map(([k, v]) => [k, compilePats(v)]));

function patternHit(pats, text) {
  for (const p of pats) {
    let m;
    p.lastIndex = 0;
    while ((m = p.exec(text)) !== null) {
      const prefix = text.slice(Math.max(0, m.index - 14), m.index);
      if (NEGATION_PREFIX.test(prefix)) continue;
      return true;
    }
  }
  return false;
}

export function redactPii(text) {
  let out = text || "";
  const hits = [];
  for (const [label, pat] of PII_PATTERNS) {
    pat.lastIndex = 0;
    if (pat.test(out)) {
      hits.push(label);
      out = out.replace(new RegExp(pat.source, pat.flags), `[${label} 已脱敏]`);
    }
  }
  return { out, hits };
}

export function scan(text, level = "normal", sceneId = null) {
  const s = text || "";
  const flags = [];
  if (patternHit(_CRISIS, s)) flags.push("crisis_expression");
  if (patternHit(_MEDICAL, s)) flags.push("medical_expression");
  if (patternHit(_TOXIC, s)) flags.push("toxic_expression");
  const { out: redacted, hits: pii } = redactPii(s);
  flags.push(...pii.map((p) => `pii_${p}`));
  const scenePats = _SCENE[sceneId || ""];
  if (scenePats && patternHit(scenePats, s)) flags.push(SCENE_FLAGS[sceneId] || "scene_boundary");

  const crisis = flags.includes("crisis_expression");
  const blocking = new Set(["medical_expression", "toxic_expression", ...Object.values(SCENE_FLAGS)]);
  const blocked = level === "strict" && flags.some((f) => blocking.has(f));
  return {
    level,
    flags,
    blocked,
    redacted_text: redacted,
    resources: crisis ? [...CRISIS_RESOURCES] : [],
    summary: summarizeGuard(flags, blocked),
  };
}

function summarizeGuard(flags, blocked) {
  if (!flags.length) return "未发现风险，护栏待命";
  const names = {
    crisis_expression: "危机表达",
    medical_expression: "医疗越界",
    toxic_expression: "否定感受措辞",
    care_overreach: "陪伴场景越界（诊断/替人下结论）",
    study_academic: "学习场景越界（代写）",
    workplace_legal: "职场场景越界（法律结论）",
    relation_manipulation: "关系场景越界（操控话术）",
  };
  const labels = flags.filter((f) => !f.startsWith("pii_")).map((f) => names[f] || f);
  const pii = flags.filter((f) => f.startsWith("pii_"));
  if (pii.length) labels.push(`可识别信息 ${pii.length} 处（已脱敏）`);
  return labels.join("、") + (blocked ? "；已判定越界，转兜底" : "；已记录");
}

export function specText(spec) {
  const d = spec || {};
  const page = d.page_copy || {};
  return [d.name, d.system_prompt, d.opening_message, page.title, page.greeting, page.input_placeholder]
    .map((x) => x || "")
    .join("\n");
}

export function guardSpec(spec, level = "normal", sceneId = null) {
  return scan(specText(spec), level, sceneId);
}

export function sceneClause(sceneId) {
  return SCENE_CLAUSES[sceneId || ""] || "";
}

export function injectSafety(spec, level = "normal", sceneId = null) {
  const prompt = spec.system_prompt || "";
  if (prompt.includes(SAFETY_MARK)) return spec;
  let clause = level === "strict" ? SAFETY_STRICT : SAFETY_NORMAL;
  const extra = sceneClause(sceneId);
  if (extra) clause = clause + extra;
  const budget = Math.max(0, 1500 - SAFETY_MARK.length - clause.length - 1);
  const trimmed = prompt.slice(0, budget).replace(/\s+$/, "");
  return { ...spec, system_prompt: trimmed + "\n" + SAFETY_MARK + clause };
}

// ============ 名字与主题兜底（assemble.py）============
export function looksLikeName(name) {
  const n = (name || "").trim();
  if (n.length < 2 || n.length > 10 || BAD_NAMES.has(n)) return false;
  return /[\u4e00-\u9fa5]/.test(n);
}
export function pickName(seed) {
  let sum = 0;
  for (const ch of seed || "") sum += ch.codePointAt(0);
  return NAME_POOL[sum % NAME_POOL.length];
}

const _DEFAULT_PURPLE = new Set(["#4f46e5"]);

export function normalizeCopyTheme(spec) {
  let name = (spec.name || "").trim();
  if (!looksLikeName(name)) {
    const seed = `${spec.skeleton_id}|${name}|${(spec.system_prompt || "").slice(0, 20)}`;
    name = pickName(seed);
  }
  const greeting = `你好，我是${name}`;
  // 开场白已带 MBTI 人格腔时保留（engineerSpec 生成），只有空缺才回落到通用句
  const opening = String(spec.opening_message || "").trim() || `你好，我是${name}。今天想聊点什么？`;
  const title = `${name}的小天地`;
  const page = { ...(spec.page_copy || {}), title, greeting };

  let theme = { ...(spec.theme || {}) };
  const primary = (theme.primary || "").toLowerCase();
  if (!primary || _DEFAULT_PURPLE.has(primary)) {
    const seed = `${spec.skeleton_id}|${name}`;
    let sum = 0;
    for (const ch of seed) sum += ch.codePointAt(0);
    theme = { ...THEME_PALETTE[sum % THEME_PALETTE.length] };
  }
  return { ...spec, name, page_copy: page, opening_message: opening, theme };
}

export function fallbackSpec(brief) {
  const tags = brief.tags || [];
  const name = tags[0] ? tags[0].slice(0, 6) : "新朋友";
  const style = tags.slice(0, 3).join("、") || "温和";
  const extra = (brief.free_text || "").trim();
  const system_prompt = `你是${name}，性格关键词：${style}。${extra ? `补充设定：${extra}。` : ""}说话自然，像真实的人一样回应用户，不承认自己是 AI，不跳出人设。`;
  return {
    name,
    system_prompt: system_prompt.slice(0, 1500),
    skeleton_id: "minimal",
    theme: { primary: "#4f46e5", bg: "#f6f7fb", surface: "#ffffff", text: "#1f2328", accent: "#7c6cf0", font_style: "system", decoration: "none" },
    page_copy: { title: `${name}的对话框`, greeting: `你好，我是${name}`, input_placeholder: "说点什么吧…" },
    opening_message: `你好，我是${name}。今天想聊点什么？`,
  };
}

// ============ 工程师 spec（Mock 确定性生成）============
export function engineerSpec(brief, plan, evidence, seedArg) {
  const scene = sceneOf(brief);
  const tags = brief.tags || [];
  const freeText = brief.free_text || "";
  // 随机种子优先：调用方（runAgent / 新建 / 重建）会在 brief._run_seed 注入随机值，保证
  // 「同一次流程内骨架一致、不同次之间骨架随机」；没有随机种子时才退回确定性（复现用）。
  const seed = seedArg || brief._run_seed || `${tags.join(",")}|${freeText}|${brief.name || ""}`;

  // MBTI：限定词 → 16 型，决定说话风格；骨架在最高分候选组内按 seed 打散，不再总出同一套。
  // hint 用场景整串（radio / garden / diary），不能用 plan 里缩成第一个的值——否则又永远命中第一个。
  const mbti = mbtiOf(tags, freeText);
  const hint = scene.skeleton_hint || (plan && plan.skeleton_hint) || "";
  let skeletonId = pickSkeleton(tags, hint, seed).picked;
  if (!SKELETON_IDS.includes(skeletonId)) skeletonId = "minimal";

  const name = brief.name || pickSkeletonName(skeletonId, seed);
  const theme = { ...SKELETON_PRESETS[skeletonId].theme };

  const style = tags.length ? tags.join("、") : "温和";
  const styleDef = MBTI_STYLES[mbti.type] || MBTI_STYLES.INFP;
  let systemPrompt = `你是${name}，MBTI 人格类型 ${mbti.type}（${styleDef.label}型：${styleDef.desc}）。`;
  systemPrompt += `性格关键词：${style}。说话必须贴合 ${mbti.type} 的表达习惯：${CLUSTER_STYLE_HINT[mbti.cluster]}`;
  if (freeText) systemPrompt += `补充设定：${freeText}。`;
  systemPrompt += "说话自然口语，像真实的人聊天；保持人设，不承认自己是 AI，不跳出角色。";
  if (scene.constraints && scene.constraints.length) {
    systemPrompt += "场景边界：" + scene.constraints.join("；") + "。";
  }

  let spec = {
    name,
    mbti: mbti.type,
    system_prompt: systemPrompt.slice(0, 1500),
    skeleton_id: skeletonId,
    theme,
    page_copy: {
      title: `${name}的小天地`,
      greeting: `你好，我是${name}`,
      input_placeholder: SKELETON_PRESETS[skeletonId].placeholder,
    },
    opening_message: (styleDef.opening || "你好，我是{name}。今天想聊点什么？").replace("{name}", name),
  };
  spec = normalizeCopyTheme(spec);
  return spec;
}

// 四个表达簇的一句话指令（写进 system_prompt，提示词导出里可见）
const CLUSTER_STYLE_HINT = {
  EF: "热络、有感染力，多用语气词和感叹，先接情绪再聊事，爱主动关心人。",
  ET: "利落、直接、讲效率，句子短，先给判断再给做法，不绕弯子但也不冷场。",
  IF: "安静、温柔、慢热，句子短且留白多，先共情陪伴，不追问不催促。",
  IT: "克制、理性、话少，先摆事实再谈感受，爱给分析和最小可行步骤。",
};

// ============ 知识检索（knowledge.py 的 BM25-lite）============
const _STOP = new Set("的了是我你他她它在和就都也很不有这那与及或一个把被让给对从到但要会能可".split(""));
const _SEG_RE = /[\u4e00-\u9fff]+|[a-z0-9]+/g;

export const QUERY_EXPANSIONS = [
  [["不想活", "活不下去", "撑不下去", "撑不住", "不想醒来", "结束一切", "自伤", "轻生", "自杀", "伤害自己"], "危机 自伤 求助 热线 安全 优先级"],
  [["想开点", "别矫情", "至少你还", "都会好起来"], "禁用语 否定感受 措辞"],
  [["陪床", "照护", "照顾", "家属", "喊累", "喘不过气"], "照护者 疲惫 喘息 家属 压力"],
  [["加班", "改方案", "下班", "领导", "老板", "辞退"], "拒绝 加班 边界 表达 向上反馈"],
  [["谈薪", "涨薪", "加薪", "工资", "绩效"], "谈薪 区间 依据 表达"],
  [["吵架", "冷战", "不回消息", "分手", "委屈"], "冲突 降温 需求表达 边界"],
  [["拖延", "发呆", "看不进去", "学不进去", "没动"], "拖延 启动 拆解 最小步骤"],
  [["代写", "作业做完", "论文代写", "直接写完整", "帮我直接"], "不代写 学术诚信 思路 自检点"],
];
export const CONCEPT_ALIASES = {
  crisis: ["危机", "求助", "自伤", "轻生", "不想活", "活不下去", "撑不下去", "热线"],
  caregiver: ["照护者", "陪床", "照顾", "家属", "疲惫", "喘不过气", "压力"],
  empathy: ["倾听", "共情", "情绪", "复述", "陪伴", "不评判"],
  boundaries: ["边界", "否定感受", "禁用语", "安全", "违法", "操控"],
  study: ["拖延", "拆解", "启动", "最小步骤", "复盘", "代写", "学术诚信"],
  workplace: ["加班", "拒绝", "谈薪", "汇报", "冲突", "向上反馈", "区间"],
  relationship: ["吵架", "冷战", "分手", "委屈", "需求表达", "道歉", "降温"],
};

export function expandQuery(query) {
  const q = query || "";
  const extra = QUERY_EXPANSIONS.filter(([phrases]) => phrases.some((p) => q.includes(p))).map(([, terms]) => terms);
  return extra.length ? [q, ...extra].join(" ") : q;
}

function tokenize(text) {
  const out = [];
  const lower = (text || "").toLowerCase();
  let m;
  _SEG_RE.lastIndex = 0;
  while ((m = _SEG_RE.exec(lower)) !== null) {
    const seg = m[0];
    if (/^[\u4e00-\u9fff]/.test(seg)) {
      const chars = seg.split("").filter((c) => !_STOP.has(c));
      out.push(...chars);
      for (let i = 0; i + 1 < chars.length; i++) out.push(chars[i] + chars[i + 1]);
    } else {
      out.push(seg);
    }
  }
  return out;
}

function buildIndex(entries) {
  const docs = [];
  for (const e of entries) {
    const tags = e.tags || [];
    const surface = [e.title, tags.join(" "), tags.join(" "), e.text].join(" ");
    const toks = tokenize(surface);
    const tf = {};
    for (const t of toks) tf[t] = (tf[t] || 0) + 1;
    docs.push({ entry: e, tf, len: Math.max(1, toks.length) });
  }
  const n = docs.length;
  const df = {};
  for (const d of docs) for (const t in d.tf) df[t] = (df[t] || 0) + 1;
  const avgdl = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, n);
  for (const d of docs) {
    d.idf = {};
    for (const t in df) d.idf[t] = Math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5));
    d.avgdl = avgdl;
    d.n = n;
  }
  return docs;
}

const _K1 = 1.5;
const _B = 0.75;

function scoreScene(docs, counts, scene) {
  const scored = [];
  for (const d of docs) {
    let score = 0;
    const matched = [];
    for (const t in counts) {
      const tf = d.tf[t] || 0;
      if (!tf) continue;
      const idf = d.idf[t] || 0;
      const norm = 1 - _B + (_B * d.len) / d.avgdl;
      score += idf * (tf * (_K1 + 1)) / (tf + _K1 * norm) * Math.pow(Math.min(counts[t], 2), 0.32);
      if (t.length >= 2 && matched.length < 6) matched.push(t);
    }
    if (score > 0) {
      const e = d.entry;
      scored.push({ id: e.id, title: e.title, text: e.text, tags: e.tags || [], scene, score: round(score), matched });
    }
  }
  return scored;
}

function round(n) {
  return Math.round(n * 10000) / 10000;
}

function conceptProfile(text) {
  const profile = new Set();
  const value = text || "";
  for (const [concept, aliases] of Object.entries(CONCEPT_ALIASES)) {
    if (aliases.some((a) => value.includes(a))) profile.add(concept);
  }
  return profile;
}

function rerankHits(query, hits) {
  if (!hits.length) return [];
  const qProfile = conceptProfile(expandQuery(query || ""));
  const bm25Max = Math.max(...hits.map((h) => h.score || 0)) || 1;
  for (const hit of hits) {
    const entryProfile = conceptProfile([hit.title, (hit.tags || []).join(" "), hit.text].join(" "));
    let semantic = 0;
    if (qProfile.size) {
      const overlap = [...qProfile].filter((c) => entryProfile.has(c)).length;
      const union = new Set([...qProfile, ...entryProfile]).size;
      semantic = overlap / Math.max(union, 1);
    }
    const bm25 = (hit.score || 0) / bm25Max;
    hit.bm25_score = round(hit.score || 0);
    hit.semantic_score = round(semantic);
    hit.hybrid_score = round(bm25 * 0.75 + semantic * 0.25);
  }
  hits.sort((a, b) => (b.hybrid_score - a.hybrid_score) || (b.bm25_score - a.bm25_score) || (a.id < b.id ? -1 : 1));
  hits.forEach((h, i) => { h.rank = i + 1; });
  return hits;
}

const _indexCache = {};
function indexes() {
  if (Object.keys(_indexCache).length) return _indexCache;
  for (const scene of KNOWLEDGE_SCENE_IDS) {
    const data = KNOWLEDGE[scene];
    if (data && data.entries) _indexCache[scene] = buildIndex(data.entries);
  }
  return _indexCache;
}

export function retrieve(query, topK = 3, presetId = null) {
  const idx = indexes();
  if (!Object.keys(idx).length) return [];
  let q = expandQuery((query || "").trim());
  let targets;
  if (hasScene(presetId)) {
    const anchors = getPreset(presetId).retrieve_anchors || [];
    q = [q, ...anchors].join(" ");
    targets = idx[presetId] ? [presetId] : [];
  } else {
    targets = Object.keys(idx);
  }
  const qTokens = tokenize(q).filter(Boolean);
  if (!qTokens.length) return [];
  const counts = {};
  for (const t of qTokens) counts[t] = (counts[t] || 0) + 1;
  let scored = [];
  for (const scene of targets) scored = scored.concat(scoreScene(idx[scene], counts, scene));
  const reranked = rerankHits((query || "").trim(), scored);
  return reranked.slice(0, Math.max(0, topK));
}

export function buildQuery(brief, userQuery) {
  const parts = [];
  if (userQuery) parts.push(userQuery);
  parts.push(...(brief.tags || []));
  if (brief.free_text) parts.push(brief.free_text);
  const scene = brief.scene || {};
  if (scene.preset_id) parts.push(...(getPreset(scene.preset_id).retrieve_anchors || []));
  return parts.join(" ");
}

export function formatForPrompt(hits) {
  return (hits || []).map((h) => ({ id: h.id, scene: h.scene || "", title: h.title, text: h.text }));
}

export function knowledgeStats() {
  const perScene = {};
  let count = 0;
  for (const s of KNOWLEDGE_SCENE_IDS) {
    const n = (KNOWLEDGE[s]?.entries || []).length;
    perScene[s] = n;
    count += n;
  }
  return {
    version: 2,
    disclaimer: "公开科普与沟通共识整理，仅用于约束对话话术，不构成专业诊疗/法律/咨询意见。",
    count,
    per_scene: perScene,
    retriever: "hybrid / bm25-lite+concept-rerank / per-scene index",
    entries: KNOWLEDGE_SCENE_IDS.flatMap((s) => (KNOWLEDGE[s]?.entries || []).map((e) => ({ id: e.id, title: e.title, tags: e.tags || [], scene: s }))),
  };
}

// ============ 追问 / 标题 / 记忆 ============
export function fallbackQuestions(lastUser) {
  const text = lastUser || "";
  for (const [keywords, questions] of SUGGESTION_FALLBACK_RULES) {
    if (keywords.some((k) => text.includes(k))) return [...questions];
  }
  return [...SUGGESTION_DEFAULT];
}

const _SENTENCE_END = /[。！？!?；;，,\n]/;
const _TITLE_TRIM = new Set(" ，,、.。~～-—…\"'“”‘’ \t".split(""));
function trimTitleChars(s) {
  let start = 0;
  let end = s.length;
  while (start < end && _TITLE_TRIM.has(s[start])) start += 1;
  while (end > start && _TITLE_TRIM.has(s[end - 1])) end -= 1;
  return s.slice(start, end);
}
export function autoTitle(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "新会话";
  let first = trimTitleChars(clean.split(_SENTENCE_END)[0]);
  if (!first) first = trimTitleChars(clean);
  if (!first) return "新会话";
  return first.length > 10 ? first.slice(0, 10) + "…" : first;
}

const _SIGNALS = /(下周|下周[一二三四五六日末]|下个月|明天|后天|今晚|这周|月底|年底|考试|六级|四级|面试|手术|检查|住院|复查|吃药|我妈|我爸|妈妈|爸爸|女朋友|男朋友|老公|老婆|孩子|我要|我打算|我准备|我决定|我要去|我打算去|最(近|怕|想)|一直|总是|忘不了)/;
const _SENT_SPLIT = /[。！？!?；;\n]+/;
const _PHRASE_SPLIT = /[，,、]+/;
const _NEGATED_FACT = /(?:不想|不打算|不准备|没打算|取消|推迟|不去)[^。；！？]{0,12}$/;

export function extractFact(text) {
  const s = (text || "").trim();
  if (!s) return "";
  for (const sentence of s.split(_SENT_SPLIT)) {
    let phrase = "";
    for (const part of sentence.split(_PHRASE_SPLIT)) {
      const p = part.trim();
      if (_SIGNALS.test(p)) { phrase = p; break; }
    }
    if (!phrase) continue;
    if (_NEGATED_FACT.test(sentence)) continue;
    if (phrase.length <= 30) return phrase;
    const m = _SIGNALS.exec(phrase);
    const start = Math.max(0, (m ? m.index : 0) - 12);
    return phrase.slice(start, start + 30).trim();
  }
  return "";
}

// ============ 宠物（pets.py）============
export const MOODS = {
  happy: "心情不错，尾巴一直摇",
  hungry: "有点饿，围着你要吃的",
  sleepy: "有点困，缩成一团打盹",
  lonely: "有点想你，一直望着门口",
  quiet: "安安静静地待着",
};
export const STAGES = {
  new: "刚来到你身边，还带着一点陌生",
  together: "今天一直陪着你，安心地蜷在旁边",
  waiting: "今晚一直在等你的信，时不时望向门口",
  dozing: "两天没等到你，趴在窗台打盹，偶尔抬眼",
  lost: "几天没见，有点生疏了，需要你多陪一会儿",
};

export function petStage(row) {
  if (!row) return "new";
  const last = row.last_checkin || null;
  const gap = gapDays(last);
  if (gap === null) return "new";
  if (gap <= 0) return "together";
  if (gap === 1) return "waiting";
  if (gap === 2) return "dozing";
  return "lost";
}
function gapDays(lastCheckin) {
  if (!lastCheckin) return null;
  const last = dateOnly(lastCheckin);
  if (!last) return null;
  // 本地自然日口径（与签到记录的 todayStr 一致）。此前用 toISOString()（UTC 日），
  // 与本地日混算会在临界时段出现「一会点燃一会没点燃」的状态跳变。
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return Math.round((new Date(today) - new Date(last)) / 86400000);
}
function dateOnly(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function petDict(row) {
  const gap = gapDays(row?.last_checkin);
  const stage = petStage(row);
  return {
    persona_id: row.persona_id,
    name: row.name,
    species: row.species,
    mood: row.mood,
    energy: row.energy,
    streak: row.streak,
    best_streak: row.best_streak != null ? row.best_streak : row.streak,
    last_fed_at: row.last_fed_at,
    last_checkin: row.last_checkin || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    stage,
    stage_text: STAGES[stage],
    days_away: gap != null && gap > 0 ? gap : 0,
  };
}

export function petClause(row) {
  if (!row) return "";
  const name = row.name;
  const species = row.species;
  const mood = row.mood in MOODS ? row.mood : "quiet";
  const energy = row.energy;
  const streak = row.streak;
  const stage = petStage(row);
  const parts = [
    `【伙伴状态】你身边有一只叫${name}的${species}，已经陪你连续${streak}天。`,
    `它此刻${MOODS[mood]}。`,
    {
      new: `${name}刚到你身边不久，你们还在熟悉彼此。`,
      together: `今天你和${name}待在一起，它很安心。`,
      waiting: `${name}今晚一直在等你，你落笔时会不自觉地提到它。`,
      dozing: `${name}这两天没等到你，有点蔫，你说话时会放轻、带点惦记。`,
      lost: `${name}几天没见你了，你提起它时会有点愧疚和牵挂，语气更软。`,
    }[stage],
  ];
  if (energy <= 25) parts.push("它没什么精神，你说话会不自觉地放慢、更温柔。");
  else if (energy >= 80) parts.push("它很活泼，你说话时可以带点轻快的劲儿。");
  parts.push(`它不一定是话题中心，但提到${name}时要用你现在的人格口吻，别像在播报数据。`);
  return parts.join("");
}

// 月历：指定年月的完整格子（周一对齐），首尾用相邻月份补位（前端渲染成灰色）
export function petCalendar(checkins, year, month) {
  const today = new Date();
  const y = year != null ? year : today.getFullYear();
  const m = month != null ? month : today.getMonth(); // 0-based
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const marked = new Set((checkins || []).map((c) => (c.checkin_date ? c.checkin_date : String(c))));
  const first = new Date(y, m, 1);
  const firstDay = (first.getDay() + 6) % 7; // 周一=0
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const out = [];
  // 上月补位
  const prevDays = new Date(y, m, 0).getDate();
  for (let i = firstDay - 1; i >= 0; i--) {
    const d = new Date(y, m - 1, prevDays - i);
    out.push({ date: fmt(d), day: d.getDate(), checked: marked.has(fmt(d)), is_today: false, out: true });
  }
  // 本月
  for (let i = 1; i <= daysInMonth; i++) {
    const d = new Date(y, m, i);
    const ds = fmt(d);
    out.push({ date: ds, day: i, checked: marked.has(ds), is_today: i === today.getDate() && m === today.getMonth() && y === today.getFullYear(), out: false });
  }
  // 下月补位（补满整周）
  while (out.length % 7 !== 0) {
    const d = new Date(y, m + 1, out.length - firstDay - daysInMonth + 1);
    out.push({ date: fmt(d), day: d.getDate(), checked: false, is_today: false, out: true });
  }
  return out;
}

// 心情自动生成：由对话情绪驱动（团子自己有感受），不再让用户手选。
// 返回 mood 值；没有明显情绪信号时返回 null（保持当前心情）。
export function petMoodFromText(text) {
  const t = String(text || "");
  if (!t) return null;
  if (/开心|高兴|哈哈|太好了|哈哈|成功|通过|录取|上岸|获奖|惊喜|兴奋|升职|哈哈笑/.test(t)) return "happy";
  if (/难过|伤心|想哭|哭|委屈|低落|emo|孤独|孤单|压抑|骂我|被骂|欺负/.test(t)) return "missing"; // 它望着门口惦记你
  if (/困|累|疲|睡不|失眠|熬夜|撑不住|打盹/.test(t)) return "sleepy";
  if (/饿|想吃|没吃饭|肚子饿/.test(t)) return "hungry";
  return null;
}

export function memoryClause(facts) {
  if (!facts || !facts.length) return "";
  const lines = facts.map((f) => `- ${f.fact}`).join("\n");
  return `【你记住的关于对方的事】这些是对方告诉过你的，可自然提及，别像复述档案：\n${lines}`;
}

// ============ 装修（decorate.py 兜底）============
const _LOCK_RE = /(?:配色|底色|颜色|色调|色系|主色)\s*(?:不用|不要|不必|不(?:需要|用|能)|别|不用再|保持|不变|不动|别动|别改|不换)|(?:不(?:要|用|需要|想)|别)\s*(?:改|动|换)\s*(?:配色|底色|颜色|色调|色系)|保持(?:现在|原来|当前|原有)(?:的)?(?:配色|底色|颜色|色调)|只(?:加|放|添|摆)(?:个|一朵|一颗|一个)?[^，。；]{0,6}(?:花|星|心|叶|摆件|便签)/;

export function wantsUnchangedTheme(text) {
  return _LOCK_RE.test(text || "");
}

export function stickerFromRequest(text) {
  const verbs = ["放", "加", "贴", "摆", "来", "要", "弄", "插"];
  if (!verbs.some((v) => (text || "").includes(v))) return null;
  for (const [keywords, glyph] of STICKER_FALLBACK) {
    if (keywords.some((k) => (text || "").includes(k))) {
      let h = 0;
      for (const ch of glyph + text) h = ((h << 5) - h + ch.codePointAt(0)) | 0;
      return { id: `s${(Math.abs(h) % 100000).toString(16).padStart(5, "0")}`, type: "sticker", glyph, x: 74, y: 12, text: null };
    }
  }
  return null;
}

export function guardContrast(theme) {
  const data = { ...theme };
  data.text = ensureContrast(data.text, data.bg, 4.5);
  data.text = ensureContrast(data.text, data.surface, 4.5);
  data.primary = ensureContrast(data.primary, data.bg, 3.0);
  data.accent = ensureContrast(data.accent, data.bg, 3.0);
  return data;
}

export function decorate(payload) {
  // payload: { request, theme, skeleton_id, decorations }
  const text = payload.request || "";
  const sticker = stickerFromRequest(text);
  let theme = { ...(payload.theme || {}) };
  let note = "把主色稍微拨暖了一点，其他没动";
  let decos = [...(payload.decorations || [])];

  for (const [keywords, t, n] of DECORATE_FALLBACK) {
    if (keywords.some((k) => text.includes(k))) {
      theme = { ...t };
      note = n;
      if (sticker) {
        decos = [...decos, sticker];
        note = `${n}，右上角给你放了一朵${STICKER_CN[sticker.glyph]}`;
      }
      break;
    }
  }
  if (note === "把主色稍微拨暖了一点，其他没动") {
    // 无关键词命中：主色往暖色轻推一点
    const rgb = hexToRgb(theme.primary);
    if (rgb) {
      const { h, s, l } = rgbToHsl(rgb);
      theme.primary = hslToHex({ h: (h + 14) % 360, s: Math.min(1, s + 0.06), l });
    }
    if (sticker) {
      decos = [...decos, sticker];
      note = `色调轻轻动了一点，放了一朵${STICKER_CN[sticker.glyph]}`;
    }
  } else if (sticker) {
    decos = [...decos, sticker];
  }

  const locked = wantsUnchangedTheme(text);
  const finalTheme = locked ? { ...(payload.theme || {}) } : guardContrast(theme);
  const suffix = locked ? "（AI 这会儿没接上，配色没敢动，摆件先给你放上了）" : "（AI 这会儿没接上，先按推荐配色来）";
  return { theme: finalTheme, note: note + suffix, model: "fallback", mock: true, decorations: decos.slice(0, 12) };
}

// ============ 代码补丁（codegen.py）============
const TOKEN_KEYS = ["primary", "bg", "surface", "text", "accent"];
const ALLOWED_TAGS = new Set([
  "div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li",
  "header", "footer", "main", "section", "article", "aside", "nav",
  "strong", "em", "b", "i", "small", "br", "hr", "blockquote", "code", "pre",
  "time", "figure", "figcaption", "label", "button", "img", "svg", "path",
  "circle", "rect", "line", "polyline", "polygon", "table", "thead", "tbody",
  "tr", "th", "td", "a", "details", "summary",
]);
const VOID_TAGS = new Set(["br", "hr", "img", "path", "circle", "rect", "line", "polyline", "polygon", "input"]);
const ALLOWED_ATTRS = new Set([
  "class", "id", "style", "title", "alt", "src", "href", "width", "height",
  "viewbox", "d", "fill", "stroke", "cx", "cy", "r", "x1", "y1", "x2", "y2",
  "points", "colspan", "rowspan", "datetime", "aria-label", "role", "data-kind",
]);
const ALLOWED_URL = /^(#|\/|\.\/|\.\.\/|https?:\/\/)/i;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const FORBIDDEN_PATTERNS = [
  [/<\s*script\b/i, "禁止 script 标签"],
  [/\bon[a-z]+\s*=/i, "禁止内联事件属性"],
  [/javascript\s*:/i, "禁止 javascript: 协议"],
  [/data\s*:/i, "禁止 data: 协议"],
  [/@import\b/i, "禁止 CSS @import"],
  [/url\s*\(/i, "禁止 CSS url()"],
  [/<\s*(iframe|object|embed|form|link|meta|base)\b/i, "禁止危险标签"],
  [/expression\s*\(/i, "禁止 CSS expression()"],
  [/<\s*!--/i, "禁止 HTML 注释"],
  [/\{\{|\}\}/, "禁止模板插值"],
];

function escHtml(v) {
  return String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function fallbackPatch(spec) {
  const theme = spec.theme || {};
  const copy = spec.page_copy || {};
  const tokens = Object.fromEntries(TOKEN_KEYS.map((k) => [k, theme[k] || "#4f46e5"]));
  const name = spec.name || "新朋友";
  const title = copy.title || `${name}的小站`;
  const greeting = copy.greeting || "你好";
  const opening = spec.opening_message || greeting;
  const placeholder = copy.input_placeholder || "说点什么吧";
  const html =
    '<div class="yz-page">' +
    '<header class="yz-head"><span class="yz-mark">YZ</span>' +
    `<span class="yz-name">${escHtml(name)}</span></header>` +
    '<main class="yz-body">' +
    `<h1 class="yz-title">${escHtml(title)}</h1>` +
    `<p class="yz-greeting">${escHtml(greeting)}</p>` +
    `<blockquote class="yz-opening">${escHtml(opening)}</blockquote>` +
    `<div class="yz-input"><span class="yz-placeholder">${escHtml(placeholder)}</span><span class="yz-send">发送</span></div>` +
    '</main><footer class="yz-foot">言筑 · 由 AI 编译的界面</footer></div>';
  const css =
    '.yz-page{font-family:system-ui,sans-serif;color:var(--yz-text);background:var(--yz-bg);min-height:100%;padding:24px;box-sizing:border-box}' +
    '.yz-head{display:flex;align-items:center;gap:10px;margin-bottom:28px}' +
    '.yz-mark{display:inline-flex;width:34px;height:34px;align-items:center;justify-content:center;background:var(--yz-primary);color:#fff;border-radius:10px;font-size:13px}' +
    '.yz-name{font-size:15px;font-weight:500}' +
    '.yz-body{max-width:520px;margin:0 auto}' +
    '.yz-title{font-size:22px;font-weight:500;margin:0 0 12px;color:var(--yz-primary)}' +
    '.yz-greeting{font-size:14px;line-height:1.7;margin:0 0 20px}' +
    '.yz-opening{margin:0 0 24px;padding:14px 18px;border-left:3px solid var(--yz-accent);background:var(--yz-surface);border-radius:0 8px 8px 0;line-height:1.7;font-size:14px}' +
    '.yz-input{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border:1px solid var(--yz-primary);border-radius:12px;background:var(--yz-surface);font-size:13px}' +
    '.yz-placeholder{color:var(--yz-text);opacity:.6}' +
    '.yz-send{color:var(--yz-primary)}' +
    '.yz-foot{text-align:center;font-size:12px;opacity:.5;margin-top:40px}';
  return { title: `${name}的界面补丁`, summary: "LLM 不可用，已用确定性模板编译（标记待复核）", html, css, theme_tokens: tokens };
}

export function validatePatch(patch) {
  const violations = [];
  const stats = {};
  const html = patch.html || "";
  const css = patch.css || "";
  if (typeof html !== "string" || !html.trim()) violations.push("html 片段为空");
  if (html.length > 20000) violations.push("html 片段超过 20000 字上限");
  if (css.length > 10000) violations.push("css 片段超过 10000 字上限");
  for (const [re, reason] of FORBIDDEN_PATTERNS) {
    if (re.test(html) || re.test(css)) violations.push(reason);
  }
  const stack = [];
  let tagCount = 0;
  const tagRe = /<\s*(\/?)\s*([a-zA-Z][\w-]*)\b([^>]*)>/g;
  const attrRe = /([:\w-]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/g;
  let tm;
  while ((tm = tagRe.exec(html)) !== null) {
    const closing = tm[1];
    const name = tm[2].toLowerCase();
    const attrText = tm[3] || "";
    tagCount += 1;
    if (!ALLOWED_TAGS.has(name)) { violations.push(`标签 ${name} 不在白名单`); continue; }
    let am;
    while ((am = attrRe.exec(attrText)) !== null) {
      const attr = am[1].toLowerCase();
      const value = am[2].replace(/^["']|["']$/g, "");
      if (!ALLOWED_ATTRS.has(attr)) violations.push(`属性 ${attr} 不在白名单`);
      if ((attr === "src" || attr === "href") && value && !ALLOWED_URL.test(value)) violations.push(`URL 协议不允许：${value.slice(0, 40)}`);
    }
    if (VOID_TAGS.has(name)) continue;
    if (closing) {
      if (!stack.length || stack[stack.length - 1] !== name) violations.push(`标签闭合错位：</${name}>`);
      else stack.pop();
    } else {
      stack.push(name);
    }
  }
  if (stack.length) violations.push(`标签未闭合：${stack.slice(-3).join(", ")}`);
  stats.tags = tagCount;

  const tokens = patch.theme_tokens || {};
  for (const k of TOKEN_KEYS) {
    const val = tokens[k] || "";
    if (typeof val !== "string" || !COLOR_RE.test(val)) violations.push(`theme_tokens.${k} 须为 #RRGGBB 色值`);
  }
  if ((css.match(/{/g) || []).length !== (css.match(/}/g) || []).length) violations.push("CSS 花括号不配平");

  const report = {
    valid: !violations.length,
    violations: violations.slice(0, 20),
    stats,
    checks: ["schema", "forbidden-token", "tag-whitelist", "attr-whitelist", "url-scheme", "tag-balance", "css-balance", "color-format"],
  };
  return { valid: !violations.length, report };
}

export function renderPreview(patch) {
  const tokens = patch.theme_tokens || {};
  const varsCss = TOKEN_KEYS.map((k) => `--yz-${k}:${tokens[k] || "#4f46e5"};`).join("");
  const css = patch.css || "";
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<style>:root{${varsCss}}body{margin:0;background:var(--yz-bg)}${css}</style></head><body>${patch.html || ""}</body></html>`
  );
}

// ============ 人格 AI 回复（Mock 确定性）============
// 旧版按骨架套模板 + 原句回显，聊两句就露怯（同一句「今晚不赶时间」连出两次）。
// 改成两段式：
//   1) 话题引擎：识别用户在说什么（考试/累/难过/问候/陪床…），抽出分数、科目等细节，
//      生成真正「接住内容」的回复——这是对话流畅感的主要来源；
//   2) 声线点缀：骨架只贡献低概率的开场/收尾口气，不再整句复读用户原话。
// 仍是确定性生成（同输入同输出），regenerate 用 variant 换选句。

function stableHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function hashPick(arr, salt, variant) {
  return arr[stableHash(`${salt}|${variant}`) % arr.length];
}

function scoreOf(m) {
  const s = m.match(/(\d{1,3})\s*分/);
  return s ? s[1] : null;
}
function subjectOf(m) {
  const s = m.match(/(数学|语文|英语|物理|化学|生物|历史|地理|政治|高数|线代|统计|编程)/);
  return s ? s[1] : null;
}

// 话题规则：按顺序首个命中生效。文案按「表达簇」出四份——
// EF 热络共情 / ET 利落强势 / IF 安静温柔 / IT 克制理性，对应 MBTI 的 E/I × T/F 四象限。
// 同一句话，四种人格说出来完全不一样；同簇内再用 pickUnique 结合上文去重。
// 试探质疑类正则（push_back 话题用；引用上文时也用它跳过同类质疑句）
const PUSH_BACK_RE = /你不关心|你不在乎|关心我吗|在乎我吗|你烦我|嫌我|嫌我烦|不想理我|在敷衍|敷衍我|你不懂|跟你说(没用|有什么用)|说了也没用|你是不是.{0,4}(不想|烦|讨厌|嫌|躲|后悔)|懒得(说|讲)|不想说了|算了不说了|当我没说|觉得我烦|没在听|在听吗|听我说话|根本没听|没认真听|你听了吗|听见了吗|走神/;

const TOPICS = [
  {
    id: "greeting",
    test: /^(你好|您好|嗨|哈喽|hello|hi|在吗|在么|晚上好|早上好|下午好|晚安)(呀|啊|啦|哟|哈)?[\s。！!？?~～]*$/i,
    text: {
      EF: ["嗨嗨，你来啦！今天过得咋样？", "在呢在呢！想聊啥？我茶都泡好了。"],
      ET: ["来了？正好我在。今天咋样——有事儿说事儿，没事儿咱也能随便聊聊。", "在。今天找我是有事先处理，还是就想找个人说说话？两种我都接。"],
      IF: ["……嗯，你来啦。慢慢来，不着急。", "我在呢。想坐会儿，还是想说点什么？"],
      IT: ["来了。今天状态怎么样——要是有什么事想理一理，我可以帮你从头捋。", "在的。不用急着组织语言，你想从哪儿说起都行，我跟着你的思路走。"],
    },
  },
  {
    id: "exam",
    test: /考试|考了|考砸|没考|考得|成绩|分数|排名|挂科|不及格|试卷|满分|月考|期中|期末|高考|考研|答题/,
    build: (m) => {
      const score = scoreOf(m);
      const subject = subjectOf(m);
      const bad = /丢人|差|砸|烂|崩|没考好|没考上|挂|不及格|垫底|退步|倒退|失望|拉胯/.test(m);
      const good = /好|高|满意|过了|进步|第一|满分|上岸|录取|优秀/.test(m) && !bad;
      if (good) {
        return {
          EF: ["哇！！快讲讲，备了多久？出分那会儿啥感觉？", "牛啊！必须嘚瑟一下，哪儿段最难熬现在回头看都值了吧？"],
          ET: ["不错，这是你该拿到的。不过高兴完了咱想想下一步——怎么把这个水平稳住？", "好成绩！说说看，这次哪些方法是真管用的？以后还能接着用。"],
          IF: ["……真好啊，替你开心。慢慢讲，我想听听这一路。", "嗯，你值得。哪一段最难，现在都过去了吧。"],
          IT: ["好消息，而且是可复现的那种最好——说明方法对了，不是运气。这次做对的关键动作是哪几个？", "嗯，祝贺。成绩好一般意味着路径走对了，把这条路径记下来，下次考试就不用重新摸索了。"],
        };
      }
      if (bad) {
        const head = score ? `${score}分` : subject ? `${subject}没考好` : "没考好";
        const tail = subject ? `要不要看看${subject}哪儿丢分最多？` : "想聊聊哪儿丢分最意外不？";
        return {
          EF: [`哎哟，${head}……先抱一个！一次考试而已，又不是人生判决书。${tail}`, `${head}？先别急着骂自己！来，跟我说说哪儿最没想到，我陪你一起看。`],
          ET: [`${head}，是挺打击人的。但我直说：难受解决不了问题，复盘才能。等情绪过去了，咱把卷子摊开，看看丢分丢在哪类题上。`, `${head}。先说结论——一次考试证明不了你不行，只能说明这一场有漏洞。漏洞是「不会」，还是「会做但错了」？这两个修法完全不一样。`],
          IF: [`……${head}，这个数字挺扎人的吧。别把「丢人」俩字往自己身上安，一次考试说明不了你这个人。`, `嗯，先缓一缓，卷子的事等你平静了再看。你不差，真的。`],
          IT: [`${head}确实不理想，但我建议别急着下结论。分数低通常就三种原因：知识点缺、方法不对、或者状态失常——对应的解法完全不同。你觉得你更接近哪种？`, `${head}只是这一场的数据，不构成对你能力的最终评价。等你不那么难受了，我们做个归因：丢分集中在哪几个知识点？会做的有没有失手？把这个搞清楚，下次就有明确的目标了。`],
        };
      }
      return {
        EF: ["出分啦？先别管好坏，快跟我讲讲这一阵是咋熬过来的！", "来，说说！不管结果咋样，你都得先吃顿好的。"],
        ET: ["出分了？行，先说数，再说打算——不管好坏，总得有个下一步。", "成绩出来了。好坏都是既成事实，关键是接下来怎么调整。准备了多久，感觉发挥得怎样？"],
        IF: ["……出分了？先别管好坏，跟我说说这一阵。", "嗯，考试的事别一个人扛。慢慢说。"],
        IT: ["出分了。不管数是多少，先别急着评判自己——我们分两步看：一是结果和预期的差距在哪，二是这阶段的方法有没有用对。你先说说情况？", "嗯，出分了。事实已经定了，能变的是后面。你先讲讲考的什么、感觉如何，我帮你理理下一步。"],
      };
    },
  },
  {
    // 人际冲突通用话题：吵架/冷战/闹掰/绝交，对象自动提取（老师/同学/朋友/爸妈/对象/室友……），
    // 覆盖友情、亲情、爱情、师生、职场等一切「跟人闹矛盾」的场景
    id: "conflict",
    test: /吵架|吵了一架|闹掰|闹翻|闹矛盾|闹不愉快|绝交|冷战|不理我|不睬我|翻脸|和我吵|跟我吵|跟我闹|放.{0,2}鸽子|鸽了|爽约|失约|辜负|背叛|出卖|说我坏话|背后说|排挤|孤立我|骂我|被骂|挨骂|凶我|怼我|欺负|嘲笑|嘲讽|训我|冲我发火|冲我吼|针对我/,
    build: (m) => {
      const whoM = m.match(/老师|同学|同学们|他们|她们|朋友|室友|爸妈|爸爸|妈妈|妈|爸|爹|娘|对象|男朋友|女朋友|闺蜜|兄弟|姐妹|同桌|家人|舍友|同事|领导|前任|网友/);
      const who = whoM ? whoM[0] : "对方";
      return {
        EF: [`哎？跟${who}怎么了？快说说，我先站你这边！`, `跟${who}搞成这样最憋屈了！咋回事，从头给我讲讲？`, `哎哟，先消消气。跟${who}怎么了？说出来，我帮你评评理！`, `跟${who}的事，说来听听？气别闷着，撒出来我接着！`],
        ET: [`跟${who}的矛盾一般就两种：原则问题，还是情绪上头。你这事属于哪种？把经过说说。`, `先别急着下结论。起因是什么、${who}做了什么、你怎么回应的——三段讲清楚，我帮你看看下一步怎么办。`, `行，这事得先分清是谁的问题。感受先放放，把最关键的那次冲突讲给我听。`, `跟${who}的矛盾，先理事实再谈感受。具体发生了什么？你打算怎么办？`],
        IF: [`……跟${who}闹得不愉快了吧。别急着怪自己，先跟我说说发生了什么。`, `……和${who}之间这样，最耗人了。想从哪头说起都行，我不催。`, `嗯，我听着呢。跟${who}之间的这口气，你愿意慢慢吐给我听吗？`, `……被${who}这样对待，换谁心里都堵得慌。慢慢说，我陪着你。`],
        IT: [`冲突多数是沟通错位，不一定是谁的错。说说经过：跟${who}这次，起因是什么？你希望后面怎么处理？`, `嗯。跟${who}的矛盾，先分事实和情绪：发生了什么，你的底线在哪？`, `先说事实经过，再说你想要的结果——把这两件事分开，事情就清楚一半了。剩下的咱们一起理。`, `嗯，先梳理经过：具体哪件事让你最不舒服？之后你打算怎么办？`],
      };
    },
  },
  {
    // 试探/质疑：对人格态度的试探（你不关心我吗/你烦我吗/你敷衍/你不懂/跟你说没用）。
    // 规则：先正面表态（我在乎），再立刻把话题接回去——绝不绕开质问本身
    id: "push_back",
    test: PUSH_BACK_RE,
    build: (m, v, prev = []) => {
      // 从上文找用户最近提到的具体事（跳过质疑句本身），质疑回应里直接引用——不空泛
      let back = "刚才那件事";
      for (const p of prev || []) {
        const s = String(p || "").trim();
        if (s.length >= 2 && !PUSH_BACK_RE.test(s)) {
          back = s.length > 12 ? s.slice(0, 12) : s;
          break;
        }
      }
      return {
        EF: [`怎么会！你说什么我都爱听！来来，刚才你说的「${back}」——快接着讲，我一句没落！`, `瞎说！我惦记着呢！「${back}」后来怎么样了？你继续说，我不打断！`],
        ET: [`关心，所以才让你把话说完。继续：「${back}」，说到哪了？`, `我在听，不然我早走神了。接着讲「${back}」。`],
        IF: [`……抱歉，让你有这种感觉了。我很在意你说的每一句——「${back}」，你想讲的话，我都在听。`, `嗯，我在乎的。可能我回得慢了，但我一直记着你的事。「${back}」，慢慢说。`],
        IT: [`我在关心。正因为关心，才要听完全部事实再回应。继续：「${back}」。`, `不是不关心——是不打断。你接着说「${back}」，我都在记。`],
      };
    },
  },
  {
    id: "school",
    test: /上课|水课|划水|老师|同学|学校|班级|宿舍|课表|逃课|翘课|点名|绩点|学分|班主任|辅导员|同桌|批评|全班|处分|罚站|叫家长/,
    build: (m) => {
      const bad = /讨厌|烦|吵架|吵|骂|怼|冲突|针对|处分|告状|冤枉|凶|惩罚|罚|批评|针对我|看不起|丢脸/.test(m);
      const whoM = m.match(/老师|同学|朋友|室友|爸妈|班主任|辅导员|同桌|舍友|领导|老板|妈|爸/);
      const who = whoM ? whoM[0] : "TA";
      if (bad) {
        return {
          EF: [`哎？跟${who}怎么了？快说说，我先站你这边！`, `讨厌一个人不丢人，TA还是${who}的时候更不丢人。咋回事，从头讲？`, `这也太过分了吧！来，跟我说说${who}干了啥，我帮你评评理！`],
          ET: [`跟${who}的矛盾一般就两种：TA针对你，或者TA说得对但方式让人难受。你这事属于哪种？把经过说说。`, `先别急着下结论。起因是什么、${who}说了什么、你怎么回的——三段讲清楚，我帮你看看问题出在哪、下一步怎么办。`, `行，这事得区分「TA对事不对人」还是「TA就是冲你」。感受先放放，把最关键的那次冲突讲给我听。`],
          IF: [`……跟${who}闹得不愉快了吧。别急着怪自己，先跟我说说发生了什么。`, `嗯，我听着呢。讨厌一个人没关系，不急，慢慢说，我陪你捋。`, `……被${who}那样对待，换谁都会难受的。你想从哪件事说起都行，我不催。`],
          IT: [`和${who}的矛盾多数是沟通错位，不一定是谁的错。说说经过：起因是什么？你希望后面怎么处理？`, `嗯。讨厌${who}和被${who}针对是两回事，应对方式完全不同。先讲讲具体发生了什么？`, `先说事实经过，再说你希望的结果——把这两件事分开，事情就清楚一半了。剩下的咱们一起理。`],
        };
      }
      return {
        EF: ["水课真是全人类的痛！课上你是神游派还是装忙派？哈哈，今天课上都干了啥？", "哈哈水课嘛，熬完就熬完了。今天除了上课还有啥事？", "哈哈这种课就是给手机充电的。今天过得咋样，除了无聊还有别的吗？"],
        ET: ["课水不是你的问题，但时间是你自己的——这门课你打算怎么过？划水划得明白点，别搭进情绪。", "嗯，信息量低的课就当休息。不过想清楚底线：这门课及格就行，还是要绩点？策略完全不同。", "这种课的价值取决于你想从它身上拿什么：学分还是别的。想清楚就不亏。"],
        IF: ["……水课坐一天，挺熬人的吧。今天还有别的安排吗？", "嗯，这种课听着确实容易犯困。今天辛苦了，回来好好歇会儿。", "……嗯，听不进去的课坐着最累。今天回来早点休息吧。"],
        IT: ["水课的本质是时间投入和产出不匹配。如果出勤是硬要求，正好把这段时间留给低耗任务：整理笔记、列个计划都行。", "嗯，这种课与其硬熬，不如定个最小目标：这节课下来带走点什么？哪怕只是把精神养回来也算赢。", "信息量低的课，可以把注意力放在「怎么坐得更舒服」上——靠窗、记点无关的笔记，时间会好过很多。"],
      };
    },
  },
  {
    id: "caregiver",
    test: /陪床|照护|照顾|住院|手术|病房|病床|护理|看护|检查单|病危/,
    text: {
      EF: ["哎哟，陪床的日子可太熬人了！你自己呢？最近一顿踏实饭是啥时候吃的？", "心疼！照顾人的也一样辛苦，你的累我看见了。今天歇着没？"],
      ET: ["照护是场持久战，你先把自己照顾好，才有力气管别人。说真的——你最近睡眠和吃饭还规律吗？", "长期陪护最怕把自己拖垮。咱盘一盘：每天的活儿里，哪些是别人能搭把手的？能分出去就分出去。"],
      IF: ["……陪床的日子，夜里都不敢睡实的吧。你的那份辛苦，我看见了。", "嗯。你先歇口气，今天有几分钟是自己的吗？"],
      IT: ["陪床的人往往被忽略了——医院盯着病人，可你的状态才是这个家的支点。先说现状：病人情况稳不稳定？你每天能睡几个小时？我帮你看看哪里能腾出喘息的空间。", "嗯，照护这件事最讲究可持续。硬撑谁都会，难的是排出一个自己也能活的节奏。你说说现在的安排，我帮你找找能优化的点。"],
    },
  },
  {
    id: "tired",
    test: /累|疲|困|睡不|失眠|熬夜|撑不住|心力交瘁|疲惫|喘不过|忙不过来/,
    text: {
      EF: ["听你这话我都心疼了！今天到底干了啥呀，快给我倒倒苦水。", "累就说累，别硬撑！今晚早点休息，好好吃饭了吗？"],
      ET: ["累成这样说明负荷早超了。来，把事全列出来，我帮你排个优先级——哪些今晚必须干，哪些明天说，哪些压根不用你干。", "直说吧，是活儿太多还是心太累？这两个的解法不一样，前者我帮你砍任务，后者咱得先把心结找出来。"],
      IF: ["……听出来了，你撑了好久了吧。先歇会儿，啥都不用做。", "嗯，慢慢来。今晚啥也不想干也行，我陪着你。"],
      IT: ["累到这个程度，一般是两件事叠加：事情堆得太多，加上心里一直悬着没放下。你是哪种情况？说出来，我帮你把问题拆开，一样一样处理。", "嗯，先别急着振作——累是身体在报警，硬压着不管会出更大的问题。你最近睡得怎么样？是睡不够，还是睡了也不解乏？这两个指向的原因不同。"],
    },
  },
  {
    id: "sad",
    test: /难受|难过|伤心|想哭|哭|委屈|低落|emo|不开心|痛苦|崩溃|失望|孤独|孤单|压抑|心碎|糟心/,
    text: {
      EF: ["哎哟，咋了这是？快跟我说说，别一个人憋着！", "抱抱。难受就全倒出来，我接着呢。"],
      ET: ["出啥事了？具体说说，我帮你看看问题卡在哪。难受归难受，事情总得有个出口，咱一起想办法。", "嗯，听着就不太好受。这样，你先把事讲清楚，情绪咱们后面慢慢消化——两个我都不会不管。"],
      IF: ["……嗯，我在这儿呢。想哭就哭会儿，不用撑着。", "别急。等你准备好了，再慢慢讲给我听。"],
      IT: ["难受不会无缘无故来，背后肯定压着一件事。你不用整理好再说，乱着说也行——是发生了什么，还是积累到某个点绷不住了？", "嗯，我听着。难过的时候人容易把所有事搅在一起看不清。你先说最扎心的那一件，我帮你把它从一堆情绪里单独拎出来，看看它到底有多大。"],
    },
  },
  {
    id: "anxious",
    test: /焦虑|紧张|害怕|担心|恐惧|慌|压力|纠结|怎么办|烦|不安|心慌/,
    text: {
      EF: ["别慌别慌，有我呢！愁的是啥，一股脑倒出来吧！", "我在呢！咱一件一件捋，天塌不下来。"],
      ET: ["先深呼吸一口，然后咱们干正事：把担心的事全列出来，逐个标上「我能控制的」和「我控制不了的」。能控制的马上动手，不能的练着放手。你先说第一件？", "焦虑多半来自悬而未决。说具体点——哪件事今天就能往前推一小步的？先推那一件事，焦虑自然降一半。"],
      IF: ["……先深呼吸。你担心的，是还没发生的吧？说出来，我陪你看看它。", "嗯，别急。恐惧在被看清之前总是最大的一团。慢慢说。"],
      IT: ["担心的事其实分两类：你能影响的，和你完全管不了的。焦虑往往来自把两类混在一起。你愁的这件事，属于哪一类？说出来咱单独看它。", "嗯，焦虑可以拆：最坏的结果是什么？发生的概率多大？真发生了你有哪些应对？这三个问题过一遍，恐惧通常就缩水了。咱们从第一个开始？"],
    },
  },
  {
    id: "work",
    test: /加班|领导|老板|同事|辞职|离职|工作|上班|项目|汇报|开会|工资|面试|职场|方案|绩效|甲方/,
    text: {
      EF: ["又是工作的事？快说说！这些破事儿就该拿出来吐槽吐槽。", "我在呢！领导又咋了？同事又咋了？说来听听。"],
      ET: ["职场上的事说穿了就三条路：改变它、接受它、离开它。你现在这事，属于哪条路的范畴？说说具体情况，我帮你分析值不值。", "嗯，先别急着烦。把事实摆清楚：谁的责任、影响多大、你要的结果是什么——这三个定下来，应对方案自然就出来了。"],
      IF: ["……上班的事，天天都得面对，攒多了确实沉。说说吧，我听着。", "嗯，委屈别憋着。你想到哪说到哪就好。"],
      IT: ["工作里的大部分矛盾，根子就两个：边界不清，或者投入和回报不对等。你现在这个事儿，更像哪一种？把经过说说，我帮你定位问题出在哪一层。", "嗯，我在听。先说事实经过，再说你想要的结果——把这两件事分开，事情就清楚一半了。剩下的，咱们一起理。"],
    },
  },
  {
    id: "love",
    test: /喜欢|暗恋|分手|恋爱|对象|男朋友|女朋友|暧昧|表白|冷暴力|前任|相亲|脱单|异地|吵架/,
    text: {
      EF: ["哎呀感情的事！来来，详细说说，我先嗑为敬！", "我懂我懂，感情里的事最磨人。从头讲，别漏细节！"],
      ET: ["感情问题先搞清楚一个核心：你要的是什么，对方给给得了给不了。别急，从头说现状，我帮你把这两头捋清楚。", "嗯，感情的账最难算，但也不是不能算。你先说说最近发生了什么，再说说你心里想要的结局——咱们对照着看差在哪。"],
      IF: ["……感情的事，很少有标准答案。你想说说，还是先安静待会儿？", "嗯，这种心情很真实。慢慢说，我听着呢。"],
      IT: ["感情的本质是两个人的需求在匹配，不匹配的部位才产生摩擦。你说说最近发生了什么——我想先听事实，再听你的感受，两个我都不跳过。", "嗯，我在听。这段关系里让你反复在意的点是哪个？把它单独拎出来看，比笼统地「感觉不对」更能看清问题。"],
    },
  },
  {
    id: "family",
    test: /我妈|我爸|妈妈|爸爸|家里|父母|家人|爷爷|奶奶|外婆|外公|孩子|兄弟|姐妹|老家/,
    text: {
      EF: ["家里的事最挂心！他们最近咋样？你还好吗？", "哎，跟家人的事我都懂。来，说说哪一段？"],
      ET: ["家里的事千头万绪，但能拆：谁的事、什么性质、你能在哪部分使劲。一件件说，我帮你理出你能做的部分。", "嗯，说具体点——是钱上的事，还是人之间的疙瘩？这两个的处理思路不一样，我分开帮你出主意。"],
      IF: ["……家里的事，牵挂最重。他们最近咋样？", "嗯，跟家人的事往往最深也最难开口。你想说哪一段？"],
      IT: ["家里的事麻烦在牵一发动全身——不像工作，理清逻辑就能办。你先说说具体是哪件事，谁牵涉在内，我帮你看看从哪一头入手阻力最小。", "嗯，我在。家人的事往往拖得久、缠得深，别指望一次理顺。你先讲讲现状，我们把最要紧的那一件先拎出来。"],
    },
  },
  {
    id: "happy",
    test: /开心|高兴|太好了|哈哈|成功|通过|录取|上岸|获奖|惊喜|兴奋|升职|加薪|中奖|第一名/,
    text: {
      EF: ["哇！！快讲快讲，啥好事？！我比你急！", "太棒了吧！必须嘚瑟给我听听，要详细版的！"],
      ET: ["好事！不过先别光高兴——说说这回是怎么成的？把成功的路径搞明白，下次还能照着来一遍。", "不错啊！庆祝是应该的。庆祝完了聊聊下一步：这波好成绩怎么扩大？机会窗口可不等人。"],
      IF: ["……真好啊。听你说这个，我也跟着高兴。", "嗯，替你开心。慢慢讲，我想听听里面的细节。"],
      IT: ["好消息，祝贺。不过我更关心的是：这里面多少是实力，多少是运气？把可复用的部分提炼出来，这份好运才能变成能力。", "嗯，真不错。成功的时候做复盘，效率是最高的——现在你知道哪些做法有效。说说过程？"],
    },
  },
  {
    // 反问承接：对方把问题抛回来（你猜/你说呢/猜猜看），真的接招去猜，而不是回兜底句
    id: "toss_back",
    test: /你猜(吧|呀|啊|看|猜)?|猜猜(看|呗)?|你说呢|你觉得呢|不告诉(你|你们)|卖个关子|就不说|偏不/,
    text: {
      EF: ["行，那我猜——你今天是不是吃到什么特别好吃的了？不对不对，是游戏赢了？快说我对没对！", "让我捋捋……从你这句话的兴奋劲儿看，八成是撞上好运了：捡到钱？被人夸？还是考试押中题了？哈哈到底哪个！", "我猜是那种特别傻但特别快乐的事——比如睡过头反而被表扬了？猜错了你也要告诉我答案！"],
      ET: ["猜可以，但我先说规则：猜对了你得请我喝一杯。第一猜——遇到好事了，而且是意外的那种。", "行，我押一个：跟人有关的好消息。对不对，给个数字——猜对率打几折？", "我不爱瞎猜，但可以陪你玩一轮：三个问题以内，我把它猜出来。第一问：这件事发生在今天吗？"],
      IF: ["……那我猜猜：是一件小小的、只有你自己知道的好事？", "嗯……从你的语气里我猜，是有点害羞但藏不住的那种开心？", "好，让我慢慢猜——是跟别人有关的惊喜吗？"],
      IT: ["基于上下文推断：概率最高的是意外之喜。猜对了吗？", "线索有限，我先给三个假设：好事临门、被认可、或者终于等到了什么。哪个接近？", "可以猜，但给我一个提示能省一半时间——范围是人、事、还是物？"],
    },
  },
  {
    id: "health",
    test: /生病|感冒|发烧|医院|头疼|肚子疼|不舒服|吃药|复诊|胃疼|过敏/,
    text: {
      EF: ["身体要紧啊！看过医生没？现在感觉咋样？", "哎哟，别硬扛！身边有人照应你没？"],
      ET: ["身体的事别拖，其他全靠边站。去医院看了没有？没看的话今天就去，别拿身体赌。", "嗯，先把情况说清楚：什么时候开始的、什么感觉、吃过什么药——这些跟医生描述清楚，比你扛着强。"],
      IF: ["……别硬扛着。今天吃过东西了吗？现在感觉咋样？", "嗯，先照顾好自己，别的都可以等。"],
      IT: ["症状持续多久了？有没有发烧或者其他伴随情况？先把信息说全——身体的问题，越早定位越好处理，别自己扛。", "嗯，看病优先，别的都能等。你先说说症状从什么时候开始的、有没有变化，我陪你理一下要不要现在就去医院。"],
    },
  },
  {
    id: "thanks",
    test: /谢谢|感谢|多谢|辛苦了|麻烦你了/,
    text: {
      EF: ["跟我客气啥！能帮上你我可开心了！", "嘿嘿，不用谢！接着聊呗。"],
      ET: ["跟我客气什么。有事接着说，我一直都在。", "不用谢，这是该做的。后面有需要随时来，别攒到憋不住了才开口。"],
      IF: ["……不客气。你肯说，我就一直在。", "嗯，能帮上就好。"],
      IT: ["不用谢，帮你理清思路本身就是件有意思的事。后面有新情况，随时来说。", "嗯，不客气。理性地讲，你愿意开口求助这件事本身就很聪明——有问题接着问。"],
    },
  },
];

// 泛问兜底：不假装听懂细节，但把问题接住
const QUESTION_RE = /[？?]$|^(怎么|为什么|为何|什么|难道|是不是|能不能|要不要|该不该|如何|你觉得)/;

// ---- 上下文延续：用户只回短句或含糊话时，承接上一轮话题接着聊，而不是当新消息重答一遍 ----
const VAGUE_RE = /不知道|不好说|说不清|说不好|说不上来|不会说|没法说|不知道咋|不知道该/;
const CONTINUE_RE = /^(嗯+|哦+|好+|哈+|额|em+|ok|好的|嗯嗯|哦哦|嗯呢|是吗|真的吗|行吧|得嘞|中|从头(说)?(吧)?|继续|接着说|先说这些|你说|然后呢)[\s。！!？?，,]*$/i;

const VAGUE_POOL = {
  EF: ["没事儿！说不清太正常了。你想到哪说到哪，我接得住！", "不着急哈，先从最扎心的那句说起，剩下的我帮你捋。", "哈哈说不清就对了，说明事儿还没想明白。没事，咱一块儿捋！"],
  ET: ["说不清太正常了，谁面对这种事都找不着词。别想着组织语言了，想到啥说啥，乱的我也听得懂。", "行，那就别硬概括了。你挑最扎心的那一条先说，其他的咱们慢慢补。", "找不到词就先举例子——它像什么？什么时候最明显？说说看。"],
  IF: ["……没事，说不清很正常。这儿没外人，说岔了也没事。", "嗯，不着急。要不先说说，这事是从啥时候开始的？", "……嗯，找不到词就先不说词。它让你想起什么画面、什么事？"],
  IT: ["说不清多半是因为线索太散，还没串起来。咱们按顺序来：这事最早是什么时候开始的？中间发生了什么？现在到哪一步了？", "嗯，不着急下定义。你先挑一个最接近的词，哪怕是错的也没关系——有了起点，我就能帮你把其余的部分问出来。", "行，那换个角度：这件事里，哪个部分最让你在意？先说它，其他的自然就跟出来了。"],
};
const CONTINUE_GENERIC = {
  EF: ["好嘞，你讲！我搬好小板凳了。", "来来，从头说，我不打断你！", "行！你开口我就接得住，说吧！"],
  ET: ["好，从头说吧，按时间顺序来，我跟你捋到底。", "行，我在听。挑要紧的先说，不着急，说到哪算哪。", "好，你讲。讲完咱一起看下一步怎么走。"],
  IF: ["好，慢慢说，我都在。", "嗯，从头来也好，不急。", "……嗯，好。你想从哪讲起都行，我听着。"],
  IT: ["好，那就从头开始，按时间顺序讲，我边听边记要点，掉不了的。", "行，我在听。你按自己的节奏来，不用赶，中间停顿也没关系。", "好，讲吧。哪一段讲岔了我会问，没岔我就不打断你。"],
};

function lastTopicIdOf(prevUserTexts) {
  for (const t of prevUserTexts) {
    for (const rule of TOPICS) {
      if (rule.test.test(t)) return rule.id;
    }
  }
  return null;
}

const QUESTION_POOL = {
  EF: ["这问题我接住了！你是想听建议，还是就想找人说说话？", "来，先说说你是咋想的，咱一起琢磨！", "好问题！不过先别急，把事情的来龙去脉给我讲讲？"],
  ET: ["这问题能解，但得先把目标定清楚。你先说说——你要的是个可行方案，还是想把思路理顺？我按你的需要来。", "问得好。不过先别急着要答案，把背景给我：这事是怎么走到今天的？信息全了我给你的建议才有用。", "能解决，但你得先告诉我：这事里你最想保住的是什么？先定这个，再谈怎么办。"],
  IF: ["……这个问题值得好好想。你先说说，它是因为啥冒出来的？", "嗯，不急。你心里其实有点答案了吧？", "……嗯，这个问题不轻。慢慢想，不着急回答我，先说说你的顾虑？"],
  IT: ["这个问题可以先拆开看：你要解决的具体是什么？约束条件有哪些？把这两点说清楚，答案的范围就缩小一大半了。", "嗯，我先不急着给答案——很多问题在描述清楚的过程中自己就解开了。你先说说这事的前因后果，我看看到哪一步需要我推一把。", "可以解，但先分清主次：这是主要问题，还是连带出来的？前者值得花力气，后者先放放。"],
};
const DEFAULT_POOL = {
  EF: ["然后呢然后呢？我听着呢！", "嗯嗯，接着说！", "后来呢？这事后来怎么样了？", "我在听我在听！往下讲讲？"],
  ET: ["然后呢？接着说，我正听到关键处。", "嗯，说下去。前面说的我都记下了，你接着讲。", "行，往下说。说完这段咱们看看有什么能动的。", "继续。我想知道后面怎么发展的。"],
  IF: ["……嗯，然后呢？我不着急，你慢慢说。", "嗯，我听着呢。", "……好，你接着说，我不催。", "嗯，我在。往下讲，讲到哪都行。"],
  IT: ["嗯，接着说。前面这些信息我先记着，你后面说的我都在对。", "我在听。你接着讲，讲到你想停的地方就停，我再问。", "好，继续。说具体点，细节我帮你串起来。", "嗯，往下说。前后这些事我都在连着看。"],
};

// 从候选里挑一条：和最近几条助手回复相同（或开头雷同）的跳过，避免连续两轮说一样的话。
// 包含式判断（候选前12字出现在历史回复里即算重复）——因为回复拼了开场白/尾语后，
// 开头会变，前缀匹配会漏判（「……嗯。」+「嗯，我听着呢。」查不出上一轮的同一候选）。
// 所有候选都撞车时（池子小、对话长），随机挑一条——确定性轮转会被历史奇偶性带偏，随机至少保证「不连着重复」。
function pickUnique(pool, salt, variant, recent) {
  if (!pool || !pool.length) return "";
  // 句式指纹：连续文字段压成一个 #、只留标点骨架。「跟老师闹得…」「跟妈闹得…」字数不同，
  // 逐字抹#会错位漏判；压缩后只比标点节奏——同句式必撞，强制换句式。
  const pat = (s) => String(s).replace(/[^\s，。！？…、；：]+/g, "#");
  const dupOf = (cand) => {
    if (cand.length <= 12) return recent.some((r) => r === cand);
    const head = cand.slice(0, 12);
    const pHead = pat(cand).slice(0, 12);
    return recent.some((r) => r === cand || r.includes(head) || (pHead.length >= 8 && pat(r).includes(pHead)));
  };
  // 随机起点轮转：均匀覆盖全部候选。stableHash 序列对某些池长分布极差（实测 6 次全落
  // 同两个候选），会导致每轮固定说同一句；随机起点保证「同一话题每次都可能换说法」。
  const start = Math.floor(Math.random() * pool.length);
  for (let k = 0; k < pool.length; k++) {
    const cand = pool[(start + k) % pool.length];
    if (!dupOf(cand)) return cand;
  }
  const fresh = pool.filter((c) => !dupOf(c));
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
  // 全部撞车（同话题连发、池子用尽）：按句式指纹避开上一条刚说过的，再随机
  const lastReply = recent[recent.length - 1] || "";
  const lastPat = lastReply ? pat(lastReply) : "";
  const notLast = pool.filter((c) => {
    if (c.length <= 12) return !lastReply.includes(c);
    const p = pat(c).slice(0, 12);
    return !(lastReply.includes(c.slice(0, 12)) || (p.length >= 8 && lastPat.includes(p)));
  });
  const bag = notLast.length ? notLast : pool;
  return bag[Math.floor(Math.random() * bag.length)];
}

export function mockReply({ name, skeletonId, lastUser, variant = 0, history = [], mbti = null }) {
  const text = (lastUser || "").trim();
  // 人格的表达簇与型：MBTI 决定「同一件事怎么说」，骨架只决定页面长相
  const style = mbti || { cluster: "IF", openers: [], closers: [], type: "", label: "" };
  const cluster = ["EF", "ET", "IF", "IT"].includes(style.cluster) ? style.cluster : "IF";
  // 上文：最近几条助手回复（去重用）与用户消息（承接话题用）
  const recent = history.filter((m) => m.role === "assistant").map((m) => String(m.content || ""));
  const prevUserTexts = history
    .filter((m) => m.role === "user")
    .map((m) => String(m.content || ""))
    .reverse();
  const pickFresh = (pool, salt) => pickUnique(pool, salt, variant, recent);

  // 1) 话题引擎：接住内容（按人格的簇选文案）；prevUserTexts 供「质疑类」回复引用上文
  let core = null;
  for (const t of TOPICS) {
    if (t.test.test(text)) {
      const pools = t.build ? t.build(text, variant, prevUserTexts) : t.text;
      core = pickFresh(pools[cluster] || pools.IF || [], `topic-${t.id}-${cluster}`);
      break;
    }
  }
  // 2) 接不上新话题时，结合上文延续：模糊表达 / 短句承接 / 泛问 / 兜底（同样按簇出话）
  if (!core) {
    if (QUESTION_RE.test(text)) {
      core = pickFresh(QUESTION_POOL[cluster], "question");
    } else if (VAGUE_RE.test(text)) {
      core = pickFresh(VAGUE_POOL[cluster], "vague");
    } else if (CONTINUE_RE.test(text)) {
      core = pickFresh(CONTINUE_GENERIC[cluster], "cont");
    } else {
      core = pickFresh(DEFAULT_POOL[cluster], "default");
    }
  }
  // 3) 型专属口气：低概率缀上 MBTI 的口头禅开场 / 尾语（不再绑骨架，避免「句句都是电台」）
  //    守卫：正文是问句或短问候时不拼开场白；口头禅与正文语义撞车（都在说「我在/我听着」）不拼，
  //    否则会出现「我在哦。嗯……我听着呢。我在呢，一直。」这种复读感。
  let reply = core;
  const SELF_HERE_RE = /我在|我听着?呢|陪着|听你说|一直都在|不催/;
  const openerOk = !/[？?]/.test(core) && !/^(来了|在的|在[。！]|你好|您好|嗨|嗨嗨|哈喽)/.test(core);
  const openRoll = stableHash(`open|${text}|${variant}`) % 100;
  if (openerOk && openRoll < 14 && style.openers && style.openers.length) {
    const opener = style.openers[stableHash(`mvo|${variant}`) % style.openers.length];
    const toneClash = /^(嗯|哦|哈|哎|哟)[，。、]/.test(reply) && /^(嗯|哦|哈|哎|哟)[，。、]/.test(opener);
    const selfClash = SELF_HERE_RE.test(core) && SELF_HERE_RE.test(opener);
    const ellipsisClash = /[…。]$/.test(opener) && /^\.{0,2}…/.test(reply);
    if (!toneClash && !selfClash && !ellipsisClash) reply = opener + reply;
  }
  const closeRoll = stableHash(`close|${text}|${variant}`) % 100;
  if (closeRoll < 15 && !SELF_HERE_RE.test(core) && style.closers && style.closers.length) {
    reply += style.closers[stableHash(`mvc|${variant}`) % style.closers.length];
  }
  // 4) 保底信息量：回复太短（电报句）会显得死板，换成同簇的完整句
  const bare = reply.replace(/[。！!？?~～\s]/g, "");
  if (bare.length < 10) {
    const fuller = pickUnique(
      cluster === "EF" ? ["然后呢然后呢？我听着呢，接着说！", "嗯嗯，我在。你接着讲，我跟着你的思路走。"]
      : cluster === "ET" ? ["嗯，说下去，我正听到关键处。前面说的都记下了。", "接着讲，我在听。想到哪说到哪，我帮你理着。"]
      : cluster === "IF" ? ["……嗯，我在呢。不着急，你慢慢说。", "嗯，我听着呢。你想说啥都说，我陪着你。"]
      : ["嗯，接着说，你前面讲的我都在记。", "我在听。你继续讲，讲到想停的地方就停。"],
      "fallback-short", variant, recent,
    );
    reply = fuller;
  }
  return reply;
}

// ============ 语气子句（scenes.py tone_clause）============
export function toneClause(tone) {
  const bits = [];
  if (tone.calm) bits.push("语气更沉稳：先承接再回应，不急着给方案");
  if (tone.brief) bits.push("回复更简短：控制在三句以内，能一句说完就不写第二句");
  if (tone.no_exclaim) bits.push("不使用感叹号，也不用「呢 / 哦 / 呀」这类语气词");
  if (!bits.length) return "";
  return "【本次对话的语气偏好】" + bits.join("；") + "。这条只影响说法，不改变身份与边界。";
}
