// services/siteRebuild.js
//
// The website builds a crawlable page for every approved listing and open
// project. When the CRM changes a status, this asks Vercel to rebuild so the
// page appears or disappears. Changes within WAIT_MS share one rebuild.
//
// Env: VERCEL_DEPLOY_HOOK_URL — Vercel → Project → Settings → Git → Deploy
// Hooks (branch: main). Treat it as a secret. Unset: nothing happens, and
// listing pages update at the next ordinary deploy.

const WAIT_MS = Number(process.env.SITE_REBUILD_WAIT_MS) || 60 * 1000;
let timer = null;

async function trigger(url) {
  try {
    const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log('[siteRebuild] Website rebuild requested.');
  } catch (err) {
    console.error('[siteRebuild] Could not request a rebuild:', err.message);
  }
}

function requestRebuild() {
  const url = process.env.VERCEL_DEPLOY_HOOK_URL;
  if (!url || timer) return;
  if (!url.startsWith('https://api.vercel.com/')) {
    console.error('[siteRebuild] VERCEL_DEPLOY_HOOK_URL is not a Vercel deploy hook; ignoring it.');
    return;
  }
  timer = setTimeout(() => { timer = null; trigger(url); }, WAIT_MS);
}

module.exports = { requestRebuild };
