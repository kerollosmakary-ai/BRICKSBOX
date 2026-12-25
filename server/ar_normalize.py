"""
Egyptian Arabic text normalization.
Converts Eastern-Arabic numerals, expands common abbreviations,
strips tatweel, and collapses repeated characters.
No external dependencies required.
"""

import re

# ── Eastern-Arabic → Western-Arabic digit map ────────────────────────────────
_EASTERN_TO_WESTERN = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")

# ── Egyptian Arabic number words ─────────────────────────────────────────────
_ONES = [
    "", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة",
    "ستة", "سبعة", "ثمانية", "تسعة", "عشرة",
    "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر",
    "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر",
]
_TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون",
         "ستون", "سبعون", "ثمانون", "تسعون"]
_HUNDREDS = [
    "", "مئة", "مئتان", "ثلاثمئة", "أربعمئة", "خمسمئة",
    "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة",
]
# Scales up to decillion — gracefully degrade beyond this.
_SCALE        = ["", "ألف",       "مليون",     "مليار",      "تريليون",
                     "كوادريليون", "كوينتليون",  "سيكستليون",  "سبتليون",
                     "أوكتليون",   "نونيليون",   "ديسيليون"]
_SCALE_DUAL   = ["", "ألفان",     "مليونان",   "ملياران",    "تريليونان",
                     "كوادريليونان", "كوينتليونان", "سيكستليونان", "سبتليونان",
                     "أوكتليونان",  "نونيليونان",  "ديسيليونان"]
_SCALE_PLURAL = ["", "آلاف",      "ملايين",    "مليارات",    "تريليونات",
                     "كوادريليونات", "كوينتليونات", "سيكستليونات", "سبتليونات",
                     "أوكتليونات",  "نونيليونات",  "ديسيليونات"]


def _chunk_to_words(n: int) -> str:
    """Convert 0–999 to Egyptian Arabic words."""
    if n == 0:
        return ""
    if n < 20:
        return _ONES[n]
    if n < 100:
        t = _TENS[n // 10]
        u = _ONES[n % 10]
        return f"{u} و{t}" if u else t
    h = _HUNDREDS[n // 100]
    rest = _chunk_to_words(n % 100)
    return f"{h} و{rest}" if rest else h


def _num_to_words(n: int) -> str:
    """Convert any non-negative integer to Egyptian Arabic words."""
    if n == 0:
        return "صفر"
    if n < 0:
        return "ناقص " + _num_to_words(-n)

    parts: list[str] = []
    scale_idx = 0
    while n > 0:
        chunk = n % 1000
        n //= 1000

        if chunk == 0:
            scale_idx += 1
            continue

        chunk_words = _chunk_to_words(chunk)

        if scale_idx == 0:
            parts.append(chunk_words)
        elif scale_idx >= len(_SCALE):
            # Number exceeds defined scales — fall back to digit literal for this group.
            parts.append(chunk_words)
        elif chunk == 1:
            parts.append(_SCALE[scale_idx])
        elif chunk == 2:
            parts.append(_SCALE_DUAL[scale_idx])
        elif 3 <= chunk <= 10:
            parts.append(f"{chunk_words} {_SCALE_PLURAL[scale_idx]}")
        else:
            parts.append(f"{chunk_words} {_SCALE[scale_idx]}")

        scale_idx += 1

    return " و".join(reversed(parts))


def _replace_number(m: re.Match) -> str:
    raw = m.group(0)
    # Handle decimals: split at . and convert each part separately.
    if "." in raw:
        integer_part, frac_part = raw.split(".", 1)
        integer_words = _num_to_words(int(integer_part)) if integer_part else "صفر"
        frac_words = " ".join(_ONES[int(d)] for d in frac_part if d in "0123456789")
        return f"{integer_words} فاصلة {frac_words}"
    return _num_to_words(int(raw))


# ── Abbreviation expansion ────────────────────────────────────────────────────
# IMPORTANT: longer/compound patterns MUST appear BEFORE shorter overlapping
# ones so that م.م. is matched before م. and دكتور. before د. etc.
# Trailing space in the expansion ensures following text stays separated;
# the normalize() step collapses any resulting double spaces.
_ABBREVS: list[tuple[str, str]] = [
    # Compound — must come first
    ("م.م.",   "مدير مشروع "),
    # Full words (rarely appear without a following dot, but handle defensively)
    ("دكتورة.", "دكتورة "),
    ("دكتور.",  "دكتور "),
    ("أستاذة.", "أستاذة "),
    ("أستاذ.",  "أستاذ "),
    ("مهندسة.", "مهندسة "),
    ("مهندس.",  "مهندس "),
    # Single-letter — shorter, listed after compound and full-word forms
    ("د.",  "دكتور "),
    ("أ.",  "أستاذ "),
    ("ا.",  "أستاذ "),
    ("م.",  "مهندس "),
    ("ج.",  "جنيه "),
    ("ص.",  "صفحة "),
    ("ش.",  "شركة "),
    ("ق.",  "قبل "),
]


def _expand_abbreviations(text: str) -> str:
    for abbrev, expansion in _ABBREVS:
        # Match only when NOT preceded by a word character (avoids partial matches
        # inside words).  The trailing space in expansion separates from following text.
        text = re.sub(r"(?<!\w)" + re.escape(abbrev), expansion, text)
    return text


# ── Main normalize function ───────────────────────────────────────────────────

def normalize(text: str) -> str:
    """
    Normalize Egyptian Arabic text for TTS:
    1. Convert Eastern-Arabic numerals to Western (٣ → 3)
    2. Strip tatweel (ـ)
    3. Expand common Egyptian abbreviations (longest-match first)
    4. Convert digit sequences to Arabic words
    5. Collapse 3+ repeated Arabic letters to 2
    6. Normalize whitespace
    """
    # 1. Eastern numerals → Western
    text = text.translate(_EASTERN_TO_WESTERN)

    # 2. Strip tatweel
    text = text.replace("\u0640", "")

    # 3. Expand abbreviations (before number conversion so "ج.3" works)
    text = _expand_abbreviations(text)

    # 4. Numbers → words (integers and simple decimals)
    text = re.sub(r"\d+(?:\.\d+)?", _replace_number, text)

    # 5. Collapse 3+ repeated Arabic characters to 2
    text = re.sub(r"([\u0600-\u06ff])\1{2,}", r"\1\1", text)

    # 6. Normalize whitespace (collapse double spaces from abbreviation expansion)
    text = re.sub(r" {2,}", " ", text).strip()

    return text
