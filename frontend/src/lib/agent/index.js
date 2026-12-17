// 统一智能体应用层（v3）：
//   大语言模型是核心推理基座；本层负责——
//   ① 维护对话上下文（组装 system + 最近多轮历史）
//   ② 保存角色设定（人设/MBTI/场景约束/安全边界全部进 system prompt）
//   ③ 管理会话记忆（sessionState：正在进行的出题、上一轮工具，支撑连贯追问）
//   ④ LLM 可用 → 提交大模型理解与生成，回收后做解析与展示；
//      LLM 不可用 → 自动切换模拟回复模式（全量工具 + 话题引擎），交互不中断。
// 模拟模式下五个板块的工具全部合并：任何人格都能触发计算、复盘、拆解、翻译……不再按场景隔离。

import { routeIntent, runTool } from "./router.js";
import { SCENE_AGENTS } from "./scene_tools.js";
import * as sceneTools from "./scene_tools.js";
import { llmConfigured, chatStream } from "./llm.js";

const TOOL_CN = {
  calculator: "计算器",
  unit_convert: "单位换算",
  datetime: "日历",
  persona_data: "记忆检索",
  mood_history: "情绪复盘",
  breathing_guide: "呼吸引导",
  caregiver_check: "照护自查",
  task_split: "任务拆解",
  quiz_maker: "出题批改",
  knowledge_search: "知识速查",
  negotiation_sim: "话术演练",
  message_polish: "消息润色",
  priority_sort: "优先级排序",
  i_statement: "沟通翻译",
  conflict_deesc: "冲突降温",
  theme_generate: "灵感推荐",
  layout_shuffle: "配色推荐",
};

// 会话级短期记忆：上一轮工具、进行中的出题——支撑「再算一个」「批改答案」这类连贯追问
const sessionState = new Map();

// 场景工具分发表（合并五板块：统一智能体可调用全部）
const SCENE_TOOL_FN_SYNC = {
  mood_history: sceneTools.moodHistory,
  breathing_guide: sceneTools.breathingGuide,
  caregiver_check: sceneTools.caregiverCheck,
  task_split: sceneTools.taskSplit,
  quiz_maker: sceneTools.quizMaker,
  knowledge_search: sceneTools.knowledgeSearch,
  negotiation_sim: sceneTools.negotiationSim,
  message_polish: sceneTools.messagePolish,
  priority_sort: sceneTools.prioritySort,
  i_statement: sceneTools.iStatement,
  conflict_deesc: sceneTools.conflictDeesc,
  theme_generate: sceneTools.themeGenerate,
  layout_shuffle: sceneTools.layoutShuffle,
};

// 全量场景路由（五板块合并）：统一智能体不再按 scene_id 隔离，任何对话都可触发
const ALL_SCENE_ROUTES = Object.values(SCENE_AGENTS).flatMap((a) => a.routes);

const TOOL_FOLLOWUPS = {
  calculator: ["再算一个别的", "cos45 是多少？", "2^10 是多少？"],
  unit_convert: ["再换算一个", "100英尺等于多少米？", "2斤是多少克？"],
  datetime: ["今天星期几？", "现在几点了？"],
  persona_data: ["我们聊了多少条消息？", "我创建过几个人格？"],
  mood_history: ["带我做个呼吸练习", "照护者自查清单"],
  breathing_guide: ["做完了好多了", "复盘一下我的情绪"],
  caregiver_check: ["带我做个呼吸练习", "复盘一下我的情绪"],
  task_split: ["出几道题检验一下", "再拆一个任务"],
  quiz_maker: ["再来一题", "换个科目出题"],
  knowledge_search: ["出几道题检验一下"],
  negotiation_sim: ["演练一轮谈薪", "帮我润色一条回复"],
  message_polish: ["再帮我改一条", "演练一轮向上反馈"],
  priority_sort: ["帮我拆解今天任务"],
  i_statement: ["冲突降温三步是什么？", "再翻译一句"],
  conflict_deesc: ["帮我把这句话翻译成我需要"],
  theme_generate: ["推荐一套配色", "我创建过几个人格？"],
  layout_shuffle: ["给我两个创作灵感"],
};

// ============ ① 上下文与角色设定：组装 LLM 的消息序列 ============
// 角色设定（人设/MBTI/场景约束/安全边界）+ 最近多轮对话历史 + 本轮输入
export function buildSystemPrompt(persona, user) {
  const spec = persona?.spec || {};
  const parts = [];
  if (spec.system_prompt) parts.push(spec.system_prompt);
  if (spec.page_copy?.greeting) parts.push(`开场自我介绍：「${spec.page_copy.greeting}」`);
  const scene = persona?.scene || {};
  if (scene.constraints?.length) parts.push("场景边界：" + scene.constraints.join("；") + "。");
  parts.push("【对话要求】持续感知整场对话，保持角色一致性；支持连贯追问与多轮交流；回复自然口语，像真实的人聊天；不承认自己是 AI、不跳出角色。");
  if (scene.safety_level === "strict") parts.push("【安全边界】不诊断、不给法律结论、拒绝操控性话术；对方情绪危机时先提供求助资源（120 / 12356 心理援助热线）。");
  return parts.filter(Boolean).join("\n");
}

export function buildChatMessages(persona, history, userText) {
  const msgs = [];
  const sys = buildSystemPrompt(persona);
  if (sys) msgs.push({ role: "system", content: sys });
  for (const m of history.slice(-12)) {
    msgs.push({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") });
  }
  msgs.push({ role: "user", content: String(userText || "") });
  return msgs;
}

// ============ ② LLM 生成（核心推理基座，流式）============
// onDelta 逐段回调供界面流式渲染；任何失败向上抛，由调用方回落模拟模式。
export async function generateWithLlm({ persona, history, userText, onDelta, signal, mode }) {
  const messages = buildChatMessages(persona, history, userText);
  return chatStream({ messages, mode, onDelta, signal });
}

// ============ ③ 模拟回复模式（LLM 不可用时的兜底，全量工具可用）============
function composeReply(tool, result, mbti) {
  const cluster = mbti?.cluster || "IF";
  const fact = result.fact || "";
  const lead = {
    EF: [`来啦！`, `安排上！`],
    ET: [`直接上结果：`, `好，看这个：`],
    IF: [`帮你整理好了。`, `嗯，我翻好啦。`],
    IT: [`查完了。`, `整理如下。`],
  }[cluster];
  const opener = lead[Math.floor(Math.random() * lead.length)];
  return `${opener}${fact}`;
}

// 模拟模式的统一工具路由：场景工具（合并全量）→ 通用工具 → null（话题引擎）
function simulateAgent({ text, conn, user, mbti, conversationId, persona }) {
  const session = sessionState.get(conversationId) || {};
  sessionState.set(conversationId, session);

  // 全量场景路由
  for (const r of ALL_SCENE_ROUTES) {
    if (r.test.test(text)) {
      const fn = SCENE_TOOL_FN_SYNC[r.tool];
      if (!fn) break;
      let result;
      try {
        result = fn({ text, conn, user, persona, session });
      } catch (e) {
        result = { ok: false, error: e.message || "工具执行失败" };
      }
      return {
        step: {
          tool: r.tool,
          tool_cn: `${TOOL_CN[r.tool] || r.tool}`,
          input: text.slice(0, 40),
          ok: !!result.ok,
          output: (result.ok ? result.fact : result.error || "没查到").replace(/\n/g, " ").slice(0, 60),
        },
        result,
        followups: TOOL_FOLLOWUPS[r.tool],
      };
    }
  }
  // 通用工具
  const lastAgent = session.lastTool ? { tool: session.lastTool } : null;
  const route = routeIntent(text, lastAgent);
  if (route) {
    let result;
    try {
      result = runTool(route.tool, text, conn, user);
    } catch (e) {
      result = { ok: false, error: e.message || "工具执行失败" };
    }
    if (result.ok) session.lastTool = route.tool;
    return {
      step: {
        tool: route.tool,
        tool_cn: TOOL_CN[route.tool] || route.tool,
        input: text.slice(0, 40),
        ok: !!result.ok,
        output: (result.ok ? result.fact : result.error || "没查到").replace(/\n/g, " ").slice(0, 60),
      },
      result,
      followups: result.ok ? TOOL_FOLLOWUPS[route.tool] : undefined,
    };
  }
  return null;
}

export function runAgentReply({ text, conn, user, mbti, conversationId, persona }) {
  const sim = simulateAgent({ text, conn, user, mbti, conversationId, persona });
  if (!sim) return null;
  const { step, result, followups } = sim;
  if (result.ok) {
    return { steps: [step], reply: composeReply(step.tool, result, mbti), followups };
  }
  const failLead = {
    EF: ["哎呀，这个我没办到——", "呜，这个把我难住了——"],
    ET: ["这个我没办到：", "直说：这个我干不了。"],
    IF: ["……这个我没办到——", "抱歉，这个我不会——"],
    IT: ["办不到。原因：", "数据不支持。原因："],
  }[mbti?.cluster || "IF"];
  const lead = failLead[Math.floor(Math.random() * failLead.length)];
  return { steps: [step], reply: `${lead}${result.error || "输入超出了我的能力范围"}。你换个说法试试？` };
}

export function agentToolName(tool) {
  return TOOL_CN[tool] || tool;
}
