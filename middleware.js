// Vercel Routing Middleware, runs before every request.
// 1. On the live site, only lets in visits that came through Cloudflare to our own address.
// 2. Redirects to /maintenance when maintenance mode is active.

import { fromCloudflare } from './api/_lib/client-ip.js';

export const config = { runtime: 'nodejs' };

const SITE = 'www.fypro.com.ng';

const REDIS_KEY = 'app:maintenance_mode';
const CACHE_TTL = 30;

async function isMaintenanceActive() {
  const redisUrl   = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!redisUrl || !redisToken) return false;

  try {
    const rRes  = await fetch(`${redisUrl}/get/${encodeURIComponent(REDIS_KEY)}`, {
      headers: { Authorization: `Bearer ${redisToken}` },
    });
    const rJson = await rRes.json();

    if (rJson.result !== null && rJson.result !== undefined) {
      return rJson.result === 'true';
    }

    // Cache miss — check Supabase directly via REST
    const sbUrl = process.env.SUPABASE_URL;
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!sbUrl || !sbKey) return false;

    const sbRes = await fetch(
      `${sbUrl}/rest/v1/app_config?key=eq.maintenance_mode&select=value&limit=1`,
      { headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` } }
    );
    const rows   = await sbRes.json();
    const active = Array.isArray(rows) && rows[0]?.value === 'true';

    // Seed Redis so the next request is a cache hit
    fetch(`${redisUrl}/set/${encodeURIComponent(REDIS_KEY)}/${active}?ex=${CACHE_TTL}`, {
      method:  'POST',
      headers: { Authorization: `Bearer ${redisToken}` },
    }).catch(() => {});

    return active;
  } catch {
    return false; // fail-open — never block requests on Redis/Supabase error
  }
}

// Cloudflare holds our protection, so nobody may walk round it by opening the site on Vercel directly.
// When Cloudflare itself is down, turn its proxy off, set CLOUDFLARE_OFF=1 in Vercel and redeploy.
// If Cloudflare adds a new address range, add it in client-ip.js or those visits are refused: https://www.cloudflare.com/ips
function wrongDoor(request) {
  if (process.env.VERCEL_ENV !== 'production' || process.env.VITE_APP_ENV === 'staging') return null;
  const { hostname, pathname, search } = new URL(request.url);
  if (pathname.startsWith('/.well-known/')) return null; // certificate renewals
  if (hostname !== SITE) {
    const isPage = ['GET', 'HEAD'].includes(request.method) && !pathname.startsWith('/api/');
    return isPage ? Response.redirect(`https://${SITE}${pathname}${search}`, 308) : refuse();
  }
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim(); // Vercel writes this itself
  return ip && process.env.CLOUDFLARE_OFF !== '1' && !fromCloudflare(ip) ? refuse() : null;
}

const refuse = () => new Response(`Please open https://${SITE}`, { status: 403 });

export default async function middleware(request) {
  const stop = wrongDoor(request);
  if (stop) return stop;

  const { pathname } = new URL(request.url);

  // Always pass through: admin routes, all API calls, static assets
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/assets/') ||
    /\.(ico|png|jpg|jpeg|gif|svg|css|js|woff2?|ttf|otf|map|txt|xml)$/i.test(pathname)
  ) {
    return;
  }

  const active = await isMaintenanceActive();
  const isMaintenancePage = pathname === '/maintenance';

  if (active && !isMaintenancePage) {
    return Response.redirect(new URL('/maintenance', request.url), 302);
  }

  if (!active && isMaintenancePage) {
    return Response.redirect(new URL('/', request.url), 302);
  }
}
