import { useState } from "react";
import { Button, Typography } from "antd";
import { useLocation, useNavigate } from "react-router-dom";
import { useMe } from "../lib/me.js";
import PersonaBriefModal from "../components/PersonaBriefModal.jsx";
import "../styles/start.css";

// 开站页（主页面）：三个功能点 = 产品三步——
// ① 选择人物类型（五种场景）② 逐项调整参数（限定词）③ 生成人物形象（五步施工）。
// 每个功能点鼠标悬停浮出对应页面的迷你预览；三步走完才开启对话。
// 悬浮预览全部用 CSS 画的页面缩略示意，零外部资源。

function PreviewScene() {
  return (
    <div className="spv-page">
      <div className="spv-head">选择人物类型</div>
      <div className="spv-grid5">
        {["心理陪伴", "学习搭子", "职场演练", "亲密关系", "自由创作"].map((t) => (
          <div key={t} className="spv-cell">{t}</div>
        ))}
      </div>
      <div className="spv-foot">五种人物类型 · 单选其一</div>
    </div>
  );
}

function PreviewParams() {
  return (
    <div className="spv-page">
      <div className="spv-head">逐项调整参数</div>
      <div className="spv-chips">
        {["温柔", "安静", "树洞", "理性"].map((t) => (
          <span key={t} className={t === "温柔" || t === "树洞" ? "is-on" : ""}>{t}</span>
        ))}
      </div>
      <div className="spv-input">补充一句 TA 的性格…</div>
      <div className="spv-btn">开始生成</div>
    </div>
  );
}

function PreviewBuild() {
  return (
    <div className="spv-page">
      <div className="spv-head">生成人物形象</div>
      <div className="spv-steps">
        {["检索", "规划", "生成", "校验", "兜底"].map((t, i) => (
          <span key={t} className={i < 3 ? "is-on" : ""}>{t}</span>
        ))}
      </div>
      <div className="spv-progress"><i style={{ width: "58%" }} /></div>
      <div className="spv-foot">施工完成 → 开启对话</div>
    </div>
  );
}

const STEPS = [
  {
    key: "scene",
    no: "①",
    title: "选择人物类型",
    desc: "五种类型任选其一：心理陪伴 / 学习搭子 / 职场演练 / 亲密关系 / 自由创作。",
    preview: <PreviewScene />,
    action: "去选择",
  },
  {
    key: "params",
    no: "②",
    title: "逐项调整参数",
    desc: "这一步由你决定 TA 是谁：勾选性格限定词、补一句独家设定——TA 的说话方式与页面气质都由此而来。",
    preview: <PreviewParams />,
    action: "去调整",
  },
  {
    key: "build",
    no: "③",
    title: "生成人物形象",
    desc: "这一步交给系统：工程师 AI 把你的参数编译成规格，五步施工搭出可对话的页面，完成后自动开启对话。",
    preview: <PreviewBuild />,
    action: "去生成",
  },
];

export default function StartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const me = useMe();
  const needScene = me?.scene_chosen === false;
  // 从骨架画廊「照这个风格新建」带过来的风格提示，预填到限定词弹窗（骨架仍由 AI 定）
  const styleHint = location.state?.styleHint || "";
  const [createOpen, setCreateOpen] = useState(false);

  const goBuild = ({ body, preset }) => navigate("/build", { state: { body, preset } });

  // 第二、三步都以「已选人物类型」为前提
  const openParams = () => (needScene ? navigate("/scene") : setCreateOpen(true));

  return (
    <div className="pf-start">
      <div className="pf-start-inner">
        <div className="pf-start-brand">
          <span className="pf-brand-mark">言</span>
          <span className="pf-start-brand-name">言筑</span>
        </div>

        <Typography.Title level={2} className="pf-start-title">
          这里还没有你的专属页面
        </Typography.Title>

        <div className="pf-start-lede">
          <p>三步走完，就能开启对话：选类型 → 调参数 → 生成形象。</p>
          <p>把鼠标停在任何一步上，可以先看看那一步长什么样。</p>
        </div>

        <div className="pf-steps3">
          {STEPS.map((st, i) => {
            const locked = needScene && i > 0;
            return (
              <div
                key={st.key}
                className={`pf-step3${locked ? " is-locked" : ""}`}
                onClick={() => (i === 0 ? navigate("/scene") : i === 1 ? openParams() : openParams())}
                role="button"
                tabIndex={0}
              >
                <div className="pf-step3-no">{st.no}</div>
                <div className="pf-step3-title">{st.title}</div>
                <div className="pf-step3-desc">{st.desc}</div>
                <div className="pf-step3-go">{locked ? "先完成第 ① 步" : st.action + " →"}</div>
                {/* 悬浮预览：鼠标停住时浮出对应页面缩略 */}
                <div className="pf-step3-preview" aria-hidden="true">{st.preview}</div>
              </div>
            );
          })}
        </div>

        <div className="pf-start-actions">
          <Button
            type="primary"
            size="large"
            onClick={() => (needScene ? navigate("/scene") : setCreateOpen(true))}
          >
            {needScene ? "选择人物类型开始" : "开始搭建我的人"}
          </Button>
        </div>
      </div>

      <PersonaBriefModal
        open={createOpen}
        mode="create"
        initial={{ tags: [], free_text: styleHint, name: "" }}
        onCancel={() => setCreateOpen(false)}
        onConfirm={goBuild}
      />
    </div>
  );
}
