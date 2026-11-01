import { spawn } from 'node:child_process';

// One preview container: the API stays private on loopback; Next proxies requests.
const port = Number(process.env.PORT ?? 3000);
const apiPort = port === 4000 ? 4001 : 4000;
const origin = process.env.APP_ORIGIN;
if (!Number.isInteger(port) || port < 1 || port > 65535 || !origin ||
    !process.env.DATABASE_URL || !process.env.MEDIA_STORAGE_DIR?.startsWith('/')) {
  throw new Error('Preview requires PORT, APP_ORIGIN, DATABASE_URL and absolute MEDIA_STORAGE_DIR');
}
const url = new URL(origin);
if (url.protocol !== 'https:' || url.origin !== origin) {
  throw new Error('APP_ORIGIN must be an exact HTTPS origin');
}
const children = [];
let stopping = false;
function stop(code, signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill(signal);
  const timeout = setTimeout(() => {
    for (const child of children) child.kill('SIGKILL');
  }, 8000);
  timeout.unref();
}
function launch(cwd, args, env) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  children.push(child);
  child.once('error', () => stop(1));
  child.once('exit', code => stop(code ?? 1));
  return child;
}
process.once('SIGTERM', () => stop(0));
process.once('SIGINT', () => stop(0));
launch('/app/apps/api', ['dist/main.js'], { PORT: String(apiPort), HOST: '127.0.0.1', WEB_ORIGIN: origin });
launch('/app/apps/web', ['node_modules/next/dist/bin/next', 'start', '--hostname', '0.0.0.0', '--port', String(port)], {
  APP_ORIGIN: origin, API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`,
});
