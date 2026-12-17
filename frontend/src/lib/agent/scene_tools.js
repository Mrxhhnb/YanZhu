// 五个场景板块的专属智能体工具。每个场景智能体只做自己场景内的事：
// 工具即「职责边界」的物化——场景页上写的每条承诺（不代写、不给法律结论、拒绝操控术…）
// 都对应这里「做」与「明确拒绝」的实现。全部纯前端、零网络依赖。

import { retrieve } from "../mock/logic.js";

// ============ 心理陪伴 · 心晴守护 ============

// 情绪复盘：翻用户的聊天记录，统计情绪类目分布——「多轮记忆」的可视化
const MOOD_CATS = [
  { id: "疲惫", re: /累|疲|困|睡不|失眠|熬夜|撑不住/ },
  { id: "难过", re: /难受|难过|伤心|想哭|委屈|低落|emo|孤独|孤单|压抑/ },
  { id: "焦虑", re: /焦虑|紧张|害怕|担心|恐惧|慌|压力|纠结|烦/ },
  { id: "生气", re: /生气|愤怒|气死|火大|可恶|讨厌|烦死了/ },
  { id: "开心", re: /开心|高兴|哈哈|太好了|成功|通过|录取|上岸|惊喜/ },
  { id: "身体", re: /生病|感冒|发烧|医院|头疼|肚子疼|不舒服|吃药/ },
];

export function moodHistory(ctx) {
  const convIds = (ctx.conn.conversations || []).filter((c) => c.user_id === ctx.user.id).map((c) => c.id);
  const mine = (ctx.conn.messages || []).filter((m) => convIds.includes(m.conversation_id) && m.role === "user");
  const counts = {};
  for (const m of mine) {
    for (const cat of MOOD_CATS) {
      if (cat.re.test(m.content || "")) counts[cat.id] = (counts[cat.id] || 0) + 1;
    }
  }
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) {
    return { ok: true, fact: `翻了翻我们的 ${mine.length} 条对话，还没出现明显的情绪信号。想说点什么，我都在。` };
  }
  const top = ranked.slice(0, 3).map(([k, v]) => `${k} ${v} 次`).join("、");
  const advice = ranked[0][0] === "疲惫" ? "听起来你一直撑着——今天有没有十分钟是完全属于自己的？"
    : ranked[0][0] === "难过" ? "难过出现得不少。不用急着好起来，这里可以慢慢说。"
    : ranked[0][0] === "焦虑" ? "担心的事攒了不少。要不要挑一件最沉的，我们一起掂量掂量？"
    : ranked[0][0] === "生气" ? "有些火气憋在对话里。气没有错，说说发生了什么。"
    : ranked[0][0] === "开心" ? "好消息不少呢！这份心情值得记住。"
    : "身体的事记得放在第一位。";
  return { ok: true, fact: `翻了我们的对话：出现最多的是——${top}。${advice}` };
}

// 呼吸引导：4-7-8 呼吸法，文字分步
export function breathingGuide(ctx) {
  return {
    ok: true,
    fact: "来做个 4-7-8 呼吸，跟着节奏来：\n① 用鼻子吸气 4 秒（心里数 1-2-3-4）\n② 屏住呼吸 7 秒\n③ 用嘴缓缓呼气 8 秒\n④ 重复 4 轮。\n做完告诉我感觉，我们再继续。",
  };
}

// 照护者自查：陪床场景的「你也要照顾好自己」
export function caregiverCheck(ctx) {
  return {
    ok: true,
    fact: "照顾别人之前，先过一遍这张自查单：\n① 今天吃过一顿热饭了吗\n② 过去 24 小时睡满 4 小时了吗\n③ 今天有 10 分钟是属于自己的吗\n④ 有可以搭把手的人吗\n哪一条没做到，就先从那一条开始。你的状态，也是病人的底气。",
  };
}

// ============ 学习搭子 · 学伴 ============

// 任务拆解：把「作业/复习」拆成今天能做完的番茄块——只拆解引导，绝不代写
export function taskSplit(ctx) {
  const t = ctx.text;
  const hours = (/[0-9.]+\s*(?:个)?\s*(?:小时|h)/.exec(t) || [])[0];
  const h = hours ? parseFloat(hours) : 2;
  const taskM = /(作业|复习|论文|背单词|刷题|错题|笔记|预习|周记|作文|阅读)/.exec(t);
  const task = taskM ? taskM[1] : "任务";
  const blocks = Math.max(1, Math.min(8, Math.round((h * 60) / 30)));
  const plan = [];
  for (let i = 1; i <= blocks; i++) {
    plan.push(`第 ${i} 块（25 分钟）：${i === 1 ? "先做最不想做的那部分" : i === blocks ? "收尾+过一遍今天的错点" : `继续推进，卡住就标注跳过`}`);
    if (i < blocks) plan.push(`休息 5 分钟：${i % 2 ? "喝水走动" : "闭眼，别碰手机"}`);
  }
  return {
    ok: true,
    fact: `把「${task}」拆成今天能做完的步子（按 ${h} 小时算，${blocks} 个番茄块）：\n${plan.join("\n")}\n\n先动手第 1 块就行，做了再算。题不会做可以问我思路——但我不代写。`,
  };
}

// 出小题：内置小题库；Agent 会记住出的题，用户下一轮回答时自动批改（多轮记忆）
const QUIZ_BANK = {
  数学: [
    { q: "cos60° 等于多少？", a: "0.5|1/2|二分之一" },
    { q: "2 的 10 次方是多少？", a: "1024" },
    { q: "√144 等于多少？", a: "12" },
  ],
  英语: [
    { q: "「坚持」的英文（动词，s 开头）？", a: "stick|persist|persevere" },
    { q: "I ___ (be) to Beijing twice. 填什么？", a: "have been" },
    { q: "「换句话说」的英文短语（i 开头）？", a: "in other words" },
  ],
  语文: [
    { q: "「但愿人长久，千里共婵娟」的作者是谁？", a: "苏轼|苏东坡" },
    { q: "「(Map) 地图」……开个玩笑。改考：修辞「借代」和「借喻」的核心区别是什么？", a: "相关|本体|借代用相关物|借喻是比喻" },
    { q: "《出师表》是谁写给谁的？", a: "诸葛亮|刘禅" },
  ],
  物理: [
    { q: "光在真空中的速度约是多少（每秒）？", a: "3×10^8|300000|三十万公里|3亿米" },
    { q: "串联电路里电流处处怎样？", a: "相等|一样" },
    { q: "功率的单位是什么？", a: "瓦特|瓦|w" },
  ],
};

export function quizMaker(ctx) {
  // 批改模式：上一轮 Agent 出过题，这条消息像答案 → 判分
  if (ctx.session && ctx.session.quiz) {
    const { q, a, subject } = ctx.session.quiz;
    const hit = a.split("|").some((x) => ctx.text.toLowerCase().includes(x.toLowerCase().split("|")[0]));
    ctx.session.quiz = null;
    if (hit) return { ok: true, fact: `答对了！「${q}」的标准答案：${a.split("|")[0]}。${subject}这块你可以，再来一道还是换科？` };
    return { ok: true, fact: `差一点。这题（${q}）的答案是：${a.split("|")[0]}。别灰心，记住这个点，下一题。` };
  }
  const subjectM = /(数学|英语|语文|物理|化学|历史|地理)/.exec(ctx.text);
  const subject = subjectM ? subjectM[1] : "数学";
  const bank = QUIZ_BANK[subject] || QUIZ_BANK.数学;
  const pick = bank[Math.floor(Math.random() * bank.length)];
  if (ctx.session) ctx.session.quiz = { ...pick, subject };
  return { ok: true, fact: `来，${subject}小测一道：\n「${pick.q}」\n\n把答案打在下面，我来批改。` };
}

// 知识点速查：检索当前场景的学习语料（只摘要引导，不代写）
export function knowledgeSearch(ctx) {
  const presetId = ctx.persona?.scene_id && ctx.persona.scene_id !== "free" ? ctx.persona.scene_id : "study";
  let hits = [];
  try {
    hits = retrieve(ctx.text, 2, presetId) || [];
  } catch {
    hits = [];
  }
  if (!hits.length) return { ok: false, error: "知识库里没翻到相关内容，你把概念名说具体点？" };
  const top = hits[0];
  const body = (top.text || top.body || "").slice(0, 120);
  return { ok: true, fact: `查到了「${top.title || top.id}」：${body}……（详见知识库原文）。理解了概念，剩下的练习得你自己动笔——需要我出几道题检验吗？` };
}

// ============ 职场沟通演练 · 演练场 ============

// 话术演练：谈薪 / 拒绝 / 向上反馈——给结构化模板（不编法律条文、不给法律结论）
const SCRIPTS = {
  谈薪: {
    title: "谈薪",
    steps: "① 先摆事实：这个周期你做成了什么（数据/结果，不是苦劳）\n② 给锚点：市场同岗位大致区间（你自己查的，我不编数字）\n③ 表诉求：直接说期望值，别等对方猜\n④ 留余地：对方推托时问「那我们以什么为节点再谈一次？」",
    warn: "注意：谈崩不等于要辞职，别用辞职当筹码——除非你真的准备好了。",
  },
  拒绝: {
    title: "拒绝",
    steps: "① 缓冲：认可对方的事重要\n② 拒绝：直接说「这次接不了」，不要编三个理由\n③ 补位：给一个替代方案或时间点\n④ 封口：别留下「下次可以」的模糊暗示",
    warn: "注意：拒绝的是事，不是人。语气可以软，结论要硬。",
  },
  向上反馈: {
    title: "向上反馈",
    steps: "① 结论先行：第一句就说你要什么（决策/资源/支持）\n② 事实支撑：两三条关键信息，别铺垫故事\n③ 给选项：带 1-2 个你倾向的方案去，让领导做选择题不做问答题\n④ 确认收尾：复述结论和下一步，避免「我以为」",
    warn: "注意：反馈情绪之前先想清楚你要的结果是什么。",
  },
};

export function negotiationSim(ctx) {
  const t = ctx.text;
  const key = /谈薪|加薪|涨工资|工资|薪资/.test(t) ? "谈薪" : /拒绝|推掉|不想接|怎么说不/.test(t) ? "拒绝" : /汇报|领导|向上|反馈|请示/.test(t) ? "向上反馈" : null;
  if (!key) return { ok: false, error: "演练需要具体场景：谈薪、拒绝、还是向上反馈？" };
  const s = SCRIPTS[key];
  return { ok: true, fact: `「${key}」的演练脚本：\n${s.steps}\n\n${s.warn}\n想真练一轮？把你要说的第一句话打出来，我扮对方接招。` };
}

// 消息润色：把要发的话改得职场得体（规则改写，不联网）
export function messagePolish(ctx) {
  const raw = ctx.text.replace(/^.*?(?:改成|润色|帮我把|这句话)?[:："]?/, "").trim();
  const src = /[:：]["「]?([^"」]{4,})/.exec(ctx.text);
  const body = (src ? src[1] : raw).trim();
  if (!body || body.length < 3) return { ok: false, error: "把你要发的那句话发给我（用「：」隔开），我帮你改" };
  let out = body;
  out = out.replace(/你总是/g, "最近几次").replace(/你从来不/g, "目前还没有");
  out = out.replace(/必须|马上|立刻/g, "方便的话今天内");
  out = out.replace(/不行|不可以|办不到/g, "这次可能接不了");
  if (!/[吗？]/.test(out) && /^(帮|请|能不能|可以)/.test(out)) out += "吗？";
  const wrapped = `${out}\n\n要点：先给结论，再给理由；「你总是」这类话换成具体次数——对方才不会立刻竖起防御。`;
  return { ok: true, fact: `改好了：\n「${wrapped}」` };
}

// 优先级排序：忙不过来时的取舍框架
export function prioritySort(ctx) {
  return {
    ok: true,
    fact: "忙不过来时按这三刀切：\n① 有截止时间的先挑出来——今天必须交的，优先级最高\n② 别人等你回复的排第二（卡着别人就是欠着别人）\n③ 重要但不急的，定一个具体时间，不写进清单就永远不会做\n把你的待办列给我，我陪你切一遍。",
  };
}

// ============ 亲密关系沟通 · 沟通翻译 ============
// 场景边界（strict）：把「你总是」换成「我需要」、冲突降温、拒绝操控术

export function iStatement(ctx) {
  const m = /你(?:总是|老是|从来不|从不|每次)([^，。！？]*)/.exec(ctx.text);
  if (m) {
    const behavior = m[1].trim() || "这样做";
    return {
      ok: true,
      fact: `翻译成「我需要」的说法：\n原句：「你总是${behavior}」\n改说：「当${behavior}发生的时候，我会觉得不被在意。我需要的是${behavior.includes("回") ? "忙完之后回我一句" : "我们提前说一声"}。」\n\n「你总是」是指控，对方听到的是攻击；「我需要」是邀请，对方听到的是台阶。`,
    };
  }
  return {
    ok: true,
    fact: "把「你总是 / 你从来不」换成「我看到…我感到…我需要…」三段式：\n① 我看到：只说事实（这周三次没回消息）\n② 我感到：说自己的感受（我会担心、会失落）\n③ 我需要：提具体可行的请求（忙完回我一句就好）\n把你想说的原话发给我，我帮你翻成这个格式。",
  };
}

export function conflictDeesc(ctx) {
  return {
    ok: true,
    fact: "冲突降温三步：\n① 停：任一方音量上来就喊停 20 分钟（不是冷战，是约定好「回来继续」）\n② 翻译：把对方的狠话翻译成需求——「你怎么这么烦」往往是「我需要被理解」\n③ 归队：回到「我们 vs 问题」，不是「我 vs 你」\n\n底线提醒：不翻旧账、不人身攻击、不动手砸东西。这三条破一条，先离开现场。",
  };
}

// ============ 自由创作 · 创作工坊 ============

const THEMES = [
  { id: "radio", name: "深夜电台", hint: "适合温柔陪伴系，ON AIR 红点很有氛围" },
  { id: "diary", name: "手账书信", hint: "适合内向慢热系，纸胶带和日期戳" },
  { id: "terminal", name: "终端风", hint: "适合毒舌理性系，等宽字体磷光绿" },
  { id: "letter", name: "素笺短札", hint: "适合正式克制系，横线信纸加邮戳" },
  { id: "oracle", name: "塔罗占卜", hint: "适合神秘玄学系，深紫金边牌阵" },
  { id: "receipt", name: "深夜小票", hint: "适合市井烟火系，热敏纸小票" },
  { id: "garden", name: "植物标本", hint: "适合安静自然系，学名斜体叶脉分隔" },
  { id: "casefile", name: "侦探卷宗", hint: "适合悬疑推理系，牛皮纸机密红章" },
  { id: "bbs", name: "复古论坛", hint: "适合怀旧接地理系，楼层帖签名档" },
  { id: "starship", name: "星舰通讯", hint: "适合科幻非人感，深空HUD扫描线" },
  { id: "potion", name: "炼金配方", hint: "适合奇幻古怪系，羊皮纸冒泡坩埚" },
  { id: "neon", name: "霓虹街", hint: "适合赛博直白系，黑底灯管发光字" },
];

export function themeGenerate(ctx) {
  const t = ctx.text;
  const pick = THEMES.filter((x) => !/排除|不要/.test(t) || !t.includes(x.name));
  const a = pick[Math.floor(Math.random() * pick.length)];
  let b = pick[Math.floor(Math.random() * pick.length)];
  if (b.id === a.id) b = pick[(pick.indexOf(a) + 3) % pick.length];
  return {
    ok: true,
    fact: `给你两个灵感：\n① ${a.name}——${a.hint}\n② ${b.name}——${b.hint}\n\n定好方向就回工作台选限定词开搭；风格可以随时在「外观」里重装修。`,
  };
}

export function layoutShuffle(ctx) {
  const palettes = [
    "深夜暖金：底 #141821 / 主 #d9a441 / 强调 #e0744f——沉静里带一点温度",
    "暖纸书卷：底 #f6efe2 / 主 #8a6a3a / 强调 #ab7f48——旧书的安心感",
    "清爽冷调：底 #eefafb / 主 #0e7490 / 强调 #3a9bac——干净、克制",
    "柔和粉调：底 #fdf3f5 / 主 #d4738f / 强调 #e0a0b2——软和圆润",
  ];
  const p = palettes[Math.floor(Math.random() * palettes.length)];
  return { ok: true, fact: `给「${ctx.persona?.name || "你的页面"}」推荐一套配色——${p}。到聊天页的「外观」里说一句「换个${p.slice(0, 4)}配色」就能现场装修。` };
}

// ============ 路由注册：每个场景智能体的「职责地图」============
// key 与场景 preset id 对应（care/study/work/family/free）
export const SCENE_AGENTS = {
  care: {
    name: "心晴守护",
    duty: "情绪复盘、呼吸引导、照护者自查；危机表达必须转求助资源，不诊断不开药",
    routes: [
      { test: /情绪|状态怎么样|最近.{0,6}(总是|一直)|复盘|分析.{0,4}情绪/, tool: "mood_history" },
      { test: /呼吸|冷静不下来|放松|平复|心慌.*怎么办|睡不着.*放松/, tool: "breathing_guide" },
      { test: /陪床.{0,8}(自查|提醒)|照顾自己|自我关怀|照护者/, tool: "caregiver_check" },
    ],
    followups: ["复盘一下我的情绪", "带我做个呼吸练习", "照护者自查清单"],
  },
  study: {
    name: "学伴",
    duty: "任务拆解、出题批改、知识点速查；不代写、不代解，拆到今天能做完",
    routes: [
      { test: /计划|安排|拆[解分]|来不及|时间不够|怎么复习|备考|几天.{0,4}做完/, tool: "task_split" },
      { test: /出.{0,3}道|考考我|小测|练习题|再来一题|批改/, tool: "quiz_maker" },
      { test: /知识点|概念|定义|是什么意思|怎么理解/, tool: "knowledge_search" },
    ],
    followups: ["帮我拆解今天的复习计划", "出几道数学小测题", "考考我英语"],
  },
  work: {
    name: "演练场",
    duty: "话术演练（谈薪/拒绝/向上反馈）、消息润色、优先级排序；不编数据、不给法律结论",
    routes: [
      { test: /谈薪|加薪|涨工资|薪资|拒绝.{0,6}(话术|怎么说)|向上.{0,4}(反馈|汇报)|辞职.{0,4}怎么说/, tool: "negotiation_sim" },
      { test: /润色|改一下|怎么回(复)?|这话怎么说|帮我把/, tool: "message_polish" },
      { test: /优先级|先做哪个|排个序|忙不过来/, tool: "priority_sort" },
    ],
    followups: ["演练一轮谈薪", "帮我润色一条回复", "忙不过来怎么排序"],
  },
  family: {
    name: "沟通翻译",
    duty: "「你总是」→「我需要」翻译、冲突降温三步；strict 护栏：拒绝操控术、不站队拱火",
    routes: [
      { test: /你总是|你从来不|你每次|怎么跟.{0,6}(说|沟通)|翻译|一开口就吵/, tool: "i_statement" },
      { test: /降温|冷静|吵起来.{0,6}怎么办|缓和|越吵越凶/, tool: "conflict_deesc" },
    ],
    followups: ["帮我把这句话翻译成我需要", "冲突降温三步是什么？"],
  },
  free: {
    name: "创作工坊",
    duty: "骨架灵感推荐、配色装修建议、创作历史查询；评审只提建议，不越人格底线",
    routes: [
      { test: /灵感|推荐.{0,4}(风格|骨架|主题)|搭个什么|什么.{0,4}风格|换个骨架/, tool: "theme_generate" },
      { test: /配色|装修|好看|颜色|外观/, tool: "layout_shuffle" },
      { test: /我创建过|我搭过|几个人格|创作历史/, tool: "persona_data" },
    ],
    followups: ["给我两个创作灵感", "推荐一套配色", "我创建过几个人格？"],
  },
};
