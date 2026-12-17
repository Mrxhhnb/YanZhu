import { useEffect, useState } from "react";
import { Modal, message } from "antd";
import { request } from "../lib/api.js";
import SkeletonThumb from "./SkeletonThumb.jsx";

// 「挑选你的聊天搭子」：把 16 套骨架归入 6 个小朋友/青少年友好的分类。
// 交互保持不变：点卡片选中 → 确认后 PATCH skeleton_id，人设与聊天记录都保留。
const GROUPS = [
  { key: "listen", title: "暖心倾听", emoji: "🫧", desc: "安静听你说，给你温暖回应", ids: ["radio", "garden"] },
  { key: "study", title: "学习搭子", emoji: "📚", desc: "陪你整理思路，一起加油", ids: ["classroom", "library"] },
  { key: "treehole", title: "树洞陪伴", emoji: "🌱", desc: "不评判，只接收你的小情绪", ids: ["diary", "letter", "minimal"] },
  { key: "chat", title: "轻松闲聊", emoji: "🍬", desc: "聊喜欢的事，让气氛变轻松", ids: ["bbs", "receipt"] },
  { key: "recharge", title: "情绪充电站", emoji: "🌈", desc: "帮你缓一缓，恢复好心情", ids: ["clinic", "potion"] },
  { key: "fun", title: "趣味话题王", emoji: "🧩", desc: "找话题，陪你开心聊天", ids: ["terminal", "starship", "neon", "casefile", "oracle"] },
];

// 每类的贴纸主色：选中描边、角标、分组标签都用它
const GROUP_COLORS = {
  listen: "#ff9db8",
  study: "#5fbfae",
  treehole: "#8fa8f5",
  chat: "#f7b355",
  recharge: "#a98cf0",
  fun: "#ff8a70",
};

export default function SkeletonPicker({ open, persona, onClose, onSwitched }) {
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  const current = persona?.skeleton_id || "";

  useEffect(() => {
    if (!open) return;
    setPicked(current);
    if (items.length) return;
    request("/meta/skeletons")
      .then((data) => setItems(data.items || []))
      .catch((e) => setLoadError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current]);

  const confirm = async () => {
    if (!persona || !picked || picked === current) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const updated = await request(`/personas/${persona.id}`, {
        method: "PATCH",
        body: { skeleton_id: picked },
      });
      message.success(`你的新搭子「${updated.skeleton_name || picked}」上线啦～`);
      onSwitched?.(updated);
    } catch (e) {
      message.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const byId = Object.fromEntries(items.map((s) => [s.id, s]));
  const pickedName = byId[picked]?.name || "";

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      title={null}
      closable={false}
      width={880}
      destroyOnClose
      className="sp-modal"
    >
      <div className="sp-page">
        {/* 顶部：校园感导航条 */}
        <header className="sp-hero">
          <span className="sp-doodle sp-doodle-1" aria-hidden>✦</span>
          <span className="sp-doodle sp-doodle-2" aria-hidden>♡</span>
          <span className="sp-doodle sp-doodle-3" aria-hidden>✎</span>
          <span className="sp-sticker sp-sticker-book" aria-hidden>📖</span>
          <span className="sp-sticker sp-sticker-star" aria-hidden>⭐</span>
          <div className="sp-hero-text">
            <h2 className="sp-title">挑选你的聊天搭子</h2>
            <p className="sp-subtitle">选择一个适合你的角色，开启轻松聊天</p>
            <span className="sp-note">换搭子不消耗生成次数，人设和聊天记录都保留～</span>
          </div>
          <button type="button" className="sp-close" onClick={onClose} aria-label="关闭">✕</button>
        </header>

        {/* 中部：分类卡片墙 */}
        <div className="sp-body">
          {loadError ? (
            <div className="sp-load-error">搭子目录开小差了：{loadError}</div>
          ) : (
            GROUPS.map((g, gi) => {
              const cards = g.ids.map((id) => byId[id]).filter(Boolean);
              if (!cards.length) return null;
              const color = GROUP_COLORS[g.key];
              return (
                <section className="sp-group" key={g.key} style={{ "--sp-c": color }}>
                  <header className="sp-group-head">
                    <span className="sp-group-emoji" aria-hidden>{g.emoji}</span>
                    <div className="sp-group-text">
                      <b>{g.title}</b>
                      <p>{g.desc}</p>
                    </div>
                    <span className="sp-group-line" aria-hidden />
                  </header>
                  <div className="sp-cards">
                    {cards.map((s, i) => {
                      const on = s.id === current;
                      const sel = s.id === picked;
                      return (
                        <button
                          type="button"
                          key={s.id}
                          className={`sp-card${sel ? " is-sel" : ""}${on ? " is-cur" : ""}`}
                          style={{ animationDelay: `${gi * 0.05 + i * 0.06}s` }}
                          onClick={() => setPicked(s.id)}
                          aria-pressed={sel}
                        >
                          {on && <span className="sp-badge">正在用</span>}
                          {!on && sel && <span className="sp-badge is-pick">就它了</span>}
                          <span className="sp-thumb"><SkeletonThumb skeletonId={s.id} theme={s.theme} name={s.name} /></span>
                          <span className="sp-card-name">{s.name}</span>
                          <span className="sp-card-desc">{g.desc}</span>
                          <span className="sp-corner" aria-hidden>✦</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* 底部：轻量操作区 */}
        <footer className="sp-footer">
          <span className="sp-footer-hint">
            {pickedName ? (
              <>已挑好 <b>{pickedName}</b>{picked === current ? "（正在用）" : ""}</>
            ) : (
              "点一张卡片，挑一个喜欢的搭子吧"
            )}
          </span>
          <button
            type="button"
            className={`sp-go${picked && picked !== current ? " is-ready" : ""}`}
            disabled={saving}
            onClick={confirm}
          >
            {saving ? "换装中…" : picked && picked !== current ? "就用这个搭子 →" : "先这样，去聊天"}
          </button>
        </footer>
      </div>
    </Modal>
  );
}
