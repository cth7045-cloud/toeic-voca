#!/usr/bin/env python3
"""
TOEIC 합본 교재 15권(V01~V43) 전 범위 절별 단어장 추출 파이프라인.

출력:
  public/data/voca_index.json  — 영역(기초/LC/RC) → 권(V01~V43) → 절(Deck) 목차 및 wordIds
  public/data/voca_words.json  — 15권 전역 중복 제거된 고유 어휘 사전 (출현 빈도 freq, IPA, 연어, 예문 포함)
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

import pymupdf

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

SERIES_CATALOG = [
    {
        "id": "foundation",
        "title": "기초 브릿지",
        "shortTitle": "기초",
        "badge": "500–600",
        "volumes": [
            {"code": "V01", "short": "0-1권", "title": "기초 브릿지 1편 (개념·기초)"},
            {"code": "V02", "short": "0-2권", "title": "기초 브릿지 2편 (출제 패턴)"},
            {"code": "V03", "short": "0-3권", "title": "기초 브릿지 3편 (기초 300제)"},
        ],
    },
    {
        "id": "lc",
        "title": "LC 청해",
        "shortTitle": "LC",
        "badge": "Part 1–4",
        "volumes": [
            {"code": "V11", "short": "1-1권", "title": "LC Part 1·2 1편 (개념·기초)"},
            {"code": "V12", "short": "1-2권", "title": "LC Part 1·2 2편 (패턴·함정)"},
            {"code": "V13", "short": "1-3권", "title": "LC Part 1·2 3편 (실전 N제)"},
            {"code": "V21", "short": "2-1권", "title": "LC Part 3·4 1편 (개념·기본)"},
            {"code": "V22", "short": "2-2권", "title": "LC Part 3·4 2편 (패턴·추론)"},
            {"code": "V23", "short": "2-3권", "title": "LC Part 3·4 3편 (실전 N제)"},
        ],
    },
    {
        "id": "rc",
        "title": "RC 독해",
        "shortTitle": "RC",
        "badge": "Part 5–7",
        "volumes": [
            {"code": "V31", "short": "3-1권", "title": "RC Part 5·6 1편 (개념·기본)"},
            {"code": "V32", "short": "3-2권", "title": "RC Part 5·6 2편 (출제 패턴)"},
            {"code": "V33", "short": "3-3권", "title": "RC Part 5·6 3편 (실전 N제)"},
            {"code": "V41", "short": "4-1권", "title": "RC Part 7 1편 (개념·기본)"},
            {"code": "V42", "short": "4-2권", "title": "RC Part 7 2편 (출제 패턴)"},
            {"code": "V43", "short": "4-3권", "title": "RC Part 7 3편 (실전 N제)"},
        ],
    },
]


def is_hangul(ch: str) -> bool:
    return "\uac00" <= ch <= "\ud7a3"


def is_latin_or_digit(ch: str) -> bool:
    return ("a" <= ch.lower() <= "z") or ("0" <= ch <= "9")


def normalize_chars(text: str) -> str:
    text = text.replace("\u2011", "-")
    text = text.replace("\u22c5", "·")
    text = text.replace("\u00a0", " ")
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


STANDALONE_1CHAR_KO = {
    "수", "것", "때", "뒤", "앞", "후", "전", "중", "내", "외", "및", "또", "더",
    "잘", "못", "안", "꼭", "늘", "매", "각", "총", "약", "한", "두", "세", "네",
    "그", "저", "왜", "몇", "누", "뭐", "줄", "쪽", "칸", "번", "회", "개",
    "장", "절", "권", "편", "축", "뜻", "말", "글", "책", "방", "집", "일", "날",
    "달", "해", "시", "분", "초", "점", "층", "팀", "곳", "데", "바", "채",
    "뿐", "듯", "만", "다", "끝", "옆", "위", "속", "값",
}

NO_SPACE_NEXT_PREFIXES = (
    "다.", "다,", "다 ", "다)", "니다", "습니다", "입니다", "합니다",
    "세요", "십시오", "시오", "였다", "했다", "된다", "한다", "있다", "없다",
    "않다", "않는", "않습", "못합", "어져", "어지", "어민", "루어", "어나",
    "므로", "면서", "지만", "거나", "도록", "려고", "려면", "으니", "으면", "으며",
    "어서", "아서", "여서", "에서", "으로", "에게", "부터", "까지", "처럼", "보다",
    "만큼", "에는", "에도", "에만", "에서는", "으로는", "과의", "와의",
    "은 ", "는 ", "이 ", "가 ", "을 ", "를 ", "의 ", "에 ", "로 ", "와 ", "과 ",
    "도 ", "만 ", "지 ", "고 ", "며 ", "면 ", "서 ", "게 ", "기 ", "나 ", "요.",
    "적 ", "적인", "적으로", "화 ", "화가", "성 ", "성이", "들을", "들이", "들의",
    "불가", "주의", "동사", "명사", "형용사", "부사",
)

WORD_END_CHARS_1 = set("은는이가을를의에로와과도만고며면어아여져서한된인할될게히")


def join_ko_lines(lines: list[str]) -> str:
    clean = [normalize_chars(x) for x in lines if normalize_chars(x)]
    if not clean:
        return ""
    acc = clean[0]
    for nxt in clean[1:]:
        if not nxt:
            continue
        if acc.endswith("-") and len(acc) >= 2 and is_latin_or_digit(acc[-2]) and is_latin_or_digit(nxt[0]):
            acc = acc[:-1] + nxt
            continue
        if acc[-1] in "([{‘“/·":
            acc = acc + nxt
            continue
        if nxt[0] in ".,:;?!)]}’”":
            acc = acc + nxt
            continue
        open_parens = acc.count("(") - acc.count(")")
        if open_parens > 0 and ")" in nxt[:4] and is_hangul(acc[-1]) and is_hangul(nxt[0]):
            acc = acc + nxt
            continue
        last_ch, first_ch = acc[-1], nxt[0]
        if is_latin_or_digit(last_ch) and is_latin_or_digit(first_ch):
            acc = acc + " " + nxt
            continue
        if last_ch in ".,:;?!)]}’”":
            if last_ch in ")]}’”" and nxt.startswith(NO_SPACE_NEXT_PREFIXES):
                acc = acc + nxt
            else:
                acc = acc + " " + nxt
            continue
        if is_latin_or_digit(last_ch) and is_hangul(first_ch):
            acc = acc + ("" if nxt.startswith(NO_SPACE_NEXT_PREFIXES) else " ") + nxt
            continue
        if is_hangul(last_ch) and is_latin_or_digit(first_ch):
            acc = acc + " " + nxt
            continue
        if is_hangul(last_ch) and is_hangul(first_ch):
            if nxt.startswith(NO_SPACE_NEXT_PREFIXES) or re.match(r"^[가-힣][.,?!)]", nxt):
                acc = acc + nxt
                continue
            m_tail = re.search(r"([가-힣]+)$", acc)
            tail = m_tail.group(1) if m_tail else ""
            if len(tail) == 1 and tail not in STANDALONE_1CHAR_KO:
                acc = acc + nxt
                continue
            if len(tail) >= 2 and tail[-1] in WORD_END_CHARS_1:
                acc = acc + " " + nxt
                continue
            m_head = re.match(r"^([가-힣]+)", nxt)
            head = m_head.group(1) if m_head else ""
            if len(head) == 1 and head not in STANDALONE_1CHAR_KO:
                acc = acc + nxt
                continue
            acc = acc + " " + nxt
            continue
        acc = acc + " " + nxt
    return normalize_chars(acc)


def detect_page_layout(page: pymupdf.Page, pno: int) -> dict[str, float]:
    """
    단어장 페이지의 홀수/짝수 여백 배치를 실제 텍스트 분포로 자동 감지.
    (일부 권에서 앞표지/서문 쪽수에 따라 홀짝 패리티가 바뀔 수 있으므로 자동 판별!)
    """
    d = page.get_text("rawdict")
    xs: list[float] = []
    for b in d["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            y0 = l["bbox"][1]
            # 절의 마지막 쪽에 표제어가 1~2개만 맨 위에 남는 경우도 있으므로 본문 추출 범위(60~780) 전체를 본다
            if 60.0 <= y0 <= 780.0:
                xs.append(l["bbox"][0])

    # 본문이 좌측(56.7 + 178.6)에 있는지 우측(206.9 + 328.8)에 있는지 카운트
    left_main_hits = sum(1 for x in xs if 165.0 <= x <= 192.0)
    right_main_hits = sum(1 for x in xs if 315.0 <= x <= 345.0)

    if right_main_hits > left_main_hits:
        return {"main_is_right": 1.0, "margin_x": 195.0, "vocab_split_x": 318.0}
    if left_main_hits > right_main_hits:
        return {"main_is_right": 0.0, "margin_x": 400.0, "vocab_split_x": 168.0}

    # 폴백: 홀수=좌측 본문, 짝수=우측 본문
    if pno % 2 == 1:
        return {"main_is_right": 0.0, "margin_x": 400.0, "vocab_split_x": 168.0}
    return {"main_is_right": 1.0, "margin_x": 195.0, "vocab_split_x": 318.0}


class VLine:
    __slots__ = ("x0", "y0", "x1", "y1", "size", "text")

    def __init__(self, x0: float, y0: float, x1: float, y1: float, size: float, text: str):
        self.x0 = x0
        self.y0 = y0
        self.x1 = x1
        self.y1 = y1
        self.size = size
        self.text = text


def extract_vocab_page_lines(page: pymupdf.Page, pno: int) -> tuple[list[VLine], list[VLine]]:
    """단어장 한 페이지에서 (left_col_lines, right_col_lines) 정밀 추출 (스팬 내부 순서 보존)."""
    layout = detect_page_layout(page, pno)
    main_right = bool(layout["main_is_right"])
    margin_x = layout["margin_x"]
    split_x = layout["vocab_split_x"]

    d = page.get_text("rawdict")
    left_raw: list[VLine] = []
    right_raw: list[VLine] = []

    for b in d["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            ly0, ly1 = l["bbox"][1], l["bbox"][3]
            if ly0 < 60.0 or ly0 > 780.0:
                continue

            # 좌/우 컬럼으로 스팬 분리 (여백 제외)
            col_spans: dict[str, list[tuple[float, list[tuple[float, float, str, float]]]]] = {"L": [], "R": []}
            for s in l["spans"]:
                fs = s["size"]
                l_chars: list[tuple[float, float, str, float]] = []
                r_chars: list[tuple[float, float, str, float]] = []
                for ch in s["chars"]:
                    cx0, _, cx1, _ = ch["bbox"]
                    if main_right:
                        if cx1 < margin_x:
                            continue
                    else:
                        if cx0 >= margin_x:
                            continue
                    if cx0 < split_x:
                        l_chars.append((cx0, cx1, ch["c"], fs))
                    else:
                        r_chars.append((cx0, cx1, ch["c"], fs))
                if l_chars:
                    col_spans["L"].append((l_chars[0][0], l_chars))
                if r_chars:
                    col_spans["R"].append((r_chars[0][0], r_chars))

            for col_key, chunks in col_spans.items():
                if not chunks:
                    continue
                chunks.sort(key=lambda t: t[0])
                chars = [c for _, chs in chunks for c in chs]
                out: list[str] = []
                prev_x1: float | None = None
                prev_c = ""
                for cx0, cx1, c, cfs in chars:
                    if prev_x1 is not None:
                        gap = cx0 - prev_x1
                        is_ko = is_hangul(c) or is_hangul(prev_c)
                        thresh = cfs * (0.11 if is_ko else 0.17)
                        if gap > thresh:
                            out.append(" ")
                    out.append(c)
                    prev_x1 = cx1
                    prev_c = c
                txt = normalize_chars("".join(out))
                if not txt:
                    continue
                vl = VLine(
                    min(c[0] for c in chars),
                    ly0,
                    max(c[1] for c in chars),
                    ly1,
                    chars[0][3],
                    txt,
                )
                if col_key == "L":
                    left_raw.append(vl)
                else:
                    right_raw.append(vl)

    return _merge_col_rows(left_raw), _merge_col_rows(right_raw)


def _merge_col_rows(lines: list[VLine]) -> list[VLine]:
    if not lines:
        return []
    by_y = sorted(lines, key=lambda v: (v.y0, v.x0))
    rows: list[list[VLine]] = []
    for ln in by_y:
        if rows and abs(ln.y0 - rows[-1][0].y0) <= 3.5:
            rows[-1].append(ln)
        else:
            rows.append([ln])
    out: list[VLine] = []
    for row in rows:
        row.sort(key=lambda v: v.x0)
        cur = row[0]
        for nxt in row[1:]:
            gap = nxt.x0 - cur.x1
            sep = " " if gap > 1.2 else ""
            cur = VLine(
                min(cur.x0, nxt.x0),
                min(cur.y0, nxt.y0),
                max(cur.x1, nxt.x1),
                max(cur.y1, nxt.y1),
                cur.size,
                normalize_chars(cur.text + sep + nxt.text),
            )
        out.append(cur)
    return out


# 품사 칸 안에 괄호가 한 번 더 들어간 경우도 표제어로 인정 (예: "stack [v. (p.p. stacked)]", "shelf [n. (pl. shelves)]")
POS_BODY = r"(?:[a-zA-Z.,/\s'’\-]|\([^()\[\]]*\))+"
VOCAB_HEAD_RE = re.compile(r"^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s\-/'’().~,…]+?)\s+\[(" + POS_BODY + r")\]$")
POS_ONLY_RE = re.compile(r"^\[(" + POS_BODY + r")\]$")
# 품사 대괄호가 줄 끝에서 닫히지 않고 다음 줄로 넘어간 경우 (예: "public transportation [n." + "phr.]")
HEAD_OPEN_RE = re.compile(r"^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s\-/'’().~,…]+?)\s+\[(" + POS_BODY + r")$")
POS_CLOSE_RE = re.compile(r"^(" + POS_BODY + r")\]$")
# 표제어가 길어 두 줄로 꺾인 경우의 첫 줄 (영문만, 대괄호 없음)
WRAPPED_HEAD_FIRST_RE = re.compile(r"^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s\-/'’().~,…]*$")
NOTE_PREFIXES = (
    "파생", "연어", "동의", "반의", "혼동", "복수형", "패러프레이징", "주의",
    "격식", "약어", "표현", "용법", "참고", "발음", "연음", "과거", "불가산",
    "가산", "관용", "빈출", "출제", "함정", "전치사", "구문", "전환", "숙어",
    "반대", "유의", "비교", "비즈니스", "구어", "문어", "영국", "미국", "호주",
    "LC", "RC", "Part", "토익", "직독", "단골", "오답", "정답", "유의어",
)


def split_ipa(raw: str) -> tuple[str, str]:
    raw = normalize_chars(raw)
    if not raw:
        return "", ""
    if "UK" in raw:
        parts = re.split(r"\s*/?\s*UK\s*", raw, maxsplit=1)
        us = re.sub(r"^US\s*", "", parts[0]).strip(" /")
        uk = parts[1].strip(" /") if len(parts) > 1 else ""
        return us, uk
    return re.sub(r"^US\s*", "", raw).strip(), ""


def looks_like_english_sentence(txt: str) -> bool:
    if not txt or len(txt) < 10:
        return False
    # 메모 머리말("Part 2", "LC ...")로 시작하면 예문이 아님. 단, "Partners ..."처럼 단어 일부만 같은 경우는 예문
    for pre in NOTE_PREFIXES:
        if txt.startswith(pre) and (len(txt) == len(pre) or not txt[len(pre)].isalpha()):
            return False
    # 예문 끝에 붙은 짧은 한글 괄호 주석은 허용 (예: "He is putting on a hard hat. (동작)")
    core = re.sub(r"\s*\([^()]*\)\s*$", "", txt) if txt.endswith(")") else txt
    if not core:
        return False
    latin = sum(1 for c in core if "a" <= c.lower() <= "z")
    hangul = sum(1 for c in core if is_hangul(c))
    return latin >= 8 and hangul == 0 and core[-1] in ".?!"


def parse_vocab_page_range(doc: pymupdf.Document, start_pno: int, end_pno: int) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    current_category = "필수 어휘"

    for pno in range(start_pno, end_pno + 1):
        left_lines, right_lines = extract_vocab_page_lines(doc[pno - 1], pno)
        page_heads: list[dict[str, Any]] = []

        category_ys: list[float] = []  # 카테고리 제목 줄 높이 (같은 높이의 오른쪽 조각은 단어 설명이 아님)
        pending_first: VLine | None = None  # 두 줄로 꺾인 표제어의 첫 줄
        pending_open: re.Match[str] | None = None  # 품사 대괄호가 다음 줄에서 닫히는 표제어
        for l in left_lines:
            txt = l.text
            if "VOCABULARY APPENDIX" in txt or "절 단어장" in txt or txt.startswith("총 "):
                pending_first = None
                continue
            cat_m = re.match(r"^\d+\.\s+(.+?)\s*\(\d+어\)$", txt)
            if cat_m:
                current_category = cat_m.group(1).strip()
                category_ys.append(l.y0)
                pending_first = None
                continue
            cat_split = re.match(r"^\d+\.\s+([가-힣].*)$", txt)
            if cat_split and "[" not in txt:
                # 카테고리 제목이 오른쪽 칸까지 이어진 경우: 같은 높이의 오른쪽 조각을 붙여 완성
                tail = " ".join(r.text for r in right_lines if abs(r.y0 - l.y0) <= 3.5)
                full = normalize_chars(txt + tail)
                full = re.sub(r"\s*\(\d+어\)\s*$", "", full)
                full = re.sub(r"^\d+\.\s+", "", full)
                current_category = full.strip(" (")
                category_ys.append(l.y0)
                pending_first = None
                continue

            # 두 줄 표제어: 첫 줄(영문) 다음 줄이 "[품사]"만 있거나 "나머지 단어 [품사]"인 경우
            if pending_first is not None and pending_open is None and (l.y0 - pending_first.y0) <= 18.0:
                pos_only = POS_ONLY_RE.match(txt)
                head_tail = VOCAB_HEAD_RE.match(txt)
                if pos_only or head_tail:
                    if pos_only:
                        word = pending_first.text.strip()
                        pos = f"[{pos_only.group(1).strip()}]"
                    else:
                        word = normalize_chars(pending_first.text + " " + head_tail.group(1))
                        pos = f"[{head_tail.group(2).strip()}]"
                    page_heads.append({
                        "y0": pending_first.y0,
                        "word": word,
                        "pos": pos,
                        "category": current_category,
                        "ipa_lines": [],
                        "right_lines": [],
                    })
                    pending_first = None
                    continue
            if pending_first is not None and pending_open is not None and (l.y0 - pending_first.y0) <= 18.0:
                close_m = POS_CLOSE_RE.match(txt)
                if close_m:
                    page_heads.append({
                        "y0": pending_first.y0,
                        "word": pending_open.group(1).strip(),
                        "pos": f"[{normalize_chars(pending_open.group(2) + ' ' + close_m.group(1))}]",
                        "category": current_category,
                        "ipa_lines": [],
                        "right_lines": [],
                    })
                    pending_first = None
                    pending_open = None
                    continue
            pending_first = None
            pending_open = None

            open_m = HEAD_OPEN_RE.match(txt)
            if open_m and not VOCAB_HEAD_RE.match(txt):
                pending_first = l
                pending_open = open_m
                continue

            head_m = VOCAB_HEAD_RE.match(txt)
            # "US [fer] / UK [feə]" 같은 발음기호 줄은 표제어가 아님
            if head_m and head_m.group(1).strip() in ("US", "UK", "AU", "AUS", "CA"):
                head_m = None
            if head_m:
                word = head_m.group(1).strip()
                pos = f"[{head_m.group(2).strip()}]"
                page_heads.append({
                    "y0": l.y0,
                    "word": word,
                    "pos": pos,
                    "category": current_category,
                    "ipa_lines": [],
                    "right_lines": [],
                })
                continue
            if WRAPPED_HEAD_FIRST_RE.match(txt) and not txt.startswith(("US", "UK")):
                pending_first = l
                continue
            if page_heads:
                if "[" in txt or "US" in txt or "UK" in txt or "/" in txt:
                    page_heads[-1]["ipa_lines"].append(txt)

        for rl in right_lines:
            if not page_heads:
                continue
            if "VOCABULARY APPENDIX" in rl.text or "절 단어장" in rl.text or rl.text.startswith("총 "):
                continue
            # 첫 번째 표제어보다 위에 위치한 카테고리 헤더/제목 꼬리는 제외
            if rl.y0 < page_heads[0]["y0"] - 4.0:
                continue
            # 카테고리 제목이 오른쪽 칸으로 넘어온 꼬리 조각(예: ")", "연어 (9어)")은 제외
            if any(abs(rl.y0 - cy) <= 3.5 for cy in category_ys):
                continue
            # 카테고리 제목 라인(예: "1. 핵심 명사 ... (10어)", "호 (9어)", "0어)") 제외
            if (
                re.search(r"\(\d+어\)", rl.text)
                or re.search(r"\d+어\)\s*$", rl.text)
                or re.match(r"^[가-힣]{1,3}\)$", rl.text)
                or re.match(r"^\d+\.\s+[가-힣]", rl.text)
            ):
                continue
            target_idx = 0
            for idx, h in enumerate(page_heads):
                if rl.y0 >= h["y0"] - 4.0:
                    target_idx = idx
            page_heads[target_idx]["right_lines"].append(rl)

        for h in page_heads:
            ipa_full = " ".join(h["ipa_lines"]).strip()
            ipa_us, ipa_uk = split_ipa(ipa_full)
            rlines = [r.text for r in h["right_lines"] if r.text]
            meaning = ""
            notes_parts: list[str] = []
            example = ""

            if rlines:
                # 뒤쪽 1~2줄에서 영문 예문 분리 (마지막 줄이 '.'으로 끝나거나, 2줄에 걸쳐 끝나는 경우)
                if len(rlines) >= 2 and looks_like_english_sentence(rlines[-1]):
                    example = rlines[-1]
                    rest = rlines[:-1]
                elif len(rlines) >= 3 and looks_like_english_sentence(rlines[-2] + " " + rlines[-1]):
                    example = normalize_chars(rlines[-2] + " " + rlines[-1])
                    rest = rlines[:-2]
                else:
                    rest = rlines

                if rest:
                    meaning = rest[0]
                    idx_n = 1
                    while (
                        idx_n < len(rest)
                        and not rest[idx_n].startswith(NOTE_PREFIXES)
                        and not looks_like_english_sentence(rest[idx_n])
                    ):
                        if len(meaning) < 24 and not any(
                            k in rest[idx_n] for k in ("· 동의", "· 연어", "· 반의", "· 파생", "· 패러")
                        ):
                            meaning = join_ko_lines([meaning, rest[idx_n]])
                            idx_n += 1
                        else:
                            break
                    if idx_n < len(rest):
                        notes_parts = rest[idx_n:]

            notes = join_ko_lines(notes_parts)
            # notes 끝에 잘린 영문 예문 조각이 섞인 경우 정리
            notes = re.sub(r"\s+[A-Z][A-Za-z'’\-]+(?:\s+[A-Za-z'’\-]+){2,}[.?!]?$", "", notes).strip(" ·")
            notes = re.sub(r"\s+[가-힣0-9]{1,3}\s*\(\d+어\)\s*$", "", notes).strip()
            if h["word"] and meaning:
                entries.append({
                    "word": h["word"],
                    "pos": h["pos"],
                    "ipaUs": ipa_us,
                    "ipaUk": ipa_uk,
                    "meaning": meaning,
                    "notes": notes,
                    "example": example,
                    "category": h["category"],
                })

    return entries


# 이전 voca_words.json의 단어(소문자) → ID. main()에서 채운다.
PREVIOUS_IDS: dict[str, str] = {}

# 절마다 달라질 수 있는 칸 (WordEntry.senses[절ID]에 보관)
SENSE_FIELDS = ("pos", "ipaUs", "ipaUk", "meaning", "notes", "example", "category")


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    if not s:
        s = hashlib.md5(text.encode("utf-8")).hexdigest()[:8]
    return s


def extract_volume_vocabs(
    pdf_path: Path,
    vol_code: str,
    words_store: dict[str, Any],
    word_key_to_id: dict[str, str],
) -> list[dict[str, Any]]:
    """
    한 권(PDF)의 모든 절 단어장을 추출해 절(Deck) 리스트 반환.
    - 제0장(수준 진단·안내)을 포함해 교재의 모든 절 단어장을 추출
    """
    doc = pymupdf.open(str(pdf_path))
    toc = doc.get_toc()

    # 모든 VOCABULARY APPENDIX 시작 페이지 탐지
    vocab_start_pages: list[int] = []
    for pno in range(1, len(doc) + 1):
        head_txt = doc[pno - 1].get_text("text")[:500]
        if "VOCABULARY APPENDIX" in head_txt:
            vocab_start_pages.append(pno)

    # TOC에서 장(level 1) → 절(level 2) 구조 파악
    chapters: dict[int, str] = {}
    flat_sections: list[dict[str, Any]] = []
    cur_ch_num = 1

    for level, title, pno in toc:
        t_norm = normalize_chars(title)
        if level == 1:
            m_ch = re.match(r"^제(\d+)장\s*(.*)$", t_norm)
            if m_ch:
                cur_ch_num = int(m_ch.group(1))
                chapters[cur_ch_num] = t_norm
            else:
                # 일부 실전편(N제)에서 'PART 1', '세트 1' 등 레벨1 제목 대응
                m_num = re.search(r"(\d+)", t_norm)
                cur_ch_num = int(m_num.group(1)) if m_num else (len(chapters) + 1)
                chapters[cur_ch_num] = t_norm
        elif level == 2:
            m_sec = re.match(r"^(\d+\.\d+)\s+(.*)$", t_norm)
            if m_sec:
                sec_code = m_sec.group(1)
                ch_from_code = int(sec_code.split(".")[0])
                sec_title = m_sec.group(2).strip()
            else:
                ch_from_code = cur_ch_num
                sec_idx = sum(1 for s in flat_sections if s["chapterNumber"] == ch_from_code) + 1
                sec_code = f"{ch_from_code}.{sec_idx}"
                sec_title = t_norm
            flat_sections.append({
                "chapterNumber": ch_from_code,
                "chapterTitle": chapters.get(ch_from_code, f"제{ch_from_code}장"),
                "sectionCode": sec_code,
                "title": sec_title,
                "bodyStartPage": pno,
            })

    decks: list[dict[str, Any]] = []

    for idx, sec in enumerate(flat_sections):
        # 제0장(학습 진단·안내)도 교재에 단어장이 있으므로 그대로 포함한다.

        body_p = sec["bodyStartPage"]
        prev_body_p = flat_sections[idx - 1]["bodyStartPage"] if idx > 0 else 1

        # 이 절 바로 앞(최대 10쪽 앞 ~ 직전 절 본문 이후)에 위치한 VOCABULARY APPENDIX 찾기
        cand_v = [vp for vp in vocab_start_pages if max(prev_body_p, body_p - 12) <= vp < body_p]
        if not cand_v:
            continue
        v_start = max(cand_v)
        v_end = body_p - 1

        # 단, 단어장 종료 후 장 도비라 페이지(예: 1쪽짜리 CHAPTER 타이틀)가 끼어 있을 수 있으므로
        # 실제 단어장 내용(또는 VOCABULARY/절 단어장 헤더)이 있는 쪽까지만 파싱해도 무방함
        raw_entries = parse_vocab_page_range(doc, v_start, v_end)
        if not raw_entries:
            continue

        deck_id = f"{vol_code}-{sec['sectionCode']}"
        deck_word_ids: list[str] = []
        seen_in_deck: set[str] = set()

        for entry in raw_entries:
            key = entry["word"].lower().strip()
            if key in word_key_to_id:
                wid = word_key_to_id[key]
                wobj = words_store[wid]
                if vol_code not in wobj["volumes"]:
                    wobj["volumes"].append(vol_code)
                    wobj["freq"] = len(wobj["volumes"])
                if deck_id not in wobj["sections"]:
                    wobj["sections"].append(deck_id)
                # 기본값(첫 출현)은 비어 있는 칸만 채운다. 다른 권·절의 설명을 섞지 않는다.
                if not wobj["ipaUs"] and entry["ipaUs"]:
                    wobj["ipaUs"] = entry["ipaUs"]
                if not wobj["ipaUk"] and entry["ipaUk"]:
                    wobj["ipaUk"] = entry["ipaUk"]
                # 같은 단어라도 절마다 교재 설명(뜻·품사·참고·예문)이 다를 수 있으므로 절별로 따로 보관
                sense = {k: entry[k] for k in SENSE_FIELDS}
                base = {k: wobj[k] for k in SENSE_FIELDS}
                if sense != base:
                    wobj.setdefault("senses", {})[deck_id] = sense
            else:
                # 이미 배포된 데이터의 단어 ID를 그대로 쓴다 (사용자 학습 기록이 단어 ID로 저장되므로)
                wid = PREVIOUS_IDS.get(key) or f"w-{slugify(key)}"
                if wid in words_store:
                    wid = f"{wid}-{len(words_store)}"
                    while wid in words_store or wid in PREVIOUS_IDS.values():
                        wid = wid + "x"
                word_key_to_id[key] = wid
                words_store[wid] = {
                    "id": wid,
                    "word": entry["word"],
                    "pos": entry["pos"],
                    "ipaUs": entry["ipaUs"],
                    "ipaUk": entry["ipaUk"],
                    "meaning": entry["meaning"],
                    "notes": entry["notes"],
                    "example": entry["example"],
                    "category": entry["category"],
                    "freq": 1,
                    "volumes": [vol_code],
                    "sections": [deck_id],
                }

            if wid not in seen_in_deck:
                seen_in_deck.add(wid)
                deck_word_ids.append(wid)

        decks.append({
            "id": deck_id,
            "volumeCode": vol_code,
            "chapterNumber": sec["chapterNumber"],
            "chapterTitle": sec["chapterTitle"],
            "sectionCode": sec["sectionCode"],
            "title": f"{sec['sectionCode']} {sec['title']}",
            "wordCount": len(deck_word_ids),
            "wordIds": deck_word_ids,
        })

    doc.close()
    return decks


def main() -> None:
    parser = argparse.ArgumentParser(description="TOEIC 15권 전 범위 단어장 추출 파이프라인")
    parser.add_argument("--input", default="raw_pdfs", help="원본 PDF 폴더")
    parser.add_argument("--output", default="public/data", help="JSON 출력 폴더")
    args = parser.parse_args()

    in_dir = Path(args.input)
    out_dir = Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)

    found_pdfs: dict[str, Path] = {}
    for p in sorted(in_dir.glob("*.pdf")):
        m = re.search(r"(V\d{2})", p.name, re.IGNORECASE)
        if m:
            found_pdfs[m.group(1).upper()] = p

    words_store: dict[str, Any] = {}
    word_key_to_id: dict[str, str] = {}
    prev_words_path = out_dir / "voca_words.json"
    if prev_words_path.exists():
        try:
            prev = json.loads(prev_words_path.read_text(encoding="utf-8"))
            for w in prev.get("words", {}).values():
                PREVIOUS_IDS.setdefault(w["word"].lower().strip(), w["id"])
        except Exception:
            pass
    decks_by_vol: dict[str, list[dict[str, Any]]] = {}

    for code, pdf_path in sorted(found_pdfs.items()):
        decks = extract_volume_vocabs(pdf_path, code, words_store, word_key_to_id)
        decks_by_vol[code] = decks
        total_w = sum(d["wordCount"] for d in decks)
        print(f"[OK] {code}: {len(decks):2d}절 · {total_w:4d}어 추출 ({pdf_path.name})")

    # SERIES_CATALOG 조립
    sections_out = []
    total_decks = 0
    total_raw_occ = 0

    for sec in SERIES_CATALOG:
        vols_out = []
        for vm in sec["volumes"]:
            code = vm["code"]
            decks = decks_by_vol.get(code, [])
            vol_unique_ids = list(dict.fromkeys(wid for d in decks for wid in d["wordIds"]))
            total_decks += len(decks)
            total_raw_occ += sum(d["wordCount"] for d in decks)
            vols_out.append({
                "code": code,
                "short": vm["short"],
                "title": vm["title"],
                "available": len(decks) > 0,
                "deckCount": len(decks),
                "uniqueWordCount": len(vol_unique_ids),
                "decks": decks,
            })
        sections_out.append({
            "id": sec["id"],
            "title": sec["title"],
            "shortTitle": sec["shortTitle"],
            "badge": sec["badge"],
            "volumes": vols_out,
        })

    # 전 권 핵심 빈출 단어 TOP 목록 (2권 이상 중복 출현, 빈도 내림차순)
    high_freq_ids = [
        w["id"]
        for w in sorted(
            (w for w in words_store.values() if w["freq"] >= 2),
            key=lambda x: (-x["freq"], -len(x["sections"]), x["word"].lower()),
        )
    ]

    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    voca_index = {
        "version": "1.0.0",
        "generatedAt": now_iso,
        "stats": {
            "loadedVolumes": len([v for v in decks_by_vol.values() if v]),
            "totalDecks": total_decks,
            "totalOccurrences": total_raw_occ,
            "uniqueWords": len(words_store),
            "highFreqWords": len(high_freq_ids),
        },
        "highFreqWordIds": high_freq_ids,
        "sections": sections_out,
    }

    # 기존 예문 한국어 번역 사전(example_ko_map.json)이 있으면 자동 결합
    ko_map_path = Path(__file__).resolve().parent / "example_ko_map.json"
    if ko_map_path.exists():
        try:
            ko_map = json.loads(ko_map_path.read_text(encoding="utf-8"))
            for w in words_store.values():
                ex = w.get("example", "")
                if ex and ex in ko_map:
                    w["exampleKo"] = ko_map[ex]
                for sense in w.get("senses", {}).values():
                    sex = sense.get("example", "")
                    if sex and sex in ko_map:
                        sense["exampleKo"] = ko_map[sex]
        except Exception:
            pass

    voca_words = {
        "version": "1.0.0",
        "generatedAt": now_iso,
        "count": len(words_store),
        "words": words_store,
    }

    (out_dir / "voca_index.json").write_text(json.dumps(voca_index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (out_dir / "voca_words.json").write_text(json.dumps(voca_words, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print("\n=== 전 범위 단어장 추출 완료 ===")
    print(f"로드 권수: {voca_index['stats']['loadedVolumes']}권 / 15권")
    print(f"총 절(덱): {total_decks}개 | 누적 출현: {total_raw_occ}어 → 고유 어휘: {len(words_store)}어")
    print(f"2권 이상 핵심 빈출 어휘: {len(high_freq_ids)}어")


if __name__ == "__main__":
    main()
