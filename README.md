# ATS Career Site Jobs API — Greenhouse, Lever, Ashby & SmartRecruiters ($1.50 / 1k)

Fast, pure-HTTP job listings API that pulls **live, real-time open roles directly from official company ATS JSON endpoints** (Greenhouse, Ashby, Lever, and SmartRecruiters) — no stale job board aggregators, no headless browsers, no proxy overhead.

## Why Use This Actor?

- **5x–8x cheaper than comparable ATS APIs**: Flat **`$0.0015` per returned job (`$1.50 / 1,000 jobs`)**, zero startup fee, and empty searches cost `$0`.
- **Direct from source (zero ghost jobs)**: Queries official public ATS JSON APIs directly from `boards-api.greenhouse.io`, `api.ashbyhq.com`, `api.lever.co`, and `api.smartrecruiters.com`.
- **Two flexible modes**:
  1. **Target any company**: Pass ATS URLs (`https://boards.greenhouse.io/stripe`), `ats:slug` (`ashby:openai`, `lever:palantir`), or bare company names/domains (`linear`, `databricks.com`) with automatic ATS platform detection.
  2. **Built-in verified directory (125+ companies, 22,000+ live roles)**: Leave `companies` empty and filter by `keywords`, `sectors` (`AI`, `Fintech`, `DevTools`, `Data & Cloud`, `Cloud & Security`, `B2B SaaS`), `remoteOnly`, `minSalaryUsd`, `seniorities`, or `postedWithinDays` to search across OpenAI, Anthropic, Stripe, Databricks, SpaceX, Anduril, Cloudflare, MongoDB, Datadog, Linear, Vercel, Coinbase, Palantir, and 110+ more.
- **Structured compensation & enrichment**: Uses native structured compensation objects on Ashby & Lever plus intelligent USD/EUR/GBP salary range parsing on Greenhouse descriptions, alongside normalized `workplaceType` (`remote` / `hybrid` / `onsite`), `seniority`, `daysAgo`, and clean plain-text descriptions.
- **AI Agent & Automation ready**: Compact JSON output built for Apify MCP (`https://mcp.apify.com`), n8n, Make, Zapier, recruiting pipelines, and sales buying-intent monitoring (hiring signals).

## Input Example (Search Mode)

```json
{
  "keywords": ["staff", "machine learning", "ai engineer"],
  "sectors": ["AI", "DevTools"],
  "remoteOnly": true,
  "minSalaryUsd": 180000,
  "postedWithinDays": 14,
  "maxJobs": 100
}
```

## Input Example (Specific Companies Mode)

```json
{
  "companies": [
    "ashby:openai",
    "greenhouse:stripe",
    "lever:palantir",
    "https://jobs.ashbyhq.com/linear"
  ],
  "keywords": ["engineer"],
  "maxJobs": 50
}
```

## Output Sample

```json
{
  "jobId": "ashby:openai:123456",
  "ats": "ashby",
  "company": "OpenAI",
  "companySlug": "openai",
  "sector": "AI",
  "title": "Software Engineer, Inference",
  "department": "Engineering",
  "location": "San Francisco",
  "workplaceType": "onsite",
  "isRemote": false,
  "employmentType": "FullTime",
  "seniority": "mid",
  "salaryMin": 295000,
  "salaryMax": 440000,
  "salaryCurrency": "USD",
  "salaryPeriod": "year",
  "postedAt": "2026-12-12T18:00:00.000Z",
  "daysAgo": 5,
  "applyUrl": "https://jobs.ashbyhq.com/openai/...",
  "descriptionText": "..."
}
```

## Pricing (Pay Per Event)

- **`job-extracted`**: `$0.0015` per matched job listing (`$1.50 / 1,000 jobs`).
- **No startup fee**. Empty searches or unmatched filters cost **$0**.
