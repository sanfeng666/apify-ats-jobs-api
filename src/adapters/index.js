import {
  computeDaysAgo,
  detectSeniority,
  detectWorkplaceType,
  parseSalaryFromText,
  stripHtmlToText,
} from "../utils/normalize.js";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; ATSJobsAPI/1.0)",
  Accept: "application/json",
};

async function fetchJson(url, timeoutMs = 12_000, retries = 2) {
  let lastStatus = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { headers: HEADERS, signal: controller.signal });
      lastStatus = resp.status;
      if ((resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt < retries) {
        const retryAfterSec = Number(resp.headers.get("retry-after"));
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(4000, retryAfterSec * 1000)
            : 600 * (attempt + 1);
        await resp.body?.cancel?.();
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      if (!resp.ok) return { ok: false, status: resp.status, data: null };
      const data = await resp.json();
      return { ok: true, status: resp.status, data };
    } catch (err) {
      if (attempt === retries) return { ok: false, status: lastStatus, data: null, error: err?.message };
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, status: lastStatus, data: null };
}

export async function fetchGreenhouseBoard(board, { includeDescriptions = true, maxDescriptionChars = 3500, timeoutMs = 12_000 } = {}) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs?content=${includeDescriptions ? "true" : "false"}`;
  const res = await fetchJson(url, timeoutMs);
  if (!res.ok || !Array.isArray(res.data?.jobs)) return [];

  return res.data.jobs.map((j) => {
    const title = j.title || "";
    const location = j.location?.name || "";
    const department = j.departments?.[0]?.name || null;
    const descText = includeDescriptions ? stripHtmlToText(j.content || "", maxDescriptionChars) : "";
    const fullForSalary = includeDescriptions ? stripHtmlToText(j.content || "", 12_000) : "";
    const salary = parseSalaryFromText(fullForSalary);
    const wp = detectWorkplaceType({ title, location, text: descText });
    const postedAt = j.first_published || j.updated_at || null;

    return {
      jobId: `greenhouse:${board.slug}:${j.id}`,
      ats: "greenhouse",
      company: board.company || board.slug,
      companySlug: board.slug,
      sector: board.sector || null,
      title,
      department,
      location,
      workplaceType: wp.workplaceType,
      isRemote: wp.isRemote,
      employmentType: "Full-time",
      seniority: detectSeniority(title),
      ...salary,
      postedAt,
      daysAgo: computeDaysAgo(postedAt),
      applyUrl: j.absolute_url || null,
      descriptionText: descText || null,
    };
  });
}

export async function fetchAshbyBoard(board, { includeDescriptions = true, maxDescriptionChars = 3500, timeoutMs = 12_000 } = {}) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}?includeCompensation=true`;
  const res = await fetchJson(url, timeoutMs);
  if (!res.ok || !Array.isArray(res.data?.jobs)) return [];

  return res.data.jobs.map((j) => {
    const title = j.title || "";
    const location = j.location || "";
    const rawDesc = j.descriptionPlain || stripHtmlToText(j.descriptionHtml || "", 12_000);
    const descText = includeDescriptions ? rawDesc.slice(0, maxDescriptionChars) : "";

    // Prefer Ashby's native structured compensation object
    let salary = { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null };
    const comps = j.compensation?.summaryComponents || j.compensation?.compensationTiers?.[0]?.components || [];
    for (const c of comps) {
      if (c.compensationType === "Salary" && (c.minValue || c.maxValue)) {
        const interval = String(c.interval || "").toLowerCase();
        salary = {
          salaryMin: c.minValue ? Math.round(Number(c.minValue)) : null,
          salaryMax: c.maxValue ? Math.round(Number(c.maxValue)) : null,
          salaryCurrency: c.currencyCode || "USD",
          salaryPeriod: interval.includes("hour") ? "hour" : interval.includes("month") ? "month" : "year",
        };
        break;
      }
    }
    if (!salary.salaryMin && !salary.salaryMax) {
      salary = parseSalaryFromText(j.compensation?.compensationTierSummary || rawDesc);
    }

    const wp = detectWorkplaceType({
      title,
      location,
      explicit: j.workplaceType || "",
      isRemoteFlag: j.isRemote === true,
      text: descText,
    });
    const postedAt = j.publishedAt || null;

    return {
      jobId: `ashby:${board.slug}:${j.id}`,
      ats: "ashby",
      company: board.company || board.slug,
      companySlug: board.slug,
      sector: board.sector || null,
      title,
      department: j.department || j.team || null,
      location,
      workplaceType: wp.workplaceType,
      isRemote: wp.isRemote,
      employmentType: j.employmentType || "Full-time",
      seniority: detectSeniority(title),
      ...salary,
      postedAt,
      daysAgo: computeDaysAgo(postedAt),
      applyUrl: j.applyUrl || j.jobUrl || null,
      descriptionText: descText || null,
    };
  });
}

export async function fetchLeverBoard(board, { includeDescriptions = true, maxDescriptionChars = 3500, timeoutMs = 12_000 } = {}) {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(board.slug)}?mode=json`;
  const res = await fetchJson(url, timeoutMs);
  if (!res.ok || !Array.isArray(res.data)) return [];

  return res.data.map((j) => {
    const title = j.text || "";
    const location = j.categories?.location || (j.categories?.allLocations || []).join(", ") || "";
    const rawDesc = [j.descriptionPlain || "", j.additionalPlain || ""].filter(Boolean).join("\n\n");
    const descText = includeDescriptions ? rawDesc.slice(0, maxDescriptionChars) : "";

    let salary = { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null };
    if (j.salaryRange && (j.salaryRange.min || j.salaryRange.max)) {
      const iv = String(j.salaryRange.interval || "").toLowerCase();
      salary = {
        salaryMin: j.salaryRange.min ? Math.round(Number(j.salaryRange.min)) : null,
        salaryMax: j.salaryRange.max ? Math.round(Number(j.salaryRange.max)) : null,
        salaryCurrency: j.salaryRange.currency || "USD",
        salaryPeriod: iv.includes("hour") ? "hour" : iv.includes("month") ? "month" : "year",
      };
    } else {
      salary = parseSalaryFromText(rawDesc);
    }

    const wp = detectWorkplaceType({
      title,
      location,
      explicit: j.workplaceType || "",
      text: descText,
    });
    const postedAt = j.createdAt ? new Date(j.createdAt).toISOString() : null;

    return {
      jobId: `lever:${board.slug}:${j.id}`,
      ats: "lever",
      company: board.company || board.slug,
      companySlug: board.slug,
      sector: board.sector || null,
      title,
      department: j.categories?.department || j.categories?.team || null,
      location,
      workplaceType: wp.workplaceType,
      isRemote: wp.isRemote,
      employmentType: j.categories?.commitment || "Full-time",
      seniority: detectSeniority(title),
      ...salary,
      postedAt,
      daysAgo: computeDaysAgo(postedAt),
      applyUrl: j.hostedUrl || j.applyUrl || null,
      descriptionText: descText || null,
    };
  });
}

export async function fetchSmartRecruitersBoard(board, { maxJobsPerCompany = 100, timeoutMs = 12_000 } = {}) {
  const jobs = [];
  const limit = Math.min(100, maxJobsPerCompany || 100);
  let offset = 0;

  while (jobs.length < maxJobsPerCompany) {
    const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.slug)}/postings?limit=${limit}&offset=${offset}`;
    const res = await fetchJson(url, timeoutMs);
    const content = res.data?.content;
    if (!res.ok || !Array.isArray(content) || content.length === 0) break;

    for (const j of content) {
      const title = j.name || "";
      const locParts = [j.location?.city, j.location?.region, j.location?.country].filter(Boolean);
      const location = locParts.join(", ");
      const wp = detectWorkplaceType({
        title,
        location,
        isRemoteFlag: j.location?.remote === true,
      });
      const postedAt = j.releasedDate || null;

      jobs.push({
        jobId: `smartrecruiters:${board.slug}:${j.id}`,
        ats: "smartrecruiters",
        company: j.company?.name || board.company || board.slug,
        companySlug: board.slug,
        sector: board.sector || null,
        title,
        department: j.department?.label || null,
        location,
        workplaceType: wp.workplaceType,
        isRemote: wp.isRemote,
        employmentType: j.typeOfEmployment?.label || "Full-time",
        seniority: detectSeniority(title),
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        postedAt,
        daysAgo: computeDaysAgo(postedAt),
        applyUrl: `https://jobs.smartrecruiters.com/${board.slug}/${j.id}`,
        descriptionText: null,
      });
      if (jobs.length >= maxJobsPerCompany) break;
    }

    if (content.length < limit) break;
    offset += limit;
  }

  return jobs;
}

export async function fetchBoardJobs(board, opts = {}) {
  if (board.ats === "greenhouse") return fetchGreenhouseBoard(board, opts);
  if (board.ats === "ashby") return fetchAshbyBoard(board, opts);
  if (board.ats === "lever") return fetchLeverBoard(board, opts);
  if (board.ats === "smartrecruiters") return fetchSmartRecruitersBoard(board, opts);

  // Auto-detect ATS for unknown slug in parallel
  const [gh, ashby, lever, sr] = await Promise.all([
    fetchGreenhouseBoard({ ...board, ats: "greenhouse" }, opts),
    fetchAshbyBoard({ ...board, ats: "ashby" }, opts),
    fetchLeverBoard({ ...board, ats: "lever" }, opts),
    fetchSmartRecruitersBoard({ ...board, ats: "smartrecruiters" }, opts),
  ]);
  const best = [gh, ashby, lever, sr].sort((a, b) => b.length - a.length)[0];
  return best || [];
}
