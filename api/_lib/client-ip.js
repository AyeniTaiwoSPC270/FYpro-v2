// The address limits are counted against.
//
// www.fypro.com.ng sits behind Cloudflare, so the address Vercel sees is Cloudflare's and is shared by strangers.
// Cloudflare puts the real one in cf-connecting-ip. Anyone can write that header on a direct request, so it only
// counts when the request really came through Cloudflare. Vercel sets x-forwarded-for itself, so that can't be faked.

import net from 'node:net';

// https://www.cloudflare.com/ips
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

const cloudflare = new net.BlockList();
for (const range of CLOUDFLARE) {
  const [address, bits] = range.split('/');
  cloudflare.addSubnet(address, Number(bits), net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

export const fromCloudflare = ip => net.isIP(ip) !== 0 && cloudflare.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');

export function clientIp(req) {
  const seen = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const behind = String(req.headers?.['cf-connecting-ip'] || '').trim();
  return fromCloudflare(seen) && net.isIP(behind) ? behind : seen;
}
