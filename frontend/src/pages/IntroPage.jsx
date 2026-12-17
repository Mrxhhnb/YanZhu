import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "../styles/intro.css";

// 开场动画：四幕讲清「言筑是什么、怎么用」，播完点「下一步」进注册/登录。
// 纯 CSS 动画 + 定时器，无任何外部资源；右上角随时可跳过。
const SCENES = [
  {
    title: "言筑",
    sub: "YanZhu",
    lines: ["用几个词，筑成一个能对话的人。"],
  },
  {
    title: "选几个词",
    sub: "限定词",
    lines: ["温柔 · 安静 · 树洞", "毒舌 · 理性 · 同桌", "它们决定人格的性情与模样"],
  },
  {
    title: "AI 现场施工",
    sub: "五步 Agent",
    lines: ["检索 → 规划 → 生成 → 校验 → 兜底", "16 套手写骨架，界面即 AI 的产物"],
  },
  {
    title: "然后，它就住在这里了",
    sub: "陪伴",
    lines: ["每天续一次火花，它记得你说过的话", "心情会变，页面会被你装修，故事由你开始"],
  },
];

export default function IntroPage() {
  const nav = useNavigate();
  const [scene, setScene] = useState(0);
  const [typed, setTyped] = useState("");
  const [showNext, setShowNext] = useState(false);

  // 打字机：每幕标题打出来（放缓节奏）
  useEffect(() => {
    setTyped("");
    const full = SCENES[scene].title;
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setTyped(full.slice(0, i));
      if (i >= full.length) clearInterval(t);
    }, 240);
    return () => clearInterval(t);
  }, [scene]);

  // 每幕停留 6 秒自动进下一幕；最后一幕结束亮出「下一步」
  useEffect(() => {
    const t = setTimeout(() => {
      if (scene < SCENES.length - 1) setScene((s) => s + 1);
      else setShowNext(true);
    }, 6000);
    return () => clearTimeout(t);
  }, [scene]);

  const next = () => {
    if (scene < SCENES.length - 1) {
      setScene((s) => s + 1);
      setShowNext(false);
    } else {
      // 流程要求：无论是否已登录，动画结束后都必须先经过登录/注册页
      nav("/login");
    }
  };

  const s = SCENES[scene];
  return (
    <div className="intro-page" onClick={next}>
      <button
        type="button"
        className="intro-skip"
        onClick={(e) => { e.stopPropagation(); nav("/login"); }}
      >
        跳过 · 直接注册 / 登录
      </button>

      <div className="intro-stage" key={scene}>
        <div className="intro-kicker">{s.sub}</div>
        <h1 className="intro-title">{typed}</h1>
        <div className="intro-lines">
          {s.lines.map((line, i) => (
            <p key={line} style={{ animationDelay: `${0.5 + i * 0.5}s` }}>{line}</p>
          ))}
        </div>

        {/* 第二幕：限定词标签逐个点亮 */}
        {scene === 1 && (
          <div className="intro-tags">
            {["温柔", "安静", "树洞"].map((t, i) => (
              <span key={t} style={{ animationDelay: `${0.8 + i * 0.45}s` }}>{t}</span>
            ))}
          </div>
        )}
        {/* 第三幕：五步施工条 */}
        {scene === 2 && (
          <div className="intro-steps">
            {["检索", "规划", "生成", "校验", "兜底"].map((t, i) => (
              <span key={t} style={{ animationDelay: `${0.7 + i * 0.4}s` }}>{t}</span>
            ))}
          </div>
        )}
        {/* 第四幕：小火苗 */}
        {scene === 3 && (
          <div className="intro-flame">🔥</div>
        )}
      </div>

      <div className="intro-dots">
        {SCENES.map((_, i) => (
          <i key={i} className={i === scene ? "is-on" : ""} />
        ))}
      </div>

      <button
        type="button"
        className={`intro-next${showNext || scene === SCENES.length - 1 ? " is-visible" : ""}`}
        onClick={(e) => { e.stopPropagation(); next(); }}
      >
        下一步 · 注册 / 登录 →
      </button>
    </div>
  );
}
