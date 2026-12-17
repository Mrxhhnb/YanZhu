// Agent 内置工具集：全部纯前端实现，零网络依赖，随 dist 一起打包。
// 这是「智能体能力边界」的物化：能算的（数学/换算/日期）、能查的（本浏览器内的用户数据）——
// 不假装能联网搜索，不做超出离线范围的承诺。

// ============ 计算器 ============
// 递归下降解析：+ - * / % ^ ( )、sin/cos/tan/sqrt/log/ln/abs、pi/π/e。
// 中文语境默认角度制（cos30 = cos30°），显式写 rad/弧度 才按弧度。
// 常见特殊角优先给精确形式（√3/2 这类），其余给数值。

const EXACT_DEG = {
  cos: { 0: "1", 30: "√3/2", 45: "√2/2", 60: "1/2", 90: "0", 120: "-1/2", 135: "-√2/2", 150: "-√3/2", 180: "-1", 270: "0", 360: "1" },
  sin: { 0: "0", 30: "1/2", 45: "√2/2", 60: "√3/2", 90: "1", 120: "√3/2", 135: "√2/2", 150: "1/2", 180: "0", 270: "-1", 360: "0" },
  tan: { 0: "0", 30: "√3/3", 45: "1", 60: "√3", 180: "0", 360: "0" },
};

const CONSTS = { pi: Math.PI, π: Math.PI, e: Math.E };

function fmtNum(x) {
  if (!isFinite(x)) return "∞";
  if (Math.abs(x) < 1e-10) return "0";
  const r = Math.round(x * 1e6) / 1e6;
  return String(r);
}

function toRadians(x, useDeg) {
  return useDeg ? (x * Math.PI) / 180 : x;
}

// 预处理：中文口语句 → 表达式；补全 sin30 这类缺括号写法
export function normalizeExpr(raw) {
  let s = String(raw || "");
  s = s.replace(/[×xX]/g, "*").replace(/÷/g, "/").replace(/，/g, ",").replace(/π/g, "pi");
  s = s.replace(/的平方/g, "^2").replace(/的立方/g, "^3").replace(/的平方根|的开方/g, "^0.5");
  s = s.replace(/加上|加/g, "+").replace(/减去|减/g, "-").replace(/乘以|乘/g, "*").replace(/除以|除/g, "/");
  // 去掉中文口语包装词（router 已提取核心，这里再兜一层）
  s = s.replace(/等于多少|是多少|等于几|是多少呀|多少|计算|算一下|算一下下|帮我算|请算|求|结果|等于|得出|[?？!！。，、\s'"\u2019\u2018\u201c\u201d\u00b7\u02c9~～`]+/g, "");
  // sin30 → sin(30)；sqrt2 → sqrt(2)；但 sin(30+10) 已有括号不动；sinpi → sin(pi)
  s = s.replace(/\b(sin|cos|tan|sqrt|log|ln|abs)\s*(?!\()\s*([0-9.]+|pi|e)\b/g, "$1($2)");
  // 掐头去尾：「那cos45呢」→「cos(45)」——去掉数学内容前的引导语和尾部语气词
  const firstMath = s.search(/[0-9]|sin|cos|tan|sqrt|log|ln|abs|pi/);
  if (firstMath > 0) s = s.slice(firstMath);
  s = s.replace(/(呢|呀|啊|吧|哦|么|吗|了)+$/g, "");
  return s;
}

// 递归下降求值。返回 { value, exact, desc } 或抛 Error(中文原因)
export function evalExpr(src, useDeg = true) {
  let pos = 0;
  const s = src;
  const peek = () => s[pos];
  const eat = (ch) => {
    if (s[pos] === ch) {
      pos += 1;
      return true;
    }
    return false;
  };
  const skip = () => {
    while (pos < s.length && s[pos] === " ") pos += 1;
  };

  function expr() {
    let v = term();
    for (;;) {
      skip();
      if (eat("+")) v += term();
      else if (eat("-")) v -= term();
      else return v;
    }
  }
  function term() {
    let v = factor();
    for (;;) {
      skip();
      if (eat("*")) v *= factor();
      else if (eat("/")) {
        const d = factor();
        if (d === 0) throw new Error("除数不能为 0");
        v /= d;
      } else if (eat("%")) {
        const d = factor();
        if (d === 0) throw new Error("取模的除数不能为 0");
        v %= d;
      } else return v;
    }
  }
  function factor() {
    let v = unary();
    skip();
    if (eat("^")) {
      const e = factor(); // 右结合：2^3^2 = 2^9
      v = Math.pow(v, e);
    }
    return v;
  }
  function unary() {
    skip();
    if (eat("-")) return -unary();
    if (eat("+")) return unary();
    return primary();
  }
  function primary() {
    skip();
    // 常量
    for (const [name, val] of Object.entries(CONSTS)) {
      if (s.startsWith(name, pos)) {
        pos += name.length;
        return val;
      }
    }
    // 函数
    const fm = /^(sin|cos|tan|sqrt|log|ln|abs)/.exec(s.slice(pos));
    if (fm) {
      const fn = fm[1];
      pos += fn.length;
      skip();
      let arg;
      if (eat("(")) {
        arg = expr();
        skip();
        if (!eat(")")) throw new Error("括号没有闭合");
      } else {
        arg = unary();
      }
      if (fn === "sqrt") {
        if (arg < 0) throw new Error("负数没有实数平方根");
        return Math.sqrt(arg);
      }
      if (fn === "log") {
        if (arg <= 0) throw new Error("对数的真数必须大于 0");
        return Math.log10(arg);
      }
      if (fn === "ln") {
        if (arg <= 0) throw new Error("自然对数的真数必须大于 0");
        return Math.log(arg);
      }
      if (fn === "abs") return Math.abs(arg);
      // 三角：角度制查精确表
      const rad = toRadians(arg, useDeg);
      if (useDeg && Math.abs(arg - Math.round(arg)) < 1e-9) {
        const deg = Math.round(arg) % 360;
        const exact = EXACT_DEG[fn][String(deg)];
        if (exact !== undefined) {
          lastExact = { fn, deg, exact };
          const num = fn === "cos" ? Math.cos(rad) : fn === "sin" ? Math.sin(rad) : Math.tan(rad);
          return num;
        }
        if (fn === "tan" && (deg === 90 || deg === 270)) throw new Error(`tan(${deg}°) 没有定义（趋向无穷）`);
      }
      lastExact = null;
      return fn === "cos" ? Math.cos(rad) : fn === "sin" ? Math.sin(rad) : Math.tan(rad);
    }
    // 数字
    const nm = /^[0-9]+(\.[0-9]+)?/.exec(s.slice(pos));
    if (nm) {
      pos += nm[0].length;
      return parseFloat(nm[0]);
    }
    if (eat("(")) {
      const v = expr();
      skip();
      if (!eat(")")) throw new Error("括号没有闭合");
      return v;
    }
    throw new Error(`「${s[pos] || "结尾"}」这里看不懂`);
  }

  let lastExact = null;
  const value = expr();
  skip();
  if (pos < s.length) throw new Error(`「${s.slice(pos, pos + 6)}」多出来一段看不懂`);
  return { value, exact: lastExact };
}

// 对外主入口：自然语言 → 计算结果对象
// 返回 { ok, fact, detail } / { ok: false, error }
export function calculator(text) {
  const useDeg = !/rad|弧度/i.test(text);
  const expr = normalizeExpr(text);
  if (!expr || !/[0-9]/.test(expr)) return { ok: false, error: "没找到能算的数字" };
  try {
    const { value, exact } = evalExpr(expr, useDeg);
    const unit = useDeg ? "°" : " rad";
    let fact;
    if (exact) {
      const num = fmtNum(value);
      fact = `${exact.fn}(${exact.deg}${unit}) = ${exact.exact}${num !== exact.exact ? ` ≈ ${num}` : ""}`;
    } else {
      fact = `${expr.replace(/\*/g, "×").replace(/\//g, "÷")} = ${fmtNum(value)}`;
    }
    return { ok: true, fact, detail: fmtNum(value), expr, value };
  } catch (e) {
    return { ok: false, error: e.message || "这个式子我没算明白" };
  }
}

// ============ 单位换算 ============
// 长度 / 重量 / 温度。汇率离线无数据，明确拒绝。
const LEN = { mm: 0.001, 毫米: 0.001, cm: 0.01, 厘米: 0.01, m: 1, 米: 1, km: 1000, 千米: 1000, 公里: 1000, inch: 0.0254, 英寸: 0.0254, ft: 0.3048, 英尺: 0.3048, mile: 1609.344, 英里: 1609.344 };
const WEIGHT = { g: 1, 克: 1, kg: 1000, 千克: 1000, 公斤: 1000, 斤: 500, 磅: 453.592, ton: 1e6, 吨: 1e6 };
const TEMP = ["摄氏度", "℃", "°c", "华氏度", "℉", "°f", "开尔文", "k"];

export function unitConvert(text) {
  const m = /(-?[0-9.]+)\s*([^\s，。？?到等于]+)\s*(?:换算?成|换成|等于多少|是多少|to|=)\s*([^\s，。？?=]+)/i.exec(text);
  if (!m) return { ok: false, error: "没认出要换算的量，比如「30摄氏度换算成华氏度」" };
  const [, numS, fromRaw, toRaw] = m;
  const num = parseFloat(numS);
  const from = fromRaw.toLowerCase();
  const to = toRaw.toLowerCase();
  // 温度
  const isTempFrom = TEMP.some((t) => from.includes(t)) || from === "℃";
  const isTempTo = TEMP.some((t) => to.includes(t));
  if (isTempFrom || isTempTo) {
    const c = from.includes("华") || from.includes("f") ? ((num - 32) * 5) / 9 : from.includes("开") || from === "k" ? num - 273.15 : num;
    let out;
    if (to.includes("华") || to.includes("f")) out = (c * 9) / 5 + 32;
    else if (to.includes("开") || to === "k") out = c + 273.15;
    else out = c;
    return { ok: true, fact: `${num}${fromRaw} = ${fmtNum(out)}${toRaw}`, detail: fmtNum(out) };
  }
  // 长度 / 重量
  const table = LEN[from] !== undefined && LEN[to] !== undefined ? LEN : WEIGHT[from] !== undefined && WEIGHT[to] !== undefined ? WEIGHT : null;
  if (!table) return { ok: false, error: `「${fromRaw} → ${toRaw}」这组单位我换不了（汇率类需要联网，离线模式不支持）` };
  const out = (num * table[from]) / table[to];
  return { ok: true, fact: `${num}${fromRaw} = ${fmtNum(out)}${toRaw}`, detail: fmtNum(out) };
}

// ============ 日期时间 ============
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

export function datetime(text) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  if (/现在几点|几点了|几点钟|时间/.test(text)) {
    return { ok: true, fact: `现在是 ${pad(now.getHours())}:${pad(now.getMinutes())}` };
  }
  const dm = /(今年|明年)?\s*(\d{4})?-?(\d{1,2})月(\d{1,2})日?(?:还有多少天|还有几天|多少天)/.exec(text)
    || /距(?:离)?\s*(\d{4})?-?(\d{1,2})月(\d{1,2})日?(?:还有|多少)天/.exec(text);
  if (dm) {
    const g = dm.filter(Boolean);
    const y = g[1] && /^\d{4}$/.test(g[1]) ? Number(g[1]) : now.getFullYear();
    const mo = Number(g[2]);
    const d = Number(g[3]);
    const target = new Date(y, mo - 1, d);
    let days = Math.ceil((target - now) / 86400000);
    if (days < 0 && y === now.getFullYear()) {
      days = Math.ceil((new Date(y + 1, mo - 1, d) - now) / 86400000);
      return { ok: true, fact: `到明年${mo}月${d}日还有 ${days} 天` };
    }
    return { ok: true, fact: `到${y}年${mo}月${d}日还有 ${Math.max(0, days)} 天` };
  }
  return { ok: true, fact: `今天是 ${dateStr} 星期${WEEK[now.getDay()]}` };
}

// ============ 用户数据查询（memory_query）============
// 数据源就是本浏览器的应用数据（conn），多轮记忆的可见化：Agent 替你翻记录
export function personaData(conn, user, text) {
  const pid = user.primary_persona_id;
  const persona = (conn.personas || []).find((p) => p.id === pid);
  const personaName = persona ? persona.name : "你的伙伴";
  if (/宠物|喂食|等级|几级/.test(text)) {
    const pet = (conn.pets || []).find((p) => p.persona_id === pid);
    if (!pet) return { ok: true, fact: `${personaName}还没有宠物，在聊天页的「宠物」里可以领养一只` };
    return { ok: true, fact: `${personaName}的宠物是${pet.name || "无名小家伙"}，${pet.stage || "幼年"}阶段，亲密度 ${pet.intimacy ?? 0}` };
  }
  if (/几个人格|多少人|创建过|生成过/.test(text)) {
    const n = (conn.personas || []).filter((p) => p.user_id === user.id).length;
    return { ok: true, fact: `你一共创建过 ${n} 个人格${n === 1 ? "，就是现在这位" : ""}` };
  }
  if (/聊了多久|多少条|几条消息|聊了多少/.test(text)) {
    const convIds = (conn.conversations || []).filter((c) => c.user_id === user.id).map((c) => c.id);
    const msgs = (conn.messages || []).filter((m) => convIds.includes(m.conversation_id));
    const mine = msgs.filter((m) => m.role === "user").length;
    const days = new Set(msgs.map((m) => (m.created_at || "").slice(0, 10))).size;
    const dayStr = days > 1 ? `，聊了 ${days} 天` : "";
    return { ok: true, fact: `我们一共聊了 ${msgs.length} 条消息，其中你说了 ${mine} 句${dayStr}` };
  }
  if (/聊过什么|说过什么|记不记得|还记得/.test(text)) {
    const convIds = (conn.conversations || []).filter((c) => c.user_id === user.id).map((c) => c.id);
    const mem = (conn.persona_memories || []).filter((m) => convIds.length && m.persona_id === pid).slice(-3);
    if (mem.length) return { ok: true, fact: `我记得这些：${mem.map((m) => m.fact || m.content || "").filter(Boolean).join("；")}` };
    const mine = (conn.messages || []).filter((m) => convIds.includes(m.conversation_id) && m.role === "user").slice(-3);
    if (mine.length) return { ok: true, fact: `你最近说过：「${mine.map((m) => (m.content || "").slice(0, 14)).join("」「")}」` };
    return { ok: true, fact: "我们的聊天记录还是空的，说点什么吧" };
  }
  return { ok: false, error: "这块我没查到" };
}
