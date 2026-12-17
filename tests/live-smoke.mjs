import { fetchBoardJobs } from "../src/adapters/index.js";

const SAMPLE_BOARDS = [
  { ats: "greenhouse", slug: "stripe", company: "Stripe", sector: "Fintech" },
  { ats: "ashby", slug: "openai", company: "OpenAI", sector: "AI" },
  { ats: "lever", slug: "palantir", company: "Palantir", sector: "Enterprise" },
  { ats: "smartrecruiters", slug: "equinox", company: "Equinox", sector: "Consumer" },
];

console.log("Live 4-ATS pure-HTTP smoke test (Greenhouse, Ashby, Lever, SmartRecruiters)...\n");
const t0 = Date.now();

const results = await Promise.all(
  SAMPLE_BOARDS.map(async (b) => {
    const start = Date.now();
    const jobs = await fetchBoardJobs(b, { includeDescriptions: true, maxJobsPerCompany: 50, timeoutMs: 12000 });
    return { board: b, jobs, ms: Date.now() - start };
  })
);

for (const { board, jobs, ms } of results) {
  const withSal = jobs.filter((j) => j.salaryMin || j.salaryMax).length;
  const remote = jobs.filter((j) => j.isRemote).length;
  const ex = jobs.find((j) => j.salaryMin || j.salaryMax) || jobs[0];
  console.log(`=== ${board.ats.toUpperCase()} :: ${board.company} (${jobs.length} jobs in ${ms}ms | salary=${withSal} | remote=${remote}) ===`);
  if (ex) {
    console.log(`  Sample: ${ex.title} | ${ex.location} | ${ex.workplaceType} | ${ex.seniority}`);
    console.log(`  Salary: ${ex.salaryMin || "-"} - ${ex.salaryMax || "-"} ${ex.salaryCurrency || ""} (${ex.salaryPeriod || "-"}) | daysAgo=${ex.daysAgo}`);
    console.log(`  URL   : ${ex.applyUrl}`);
  }
}
console.log(`\nTotal wall time across all 4 ATS platforms: ${Date.now() - t0}ms`);
