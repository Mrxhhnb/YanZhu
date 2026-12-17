// LLM 推理基座客户端：经 Python 中转（项目根 llm_server.py，端口 8300）访问本地 LM Studio。
// 【前置步骤】见 llm_server.py 头部注释：打开 LM Studio → 加载模型 → Developer 页 Start Server → python llm_server.py
// 设计原则：中转/模型不可用时抛错（错误信息为中转翻译好的中文提示），调用方自动回落模拟模式。
// 注意：按需求前端不直接请求 LM Studio，由后端 Python 中转；本地服务无需任何密钥。

const PROXY_CHAT = "http://127.0.0.1:8300/api/chat";
const PROXY_HEALTH = "http://127.0.0.1:8300/api/health";

// 本地中转模式：无需任何配置，始终尝试调用；失败时由调用方回落模拟模式。
export function llmConfigured() {
  return true;
}

// 健康探测：只探测 Python 中转是否可达（LM Studio 的连通性由中转在对话时检查并给出中文提示）
export async function pingLlm() {
  try {
    const res = await fetch(PROXY_HEALTH, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { ok: false, error: `中转服务异常（HTTP ${res.status}）` };
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "中转服务未启动：请先运行 python llm_server.py，并确认 LM Studio 已加载模型、开启了本地服务",
    };
  }
}

// 对话：messages 为 [{role:"system"|"user"|"assistant", content}]，mode 为对话分支。
// onDelta 逐段回调（中转为非流式，这里把完整回复切段，界面依旧逐字上屏）；失败抛错。
export async function chatStream({ messages, mode = "companion", onDelta, signal }) {
  let system = "";
  const chat = [];
  for (const m of messages || []) {
    if (m.role === "system" && !system) system = String(m.content || "");
    else if (m.role === "user" || m.role === "assistant") {
      const c = String(m.content || "").trim();
      if (c) chat.push({ role: m.role, content: c });
    }
  }
  let res;
  try {
    res = await fetch(PROXY_CHAT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, system, messages: chat }),
      signal: signal || AbortSignal.timeout(95000), // 比中转的 90s 略长
    });
  } catch {
    // 连不上中转本身：llm_server.py 没启动（Failed to fetch / 超时）
    throw new Error("中转服务未启动：请运行 python llm_server.py，并确认 LM Studio 已开启本地服务");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 中转已把三类故障翻译成中文：没启动 LM Studio / 响应超时 / 没加载模型
    throw new Error(data.detail || `中转服务错误（HTTP ${res.status}）`);
  }
  const full = String(data.reply || "").trim();
  if (!full) throw new Error("模型返回为空");
  if (onDelta) {
    const step = 2;
    for (let i = 0; i < full.length; i += step) onDelta(full.slice(i, i + step));
  }
  return full;
}
