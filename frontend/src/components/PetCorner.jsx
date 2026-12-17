import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, message } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import { request } from "../lib/api.js";
import { petCalendar } from "../lib/mock/logic.js";
import "../styles/pet-corner.css";

const MOODS = [
  { value: "happy", label: "开心 · 尾巴一直摇" },
  { value: "hungry", label: "饿了 · 围着你要吃的" },
  { value: "sleepy", label: "困了 · 缩成一团打盹" },
  { value: "lonely", label: "想你 · 望着门口" },
  { value: "quiet", label: "安静 · 静静待着" },
];

// 团子本体（精致版 SVG）：右下角 chip 与输入框顶线 walker 共用同一份形象。
// 渐变绒毛、层次阴影、黑亮双眼（双层高光）、粉腮、绒毛轮廓、打盹闭眼。
function PetFigure({ size = 46, dozing = false }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="pf-pet-figure" aria-hidden="true">
      <defs>
        <radialGradient id="petFur" cx="42%" cy="34%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="62%" stopColor="#fdfaf3" />
          <stop offset="100%" stopColor="#efe6d6" />
        </radialGradient>
        <radialGradient id="petEar" cx="50%" cy="70%" r="80%">
          <stop offset="0%" stopColor="#f6cdc2" />
          <stop offset="100%" stopColor="#eec2b4" />
        </radialGradient>
        <radialGradient id="petEye" cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#5a4a42" />
          <stop offset="55%" stopColor="#2b2320" />
          <stop offset="100%" stopColor="#171310" />
        </radialGradient>
      </defs>
      {/* 影子 */}
      <ellipse cx="32" cy="58" rx="15" ry="2.6" fill="rgba(90,60,40,0.16)" />
      {/* 后耳 */}
      <path d="M14.5 20 Q11 5.5 21.5 10.5 Q26 13 24.5 18.5 Z" fill="url(#petFur)" stroke="#e3d6c2" strokeWidth="0.8" />
      <path d="M16.5 17.5 Q15 9.5 20.5 12.3 Q23.4 14 22.3 16.8 Z" fill="url(#petEar)" />
      {/* 前耳 */}
      <path d="M49.5 20 Q53 5.5 42.5 10.5 Q38 13 39.5 18.5 Z" fill="url(#petFur)" stroke="#e3d6c2" strokeWidth="0.8" />
      <path d="M47.5 17.5 Q49 9.5 43.5 12.3 Q40.6 14 41.7 16.8 Z" fill="url(#petEar)" />
      {/* 身体：绒毛轮廓（锯齿小弧） */}
      <path
        d="M32 12.5
           C 40 12.5, 47.5 16.5, 49.5 24
           C 50.2 22.8, 51.8 22.8, 52.4 24.2
           C 51.9 25.6, 50.3 25.6, 49.8 24.4
           C 52 30, 52.4 34, 50.8 39.5
           C 51.8 39.2, 53 40, 52.8 41.4
           C 51.4 41.8, 50.4 41, 50.2 39.9
           C 47 47.5, 40 50.5, 32 50.5
           C 24 50.5, 17 47.5, 13.8 39.9
           C 13.6 41, 12.6 41.8, 11.2 41.4
           C 11 40, 12.2 39.2, 13.2 39.5
           C 11.6 34, 12 30, 14.2 24.4
           C 13.7 25.6, 12.1 25.6, 11.6 24.2
           C 12.2 22.8, 13.8 22.8, 14.5 24
           C 16.5 16.5, 24 12.5, 32 12.5 Z"
        fill="url(#petFur)"
        stroke="#e0d3bd"
        strokeWidth="0.8"
      />
      {/* 肚皮的浅色软毛 */}
      <ellipse cx="32" cy="41" rx="12.5" ry="8.5" fill="#fffdf6" opacity="0.75" />
      {/* 眼睛：黑亮 + 双层高光 */}
      <circle cx="24.5" cy="29.5" r="3.4" fill="url(#petEye)" />
      <circle cx="39.5" cy="29.5" r="3.4" fill="url(#petEye)" />
      <circle cx="25.7" cy="28.2" r="1.15" fill="#fff" />
      <circle cx="40.7" cy="28.2" r="1.15" fill="#fff" />
      <circle cx="23.6" cy="31" r="0.55" fill="#fff" opacity="0.7" />
      <circle cx="38.6" cy="31" r="0.55" fill="#fff" opacity="0.7" />
      {/* 鼻 + 嘴 */}
      <path d="M30.6 34.6 Q32 35.9 33.4 34.6" stroke="#c9a284" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <ellipse cx="32" cy="33.4" rx="1.5" ry="1.1" fill="#e2a9a0" />
      {/* 腮红 */}
      <ellipse cx="18.5" cy="35" rx="3.4" ry="2" fill="#f6d7cd" opacity="0.85" />
      <ellipse cx="45.5" cy="35" rx="3.4" ry="2" fill="#f6d7cd" opacity="0.85" />
      {/* 小爪搭在横线上 */}
      <ellipse cx="24" cy="52.5" rx="4.2" ry="2.4" fill="#fffdf6" stroke="#e3d6c2" strokeWidth="0.7" />
      <ellipse cx="40" cy="52.5" rx="4.2" ry="2.4" fill="#fffdf6" stroke="#e3d6c2" strokeWidth="0.7" />
      {/* 打盹时：眼睛换成闭眼弧线 */}
      {dozing ? (
        <g>
          <path d="M21.5 29.5 Q24.5 31.8 27.5 29.5" stroke="#2b2320" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <path d="M36.5 29.5 Q39.5 31.8 42.5 29.5" stroke="#2b2320" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        </g>
      ) : null}
    </svg>
  );
}

// 宠物角：团子两处存在——
// 1) 右下角悬浮 chip（原位置，头像 + 名字 + 状态，点击开状态卡）
// 2) 聊天输入框顶线上来回踱步的团子（点它也开同一张状态卡）
export default function PetCorner({ personaId, hidden = false }) {
  const [pet, setPet] = useState(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const wrapRef = useRef(null);
  // 输入框顶线的几何信息：walker 团子的活动范围 = 这条横线
  const [rail, setRail] = useState(null);

  useEffect(() => {
    let live = true;
    if (!personaId) return () => { live = false; };
    request(`/personas/${personaId}/pet`)
      .then((data) => { if (live) setPet(data); })
      .catch(() => { if (live) setPet(null); });
    // 每轮对话结束刷新：团子的心情由对话自动生成
    window.addEventListener("pf-memory-changed", refresh);
    window.addEventListener("pf-quota-changed", refresh);
    return () => {
      live = false;
      window.removeEventListener("pf-memory-changed", refresh);
      window.removeEventListener("pf-quota-changed", refresh);
    };
    function refresh() {
      request(`/personas/${personaId}/pet`)
        .then((data) => { if (live) setPet(data); })
        .catch(() => {});
    }
  }, [personaId]);

  // 追踪输入框（.sk-composer 为全部骨架共用的基类）位置，把 walker 团子的活动横线钉在它的顶边
  useEffect(() => {
    if (!personaId) return undefined;
    let raf = 0;
    let lastBox = null;
    const measure = () => {
      const composer = document.querySelector(".sk-composer");
      if (!composer) {
        // 骨架懒加载可能晚于本组件挂载——继续轮询，别终止
        setRail(null);
        raf = requestAnimationFrame(measure);
        return;
      }
      const r = composer.getBoundingClientRect();
      const box = { left: r.left, width: r.width, top: r.top };
      if (!lastBox || Math.abs(lastBox.left - box.left) > 0.5 || Math.abs(lastBox.width - box.width) > 0.5 || Math.abs(lastBox.top - box.top) > 0.5) {
        lastBox = box;
        setRail(box);
      }
      raf = requestAnimationFrame(measure);
    };
    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [personaId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (e.target.closest?.(".ant-select-dropdown, .ant-dropdown, .ant-popover, .ant-message")) return;
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // 月历翻页（签到记录全量给到前端，本地算格子）。
  // hooks 必须在条件 return 之前调用，否则 pet 加载前后 hook 数不一致会卸载整棵树。
  const nowDate = new Date();
  const [viewYM, setViewYM] = useState({ y: nowDate.getFullYear(), m: nowDate.getMonth() });
  const calDays = useMemo(
    () => petCalendar(pet?.checkin_dates || [], viewYM.y, viewYM.m),
    [pet?.checkin_dates, viewYM],
  );
  const monthCount = (pet?.checkin_dates || []).filter((d) => d.startsWith(`${viewYM.y}-${String(viewYM.m + 1).padStart(2, "0")}`)).length;
  const shiftMonth = (delta) => {
    setViewYM(({ y, m }) => {
      const nm = m + delta;
      if (nm < 0) return { y: y - 1, m: 11 };
      if (nm > 11) return { y: y + 1, m: 0 };
      return { y, m: nm };
    });
  };

  if (!pet || hidden) return null;

  const change = async (body, successText) => {
    setSaving(true);
    try {
      const updated = await request(`/personas/${personaId}/pet`, { method: "PATCH", body });
      setPet(updated);
      if (successText) message.success(successText);
    } catch (e) {
      message.error(e.message || "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const checkin = async () => {
    setSaving(true);
    try {
      const updated = await request(`/personas/${personaId}/pet/checkin`, { method: "POST", body: {} });
      setPet(updated);
      if (!updated.checked_in) {
        message.info("今天已经续过火花啦");
      } else if (updated.recalled) {
        message.success(`把你等回来了！${pet.name}断档 ${updated.missed_days} 天，火花重新点亮`);
      } else {
        message.success(`续上第 ${updated.streak} 天火花`);
      }
    } catch (e) {
      message.error(e.message || "续火花失败");
    } finally {
      setSaving(false);
    }
  };

  const moodLabel = MOODS.find((m) => m.value === pet.mood)?.label || "安静 · 静静待着";
  const stageHint = {
    together: "今天一直陪着你",
    waiting: "今晚在等你的信",
    dozing: "两天没等到你，打起了盹",
    lost: "几天没见，有点生疏了",
    new: "刚来到你身边",
  }[pet.stage] || pet.stage_text;
  const dozing = pet.stage === "dozing" || pet.stage === "lost";
  const toggle = () => setOpen((v) => !v);

  return (
    <div className="pf-pet-corner" ref={wrapRef}>
      {/* 伙伴状态卡：从右下角 chip 上方弹出（chip 是「家」，卡片固定从这里出） */}
      {open && (
        <div className="pf-pet-card">
          <div className="pf-pet-card-head">
            <span className="pf-pet-card-title">伙伴状态</span>
            <span className="pf-pet-card-hint">改动即时进入下一句对话</span>
          </div>
          <div className={`pf-pet-streak is-${pet.stage}`}>
            <span className="pf-pet-streak-num">{pet.streak}<i>天</i></span>
            <span className="pf-pet-streak-text">
              {stageHint} · 最长 {pet.best_streak ?? pet.streak} 天
            </span>
          </div>
          <div className="pf-pet-month">
            <button type="button" className="pf-pet-month-nav" onClick={() => shiftMonth(-1)} aria-label="上一个月"><LeftOutlined /></button>
            <span className="pf-pet-month-title">{viewYM.y}年{viewYM.m + 1}月</span>
            <button
              type="button"
              className="pf-pet-month-nav"
              onClick={() => shiftMonth(1)}
              disabled={viewYM.y === nowDate.getFullYear() && viewYM.m === nowDate.getMonth()}
              aria-label="下一个月"
            ><RightOutlined /></button>
          </div>
          <div className="pf-pet-week" aria-hidden>
            {["一", "二", "三", "四", "五", "六", "日"].map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="pf-pet-calendar" aria-label="续火花月历">
            {calDays.map((d) => (
              <span
                key={d.date}
                className={`pf-pet-day${d.checked ? " is-on" : ""}${d.is_today ? " is-today" : ""}${d.out ? " is-out" : ""}`}
                title={`${d.date}${d.checked ? " · 已续火花" : ""}${d.is_today ? " · 今天" : ""}`}
              >
                {d.day}
              </span>
            ))}
          </div>
          <div className="pf-pet-calendar-foot">
            <span>{viewYM.y}年{viewYM.m + 1}月续火花 {monthCount} 次</span>
            <span className="pf-pet-legend" title="按你设备的本地时区计算「今天」，每天可续一次"><i /> 已续</span>
          </div>
          <label className="pf-pet-field">
            <span>名字</span>
            <Input
              size="small"
              value={pet.name}
              maxLength={20}
              disabled={saving}
              onChange={(e) => setPet((p) => ({ ...p, name: e.target.value }))}
              onBlur={(e) => { if (e.target.value.trim() && e.target.value !== pet.name) change({ name: e.target.value.trim() }); }}
            />
          </label>
          <div className="pf-pet-field">
            <span>此刻心情 · 它自己感受到的</span>
            <div className="pf-pet-mood">{moodLabel}</div>
          </div>
          <div className="pf-pet-energy">
            <span>活力 {pet.energy}</span>
            <span className="pf-pet-energy-bar"><i style={{ width: `${pet.energy}%` }} /></span>
          </div>
          <div className="pf-pet-card-actions">
            <Button size="small" disabled={saving} onClick={() => change({ feed: true }, `${pet.name}吃饱了`)}>
              喂一次
            </Button>
            <Button
              size="small"
              type="primary"
              disabled={saving}
              onClick={checkin}
            >
              {pet.stage === "together" ? "今天已续" : pet.stage === "lost" || pet.stage === "dozing" ? "召回火花" : "续火花"}
            </Button>
          </div>
          <div className="pf-pet-clause">{pet.prompt_clause}</div>
        </div>
      )}

      {/* 右下角 chip（原位置不变）：头像 + 名字 + 状态 */}
      <button
        type="button"
        className={`pf-pet-chip is-${pet.stage}${open ? " is-open" : ""}`}
        onClick={toggle}
        aria-label={`查看${pet.name}的状态`}
        title={`点我看看${pet.name}的状态`}
      >
        <span className="pf-pet-chip-avatar">
          <PetFigure size={34} dozing={dozing} />
        </span>
        <span className="pf-pet-chip-body">
          <span className="pf-pet-chip-name">{pet.name}</span>
          <span className="pf-pet-chip-meta">
            {moodLabel.split(" · ")[0]}
            {" · 连续 "}{pet.streak}{" 天"}
          </span>
        </span>
      </button>

      {/* 输入框顶线：来回踱步的团子（点它也开状态卡） */}
      {rail && (
        <button
          type="button"
          className={`pf-pet-walker is-${pet.stage}${open ? " is-open" : ""}`}
          onClick={toggle}
          aria-label={`查看${pet.name}的状态`}
          title={`点我看看${pet.name}的状态`}
          style={{ left: rail.left, width: rail.width, top: rail.top }}
        >
          <span className="pf-pet-walker-inner">
            <PetFigure size={46} dozing={dozing} />
          </span>
        </button>
      )}
    </div>
  );
}
