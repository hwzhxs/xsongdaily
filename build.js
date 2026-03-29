#!/usr/bin/env node
/**
 * XSONG DAILY — Build Script
 *
 * Fetches AI builder news from follow-builders feed and generates
 * newspaper-style HTML pages with NYT 1970s layout + calendar navigation.
 *
 * Data source: ~/.claude/skills/follow-builders/scripts/prepare-digest.js
 * Issues are stored as JSON in issues/ directory for historical archive.
 *
 * Usage:
 *   node build.js                    # Fetch fresh feed + build today's issue
 *   node build.js --build-only       # Rebuild all from saved issues (no fetch)
 *   node build.js --date 2026-03-29  # Rebuild specific date only
 */

import { readFile, writeFile, readdir, mkdir } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, "dist");
const ISSUES_DIR = join(__dirname, "issues");
const TEMPLATE_PATH = join(__dirname, "template.html");
const DIGEST_SCRIPT = join(process.env.HOME, ".claude", "skills", "follow-builders", "scripts", "prepare-digest.js");

const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });

// ===== Fetch feed and save as today's issue =====

async function fetchAndSaveIssue() {
  if (!existsSync(DIGEST_SCRIPT)) {
    console.log("  ⚠️  follow-builders not installed, skipping fetch");
    return null;
  }

  try {
    console.log("  Fetching AI builders feed...");
    const raw = execSync(`node ${DIGEST_SCRIPT}`, {
      encoding: "utf-8",
      timeout: 30000,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const feed = JSON.parse(raw);
    if (feed.status !== "ok") return null;

    // Save issue
    if (!existsSync(ISSUES_DIR)) await mkdir(ISSUES_DIR, { recursive: true });
    const issuePath = join(ISSUES_DIR, `${TODAY}.json`);
    await writeFile(issuePath, JSON.stringify(feed, null, 2));
    console.log(`  Saved issue: ${TODAY}.json (${feed.stats.xBuilders} builders, ${feed.stats.totalTweets} tweets)`);
    return feed;
  } catch (e) {
    console.log(`  ⚠️  Feed fetch failed: ${e.message.slice(0, 200)}`);
    return null;
  }
}

// ===== Content Filter — Only AI/Agent/Cloud relevant =====

const RELEVANT_KEYWORDS = [
  // AI core
  'ai', 'artificial intelligence', 'machine learning', 'deep learning', 'neural',
  'llm', 'large language model', 'foundation model', 'transformer',
  'gpt', 'claude', 'gemini', 'llama', 'mistral', 'qwen', 'phi',
  // Agent
  'agent', 'agentic', 'tool use', 'function calling', 'mcp', 'a]16z',
  'autonomous', 'multi-agent', 'orchestrat', 'agent sdk',
  'openai', 'anthropic', 'google ai', 'deepmind', 'meta ai',
  // Products & tools
  'copilot', 'cursor', 'replit', 'v0', 'bolt', 'lovable',
  'chatgpt', 'claude code', 'codex', 'devin',
  'hugging face', 'hf', 'vllm', 'ollama', 'langchain', 'langgraph',
  'rag', 'retrieval', 'embedding', 'vector', 'fine-tun', 'finetun', 'lora',
  // Inference & infra
  'inference', 'token', 'context window', 'benchmark', 'eval',
  'gpu', 'tpu', 'compute', 'scaling law', 'training run',
  // Open source / cloud
  'open source', 'open-source', 'opensource', 'github',
  'cloud', 'api', 'sdk', 'developer', 'dev tool', 'devtool',
  'deploy', 'infrastructure', 'saas', 'platform',
  // Industry
  'startup', 'funding', 'launch', 'ship', 'release', 'announce',
  'research', 'paper', 'arxiv', 'benchmark',
  'prompt', 'reasoning', 'chain of thought', 'cot',
  'multimodal', 'vision', 'voice', 'speech', 'tts', 'asr',
  'code gen', 'coding', 'software', 'engineer',
  'vibe cod', 'vibecod',
];

// Strong keywords — one hit = definitely relevant
const STRONG_KEYWORDS = [
  'llm', 'large language model', 'gpt', 'claude', 'gemini', 'llama',
  'agent', 'agentic', 'multi-agent', 'mcp',
  'openai', 'anthropic', 'deepmind',
  'copilot', 'cursor', 'replit', 'v0', 'devin', 'codex',
  'chatgpt', 'claude code',
  'fine-tun', 'finetun', 'lora', 'rag', 'embedding', 'vector',
  'context window', 'chain of thought',
  'vibe cod', 'vibecod',
  'open source ai', 'ai model', 'ai agent', 'ai tool',
  'foundation model', 'transformer',
  'hugging face', 'langchain', 'langgraph',
  'scaling law', 'inference',
  '1000x engineer',
];

// Weak keywords — need 2+ hits to qualify
const WEAK_KEYWORDS = [
  'ai', 'model', 'code', 'coding', 'software', 'engineer',
  'api', 'sdk', 'developer', 'dev tool', 'platform',
  'cloud', 'deploy', 'ship', 'launch', 'release',
  'startup', 'open source', 'github',
  'prompt', 'reasoning', 'research', 'paper',
  'multimodal', 'voice', 'vision',
  'tool', 'automat', 'build', 'neural',
  'benchmark', 'eval', 'token',
];

function isRelevant(text) {
  const lower = text.toLowerCase();

  // One strong keyword = relevant
  if (STRONG_KEYWORDS.some(kw => lower.includes(kw))) return true;

  // Need 2+ weak keywords
  let weakHits = 0;
  for (const kw of WEAK_KEYWORDS) {
    if (lower.includes(kw)) weakHits++;
    if (weakHits >= 2) return true;
  }

  return false;
}

function filterFeed(feed) {
  const filteredBuilders = [];

  for (const builder of (feed.x || [])) {
    const relevantTweets = builder.tweets.filter(t => isRelevant(t.text));
    if (relevantTweets.length > 0) {
      filteredBuilders.push({ ...builder, tweets: relevantTweets });
    }
  }

  // Podcasts and blogs are likely always relevant, but filter too
  const filteredPodcasts = (feed.podcasts || []).filter(p =>
    isRelevant(p.title || '') || isRelevant(p.transcript || '') || isRelevant(p.name || '')
  );

  const filteredBlogs = (feed.blogs || []).filter(b =>
    isRelevant(b.title || '') || isRelevant(b.content || '') || isRelevant(b.name || '')
  );

  return {
    x: filteredBuilders,
    podcasts: filteredPodcasts,
    blogs: filteredBlogs,
  };
}

// ===== Convert feed data → Copilot DS style HTML =====

function feedToHTML(feed) {
  // Filter to only AI/Agent/Cloud relevant content
  const filtered = filterFeed(feed);
  const builders = filtered.x;
  const podcasts = filtered.podcasts;
  const blogs = filtered.blogs;
  const totalTweets = builders.reduce((s, b) => s + b.tweets.length, 0);

  if (builders.length === 0 && podcasts.length === 0 && blogs.length === 0) {
    return '<div class="empty">No updates from the builders today. Check back tomorrow.</div>';
  }

  // Sort by engagement
  const sorted = [...builders].sort((a, b) => {
    const engA = a.tweets.reduce((s, t) => s + (t.likes || 0) + (t.retweets || 0) * 3, 0);
    const engB = b.tweets.reduce((s, t) => s + (t.likes || 0) + (t.retweets || 0) * 3, 0);
    return engB - engA;
  });

  // Find top story
  let topStory = null;
  let topEng = 0;
  for (const b of sorted) {
    for (const t of b.tweets) {
      const eng = (t.likes || 0) + (t.retweets || 0) * 3;
      if (eng > topEng) { topEng = eng; topStory = { builder: b, tweet: t }; }
    }
  }

  let html = "";

  // Stats — small inline text
  html += '<div class="stats-inline">\n';
  html += `<span><strong>${builders.length}</strong> builders</span>\n`;
  html += `<span><strong>${totalTweets}</strong> posts</span>\n`;
  if (podcasts.length > 0) html += `<span><strong>${podcasts.length}</strong> episodes</span>\n`;
  if (blogs.length > 0) html += `<span><strong>${blogs.length}</strong> articles</span>\n`;
  html += '</div>\n';

  // Hero — top story
  if (topStory) {
    const t = topStory.tweet;
    const b = topStory.builder;
    html += '<div class="featured">\n';
    html += `<div class="featured-label">Top Story</div>\n`;
    html += `<h2>${escapeHTML(truncate(t.text, 140))}</h2>\n`;
    html += `<div class="featured-by">${escapeHTML(b.name)} &middot; ${escapeHTML(extractRole(b.bio))} &middot; ${formatNum(t.likes)} likes</div>\n`;
    html += `<div class="featured-body">${escapeHTML(t.text)}</div>\n`;
    html += `<a class="featured-link" href="${t.url}">View on X &rarr;</a>\n`;
    html += '</div>\n';
  }

  // X / Twitter section
  const otherBuilders = sorted.filter(b => !topStory || b.handle !== topStory.builder.handle);
  if (otherBuilders.length > 0) {
    html += '<div class="sec"><div class="sec-title">Builders on X<span>' + otherBuilders.length + '</span></div>\n';
    for (const b of otherBuilders) {
      for (const t of b.tweets.slice(0, 2)) {
        html += renderCard(b, t);
      }
    }
    html += '</div>\n';
  }

  // Podcasts
  if (podcasts.length > 0) {
    html += '<div class="sec"><div class="sec-title">Podcasts<span>' + podcasts.length + '</span></div>\n';
    for (const ep of podcasts) {
      html += '<div class="card">\n';
      html += '<div class="card-tag">Podcast</div>\n';
      html += `<div class="card-who">${escapeHTML(ep.name)}</div>\n`;
      html += `<div class="card-role">${escapeHTML(ep.title || "")}</div>\n`;
      if (ep.transcript) html += `<div class="card-body">${escapeHTML(truncate(ep.transcript, 350))}</div>\n`;
      html += `<a class="card-link" href="${ep.url}">Listen &rarr;</a>\n`;
      html += '</div>\n';
    }
    html += '</div>\n';
  }

  // Blogs
  if (blogs.length > 0) {
    html += '<div class="sec"><div class="sec-title">Official Blogs<span>' + blogs.length + '</span></div>\n';
    for (const post of blogs) {
      html += '<div class="card">\n';
      html += `<div class="card-tag">${escapeHTML(post.name)}</div>\n`;
      html += `<div class="card-who">${escapeHTML(post.title)}</div>\n`;
      if (post.author) html += `<div class="card-role">By ${escapeHTML(post.author)}</div>\n`;
      if (post.content) html += `<div class="card-body">${escapeHTML(truncate(post.content, 300))}</div>\n`;
      html += `<a class="card-link" href="${post.url}">Read &rarr;</a>\n`;
      html += '</div>\n';
    }
    html += '</div>\n';
  }

  return html;
}

function renderCard(builder, tweet) {
  let html = '<div class="card">\n';
  html += '<div class="card-row">\n';
  html += '<div>\n';
  html += `<div class="card-who">${escapeHTML(builder.name)}</div>\n`;
  html += `<div class="card-role">${escapeHTML(extractRole(builder.bio))}</div>\n`;
  html += '</div>\n';
  html += '<div class="card-eng">\n';
  if (tweet.likes) html += `<span>&#9825; ${formatNum(tweet.likes)}</span>\n`;
  if (tweet.retweets) html += `<span>&#8635; ${formatNum(tweet.retweets)}</span>\n`;
  html += '</div>\n';
  html += '</div>\n';
  html += `<div class="card-body">${escapeHTML(truncate(tweet.text, 220))}</div>\n`;
  html += `<a class="card-link" href="${tweet.url}">View on X &rarr;</a>\n`;
  html += '</div>\n';
  return html;
}

// ===== Helpers =====

function escapeHTML(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function truncate(str, max) {
  const clean = str.replace(/https?:\/\/\S+/g, "").replace(/\n+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, "") + "...";
}

function extractRole(bio) {
  if (!bio) return "";
  // Try to extract role/company from bio
  const patterns = [
    /(?:ceo|cto|coo|vp|head|director|founder|partner|president)\s+(?:of\s+|@|at\s+)?(\S+)/i,
    /@(\S+)/,
  ];
  for (const p of patterns) {
    const m = bio.match(p);
    if (m) return m[0].replace(/^@/, "");
  }
  return bio.split(/[.\n]/).filter(s => s.trim())[0]?.trim().slice(0, 60) || "";
}

function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(n);
}

// ===== Standard Grid Calendar =====

function buildCalendarNav(allDates, currentDate) {
  const current = new Date(currentDate + "T00:00:00+08:00");
  const year = current.getFullYear();
  const month = current.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun
  const dateSet = new Set(allDates);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });

  let html = "";

  // Empty cells for days before the 1st
  for (let i = 0; i < firstDayOfWeek; i++) {
    html += '<div class="cal-c"></div>';
  }

  // Day cells
  for (let day = 1; day <= daysInMonth; day++) {
    const ds = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const hasContent = dateSet.has(ds);
    let cls = "";
    if (ds === today) cls += " today";
    if (ds === currentDate) cls += " active";

    html += '<div class="cal-c">';
    if (hasContent) {
      html += `<a href="${ds}.html" class="${cls.trim()}">${day}</a>`;
    } else {
      html += `<span class="${cls.trim()}">${day}</span>`;
    }
    html += '</div>';
  }

  return html;
}

function buildCalendarMeta(allDates, currentDate) {
  const current = new Date(currentDate + "T00:00:00+08:00");
  const year = current.getFullYear();
  const month = current.getMonth();
  const monthNames = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

  const label = `${monthNames[month]} ${year}`;

  // Arrows to prev/next month (if issues exist there)
  const prevMonth = month === 0 ? `${year - 1}-12` : `${year}-${String(month).padStart(2, "0")}`;
  const nextMonth = month === 11 ? `${year + 1}-01` : `${year}-${String(month + 2).padStart(2, "0")}`;
  const prevDates = allDates.filter(d => d.startsWith(prevMonth)).sort();
  const nextDates = allDates.filter(d => d.startsWith(nextMonth)).sort();

  let arrows = "";
  arrows += prevDates.length > 0
    ? `<a href="${prevDates[prevDates.length - 1]}.html" class="cal-arrow">&larr;</a>`
    : `<span class="cal-arrow" style="opacity:0.25">&larr;</span>`;
  arrows += nextDates.length > 0
    ? `<a href="${nextDates[0]}.html" class="cal-arrow">&rarr;</a>`
    : `<span class="cal-arrow" style="opacity:0.25">&rarr;</span>`;

  return { label, arrows };
}

// ===== Prev/Next navigation =====

function getNavLinks(allDates, currentDate) {
  const sorted = [...allDates].sort();
  const idx = sorted.indexOf(currentDate);
  const prev = idx > 0 ? sorted[idx - 1] : null;
  const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;

  const prevHTML = prev
    ? `<a href="${prev}.html" title="Previous">&larr;</a>`
    : `<span class="disabled">&larr;</span>`;
  const nextHTML = next
    ? `<a href="${next}.html" title="Next">&rarr;</a>`
    : `<span class="disabled">&rarr;</span>`;

  return { prevHTML, nextHTML };
}

// ===== Build =====

async function collectIssues() {
  if (!existsSync(ISSUES_DIR)) return [];
  const files = await readdir(ISSUES_DIR);
  return files
    .filter(f => f.match(/^\d{4}-\d{2}-\d{2}\.json$/))
    .map(f => ({ date: f.replace(".json", ""), path: join(ISSUES_DIR, f) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

async function buildPage(issue, allDates, template) {
  const feed = JSON.parse(await readFile(issue.path, "utf-8"));
  const contentHTML = feedToHTML(feed);
  const calendarHTML = buildCalendarNav(allDates, issue.date);
  const calMeta = buildCalendarMeta(allDates, issue.date);

  const dateObj = new Date(issue.date + "T00:00:00+08:00");
  const dateEnFull = dateObj.toLocaleDateString("en-US", {
    timeZone: "Asia/Shanghai", weekday: "long", year: "numeric", month: "long", day: "numeric"
  });
  const dateEn = dateObj.toLocaleDateString("en-US", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "short", day: "numeric"
  });

  // Issue number (days since first issue)
  const allSorted = allDates.sort();
  const issueNum = allSorted.indexOf(issue.date) + 1;

  const { prevHTML, nextHTML } = getNavLinks(allDates, issue.date);

  // Date parts for header
  const dateDay = String(dateObj.getDate());
  const dateMonthYear = dateObj.toLocaleDateString("en-US", { timeZone: "Asia/Shanghai", month: "long", year: "numeric" });
  const dateWeekday = dateObj.toLocaleDateString("en-US", { timeZone: "Asia/Shanghai", weekday: "long" });
  const dateMonthShort = dateObj.toLocaleDateString("en-US", { timeZone: "Asia/Shanghai", month: "short" });
  const dateYear = String(dateObj.getFullYear());

  // Inline stats
  const feed2 = JSON.parse(await readFile(issue.path, "utf-8"));
  const bCount = (feed2.x || []).length;
  const tCount = (feed2.x || []).reduce((s, b) => s + b.tweets.length, 0);
  const pCount = (feed2.podcasts || []).length;
  const blCount = (feed2.blogs || []).length;
  let statsHTML = `<span><b>${bCount}</b> builders</span><span><b>${tCount}</b> posts</span>`;
  if (pCount > 0) statsHTML += `<span><b>${pCount}</b> episodes</span>`;
  if (blCount > 0) statsHTML += `<span><b>${blCount}</b> articles</span>`;

  let html = template
    .replace(/\{\{DATE_EN_FULL\}\}/g, dateEnFull)
    .replace(/\{\{DATE_EN\}\}/g, dateEn)
    .replace(/\{\{DATE_DAY\}\}/g, dateDay)
    .replace(/\{\{DATE_MONTH_YEAR\}\}/g, dateMonthYear)
    .replace(/\{\{DATE_MONTH_SHORT\}\}/g, dateMonthShort)
    .replace(/\{\{DATE_YEAR\}\}/g, dateYear)
    .replace(/\{\{DATE_WEEKDAY\}\}/g, dateWeekday)
    .replace(/\{\{DATE_SHORT\}\}/g, issue.date)
    .replace(/\{\{ISSUE_NUM\}\}/g, String(issueNum))
    .replace("{{STATS_INLINE}}", statsHTML)
    .replace("{{CALENDAR_NAV}}", calendarHTML)
    .replace("{{CAL_MONTH_LABEL}}", calMeta.label)
    .replace("{{CAL_ARROWS}}", calMeta.arrows)
    .replace("{{NAV_PREV}}", prevHTML)
    .replace("{{NAV_NEXT}}", nextHTML)
    .replace("{{CONTENT}}", contentHTML);

  const outPath = join(DIST, `${issue.date}.html`);
  await writeFile(outPath, html);
  return outPath;
}

async function main() {
  const args = process.argv.slice(2);
  const buildOnly = args.includes("--build-only");
  const specificDate = args.includes("--date") ? args[args.indexOf("--date") + 1] : null;

  console.log("📰 THE XSONG DAILY — Building newspaper...\n");

  if (!existsSync(DIST)) await mkdir(DIST, { recursive: true });
  if (!existsSync(ISSUES_DIR)) await mkdir(ISSUES_DIR, { recursive: true });

  // Step 1: Fetch today's feed (unless --build-only)
  if (!buildOnly) {
    await fetchAndSaveIssue();
  }

  // Step 2: Load template
  const template = await readFile(TEMPLATE_PATH, "utf-8");

  // Step 3: Collect all issues
  const allIssues = await collectIssues();
  const allDates = allIssues.map(i => i.date);
  console.log(`  Found ${allIssues.length} issue(s)\n`);

  if (allIssues.length === 0) {
    console.log("  No issues found. Run without --build-only to fetch today's feed.");
    return;
  }

  // Step 4: Build pages
  let toBuild = allIssues;
  if (specificDate) toBuild = allIssues.filter(i => i.date === specificDate);

  for (const issue of toBuild) {
    const out = await buildPage(issue, allDates, template);
    console.log(`  ✅ ${issue.date} → ${out}`);
  }

  // Step 5: Index page
  const latestDate = allDates.includes(TODAY) ? TODAY : allDates[0];
  await writeFile(join(DIST, "index.html"), `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta http-equiv="refresh" content="0;url=${latestDate}.html">
<title>The XSONG Daily</title></head>
<body><p>Redirecting to <a href="${latestDate}.html">latest edition</a>...</p></body></html>`);

  await writeFile(join(DIST, ".nojekyll"), "");

  console.log(`\n📰 Done! ${toBuild.length} edition(s) published → dist/`);
  console.log(`   Latest: ${latestDate}.html`);
}

main().catch(err => {
  console.error("Build failed:", err);
  process.exit(1);
});
