/**
 * Apify Pay-Per-Event + MCP Actor entrypoint:
 * ATS Career Site Jobs Scraper & API (Greenhouse, Lever, Ashby, SmartRecruiters) — $1.50 / 1k jobs.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Actor, log } from "apify";
import { fetchBoardJobs } from "./adapters/index.js";
import { parseCompanyInput } from "./utils/normalize.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERIFIED_BOARDS = JSON.parse(
  fs.readFileSync(path.join(__dirname, "data", "verifiedBoards.json"), "utf-8")
);

const DEFAULT_SAMPLE_COMPANIES = ["ashby:openai", "greenhouse:stripe", "ashby:linear"];

async function safeCharge(eventName, count = 1) {
  if (!count || count <= 0) return { eventChargeLimitReached: false };
  try {
    if (typeof Actor.charge === "function") {
      return (await Actor.charge({ eventName, count })) || { eventChargeLimitReached: false };
    }
  } catch (err) {
    log.debug(`PPE charge skipped locally (${eventName} x${count}): ${err.message}`);
  }
  return { eventChargeLimitReached: false };
}

function coerceStringList(val) {
  if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
  if (typeof val === "string" && val.trim()) {
    return val
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function resolveBoardsToQuery(input = {}) {
  const byKey = new Map();
  const lookupBySlug = new Map();
  for (const b of VERIFIED_BOARDS) {
    lookupBySlug.set(b.slug.toLowerCase(), b);
    lookupBySlug.set(b.company.toLowerCase().replace(/[^a-z0-9]/g, ""), b);
  }

  const rawCompanies = coerceStringList(input.companies);
  const atsFilter = new Set(coerceStringList(input.atsPlatforms).map((x) => x.toLowerCase()));
  const sectorFilter = new Set(coerceStringList(input.sectors).map((x) => x.toLowerCase()));

  if (rawCompanies.length > 0) {
    for (const raw of rawCompanies) {
      const parsed = parseCompanyInput(raw);
      if (!parsed) continue;
      let board;
      if (parsed.ats === "auto" && lookupBySlug.has(parsed.slug.toLowerCase())) {
        board = { ...lookupBySlug.get(parsed.slug.toLowerCase()) };
      } else {
        const known = lookupBySlug.get(parsed.slug.toLowerCase());
        board = {
          ats: parsed.ats,
          slug: parsed.slug,
          company: known?.company || parsed.rawName || parsed.slug,
          sector: known?.sector || null,
        };
      }
      const key = `${board.ats}:${board.slug.toLowerCase()}`;
      if (!byKey.has(key)) byKey.set(key, board);
    }
    return Array.from(byKey.values());
  }

  // Directory mode: if user supplied search filters without specific companies, query verified directory
  const hasSearchFilters =
    coerceStringList(input.keywords).length > 0 ||
    Boolean(input.locationContains) ||
    Boolean(input.remoteOnly) ||
    sectorFilter.size > 0 ||
    atsFilter.size > 0 ||
    Boolean(input.minSalaryUsd) ||
    Boolean(input.useFullDirectory);

  if (!hasSearchFilters) {
    return DEFAULT_SAMPLE_COMPANIES.map((spec) => {
      const parsed = parseCompanyInput(spec);
      const known = lookupBySlug.get(parsed.slug.toLowerCase());
      return known ? { ...known } : { ats: parsed.ats, slug: parsed.slug, company: parsed.slug, sector: null };
    });
  }

  let pool = [...VERIFIED_BOARDS];
  if (atsFilter.size > 0) {
    pool = pool.filter((b) => atsFilter.has(b.ats.toLowerCase()));
  }
  if (sectorFilter.size > 0) {
    pool = pool.filter((b) => b.sector && sectorFilter.has(b.sector.toLowerCase()));
  }
  return pool;
}

export function matchesJobFilters(job, filters = {}) {
  const titleLower = (job.title || "").toLowerCase();
  const deptLower = (job.department || "").toLowerCase();
  const locLower = (job.location || "").toLowerCase();
  const descLower = (job.descriptionText || "").toLowerCase();
  const hay = `${titleLower} ${deptLower}`;

  if (Array.isArray(filters.keywords) && filters.keywords.length > 0) {
    const matchAny = filters.keywords.some((kw) => {
      const k = String(kw || "").trim().toLowerCase();
      if (!k) return false;
      return hay.includes(k) || (filters.searchInDescription && descLower.includes(k));
    });
    if (!matchAny) return false;
  }

  if (Array.isArray(filters.excludeKeywords) && filters.excludeKeywords.length > 0) {
    const excluded = filters.excludeKeywords.some((kw) => {
      const k = String(kw || "").trim().toLowerCase();
      return k && titleLower.includes(k);
    });
    if (excluded) return false;
  }

  if (filters.remoteOnly && !job.isRemote) return false;

  if (Array.isArray(filters.workplaceTypes) && filters.workplaceTypes.length > 0) {
    const allowed = new Set(filters.workplaceTypes.map((x) => String(x).toLowerCase()));
    if (!allowed.has((job.workplaceType || "").toLowerCase())) return false;
  }

  if (filters.locationContains && String(filters.locationContains).trim()) {
    const locNeedle = String(filters.locationContains).trim().toLowerCase();
    if (!locLower.includes(locNeedle) && !titleLower.includes(locNeedle)) return false;
  }

  if (Array.isArray(filters.seniorities) && filters.seniorities.length > 0) {
    const allowed = new Set(filters.seniorities.map((x) => String(x).toLowerCase()));
    if (!allowed.has((job.seniority || "").toLowerCase())) return false;
  }

  if (filters.minSalaryUsd && Number(filters.minSalaryUsd) > 0) {
    const threshold = Number(filters.minSalaryUsd);
    const maxAnnual =
      job.salaryPeriod === "year" && (job.salaryCurrency === "USD" || !job.salaryCurrency)
        ? job.salaryMax || job.salaryMin || 0
        : 0;
    if (maxAnnual < threshold) return false;
  }

  if (filters.postedWithinDays && Number(filters.postedWithinDays) > 0) {
    if (job.daysAgo === null || job.daysAgo > Number(filters.postedWithinDays)) return false;
  }

  return true;
}

async function runPool(items, concurrency, shouldStop, worker) {
  let cursor = 0;
  async function next() {
    while (cursor < items.length && !shouldStop()) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
}

export async function runActor() {
  await Actor.init();
  try {
    let input = {};
    try {
      input = (await Actor.getInput()) || {};
    } catch (err) {
      log.info("No INPUT record found; running built-in 3-company sample.", { reason: err?.message });
    }

    const maxJobs = Math.max(1, Math.min(20_000, Number(input.maxJobs) || 100));
    const concurrency = Math.max(1, Math.min(20, Number(input.concurrency) || 8));
    const includeDescriptions = input.includeDescriptions !== false;
    const maxDescriptionChars = Math.max(200, Math.min(15_000, Number(input.maxDescriptionChars) || 3500));
    const timeoutMs = Math.max(4000, Math.min(25_000, Number(input.timeoutMs) || 12_000));

    const boards = resolveBoardsToQuery(input);
    const filters = {
      keywords: coerceStringList(input.keywords),
      excludeKeywords: coerceStringList(input.excludeKeywords),
      searchInDescription: Boolean(input.searchInDescription),
      remoteOnly: Boolean(input.remoteOnly),
      workplaceTypes: coerceStringList(input.workplaceTypes),
      locationContains: input.locationContains || "",
      seniorities: coerceStringList(input.seniorities),
      minSalaryUsd: input.minSalaryUsd ? Number(input.minSalaryUsd) : 0,
      postedWithinDays: input.postedWithinDays ? Number(input.postedWithinDays) : 0,
    };

    log.info(`Querying ${boards.length} live ATS board(s)`, {
      maxJobs,
      concurrency,
      includeDescriptions,
      hasKeywords: filters.keywords.length > 0,
      remoteOnly: filters.remoteOnly,
    });

    const seenIds = new Set();
    let totalPushed = 0;
    let boardsScanned = 0;
    let boardsWithJobs = 0;
    let totalRawJobsSeen = 0;
    let jobsWithSalary = 0;
    let remoteJobsCount = 0;
    const byAts = {};

    const startedAt = new Date().toISOString();
    let budgetExhausted = false;

    await runPool(
      boards,
      concurrency,
      () => totalPushed >= maxJobs || budgetExhausted,
      async (board) => {
        if (totalPushed >= maxJobs || budgetExhausted) return;
        const rawJobs = await fetchBoardJobs(board, {
          includeDescriptions,
          maxDescriptionChars,
          maxJobsPerCompany: maxJobs,
          timeoutMs,
        });
        boardsScanned++;
        if (rawJobs.length > 0) boardsWithJobs++;
        totalRawJobsSeen += rawJobs.length;

        const batch = [];
        for (const job of rawJobs) {
          if (totalPushed + batch.length >= maxJobs) break;
          if (seenIds.has(job.jobId)) continue;
          if (!matchesJobFilters(job, filters)) continue;
          seenIds.add(job.jobId);
          batch.push(job);
        }

        if (batch.length > 0 && !budgetExhausted) {
          const remaining = maxJobs - totalPushed;
          const toPush = batch.slice(0, Math.max(0, remaining));
          if (toPush.length > 0) {
            totalPushed += toPush.length;
            for (const j of toPush) {
              if (j.salaryMin || j.salaryMax) jobsWithSalary++;
              if (j.isRemote) remoteJobsCount++;
              byAts[j.ats] = (byAts[j.ats] || 0) + 1;
            }
            await Actor.pushData(toPush);
            const chargeRes = await safeCharge("job-extracted", toPush.length);
            if (chargeRes?.eventChargeLimitReached) {
              budgetExhausted = true;
              log.info("Max total charge budget reached; stopping ATS scan cleanly.");
            }
          }
        }
      }
    );

    const summary = {
      boardsRequested: boards.length,
      boardsScanned,
      boardsWithJobs,
      totalRawJobsSeen,
      jobsReturned: totalPushed,
      jobsWithSalary,
      remoteJobsCount,
      byAts,
      billableEventsCharged: totalPushed,
      startedAt,
      finishedAt: new Date().toISOString(),
    };
    await Actor.setValue("SUMMARY", summary);
    log.info("ATS jobs extraction complete", summary);
    const statusText = `Extracted ${summary.jobsReturned} jobs across ${summary.boardsWithJobs}/${summary.boardsScanned} ATS boards (${summary.jobsWithSalary} with salary)`;
    if (typeof Actor.setStatusMessage === "function") {
      await Actor.setStatusMessage(statusText);
    }
    await Actor.exit();
  } catch (err) {
    log.exception(err, "ATS Jobs API Actor failed");
    await Actor.fail(err?.message || "Actor failed");
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isDirectRun) {
  runActor();
}
