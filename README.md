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

## Quick Start (Zero Configuration)

Click **Start** with the prefilled input (`AI` & `DevTools` sectors) to pull live structured jobs with compensation, workplace type, and direct `applyUrl` links across 125+ verified company ATS boards in ~2 seconds.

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
- **Automatic budget protection**: Respects both `maxJobs` and Apify `maxTotalChargeUsd` (`eventChargeLimitReached`).

## Built-In Verified Directory Sectors (125+ Companies)

Leave `companies` empty and filter by `sectors` or `atsPlatforms` to scan verified live boards across:

| Sector | Example Companies |
| :--- | :--- |
| **AI** | OpenAI, Anthropic, Cohere, Mistral, Scale AI, Cursor, ElevenLabs, Harvey, Perplexity |
| **Fintech** | Stripe, Coinbase, Plaid, Brex, Ramp, Robinhood, Mercury, Rippling |
| **DevTools** | Vercel, Linear, Supabase, PostHog, Modal, Railway, Neon, Raycast |
| **Data & Cloud** | Databricks, Cloudflare, MongoDB, Datadog, Confluent, ClickHouse, Temporal |
| **Cloud & Security** | Wiz, CrowdStrike, Tailscale, Chainguard, 1Password, Vanta |
| **B2B SaaS / Defense / Space** | SpaceX, Anduril, Palantir, Notion, Figma, Airtable, Retool |

## Integrations (MCP, n8n, REST API)

### Apify MCP Server (Claude Desktop / Cursor / AI Job Agents)

```json
{
  "mcpServers": {
    "apify": {
      "url": "https://mcp.apify.com/?actors=dreamy_dobsonfly/apify-ats-jobs-api"
    }
  }
}
```

### REST API Quickstart (cURL)

```bash
curl -X POST "https://api.apify.com/v2/acts/dreamy_dobsonfly~apify-ats-jobs-api/run-sync-get-dataset-items?token=YOUR_APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sectors": ["AI", "DevTools"],
    "keywords": ["engineer", "machine learning"],
    "remoteOnly": true,
    "postedWithinDays": 14,
    "maxJobs": 50
  }'
```

### n8n / Make Workflow Ideas

Import our ready-to-run sanitized n8n daily job-digest template directly: [`templates/n8n-daily-ats-jobs-digest-workflow.json`](./templates/n8n-daily-ats-jobs-digest-workflow.json) (and MCP snippet [`templates/mcp-claude-cursor.json`](./templates/mcp-claude-cursor.json)). Browse all 125 live-verified company endpoints in [`DIRECTORY.md`](./DIRECTORY.md).

- **Daily Job Alerts to Slack / Telegram / Notion**: Schedule the Actor every morning with `postedWithinDays: 1`, `remoteOnly: true`, and `minSalaryUsd: 180000`.
- **B2B Sales Buying-Intent Signals**: Monitor target accounts' career sites for spikes in `Security`, `RevOps`, or `AI Platform` roles and push alerts to HubSpot or Slack.
- **Niche Job Board Aggregation**: Sync structured JSON with clean `applyUrl`, `salaryMin`, `salaryMax`, and `workplaceType` directly into Airtable or Postgres.

### Live Public Example Tasks (Run in 1 Click)

- [AI Engineering Jobs at OpenAI, Anthropic & Cursor](https://apify.com/dreamy_dobsonfly/apify-ats-jobs-api/examples/ai-engineering-jobs-at-openai-anthropic-cursor)
- [Remote $180k+ Tech Jobs Across 125+ Companies](https://apify.com/dreamy_dobsonfly/apify-ats-jobs-api/examples/remote-180k-tech-jobs-across-125-companies)
- [Greenhouse Career Site Jobs Scraper (Stripe & Databricks)](https://apify.com/dreamy_dobsonfly/apify-ats-jobs-api/examples/greenhouse-career-site-jobs-scraper-stripe-databricks)
- [Ashby Job Board Scraper (OpenAI, Linear & Perplexity)](https://apify.com/dreamy_dobsonfly/apify-ats-jobs-api/examples/ashby-job-board-scraper-openai-linear-perplexity)
- [Fintech & Crypto Engineering Jobs (Stripe, Coinbase & Ramp)](https://apify.com/dreamy_dobsonfly/apify-ats-jobs-api/examples/fintech-crypto-engineering-jobs-stripe-coinbase-ramp)
- [B2B Sales & GTM Account Executive Hiring Signals](https://apify.com/dreamy_dobsonfly/apify-ats-jobs-api/examples/b2b-sales-gtm-account-executive-hiring-signals)

## Limitations & Edge Cases

- Only public Greenhouse, Ashby, Lever, and SmartRecruiters job boards are queried; private or login-gated ATS boards (e.g. Workday portals behind auth) are skipped at **$0** cost.
- Salary ranges (`salaryMin`, `salaryMax`) are populated whenever the employer exposes structured ATS compensation or lists USD/EUR/GBP ranges inside the job description; roles without disclosed pay return `null` salary fields.

## FAQ

**Why pull directly from Greenhouse, Ashby, Lever, and SmartRecruiters instead of LinkedIn or Indeed?**
Official company ATS APIs are the source of truth: no expired "ghost jobs", no login walls or residential proxies, structured compensation objects, and direct `applyUrl` links.

**Can I scrape a company that is NOT in the 125+ directory?**
Yes. Pass any Greenhouse, Lever, Ashby, or SmartRecruiters URL (`https://boards.greenhouse.io/company`), `ats:slug` (`ashby:company`), or bare company name/domain in `companies`.

**How is salary extracted?**
Native structured compensation ranges are read directly from Ashby and Lever API payloads; for Greenhouse and SmartRecruiters, annual USD/EUR/GBP salary ranges are parsed from job descriptions when `includeDescriptions: true`.
