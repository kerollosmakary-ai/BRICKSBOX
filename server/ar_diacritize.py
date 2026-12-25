"""
Arabic diacritization (tashkeel/harakat) using mishkal.
Falls back to returning the original text if mishkal is unavailable or fails.
"""

from __future__ import annotations

_tashkeel: object | None = None
_mishkal_tried = False


def _load_mishkal():
    global _tashkeel, _mishkal_tried
    if _mishkal_tried:
        return
    _mishkal_tried = True
    try:
        from mishkal.tashkeel import TashkeelClass
        _tashkeel = TashkeelClass()
    except Exception:
        _tashkeel = None


def diacritize(text: str) -> str:
    """
    Add Arabic diacritics (harakat/tashkeel) to text.
    Returns the diacritized text, or the original text if mishkal is unavailable.
    """
    _load_mishkal()
    if _tashkeel is None:
        return text
    try:
        result = _tashkeel.tashkeel(text)  # type: ignore[union-attr]
        if isinstance(result, str) and result.strip():
            return result
        return text
    except Exception:
        return text
