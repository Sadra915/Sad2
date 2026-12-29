#!/usr/bin/env node
// Bounded HTTPS connection test for the CAMPUS BEYOND BELL GitHub Pages site.
// Fixed allowlisted target; this is not a general-purpose traffic generator.
import https from "node:https";
import fs from "node:fs";

const TARGET = new URL("https://sadra915.github.io/Sad2/");
const MAX_TOTAL = 50;
const MAX_CONCURRENCY = 10;
const MAX_HOLD_SECONDS = 5;
const MAX_INTERVAL_MS = 1000;
const MAX_TIMEOUT_MS = 10000;
const BODY_CAP = 256 * 1024;

function intEnv(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  }
  return value;
}
const total = intEnv("TOTAL_REQUESTS", 20, 1, MAX_TOTAL);
const concurrency = intEnv("CONCURRENCY", 5, 1, MAX_CONCURRENCY);
const holdSeconds = intEnv("HOLD_SECONDS", 5, 1, MAX_HOLD_SECONDS);
const intervalMs = intEnv("START_INTERVAL_MS", 100, 0, MAX_INTERVAL_MS);
const timeoutMs = intEnv("TIMEOUT_MS", 5000, 500, MAX_TIMEOUT_MS);

const agent = new https.Agent({ keepAlive: true, maxSockets: concurrency, maxFreeSockets: concurrency });
const rows = [];
let nextStart = 0;
let pace = Promise.resolve();

function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function paceStart() {
  let release;
  const previous = pace;
  pace = new Promise(resolve => { release = resolve; });
  await previous;
  const now = Date.now();
  if (nextStart > now) await wait(nextStart - now);
  nextStart = Date.now() + intervalMs;
  release();
}

function one(id) {
  return new Promise(async resolve => {
    await paceStart();
    const started = Date.now();
    const row = { id, status: null, connect_ms: null, held_seconds: 0, bytes_read: 0, error: null };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      rows.push(row);
      console.log(`[${id}/${total}] status=${row.status} connect=${row.connect_ms ?? "-"}ms held=${row.held_seconds}s error=${row.error ?? "-"}`);
      resolve();
    };
    const req = https.request(TARGET, {
      method: "GET",
      agent,
      headers: { "User-Agent": "CampusBeyondBell-Bounded-Connection-Test/1.0", "Accept": "text/html,*/*" }
    }, res => {
      row.status = res.statusCode ?? 0;
      row.connect_ms = Date.now() - started;
      res.pause(); // keep the response socket open for the configured short hold
      const holdStart = Date.now();
      const holdTimer = setTimeout(() => {
        row.held_seconds = Number(((Date.now() - holdStart) / 1000).toFixed(2));
        res.resume();
      }, holdSeconds * 1000);
      let bytes = 0;
      res.on("data", chunk => {
        bytes += chunk.length;
        row.bytes_read = Math.min(bytes, BODY_CAP);
        if (bytes > BODY_CAP) res.destroy(new Error("Response exceeded 256 KiB safety cap"));
      });
      res.on("end", () => { clearTimeout(holdTimer); finish(); });
      res.on("error", err => { clearTimeout(holdTimer); row.error = err.message; finish(); });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error("request timeout")));
    req.on("error", err => { row.error = err.message; row.connect_ms = Date.now() - started; finish(); });
    req.end();
  });
}

async function main() {
  console.log("CAMPUS BEYOND BELL — bounded HTTPS connection test");
  console.log(`Target: ${TARGET.href} (TCP port 443)`);
  console.log(`Total: ${total} | Concurrent workers: ${concurrency} | Hold: ${holdSeconds}s | Start gap: ${intervalMs}ms | Timeout: ${timeoutMs}ms`);
  const started = Date.now();
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= total) return;
      await one(index + 1);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  agent.destroy();
  rows.sort((a,b) => a.id - b.id);
  const successful = rows.filter(r => r.status >= 200 && r.status < 400);
  const lat = rows.map(r => r.connect_ms).filter(Number.isFinite).sort((a,b) => a-b);
  const percentile = p => lat.length ? lat[Math.min(lat.length - 1, Math.ceil(p * lat.length) - 1)] : null;
  const report = {
    generated_at: new Date().toISOString(),
    target: TARGET.href,
    protocol: "HTTPS over TCP/443",
    settings: { total_requests: total, concurrency, hold_seconds: holdSeconds, start_interval_ms: intervalMs, timeout_ms: timeoutMs },
    summary: {
      completed: rows.length, successful_http: successful.length,
      failed: rows.length - successful.length,
      elapsed_seconds: Number(((Date.now() - started) / 1000).toFixed(2)),
      average_latency_ms: lat.length ? Number((lat.reduce((a,b)=>a+b,0)/lat.length).toFixed(2)) : null,
      p95_latency_ms: percentile(0.95), max_latency_ms: lat.length ? lat.at(-1) : null
    },
    results: rows
  };
  fs.writeFileSync("game-connection-report.json", JSON.stringify(report, null, 2));
  fs.writeFileSync("game-connection-report.csv", [
    "id,status,connect_ms,held_seconds,bytes_read,error",
    ...rows.map(r => [r.id,r.status,r.connect_ms,r.held_seconds,r.bytes_read,JSON.stringify(r.error ?? "")].join(","))
  ].join("\n"));
  console.log("\n" + JSON.stringify(report.summary, null, 2));
}
main().catch(err => { console.error(err); process.exitCode = 1; });
