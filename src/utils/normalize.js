const ENTITY_MAP = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: "*",
};

export function decodeHtmlEntities(str) {
  if (!str) return "";
  return String(str).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, code) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    if (code.startsWith("#")) {
      const cp = parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return ENTITY_MAP[code.toLowerCase()] ?? m;
  });
}

export function stripHtmlToText(html, maxChars = 4000) {
  if (!html) return "";
  // Greenhouse often returns double-encoded HTML entities (&lt;p&gt;)
  let s = decodeHtmlEntities(String(html));
  if (s.includes("&lt;") && s.includes("&gt;")) {
    s = decodeHtmlEntities(s);
  }
  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\s*(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6]|tr|section|article)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  s = decodeHtmlEntities(s)
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (maxChars > 0 && s.length > maxChars) {
    return `${s.slice(0, maxChars).trimEnd()}...`;
  }
  return s;
}

const CURRENCY_SYM = {
  $: "USD",
  "US$": "USD",
  USD: "USD",
  "€": "EUR",
  EUR: "EUR",
  "£": "GBP",
  GBP: "GBP",
  "CA$": "CAD",
  CAD: "CAD",
  "A$": "AUD",
  AUD: "AUD",
  CHF: "CHF",
};

function parseAmount(numStr, kFlag) {
  const clean = Number(String(numStr).replace(/,/g, ""));
  if (!Number.isFinite(clean) || clean <= 0) return null;
  return kFlag ? Math.round(clean * 1000) : Math.round(clean);
}

export function parseSalaryFromText(text) {
  const empty = { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null };
  if (!text) return empty;

  // Match salary ranges like "$180,000 - $240,000", "$160k - $210k", "£85,000–£110,000", "USD 150,000 to 190,000"
  const rangeRe =
    /(US\$|CA\$|A\$|\$|€|£|\b(?:USD|EUR|GBP|CAD|AUD|CHF)\s?)(\d{2,3}(?:,\d{3})+|\d{2,3})(\s?[kK])?(?:\.\d{1,2})?(?:\s*(?:USD|EUR|GBP|CAD|AUD|CHF))?\s*(?:-|–|—|to)\s*(?:US\$|CA\$|A\$|\$|€|£|\b(?:USD|EUR|GBP|CAD|AUD|CHF)\s?)?(\d{2,3}(?:,\d{3})+|\d{2,3})(\s?[kK])?(?:\.\d{1,2})?(?:\s*(?:USD|EUR|GBP|CAD|AUD|CHF))?(?:\s*(?:\/|\s?per\s?)\s*(year|yr|annum|annually|hour|hr|month|mo))?/gi;

  for (const m of text.matchAll(rangeRe)) {
    const rawCur = m[1].trim().toUpperCase();
    const cur = CURRENCY_SYM[rawCur] || "USD";
    const k1 = Boolean(m[3]);
    const k2 = Boolean(m[5]);
    // If upper bound has 'k' and lower bound is 2-3 digits (e.g. "$150 - $200k"), infer k1 too
    const inferredK1 = k1 || (k2 && !m[2].includes(",") && Number(m[2]) < 1000);
    const minVal = parseAmount(m[2], inferredK1);
    const maxVal = parseAmount(m[4], k2);
    if (!minVal || !maxVal || minVal > maxVal) continue;

    // Context window around match to detect hourly vs annual & filter out non-salary funding/revenue mentions
    const idx = m.index ?? 0;
    const around = text.slice(Math.max(0, idx - 60), Math.min(text.length, idx + m[0].length + 60)).toLowerCase();
    if (/\b(raised|funding|valuation|revenue|arr|billion|million|customers|users|grants?)\b/i.test(around)) {
      continue;
    }

    const explicitPeriod = (m[6] || "").toLowerCase();
    const isHourly = explicitPeriod.startsWith("h") || /\b(per hour|\/hr|\/hour|hourly)\b/i.test(around);
    const isMonthly = explicitPeriod.startsWith("m") || /\b(per month|\/mo|\/month|monthly)\b/i.test(around);

    if (isHourly) {
      if (minVal >= 12 && maxVal <= 500) {
        return { salaryMin: minVal, salaryMax: maxVal, salaryCurrency: cur, salaryPeriod: "hour" };
      }
      continue;
    }
    if (isMonthly) {
      if (minVal >= 1500 && maxVal <= 80000) {
        return { salaryMin: minVal, salaryMax: maxVal, salaryCurrency: cur, salaryPeriod: "month" };
      }
      continue;
    }
    // Annual salary sanity bounds: 25,000 to 1,500,000
    if (minVal >= 25000 && maxVal <= 1500000) {
      return { salaryMin: minVal, salaryMax: maxVal, salaryCurrency: cur, salaryPeriod: "year" };
    }
  }

  return empty;
}

export function detectWorkplaceType({ title = "", location = "", explicit = "", isRemoteFlag = null, text = "" } = {}) {
  const exp = String(explicit || "").toLowerCase();
  if (exp.includes("remote")) return { workplaceType: "remote", isRemote: true };
  if (exp.includes("hybrid")) return { workplaceType: "hybrid", isRemote: false };
  if (exp.includes("on-site") || exp.includes("onsite") || exp.includes("in-office")) {
    return { workplaceType: "onsite", isRemote: false };
  }
  if (isRemoteFlag === true) return { workplaceType: "remote", isRemote: true };

  const hay = `${title} ${location}`.toLowerCase();
  if (/\bhybrid\b/.test(hay)) return { workplaceType: "hybrid", isRemote: false };
  if (/\b(remote|work from home|wfh|distributed|anywhere)\b/.test(hay)) {
    return { workplaceType: "remote", isRemote: true };
  }
  if (/\b(on-?site|in-?office|in-?person)\b/.test(hay)) {
    return { workplaceType: "onsite", isRemote: false };
  }
  if (text && /\b(100%\s*remote|fully remote|remote-first)\b/i.test(text.slice(0, 1200))) {
    return { workplaceType: "remote", isRemote: true };
  }
  return { workplaceType: "unspecified", isRemote: false };
}

export function detectSeniority(title = "") {
  const t = String(title).toLowerCase();
  if (/\b(intern|internship|co-op|apprentice)\b/.test(t)) return "intern";
  if (/\b(chief|cto|ceo|cfo|coo|cpo|ciso|vp|vice president|svp|evp|head of)\b/.test(t)) return "executive";
  if (/\b(director)\b/.test(t)) return "director";
  if (/\b(manager|engineering manager|product manager lead|team lead)\b/.test(t) && !/\b(account|customer success|project|program|office|marketing|community|social media|sales)\s+manager\b/.test(t)) {
    return "manager";
  }
  if (/\b(principal|distinguished|fellow|architect)\b/.test(t)) return "principal";
  if (/\b(staff|lead)\b/.test(t)) return "staff";
  if (/\b(senior|sr\.?|iii|l5|l6)\b/.test(t)) return "senior";
  if (/\b(junior|jr\.?|entry[- ]level|associate|new grad|graduate|i\b)\b/.test(t)) return "junior";
  return "mid";
}

export function computeDaysAgo(isoDate) {
  if (!isoDate) return null;
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return null;
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
  return diff;
}

export function parseCompanyInput(raw) {
  const str = typeof raw === "string" ? raw.trim() : String(raw?.url || raw?.company || raw?.slug || "").trim();
  if (!str) return null;

  // Explicit "ats:slug" notation
  const explicitMatch = str.match(/^(greenhouse|ashby|lever|smartrecruiters):([a-zA-Z0-9._-]+)$/i);
  if (explicitMatch) {
    return { ats: explicitMatch[1].toLowerCase(), slug: explicitMatch[2] };
  }

  // Known ATS board URLs
  const ghMatch = str.match(/(?:boards|job-boards)\.greenhouse\.io\/([a-zA-Z0-9._-]+)/i);
  if (ghMatch) return { ats: "greenhouse", slug: ghMatch[1] };

  const leverMatch = str.match(/jobs\.lever\.co\/([a-zA-Z0-9._-]+)/i);
  if (leverMatch) return { ats: "lever", slug: leverMatch[1] };

  const ashbyMatch = str.match(/jobs\.ashbyhq\.com\/([a-zA-Z0-9._-]+)/i);
  if (ashbyMatch) return { ats: "ashby", slug: ashbyMatch[1] };

  const srMatch = str.match(/(?:jobs|careers)\.smartrecruiters\.com\/([a-zA-Z0-9._-]+)/i);
  if (srMatch) return { ats: "smartrecruiters", slug: srMatch[1] };

  // Bare domain or company name -> normalize slug
  let cleaned = str.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0];
  cleaned = cleaned.replace(/\.(com|io|ai|co|app|dev|org|net|tech|hq|so|gg|xyz)$/i, "");
  cleaned = cleaned.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
  if (!cleaned) return null;
  return { ats: "auto", slug: cleaned, rawName: str };
}
