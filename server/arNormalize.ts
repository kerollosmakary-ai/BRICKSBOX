// Egyptian Arabic text normalization for TTS
// Converts Eastern-Arabic numerals, expands common abbreviations,
// strips tatweel, and converts numbers to Arabic words.

const EASTERN_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const WESTERN_DIGITS = "0123456789";

function easternToWestern(str: string): string {
  let res = "";
  for (const char of str) {
    const idx = EASTERN_DIGITS.indexOf(char);
    res += idx !== -1 ? WESTERN_DIGITS[idx] : char;
  }
  return res;
}

const ONES = [
  "", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة",
  "ستة", "سبعة", "ثمانية", "تسعة", "عشرة",
  "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر",
  "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر",
];

const TENS = [
  "", "", "عشرون", "ثلاثون", "أربعون", "خمسون",
  "ستون", "سبعون", "ثمانون", "تسعون",
];

const HUNDREDS = [
  "", "مئة", "مئتان", "ثلاثمئة", "أربعمئة", "خمسمئة",
  "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة",
];

const SCALE = [
  "", "ألف", "مليون", "مليار", "تريليون",
  "كوادريليون", "كوينتليون", "سيكستليون", "سبتليون",
];

const SCALE_DUAL = [
  "", "ألفان", "مليونان", "ملياران", "تريليونان",
  "كوادريليونان", "كوينتليونان", "سيكستليونان", "سبتليونان",
];

const SCALE_PLURAL = [
  "", "آلاف", "ملايين", "مليارات", "تريليونات",
  "كوادريليونات", "كوينتليونات", "سيكستليونات", "سبتليونات",
];

function chunkToWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  if (n < 100) {
    const t = TENS[Math.floor(n / 10)];
    const u = ONES[n % 10];
    return u ? `${u} و${t}` : t;
  }
  const h = HUNDREDS[Math.floor(n / 100)];
  const rest = chunkToWords(n % 100);
  return rest ? `${h} و${rest}` : h;
}

function numToWords(n: number): string {
  if (n === 0) return "صفر";
  if (n < 0) return "ناقص " + numToWords(-n);

  const parts: string[] = [];
  let scaleIdx = 0;
  let remaining = n;

  while (remaining > 0) {
    const chunk = remaining % 1000;
    remaining = Math.floor(remaining / 1000);

    if (chunk === 0) {
      scaleIdx += 1;
      continue;
    }

    const chunkWords = chunkToWords(chunk);

    if (scaleIdx === 0) {
      parts.push(chunkWords);
    } else if (scaleIdx >= SCALE.length) {
      parts.push(chunkWords);
    } else if (chunk === 1) {
      parts.push(SCALE[scaleIdx]);
    } else if (chunk === 2) {
      parts.push(SCALE_DUAL[scaleIdx]);
    } else if (chunk >= 3 && chunk <= 10) {
      parts.push(`${chunkWords} ${SCALE_PLURAL[scaleIdx]}`);
    } else {
      parts.push(`${chunkWords} ${SCALE[scaleIdx]}`);
    }

    scaleIdx += 1;
  }

  return parts.reverse().join(" و");
}

function replaceNumber(match: string): string {
  if (match.includes(".")) {
    const [integerPart, fracPart] = match.split(".");
    const integerWords = integerPart ? numToWords(parseInt(integerPart, 10)) : "صفر";
    const fracWords = Array.from(fracPart || "")
      .filter((d) => /\d/.test(d))
      .map((d) => ONES[parseInt(d, 10)])
      .join(" ");
    return `${integerWords} فاصلة ${fracWords}`;
  }
  return numToWords(parseInt(match, 10));
}

const ABBREVS: [string, string][] = [
  ["م.م.", "مدير مشروع "],
  ["دكتورة.", "دكتورة "],
  ["دكتور.", "دكتور "],
  ["أستاذة.", "أستاذة "],
  ["أستاذ.", "أستاذ "],
  ["مهندسة.", "مهندسة "],
  ["مهندس.", "مهندس "],
  ["د.", "دكتور "],
  ["أ.", "أستاذ "],
  ["ا.", "أستاذ "],
  ["م.", "مهندس "],
  ["ج.", "جنيه "],
  ["ص.", "صفحة "],
  ["ش.", "شركة "],
  ["ق.", "قبل "],
];

function expandAbbreviations(text: string): string {
  let res = text;
  for (const [abbrev, expansion] of ABBREVS) {
    const escaped = abbrev.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?<!\\w)${escaped}`, "g");
    res = res.replace(regex, expansion);
  }
  return res;
}

export function normalizeArabicText(text: string): string {
  // 1. Eastern numerals -> Western
  let out = easternToWestern(text);

  // 2. Strip tatweel
  out = out.replace(/\u0640/g, "");

  // 3. Expand abbreviations
  out = expandAbbreviations(out);

  // 4. Numbers -> words
  out = out.replace(/\d+(?:\.\d+)?/g, replaceNumber);

  // 5. Collapse 3+ repeated Arabic characters to 2
  out = out.replace(/([\u0600-\u06ff])\1{2,}/g, "$1$1");

  // 6. Normalize whitespace
  out = out.replace(/ {2,}/g, " ").trim();

  return out;
}
