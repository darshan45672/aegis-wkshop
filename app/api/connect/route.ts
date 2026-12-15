import { networkInterfaces } from 'node:os'
import { connection } from 'next/server'
import QRCode from 'qrcode'

// GET /api/connect: the address phones on the same Wi-Fi should open, plus a QR code for it.
export async function GET(request: Request) {
  await connection()
  const port = new URL(request.url).port || '3000'
  const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
  const candidates = Object.values(networkInterfaces())
    .flat()
    .filter(n => n && n.family === 'IPv4' && !n.internal && isPrivate(n.address))
    .map(n => n!.address)
  // Prefer the usual home / hotspot ranges, then anything else private.
  const ip = candidates.find(a => a.startsWith('192.168.')) ?? candidates[0] ?? 'localhost'
  const url = `http://${ip}:${port}/tablet`
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#04110a', light: '#ffffff' } })
  return Response.json({ url, qr, candidates })
}
