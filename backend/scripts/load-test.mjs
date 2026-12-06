#!/usr/bin/env node
/**
 * Lightweight pre-launch load tester for Dove API.
 * Usage: node scripts/load-test.mjs [baseUrl=https://dove-vqpqz.sevalla.app] [total=300] [concurrency=30]
 */
const baseUrl = (process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '');
const totalRequests = Math.max(10, Number(process.argv[3] || 300));
const concurrency = Math.max(1, Number(process.argv[4] || 30));

const endpoints = ['/health', '/ready', '/api/v1/subscriptions/plans', '/api/v1/subscriptions/gateways'];

let completed = 0;
let ok = 0;
let errors = 0;
const latencies = [];

async function worker() {
  while (true) {
    const idx = completed;
    if (idx >= totalRequests) break;
    completed += 1;

    const path = endpoints[idx % endpoints.length];
    const start = performance.now();
    try {
      const res = await fetch(`${baseUrl}${path}`);
      await res.arrayBuffer();
      latencies.push(performance.now() - start);
      if (res.ok) ok += 1;
      else errors += 1;
    } catch {
      latencies.push(performance.now() - start);
      errors += 1;
    }
  }
}

const t0 = performance.now();
await Promise.all(Array.from({ length: concurrency }, () => worker()));
const durationMs = performance.now() - t0;

latencies.sort((a, b) => a - b);
const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
const p99 = latencies[Math.floor(latencies.length * 0.99)] ?? 0;

console.log(
  JSON.stringify(
    {
      baseUrl,
      totalRequests,
      concurrency,
      durationMs: Math.round(durationMs),
      rps: Math.round((totalRequests / durationMs) * 1000),
      ok,
      errors,
      p50Ms: Math.round(p50),
      p95Ms: Math.round(p95),
      p99Ms: Math.round(p99),
    },
    null,
    2,
  ),
);

if (errors > 0) process.exit(1);
