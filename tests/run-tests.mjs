import assert from "node:assert/strict";
import { matchesJobFilters, resolveBoardsToQuery } from "../src/main.js";
import {
  decodeHtmlEntities,
  detectSeniority,
  detectWorkplaceType,
  parseCompanyInput,
  parseSalaryFromText,
  stripHtmlToText,
} from "../src/utils/normalize.js";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log("Running ATS Career Site Jobs API test suite...\n");

await test("HTML stripping handles double-encoded Greenhouse entities cleanly", () => {
  const raw = "&lt;p&gt;Build &amp; scale systems.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Salary: $180,000 &ndash; $230,000&lt;/li&gt;&lt;/ul&gt;";
  const clean = stripHtmlToText(raw);
  assert.ok(clean.includes("Build & scale systems."));
  assert.ok(clean.includes("Salary: $180,000 - $230,000"));
  assert.ok(!clean.includes("<p>") && !clean.includes("&lt;"));
  assert.equal(decodeHtmlEntities("A&#x27;s &amp; B&#39;s"), "A's & B's");
});

await test("Salary extraction handles USD/GBP/EUR/k/hourly & rejects funding numbers", () => {
  assert.deepEqual(parseSalaryFromText("Base compensation range: $185,000 - $245,000 per year."), {
    salaryMin: 185000,
    salaryMax: 245000,
    salaryCurrency: "USD",
    salaryPeriod: "year",
  });
  assert.deepEqual(parseSalaryFromText("Salary range: $220,000 USD - $340,000 USD"), {
    salaryMin: 220000,
    salaryMax: 340000,
    salaryCurrency: "USD",
    salaryPeriod: "year",
  });
  assert.deepEqual(parseSalaryFromText("Pay: $150k–$200k + equity"), {
    salaryMin: 150000,
    salaryMax: 200000,
    salaryCurrency: "USD",
    salaryPeriod: "year",
  });
  assert.deepEqual(parseSalaryFromText("Salary £85,000 - £110,000 annually"), {
    salaryMin: 85000,
    salaryMax: 110000,
    salaryCurrency: "GBP",
    salaryPeriod: "year",
  });
  assert.deepEqual(parseSalaryFromText("Contractor rate: $65 - $85 / hr"), {
    salaryMin: 65,
    salaryMax: 85,
    salaryCurrency: "USD",
    salaryPeriod: "hour",
  });
  // Reject funding/revenue mentions
  assert.deepEqual(parseSalaryFromText("We raised $50,000 - $100,000 in funding from angels"), {
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
  });
});

await test("Workplace type & seniority classification", () => {
  assert.deepEqual(detectWorkplaceType({ location: "Remote - US" }), { workplaceType: "remote", isRemote: true });
  assert.deepEqual(detectWorkplaceType({ explicit: "Hybrid", location: "New York" }), { workplaceType: "hybrid", isRemote: false });
  assert.equal(detectSeniority("Staff Software Engineer, Infrastructure"), "staff");
  assert.equal(detectSeniority("Senior Product Designer"), "senior");
  assert.equal(detectSeniority("Software Engineering Intern (Summer)"), "intern");
  assert.equal(detectSeniority("VP of Engineering"), "executive");
  assert.equal(detectSeniority("Account Manager, Enterprise"), "mid");
});

await test("Company input parser supports all 4 ATS URLs, ats:slug, and bare domains", () => {
  assert.deepEqual(parseCompanyInput("https://boards.greenhouse.io/stripe"), { ats: "greenhouse", slug: "stripe" });
  assert.deepEqual(parseCompanyInput("https://jobs.ashbyhq.com/openai"), { ats: "ashby", slug: "openai" });
  assert.deepEqual(parseCompanyInput("https://jobs.lever.co/palantir"), { ats: "lever", slug: "palantir" });
  assert.deepEqual(parseCompanyInput("https://careers.smartrecruiters.com/Equinox"), { ats: "smartrecruiters", slug: "Equinox" });
  assert.deepEqual(parseCompanyInput("ashby:linear"), { ats: "ashby", slug: "linear" });
  const auto = parseCompanyInput("stripe.com");
  assert.equal(auto.ats, "auto");
  assert.equal(auto.slug, "stripe");
});

await test("Directory resolution resolves bare known names & filters by sector/ATS", () => {
  const direct = resolveBoardsToQuery({ companies: ["stripe", "OpenAI", "https://jobs.lever.co/palantir"] });
  assert.equal(direct.length, 3);
  assert.equal(direct[0].ats, "greenhouse");
  assert.equal(direct[1].ats, "ashby");
  assert.equal(direct[2].ats, "lever");

  const aiBoards = resolveBoardsToQuery({ sectors: ["AI"] });
  assert.ok(aiBoards.length >= 10, `Expected >=10 verified AI boards, got ${aiBoards.length}`);
  assert.ok(aiBoards.every((b) => b.sector === "AI"));

  // MCP / LLM string coercion support
  const coerced = resolveBoardsToQuery({ companies: "ashby:openai, greenhouse:stripe" });
  assert.equal(coerced.length, 2);
  const coercedSector = resolveBoardsToQuery({ sectors: "AI" });
  assert.equal(coercedSector.length, aiBoards.length);
});

await test("Job filtering supports keywords, exclusions, remote, seniority, salary & recency", () => {
  const sampleJob = {
    title: "Staff Machine Learning Engineer",
    department: "AI Research",
    location: "Remote (US)",
    workplaceType: "remote",
    isRemote: true,
    seniority: "staff",
    salaryMin: 240000,
    salaryMax: 320000,
    salaryCurrency: "USD",
    salaryPeriod: "year",
    daysAgo: 5,
    descriptionText: "Build distributed PyTorch inference pipelines.",
  };

  assert.equal(
    matchesJobFilters(sampleJob, {
      keywords: ["machine learning"],
      excludeKeywords: ["intern"],
      remoteOnly: true,
      seniorities: ["staff", "principal"],
      minSalaryUsd: 250000,
      postedWithinDays: 14,
    }),
    true
  );

  assert.equal(matchesJobFilters(sampleJob, { excludeKeywords: ["staff"] }), false);
  assert.equal(matchesJobFilters(sampleJob, { minSalaryUsd: 400000 }), false);
  assert.equal(matchesJobFilters(sampleJob, { postedWithinDays: 3 }), false);
});

console.log(`\nAll ${passed} tests passed!`);
