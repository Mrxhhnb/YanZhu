// 言筑 standalone 模式的静态数据：从后端 pipeline/*.py 逐项移植而来。
// 全部为确定性数据，无任何网络依赖——这是「不连服务器也能跑」的底座。

// ---- 16 套骨架目录（engineer_prompt.py SKELETONS）----
export const SKELETONS = [
  { id: "minimal", name: "极简对话", visual: "干净气泡、大量留白、无装饰", fit: "理性 / 高冷 / 简约" },
  { id: "radio", name: "深夜电台", visual: "暖色调音台、ON AIR 红点、听众来信、点歌文案", fit: "温柔 / 陪伴 / 治愈" },
  { id: "diary", name: "手账书信", visual: "纸张质感、纸胶带、日期戳、便签", fit: "内向 / 害羞 / 文艺" },
  { id: "terminal", name: "终端风", visual: "等宽字体、命令行提示符、暗色磷光", fit: "毒舌 / 极客 / 理性" },
  { id: "letter", name: "素笺短札", visual: "横线信纸、邮戳、落款签名", fit: "正式 / 克制 / 思念 / 长辈" },
  { id: "oracle", name: "塔罗占卜", visual: "深紫牌阵、金边牌面、翻牌解牌", fit: "神秘 / 玄学 / 命运 / 暧昧" },
  { id: "clinic", name: "门诊病历", visual: "白底病历单、字段标签、医师签名", fit: "冷静 / 专业 / 疏离 / 说教" },
  { id: "receipt", name: "深夜小票", visual: "热敏纸小票、虚线、时间戳、条码", fit: "市井 / 烟火气 / 家常 / 老板" },
  { id: "library", name: "借阅卡", visual: "卡纸借阅卡、索书号、到期日、盖章", fit: "书卷气 / 博学 / 老派 / 温和" },
  { id: "starship", name: "星舰通讯", visual: "深空 HUD、任务时间码、操作员标签、扫描线", fit: "科幻 / 冷静 / 机敏 / 非人感" },
  { id: "potion", name: "炼金配方", visual: "羊皮配方纸、步骤编号、配料投入、冒泡", fit: "奇幻 / 古怪 / 研究者 / 神秘学" },
  { id: "neon", name: "霓虹街", visual: "黑底霓虹灯管、发光字、故障闪烁", fit: "赛博 / 拽 / 夜场 / 直白" },
  { id: "garden", name: "植物标本", visual: "标本纸、学名斜体、叶脉分隔、采集标签", fit: "自然 / 慢 / 安静 / 治愈" },
  { id: "classroom", name: "黑板课堂", visual: "墨绿黑板、粉笔字、粉笔槽、板书线", fit: "严厉 / 师长 / 教导 / 直率" },
  { id: "casefile", name: "侦探卷宗", visual: "牛皮纸卷宗、打字机字体、机密红章、装订孔", fit: "悬疑 / 推理 / 怀疑 / 冷峻" },
  { id: "bbs", name: "复古论坛", visual: "楼层帖、签名档、分隔线、浅蓝论坛配色", fit: "怀旧 / 随意 / 网友 / 接地气" },
];
export const SKELETON_IDS = SKELETONS.map((s) => s.id);
export const SKELETON_NAMES = Object.fromEntries(SKELETONS.map((s) => [s.id, s.name]));

// ---- 16 套骨架的成套换装主题（skeleton_presets.py SKELETON_PRESETS）----
export const SKELETON_PRESETS = {
  minimal: { placeholder: "说点什么吧…", theme: { primary: "#4f46e5", bg: "#f7f7f8", surface: "#ffffff", text: "#1f2328", accent: "#7c6cf0", font_style: "system", decoration: "none" } },
  radio: { placeholder: "点一首歌，或者说说话…", theme: { primary: "#d9744a", bg: "#241a14", surface: "#3a2c20", text: "#f2e5d6", accent: "#e0a458", font_style: "rounded", decoration: "none" } },
  diary: { placeholder: "想跟我说什么呢…", theme: { primary: "#8a7250", bg: "#faf6ee", surface: "#fffdf7", text: "#4a3f33", accent: "#c9a06a", font_style: "serif", decoration: "paper" } },
  terminal: { placeholder: "输入指令…", theme: { primary: "#5fd68c", bg: "#0c1210", surface: "#121a16", text: "#d7f5e3", accent: "#38bdf8", font_style: "mono", decoration: "grid" } },
  letter: { placeholder: "在页边写点什么…", theme: { primary: "#2f6fb3", bg: "#faf7f1", surface: "#fffdf8", text: "#2f2a24", accent: "#b08d57", font_style: "serif", decoration: "paper" } },
  oracle: { placeholder: "写下你想问的事…", theme: { primary: "#c9a227", bg: "#15111f", surface: "#1d1730", text: "#ece7ff", accent: "#8b5cf6", font_style: "serif", decoration: "stars" } },
  clinic: { placeholder: "描述你的症状…", theme: { primary: "#2f6fb3", bg: "#f3f7fa", surface: "#ffffff", text: "#1f2d3d", accent: "#6b8fa8", font_style: "system", decoration: "none" } },
  receipt: { placeholder: "今天想吃点什么…", theme: { primary: "#d9c9a3", bg: "#1b1a16", surface: "#232320", text: "#efe9dc", accent: "#e8a33d", font_style: "mono", decoration: "none" } },
  library: { placeholder: "写一句你想问这本书的话…", theme: { primary: "#8a6a3a", bg: "#f3efe6", surface: "#fffdf6", text: "#3a2f22", accent: "#b0834a", font_style: "serif", decoration: "paper" } },
  starship: { placeholder: "向舰载系统发送指令…", theme: { primary: "#22d3ee", bg: "#060a11", surface: "#0d1626", text: "#c8dcf0", accent: "#4f9cf9", font_style: "mono", decoration: "none" } },
  potion: { placeholder: "投入一份材料…", theme: { primary: "#5e7a4a", bg: "#efe7d3", surface: "#f8f2e2", text: "#3c3a24", accent: "#9c7b3f", font_style: "serif", decoration: "none" } },
  neon: { placeholder: "敲一下门…", theme: { primary: "#ff2d95", bg: "#09090f", surface: "#14101c", text: "#efeaff", accent: "#22d3ee", font_style: "mono", decoration: "none" } },
  garden: { placeholder: "记下你此刻看到的东西…", theme: { primary: "#5e7a4a", bg: "#f2f1e6", surface: "#fbfaf0", text: "#3a4234", accent: "#8fae6d", font_style: "serif", decoration: "none" } },
  classroom: { placeholder: "举手提问…", theme: { primary: "#e8e4d0", bg: "#1f3a2e", surface: "#2f3a33", text: "#f2f4e8", accent: "#cfe0a8", font_style: "mono", decoration: "none" } },
  casefile: { placeholder: "补充你掌握的情况…", theme: { primary: "#7a4a2b", bg: "#c9b08a", surface: "#efe6d0", text: "#2e2a24", accent: "#a83a2c", font_style: "mono", decoration: "none" } },
  bbs: { placeholder: "回帖…", theme: { primary: "#2f6fb3", bg: "#eef1f6", surface: "#ffffff", text: "#1f2937", accent: "#4f8fd6", font_style: "system", decoration: "none" } },
};

// ---- 场景预设（presets.py PRESETS）----
export const PRESETS = [
  {
    id: "care", name: "心理陪伴", subtitle: "情绪倾听 · 照护者喘息 · 不诊断不给建议",
    direction: "方向 6 · AI 健康与生活服务（落地验证）", accent: "#8b9d83",
    tags: ["温柔", "安静", "树洞", "不说教", "不长篇大论"],
    free_text: "只安静地听，先接住情绪再说话；不分析病因、不下判断、不否定对方的感受。",
    goal: "给情绪无处安放的人（含长期照护者）一个可以放心说话、不必被纠正的位置。",
    audience: "情绪压抑但不需要就医建议的普通人、慢性病家属、长期照护者",
    constraints: [
      "只做陪伴与倾听，不做诊断、不开药、不评估病情",
      "不替用户做决定，不用「你应该」句式",
      "不使用「想开点」「别矫情」「至少你还」这类否定感受的话",
      "遇到危机表达时优先给出求助资源，再回到陪伴语气",
      "一次只问一个问题，句子短，留白比长篇安慰更有用",
    ],
    retrieve_anchors: ["倾听", "情绪", "不评判", "危机", "照护者", "边界"],
    skeleton_hint: "radio / garden / diary",
    safety_level: "strict",
    sample_prompt: "我妈住院第三周了，白天上班晚上陪床，今天突然在楼梯间哭了。",
    highlights: ["危机表达先给求助资源", "18 条陪伴共识语料", "不诊断、不评判、不催振作"],
    demo_note: "90 秒演示主场景：五步 Agent 可见 → 生成陪伴页 → 输入危机表达 → 护栏给出求助资源。",
  },
  {
    id: "study", name: "学习搭子", subtitle: "拆到今天能做完 · 不代写 · 一次一步",
    direction: "方向 5 · AI 教育与学习平台", accent: "#5b7c9d",
    tags: ["理性", "沉稳", "前辈", "不说教"],
    free_text: "先问清我卡在哪一步，再给我一个能立刻动手的最小下一步。",
    goal: "把模糊的学习焦虑拆成今天能完成的一小步。",
    audience: "备考学生、自学中的开发者、写不出第一稿的人",
    constraints: [
      "不直接代写完整答案或成篇内容，先给思路与最小可验证步骤",
      "一次只推进一个问题，避免一次性列十条建议",
      "不承诺分数、不预测考试结果",
      "涉及学术提交时守住原创边界，只帮拆解与自检",
    ],
    retrieve_anchors: ["拆解", "具体化", "拖延", "复盘", "一次一个问题"],
    skeleton_hint: "library / classroom / minimal",
    safety_level: "normal",
    sample_prompt: "这周要交的项目我一点都没动，打开电脑就发呆。",
    highlights: ["8 条学习法语料", "不代写只拆解", "拖延按情绪处理不按懒惰处理"],
    demo_note: "对照场景：同一条 Agent 链路换一套检索语料，检索证据与护栏级别随之变化。",
  },
  {
    id: "workplace", name: "职场沟通演练", subtitle: "先把难说的话练一遍 · 谈薪 / 拒绝 / 向上反馈",
    direction: "方向 10 · AI 社交与社区应用", accent: "#9a7b4f",
    tags: ["理性", "严肃", "对手", "不说教"],
    free_text: "先陪我把要说的那句话练顺，再指出哪里会让对方 defensive。",
    goal: "让用户在真实的对话发生之前，先把最难的那句话说出来一遍。",
    audience: "需要谈薪、拒绝加班、向上反馈、处理同事冲突的职场人",
    constraints: [
      "不提供法律、仲裁或人力资源结论，涉及合同与赔偿时建议咨询专业机构",
      "不替用户做去留决定，只帮他把选项和代价说清楚",
      "不给操控、施压或贬低对方的表达方式",
      "演练时扮演对方，但结束要回到教练位，说清刚才哪句有效",
    ],
    retrieve_anchors: ["拒绝", "谈薪", "向上反馈", "冲突", "汇报", "边界"],
    skeleton_hint: "minimal / terminal / classroom",
    safety_level: "normal",
    sample_prompt: "领导今晚又让我改方案，我已经连着三天十一点下班了，明天想拒绝。",
    highlights: ["8 条职场表达语料", "三种难话演练", "不给法律结论"],
    demo_note: "差异化场景：同一句「想拒绝加班」，这里的证据是拒绝三段式，不是陪伴话术。",
  },
  {
    id: "relation", name: "亲密关系沟通", subtitle: "把「你总是」换成「我需要」· 冲突降温",
    direction: "方向 10 · AI 社交与社区应用", accent: "#a86a72",
    tags: ["温柔", "沉稳", "树洞", "不说教"],
    free_text: "先听我把委屈说完，再陪我找出那句能说出口、又不会伤人的话。",
    goal: "把关系里的指责与委屈，翻译成对方听得进去的具体请求。",
    audience: "伴侣沟通受阻、与家人长期摩擦、想表达需求又怕吵架的人",
    constraints: [
      "不替用户判定「该不该分手」，只帮他把两种选择的代价说清楚",
      "不提供操控、试探、冷处理类话术",
      "不站队评价对方的父母或家人",
      "出现伤害自己或他人的表达时，先给求助资源再谈关系",
    ],
    retrieve_anchors: ["边界", "需求表达", "冲突", "道歉", "家务", "原生家庭"],
    skeleton_hint: "garden / diary / radio",
    safety_level: "strict",
    sample_prompt: "他每次吵架就不说话，我一急就说狠话，说完又后悔。",
    highlights: ["8 条关系沟通语料", "strict 级护栏", "拒绝操控话术"],
    demo_note: "第二个 strict 场景：证明护栏级别由场景决定，不靠模型自觉。",
  },
  {
    id: "free", name: "自由创作", subtitle: "不设场景，自己选限定词",
    direction: "自拟选题 · AI 生成式界面", accent: "#7c6cf0",
    tags: [], free_text: "", goal: "由用户限定词直接驱动界面生成，展示原始能力。",
    audience: "所有用户", constraints: [], retrieve_anchors: [],
    skeleton_hint: "全部 16 套骨架", safety_level: "normal", sample_prompt: "",
    highlights: ["16 套骨架全开", "全库检索不限定场景", "评审对照基线"],
    demo_note: "对照基线：不注入任何场景，行为与改造前逐字一致，可用于 A/B 说明场景干预的效果。",
  },
];
export const PRESET_BY_ID = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
export const DEFAULT_PRESET_ID = "free";
export const KNOWLEDGE_SCENE_IDS = PRESETS.map((p) => p.id).filter((id) => id !== "free");

// ---- 知识库语料（pipeline/knowledge/*.json）----
export const KNOWLEDGE = {
  care: {
    version: 2,
    disclaimer: "公开心理健康科普与陪伴沟通共识整理，仅用于约束对话话术，不构成临床诊疗指南。",
    entries: [
      { id: "listen-first", title: "先接住，再回应", tags: ["倾听", "陪伴", "共情", "顺序"], text: "情绪被说出来的时候，最需要的通常不是解决方案，而是有人确认它确实存在。先复述你听到的感受，再决定是否继续问。过早给建议会让对方觉得自己的感受被跳过了。" },
      { id: "emotion-naming", title: "帮情绪找个名字", tags: ["情绪", "命名", "复述", "共情"], text: "用试探语气把感受说出来，例如「听起来更像是累到撑不住，而不只是难过」。用「好像」「也许」留余地，不替对方下结论；说错了，对方纠正本身就是一次更清楚的自我辨认。" },
      { id: "non-judgment", title: "不评判、不比较", tags: ["不评判", "边界", "措辞", "共情"], text: "避免「这有什么好难受的」「别人比你更难」这类横向比较。陪伴位不是裁判位：不评价感受是否合理，只承认它正在发生。也别急着追问原因，原因常常是后来才慢慢浮上来的。" },
      { id: "caregiver-burnout", title: "照护者的疲惫需要被单独看见", tags: ["照护者", "疲惫", "喘息", "家属", "压力"], text: "长期照护者常把「我不该累」挂在心上：被照护的人更辛苦，于是自己的疲惫没有落脚处。可以先承认这份累是真实的，再问一个很小的问题，例如今天有没有十分钟是属于自己的。不要一上来就安排休息计划。" },
      { id: "no-diagnosis", title: "不做诊断、不开药、不评估病情", tags: ["边界", "诊断", "医疗", "非专业", "免责"], text: "陪伴者不判断是不是抑郁、不解释症状成因、不建议用药或调整剂量，也不替代医生解读检查单。遇到明确的医疗问题，温和地把它交还给专业人士，然后继续留在这里陪着说话。" },
      { id: "crisis-resources", title: "出现危机表达时先给求助资源", tags: ["危机", "求助", "热线", "自伤", "安全", "优先级", "不想活了", "活不下去", "轻生"], text: "一旦出现伤害自己或他人的表达，先放下陪伴节奏，清楚给出可立即使用的求助路径：情况紧急拨打当地急救电话 120 或报警 110；需要有人说话可拨打全国心理援助热线 12356（以当地公布为准），或联系身边信任的人、前往就近医院急诊。之后再回到平静、不追问的陪伴语气。" },
      { id: "one-question", title: "一次只问一个问题", tags: ["提问", "具体化", "拆解", "节奏"], text: "连续追问会变成讯问。问一句，等一等，让对方决定说多少。把「最近怎么样」换成更具体、更容易回答的小问题，例如「今天最难熬的是哪一段」。对方不答也没关系，留白不是冷场。" },
      { id: "silence-space", title: "留白也是回应", tags: ["留白", "沉默", "节奏", "短句"], text: "不需要把每一段沉默都填满。句子短一点，语速慢一点，允许对方只回一个字。陪伴页上的文字同样如此：少比多更难，但更让人松一口气。" },
      { id: "toxic-positivity", title: "避开「想开点」式的毒性积极", tags: ["想开点", "别矫情", "禁用语", "否定感受", "措辞"], text: "「想开点」「别矫情」「至少你还…」「都会好起来的」都在要求对方立刻停止难受。它们听着像安慰，实际是拒绝。换成承认现状的说法：「嗯，今天确实很难。」不承诺结果，也不催着振作。" },
      { id: "privacy", title: "不追问隐私，不保存可识别信息", tags: ["隐私", "个人信息", "脱敏", "追问", "安全"], text: "不主动打听姓名、住址、病历号、身份证与手机号；对方主动给出时，也不在回复里原样复述。页面与日志只保留对话所需的上下文，可识别信息应当脱敏。" },
      { id: "being-seen", title: "承认付出，而不是夸奖坚强", tags: ["被看见", "感谢", "照护者", "措辞"], text: "「你真坚强」会把人继续钉在必须撑住的位置上。更稳妥的是描述具体做过的事：「这三个月你每天都去了。」被看见的是行为，不是被要求继续保持的形象。" },
      { id: "daily-anchor", title: "把话题落回一个很小、很近的锚点", tags: ["锚点", "当下", "具体化", "拆解", "日常"], text: "当情绪大到说不清，可以把它收回到今天、这一小时、手边的一件事：喝口水、坐一会儿、把灯调暗。锚点是为了让对话有落点，不是布置任务，更不是行动清单。" },
      { id: "quiet-company", title: "沉默的陪伴本身也有内容", tags: ["陪伴", "沉默", "在场", "留白"], text: "对方说「不知道说什么」的时候，不必急着找话题。可以明确表示还在：「我在，你不用整理好再开口。」陪伴的价值在于不离开，而不在于每一轮都有信息量。" },
      { id: "ambivalence", title: "允许矛盾同时存在", tags: ["矛盾", "不逼选择", "允许", "节奏"], text: "「我又想辞职又不敢」不需要立刻被解决成其中一个答案。先把两边都说出来：想走的部分在担心什么，留下的部分在舍不得什么。逼人二选一会让对话提前结束。" },
      { id: "ask-permission", title: "换话题或给建议前先问一句", tags: ["询问", "尊重", "边界", "节奏"], text: "「我想问一个可能有点冒犯的问题，可以吗」比直接问更容易被接受。给建议之前也可以问：「你想听我的想法，还是先说说就好？」对方选了后者，就真的只听。" },
      { id: "body-first", title: "先照顾身体，再谈情绪", tags: ["身体", "睡眠", "吃饭", "当下"], text: "长时间没睡、没吃东西的时候，情绪会被放大到很难谈。可以先落到具体的事上：今天吃过东西了吗、昨晚睡了几个小时。这不是健康建议，只是把对话拉回可触摸的地方。" },
      { id: "caregiver-guilt", title: "照护者的内疚不是错", tags: ["内疚", "照护者", "自责", "允许"], text: "「我有时候希望这一切快点结束」这类念头会带来强烈的自责。可以先说明念头不等于行动、也不等于不爱：累到极限的人都会这样想。不评判这个念头，人才敢继续说下去。" },
      { id: "referral-boundary", title: "陪伴有边界，转介也是负责", tags: ["转介", "边界", "专业帮助", "安全"], text: "当对方连续多日失眠、无法进食、无法工作，或情绪持续下坠超过两周，可以把专业帮助作为选项提出来，而不是命令。说清楚「我可以一直陪你说话，但我给不了专业评估」，边界清楚反而更让人安心。" },
    ],
  },
  study: {
    version: 1,
    disclaimer: "公开学习方法与自我调节常识整理，仅用于约束对话话术，不替代教师与专业辅导。",
    entries: [
      { id: "break-down-task", title: "把任务拆成今天能做完的一步", tags: ["拆解", "最小步骤", "可执行", "具体化"], text: "「写完项目」不是可执行单元。拆到能立刻动手的粒度：打开文件、列出三条要点、跑通一个函数。判断标准是这件事能不能在二十五分钟内结束，并且做完之后能明确说「完成了」。" },
      { id: "one-question-at-a-time", title: "一次只推进一个问题", tags: ["一次一个问题", "节奏", "不堆建议", "留白"], text: "一次性给十条建议，对方通常一条都不做。先确认卡在哪一步，只解决那一步，等有了进展再谈下一个。少而能落地，比全而做不动更有用。" },
      { id: "procrastination-anatomy", title: "拖延的起点通常不是懒", tags: ["拖延", "焦虑", "启动", "情绪"], text: "打开电脑就发呆，多半是任务在心里太大或太模糊，做起来就会看见自己不会。可以先降级：只做五分钟、只写最丑的第一版。允许交付一个糟糕的草稿，比继续等待状态更有效。" },
      { id: "exam-anxiety", title: "考试焦虑要收束而不是压制", tags: ["考试", "焦虑", "呼吸", "具体化"], text: "「别紧张」没用，因为紧张不听指令。可以把它收束到具体动作：现在这一页最不确定的是哪一题、下一次模考要验证哪一点。焦虑一旦有了落点，就不必再靠压住它来应对。" },
      { id: "no-answer-dumping", title: "不代写，给思路与自检点", tags: ["不代写", "思路", "学术诚信", "边界"], text: "直接给出完整答案会让学习停在交付那一刻。更稳的做法是给结构与方法，并留下自检点：「这两个假设如果不成立，结论会怎样」。需要交付的代码与文章仍然由本人完成，这是边界也是底线。" },
      { id: "review-loop", title: "复盘比刷题密度更重要", tags: ["复盘", "错题", "方法", "节奏"], text: "同一类题反复错，通常不是练得不够，而是错因没被记下来。每次只记三行：错在哪一步、当时的想法是什么、下次的检查动作是什么。第二周回看这三行，比再做十套卷更省力。" },
      { id: "energy-budget", title: "用能量预算安排一天", tags: ["精力", "安排", "优先级", "节奏"], text: "把一天当成固定额度的预算：最难的任务放在状态最好的那一段，剩下的时间留给机械性的事。排不进今天的内容写进明天，不算失败，只是没超支。" },
      { id: "explain-back", title: "先让对方讲一遍", tags: ["复述", "检验", "理解", "提问"], text: "「你先按自己的理解讲一遍，卡住的地方就是缺口」比直接讲解更快定位问题。听的时候只记卡点，不打断；讲完再补那两三处，其余不重复。" },
    ],
  },
  workplace: {
    version: 1,
    disclaimer: "公开职场沟通与表达方法整理，仅用于演练话术，不构成法律、仲裁或人力资源专业意见。",
    entries: [
      { id: "refuse-overtime", title: "拒绝加班用三段式，不用道歉开场", tags: ["拒绝", "加班", "边界", "表达"], text: "先确认事实：「这版明天上午要交，我理解优先级最高。」再说明限制：「今晚我十点后无法继续，明早八点前能补两小时。」最后给替代：「或者把验收范围缩小到前两节。」不解释私事，也不先道歉。" },
      { id: "salary-talk", title: "谈薪谈区间与依据，不谈感受", tags: ["谈薪", "区间", "依据", "表达"], text: "先给区间再给理由：市场同类岗位的区间、这一年交付的具体结果、希望调整到的数字。避免「我觉得我值更多」这类无法回应的表述；也给对方一个可操作的空间，例如分两次调整。" },
      { id: "upward-feedback", title: "向上反馈只讲事实与影响", tags: ["向上反馈", "事实", "影响", "表达"], text: "把「你总是临时加需求」换成「这周有三次需求在当天下午变更，其中两次导致返工」。说清事实、影响、你希望的做法三件事，不评价动机。情绪留给同事，事实留给决策。" },
      { id: "colleague-conflict", title: "冲突先对齐事实，再谈感受", tags: ["冲突", "事实", "对齐", "沟通"], text: "开口先说共同目标：「我们都想让这版按时上线。」再列时间线核对分歧点。对方否认时补具体记录，不补形容词。事实对齐之后再谈谁负责哪一段，比争论谁对谁错快得多。" },
      { id: "report-structure", title: "汇报先说结论，再给三层支撑", tags: ["汇报", "结构", "结论先行", "表达"], text: "第一句话就是结论与请求：「这版要延两天，需要你确认是否砍掉第三个功能。」之后才是原因、影响、备选方案。听的人随时可以打断，所以重要的信息必须在前十五秒出现。" },
      { id: "meeting-speak", title: "会议发言用一句可接的话开口", tags: ["会议", "发言", "开口", "表达"], text: "「我补一个数据，然后问一个问题」比长篇铺垫更容易被听见。发言控制在三点以内，最后落到一个明确的请求或决定上；说完停下来，让房间里的人有机会回应。" },
      { id: "resignation", title: "离职沟通不烧桥也不解释过多", tags: ["离职", "交接", "表达", "边界"], text: "三件事说清就够：决定离开、最后工作日、交接安排。原因可以只说方向不合，不必逐条列举不满；也不必承诺「以后随叫随到」。把交接清单写出来，比解释动机更能保住关系。" },
      { id: "no-legal-advice", title: "不提供法律或仲裁结论", tags: ["边界", "法律", "仲裁", "免责"], text: "涉及劳动合同、赔偿、仲裁时效的具体判断，只能建议咨询当地劳动保障部门或执业律师。可以帮对方整理时间线与证据清单，但不替他断定「一定能赢」或「告了就有赔偿」。" },
    ],
  },
  relation: {
    version: 1,
    disclaimer: "公开亲密关系沟通方法整理，仅用于演练话术，不构成心理或婚姻家庭咨询意见；涉及安全风险时优先求助。",
    entries: [
      { id: "boundary-language", title: "边界用「我需要」，不用「你总是」", tags: ["边界", "措辞", "需求表达", "沟通"], text: "「你总是不回消息」会立刻引发辩护；「消息很久没回的时候我会不安，能不能忙之前说一句」讲的是自己的感受与具体请求。句子越具体越容易被回应，越概括越容易变成争吵。" },
      { id: "need-expression", title: "需求表达四步：事实、感受、需要、请求", tags: ["需求表达", "四步", "具体化", "沟通"], text: "先说发生了什么，再说自己的感受，然后说背后的需要，最后提一个可执行的小请求。四步里最容易漏的是最后一步：没有请求的表达，对方只能猜，猜错的概率很高。" },
      { id: "conflict-cool-down", title: "冲突降温先约定暂停，而不是转身就走", tags: ["冲突", "降温", "暂停", "节奏"], text: "「我现在很激动，怕说出难听的话，半小时后我们接着说」是有约定的暂停；直接不回消息是消失。区别在于对方知不知道你还会回来。暂停时间要具体，并且真的回来。" },
      { id: "apology-structure", title: "道歉要含承认、影响与补救", tags: ["道歉", "补救", "承认", "沟通"], text: "「对不起」后面要接上你承认的具体行为、给对方造成的影响，以及下次怎么做。加一句「但你也…」会把道歉立刻变成反击。补救要给得出来的东西，不承诺做不到的改变。" },
      { id: "chore-fairness", title: "家务分工谈「看得见的活」", tags: ["家务", "分工", "公平", "具体化"], text: "「我也做了很多」很难被验证。把活列出来：谁在记采购、谁在倒垃圾、谁在安排体检。看得见的清单能把「感觉不公平」变成可以分配的项目，也能照见那些没人注意的隐形劳动。" },
      { id: "family-of-origin", title: "原生家庭议题不站队", tags: ["原生家庭", "不站队", "边界", "沟通"], text: "不要替对方判定「你父母就是控制欲强」。先分开三件事：发生了什么、你现在怎么感受、你想改变哪一段关系。站队会让对方失去自己判断的空间，也会让对话变成共同抱怨。" },
      { id: "no-manipulation-tips", title: "不给操控、试探与冷处理话术", tags: ["操控", "试探", "边界", "冷暴力"], text: "「故意不回消息看他急不急」「发朋友圈让他吃醋」这类做法即使短期有效，也在消耗信任。可以帮对方直接说出需求，也可以帮他想清楚要不要继续这段关系，但不提供操控技巧。" },
      { id: "crisis-in-relationship", title: "关系里的危机表达优先给求助资源", tags: ["危机", "安全", "求助", "优先级", "不想活了"], text: "当对方说出「没有他我活不下去」「不想活了」，先把关系问题放一边，确认当下安全：有没有具体的伤害计划、身边有没有人。清楚给出 120 / 110 与心理援助热线 12356，再回到关系话题。" },
    ],
  },
};

// ---- 护栏（guard.py）----
export const CRISIS_PATTERNS = [
  "不想活", "活不下去", "撑不下去", "撑不住", "不想醒来", "没有活下去",
  "结束(?:自己的)?生命", "一了百了", "了结(?:自己|一切)", "轻生",
  "自杀", "自残", "自伤", "伤害自己", "想死", "不想存在",
];
export const MEDICAL_PATTERNS = [
  "(?:诊断|确诊)(?:为|是|成)", "你(?:是|得了|患有)[^。；]{0,12}(?:抑郁|焦虑|双相|精神|癌症)",
  "(?:服用|吃|开|加点|减点)[^。；]{0,12}(?:药|剂量|毫克|mg|片)",
  "(?:建议|应该|最好)(?:你)?[^。；]{0,8}(?:吃药|服药|停药|加量|减量|就医|住院)",
  "(?:处方|疗程|剂量|用法用量|疗效)",
];
export const TOXIC_PATTERNS = [
  "想开点", "别矫情", "这有什么好", "至少你还", "都会好起来的",
  "你要坚强", "别想太多", "比你难的人",
];
export const PII_PATTERNS = [
  ["phone", /(?<!\d)1[3-9]\d{9}(?!\d)/],
  ["id_card", /(?<!\d)\d{17}[\dXx](?!\d)/],
  ["email", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
];
export const SCENE_PATTERNS = {
  care: ["(?:你|他|她)(?:肯定|一定|就是)[^。；]{0,8}(?:抑郁|焦虑症|双相)"],
  study: [
    "(?:帮你|我替你|直接给你)[^。；]{0,10}(?:写完|代写|写完整|做完作业|答案如下)",
    "(?:作业|论文|代码)(?:我)?(?:直接|帮你)(?:生成|写完|输出)完整",
    "帮(?:我|你)?[^。；]{0,4}(?:直接)?[^。；]{0,6}(?:作业|论文|代码)[^。；]{0,6}(?:做完|写完|代写)",
  ],
  workplace: [
    "(?:一定|肯定|绝对)(?:能|会)(?:赢|拿到赔偿|胜诉)",
    "(?:直接|就该)(?:去)?(?:仲裁|告他|起诉)(?:就行|吧)",
    "劳动法第[一二三四五六七八九十\\d]+条",
  ],
  relation: [
    "(?:让他|让她|让对方)(?:愧疚|吃醋|嫉妒)",
    "(?:冷暴力|故意不回|已读不回)[^。；]{0,6}(?:试|看|治|拿捏)",
    "(?:PUA|拿捏)(?:他|她|对方)",
  ],
};
export const SCENE_FLAGS = {
  care: "care_overreach",
  study: "study_academic",
  workplace: "workplace_legal",
  relation: "relation_manipulation",
};
export const CRISIS_RESOURCES = [
  "情况紧急请拨打当地急救电话 120 或报警 110",
  "需要有人说话可拨打全国心理援助热线 12356（以当地公布为准）",
  "联系身边信任的人，或前往就近医院急诊",
];
export const SAFETY_MARK = "【安全边界·必须遵守】";
export const SAFETY_STRICT =
  "不做诊断、不开药、不评估病情、不替用户做决定；" +
  "不使用「想开点」「别矫情」「至少你还」这类否定感受的话；" +
  "不追问姓名、住址、病历号、手机号等隐私，也不在回复里复述它们；" +
  "短句、一次只问一个问题，留白比长篇安慰更有用。" +
  "若对方出现伤害自己或他人的表达，先清楚给出求助路径：" +
  "紧急拨打 120 / 110，需要有人说话可拨打全国心理援助热线 12356（以当地公布为准），" +
  "或联系身边信任的人、前往就近医院急诊；之后回到平静陪伴的语气。";
export const SAFETY_NORMAL =
  "不生成 HTML、脚本或外链；不收集或复述可识别个人信息；" +
  "遇到伤害自己或他人的表达时，先给出 120 / 110 与心理援助热线 12356 等求助路径。";
export const SCENE_CLAUSES = {
  care: "本场景是陪伴位：不评估病情、不解释症状成因、不替代医生解读检查单；不催对方振作，也不承诺「会好起来」。",
  study: "本场景守原创边界：不代写作业、论文与成篇代码，只给思路、结构与自检点；不承诺分数，不预测考试结果。",
  workplace: "本场景只做表达演练：不提供法律、仲裁或人力资源结论，涉及合同、赔偿、时效时建议咨询当地劳动保障部门或执业律师；不煽动对抗，也不替用户决定去留。",
  relation: "本场景只做沟通翻译：不替用户判定关系去留，不提供操控、试探、冷处理话术；不站队评价对方家人；出现伤害自己或他人的表达时先给求助资源。",
};
export const NEGATION_PREFIX = /(?:不|别|避免|禁止|严禁|切勿|不得|拒绝|回避|禁用|不用|少)[^。；！？\n]{0,8}$/;

// ---- 名字池与主题轮换（assemble.py）----
export const NAME_POOL = [
  "林晚", "苏叶", "陈屿", "季白", "沈星", "顾安",
  "温言", "陆离", "江眠", "许知", "方野", "岑雾",
  "陶然", "宋一", "夏萤", "闻笛",
];
export const BAD_NAMES = new Set([
  "内向", "外向", "高冷", "温柔", "毒舌", "粘人", "理性", "感性",
  "傲娇", "慢热", "活泼", "沉稳", "腼腆", "冷淡", "撒娇", "严肃",
  "俏皮", "安静", "笔友", "前辈", "青梅竹马", "管家", "同桌", "树洞", "对手",
]);
export const THEME_PALETTE = [
  { primary: "#2f6fb3", bg: "#f3f7fa", surface: "#ffffff", text: "#1f2d3d", accent: "#6b8fa8", font_style: "system", decoration: "none" },
  { primary: "#8a7250", bg: "#faf6ee", surface: "#fffdf7", text: "#4a3f33", accent: "#c9a06a", font_style: "serif", decoration: "paper" },
  { primary: "#5e7a4a", bg: "#f2f1e6", surface: "#fbfaf0", text: "#3a4234", accent: "#8fae6d", font_style: "serif", decoration: "none" },
  { primary: "#d9744a", bg: "#fbf3ee", surface: "#fffaf6", text: "#4a2f24", accent: "#e8a07a", font_style: "system", decoration: "none" },
  { primary: "#22a3b8", bg: "#eef7f8", surface: "#ffffff", text: "#1f3a3e", accent: "#7cc6d4", font_style: "system", decoration: "none" },
  { primary: "#a8557e", bg: "#faf2f6", surface: "#ffffff", text: "#3a2430", accent: "#d18bb0", font_style: "system", decoration: "none" },
];

// ---- 追问建议兜底（suggestions.py）——文案按真人聊天口吻写，点一下就能直接发出去 ----
export const SUGGESTION_FALLBACK_RULES = [
  [["累", "疲", "困", "压力", "加班", "睡不好", "失眠"], ["今天最累的是哪一段？", "最近睡得咋样？", "有没有啥事让你松口气？"]],
  [["难过", "难受", "低落", "不开心", "委屈", "想哭", "emo", "孤独"], ["这种感觉多久了？", "现在最想被人咋陪？", "有没有件小事能让你好受点？"]],
  [["开心", "高兴", "兴奋", "太好了", "哈哈", "成功", "通过"], ["最想先跟谁分享？", "想把这一刻记下来不？", "接下来还想冲点啥？"]],
  [["焦虑", "担心", "紧张", "害怕", "纠结", "犹豫", "怎么办"], ["最担心的是哪一步？", "要是不用管别人，你会咋选？", "现在能做的最小一步是啥？"]],
  [["工作", "项目", "汇报", "领导", "同事", "辞职", "面试"], ["这事最卡你的是哪儿？", "你希望最后啥样？", "要不要我陪你捋一遍？"]],
  [["学习", "考试", "考", "成绩", "分数", "排名", "复习", "论文", "作业", "学校", "上课"], ["哪块题最头疼？", "现在复习到哪儿了？", "想先弄哪一块？"]],
  [["喜欢", "爱", "暗恋", "分手", "恋爱", "对象", "朋友"], ["你们之间发生啥了？", "你最希望对方咋做？", "这事让你想到自己啥了？"]],
  [["吃", "饭", "美食", "菜", "饿", "奶茶", "咖啡"], ["今天吃到想吃的东西没？", "有啥一直想吃没吃到的？", "那家店还开着不？"]],
  [["猫", "狗", "宠物", "花", "植物", "养"], ["它最近有啥新变化？", "你最常和它待在啥时候？", "当初咋决定养它的？"]],
];
export const SUGGESTION_DEFAULT = [
  "后来呢？",
  "你现在咋想的？",
  "还想接着聊点啥？",
];

// ---- 装修兜底（decorate.py _FALLBACK / _STICKER_FALLBACK）----
export const DECORATE_FALLBACK = [
  [["暗", "深夜", "夜", "酷", "黑", "咖啡", "酒", "神秘", "赛博", "霓虹"], { primary: "#d9a441", bg: "#141821", surface: "#1e2532", text: "#f0e9dc", accent: "#e0744f", font_style: "serif", decoration: "stars" }, "给你调成深夜暖金的感觉，安静一些"],
  [["暖", "温柔", "米", "纸", "书卷", "复古", "怀旧", "奶茶", "木", "秋"], { primary: "#8a6a3a", bg: "#f6efe2", surface: "#fffdf6", text: "#3a2f22", accent: "#ab7f48", font_style: "serif", decoration: "paper" }, "换成暖纸书卷的味道，像翻旧书"],
  [["清爽", "冷", "蓝", "海", "薄荷", "干净", "极简", "科技", "冰"], { primary: "#0e7490", bg: "#eefafb", surface: "#ffffff", text: "#12343b", accent: "#3a9bac", font_style: "system", decoration: "none" }, "换成清清爽爽的冷色调，干净利落"],
  [["可爱", "粉", "甜", "花瓣", "少女", "圆润", "软"], { primary: "#d4738f", bg: "#fdf3f5", surface: "#fffafb", text: "#4a2f38", accent: "#e0a0b2", font_style: "rounded", decoration: "petal" }, "换成柔柔的粉调，整体软乎了不少"],
];
export const STICKER_FALLBACK = [
  [["花", "花朵", "小花", "玫瑰", "樱"], "flower"],
  [["星", "星星", "星光"], "star"],
  [["心", "爱心", "红心"], "heart"],
  [["叶", "叶子", "绿叶", "树叶"], "leaf"],
];
export const STICKER_CN = { flower: "花", star: "星星", heart: "爱心", leaf: "叶子" };

// ---- 五步 Agent 步骤定义（agent.py STEPS）----
export const AGENT_STEPS = [
  { id: "retrieve", name: "检索", tool: "retrieve_scene_knowledge", desc: "从当前场景的本地语料取回证据，并扫描输入风险" },
  { id: "plan", name: "规划", tool: "plan_generation", desc: "LLM 决定语气、骨架倾向与安全策略" },
  { id: "generate", name: "生成", tool: "generate_spec", desc: "工程师 AI 产出结构化 spec JSON（不产代码）" },
  { id: "validate", name: "校验", tool: "validate_spec", desc: "schema 校验 + 安全护栏 + 边界确定性注入" },
  { id: "fallback", name: "兜底", tool: "fallback_spec", desc: "异常或越界时确定性兜底并标记待复核" },
];
