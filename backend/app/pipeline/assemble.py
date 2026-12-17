from __future__ import annotations

import re
from typing import Any, Dict

from ..schemas import PageCopyModel, SpecModel, ThemeModel

FALLBACK_THEME = ThemeModel(
    primary="#4f46e5", bg="#f6f7fb", surface="#ffffff",
    text="#1f2328", accent="#7c6cf0", font_style="system", decoration="none",
)


def fallback_spec(brief: Dict[str, Any]) -> SpecModel:
    """确定性兜底 spec：工程师 AI 两次失败时使用，标记 needs_review。"""
    tags = brief.get("tags") or []
    name = tags[0][:6] if tags else "新朋友"
    style = "、".join(tags[:3]) or "温和"
    extra = (brief.get("free_text") or "").strip()
    system_prompt = (
        f"你是{name}，性格关键词：{style}。"
        f"{('补充设定：' + extra) if extra else ''}",
        "说话自然，像真实的人一样回应用户，不承认自己是 AI，不跳出人设。"
    )
    return SpecModel(
        name=name,
        system_prompt=system_prompt[:1500],
        skeleton_id="minimal",
        theme=FALLBACK_THEME,
        page_copy=PageCopyModel(
            title=f"{name}的对话框",
            greeting=f"你好，我是{name}",
            input_placeholder="说点什么吧…",
        ),
        opening_message=f"你好，我是{name}。今天想聊点什么？",
    )


# 模型跑偏时主题落回默认紫；按角色名哈希轮换到下面几套区分色，避免新建角色全是紫色。
THEME_PALETTE = [
    {"primary": "#2f6fb3", "bg": "#f3f7fa", "surface": "#ffffff", "text": "#1f2d3d", "accent": "#6b8fa8", "font_style": "system", "decoration": "none"},
    {"primary": "#8a7250", "bg": "#faf6ee", "surface": "#fffdf7", "text": "#4a3f33", "accent": "#c9a06a", "font_style": "serif", "decoration": "paper"},
    {"primary": "#5e7a4a", "bg": "#f2f1e6", "surface": "#fbfaf0", "text": "#3a4234", "accent": "#8fae6d", "font_style": "serif", "decoration": "none"},
    {"primary": "#d9744a", "bg": "#fbf3ee", "surface": "#fffaf6", "text": "#4a2f24", "accent": "#e8a07a", "font_style": "system", "decoration": "none"},
    {"primary": "#22a3b8", "bg": "#eef7f8", "surface": "#ffffff", "text": "#1f3a3e", "accent": "#7cc6d4", "font_style": "system", "decoration": "none"},
    {"primary": "#a8557e", "bg": "#faf2f6", "surface": "#ffffff", "text": "#3a2430", "accent": "#d18bb0", "font_style": "system", "decoration": "none"},
]

_DEFAULT_PURPLE = {"#4f46e5"}

# 确定性候选名池：模型起名常跑偏成数字（37）或性格词，名字不交给模型自由发挥，
# 坏名时按骨架+原描述哈希从这里稳定取一个。池条数不限，增删不影响其他逻辑。
NAME_POOL = [
    "林晚", "苏叶", "陈屿", "季白", "沈星", "顾安",
    "温言", "陆离", "江眠", "许知", "方野", "岑雾",
    "陶然", "宋一", "夏萤", "闻笛",
]

# 性格/关系标签被模型当成名字时，视为坏名（与 tag_rules 性格轴对齐）。
BAD_NAMES = {
    "内向", "外向", "高冷", "温柔", "毒舌", "粘人", "理性", "感性",
    "傲娇", "慢热", "活泼", "沉稳", "腼腆", "冷淡", "撒娇", "严肃",
    "俏皮", "安静", "笔友", "前辈", "青梅竹马", "管家", "同桌", "树洞", "对手",
}

_HANZI = re.compile(r"[\u4e00-\u9fa5]")


def _looks_like_name(name: str) -> bool:
    """名字是否像正常人名：2-10 字、含汉字、不在性格词表里。"""
    n = (name or "").strip()
    if not (2 <= len(n) <= 10) or n in BAD_NAMES:
        return False
    return bool(_HANZI.search(n))


def _pick_name(seed: str) -> str:
    """按种子哈希从候选名池稳定取一个，同一条重建结果可复现。"""
    idx = sum(ord(ch) for ch in (seed or "")) % len(NAME_POOL)
    return NAME_POOL[idx]


def normalize_copy_theme(spec: SpecModel) -> SpecModel:
    """落库前确定性兜底：
    1) 坏名（空/数字字母怪串/性格词）从候选名池取，名字不交给模型跑偏；
    2) 开场白自称一律用角色名；页面标题兜底为「{名字}的小天地」；
    3) 主题色为空或仍是默认紫时，按角色名哈希轮换一套区分色；模型给了非紫合法色则保留。
    """
    name = (spec.name or "").strip()
    if not _looks_like_name(name):
        seed = f"{spec.skeleton_id}|{name}|{(spec.system_prompt or "")[:20]}"
        name = _pick_name(seed)

    greeting = f"你好，我是{name}"
    opening = f"你好，我是{name}。今天想聊点什么？"
    title = f"{name}的小天地"

    page = spec.page_copy.model_copy(update={"title": title, "greeting": greeting})

    theme = spec.theme
    primary = (theme.primary or "").lower()
    if not primary or primary in _DEFAULT_PURPLE:
        color_seed = f"{spec.skeleton_id}|{name}"
        idx = sum(ord(ch) for ch in color_seed) % len(THEME_PALETTE)
        theme = ThemeModel(**THEME_PALETTE[idx])

    return spec.model_copy(update={
        "name": name,
        "page_copy": page,
        "opening_message": opening,
        "theme": theme,
    })


def spec_columns(spec: SpecModel) -> Dict[str, str]:
    return {
        "name": spec.name,
        "skeleton_id": spec.skeleton_id,
        "spec_json": spec.model_dump_json(),
        "theme_json": spec.theme.model_dump_json(),
    }
