// One complete regression suite for local verification, builds and CI.
// Each script runs in its own process so clocks and globals cannot leak.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const tools = path.join(root, 'tools');
const logDirectory = path.join(root, 'work', 'regressions');
const regressions = fs.readdirSync(tools).filter(file =>
  file.endsWith('-regression.cjs') || file === 'regression-check.cjs'
).sort();
const scripts = [...regressions, 'recommended-trade-simulation.cjs'];
fs.mkdirSync(logDirectory, { recursive: true });

const results = [];
console.log(`Running ${regressions.length} regression scripts and the trade simulation.`);
for (const script of scripts) {
  const started = Date.now();
  const logPath = path.join(logDirectory, script + '.log');
  console.log(`RUN tools/${script}`);
  const logFd = fs.openSync(logPath, 'w');
  let child;
  try {
    // Stream each isolated test process directly to its durable per-script
    // log. Buffering hundreds of test outputs in this parent can exhaust the
    // smaller Vercel build container even when each child has exited.
    child = spawnSync(process.execPath, [path.join(tools, script)], {
      cwd: root,
      stdio: ['ignore', logFd, logFd],
    });
  } finally {
    fs.closeSync(logFd);
  }
  if (child?.error) fs.appendFileSync(logPath, child.error.stack + String.fromCharCode(10));
  const result = { script, passed: child?.status === 0 && !child?.error,
    exitCode: child?.status ?? null, signal: child?.signal ?? null, durationMs: Date.now() - started };
  results.push(result);
  console.log(`${result.passed ? 'PASS' : 'FAIL'} tools/${script} (${result.durationMs} ms)`);
  if (!result.passed) {
    const failureFd = fs.openSync(logPath, 'r');
    const chunk = Buffer.alloc(64 * 1024);
    try {
      let bytesRead;
      while ((bytesRead = fs.readSync(failureFd, chunk, 0, chunk.length, null)) > 0) {
        process.stderr.write(chunk.subarray(0, bytesRead));
      }
    } finally {
      fs.closeSync(failureFd);
    }
    if (child?.signal) process.stderr.write(String.fromCharCode(10) + `Child terminated by ${child.signal}.` + String.fromCharCode(10));
  }
}

const failed = results.filter(result => !result.passed);
fs.writeFileSync(path.join(logDirectory, 'results.json'), JSON.stringify({
  passed: results.length - failed.length, failed: failed.length, results,
}, null, 2) + '\n');
console.log(`Regression suite: ${results.length - failed.length}/${results.length} passed; ${failed.length} failed.`);
console.log(`Complete per-script output: ${path.relative(root, logDirectory)}/`);
if (failed.length) {
  console.error('Failed scripts:\n' + failed.map(result => '  tools/' + result.script).join('\n'));
  process.exitCode = 1;
}
