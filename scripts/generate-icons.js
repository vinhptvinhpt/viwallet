// Draws every ViWallet icon: node scripts/generate-icons.js
// Home-screen icons fill the whole square: launchers cut their own shape, and
// put white behind anything transparent. When the art changes, bump VERSION
// (and the names in manifest.json and layout.tsx): installed apps and browsers
// only fetch an icon again when its address changes.
const sharp = require('sharp')
const path = require('path')
const fs = require('fs')

const VERSION = 'v2'
const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'public', 'icons')

const defs = '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8F7BFF"/><stop offset="1" stop-color="#4B35C9"/></linearGradient></defs>'
const svg = (rx, art) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}<rect width="512" height="512" rx="${rx}" fill="url(#g)"/>${art}</svg>`

// A wallet with the V on it. Stays inside the maskable safe zone (radius 205).
const wallet = `<rect x="92" y="140" width="306" height="232" rx="54" fill="#fff"/>
<path d="M164 206 L221 308 L278 206" stroke="#5B43DA" stroke-width="44" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<rect x="334" y="209" width="106" height="94" rx="47" fill="#FFC44D"/><circle cx="381" cy="256" r="16" fill="#5B43DA"/>`

// Browser tabs are 16px: only the V survives there.
const letter = '<path d="M132 146 L256 374 L380 146" stroke="#fff" stroke-width="88" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'

const png = (src, size) => sharp(Buffer.from(src), { density: 288 }).resize(size, size).png().toBuffer()

// An .ico is a small directory followed by the PNG files themselves.
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(images.length, 4)
  let offset = head.length
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i
    head.writeUInt8(size, at)
    head.writeUInt8(size, at + 1)
    head.writeUInt16LE(1, at + 4)
    head.writeUInt16LE(32, at + 6)
    head.writeUInt32LE(data.length, at + 8)
    head.writeUInt32LE(offset, at + 12)
    offset += data.length
  })
  return Buffer.concat([head, ...images.map(i => i.data)])
}

async function main() {
  const full = svg(0, wallet)
  const tab = svg(116, letter)
  for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-180', 180]]) {
    fs.writeFileSync(path.join(OUT, `${name}-${VERSION}.png`), await png(full, size))
  }
  fs.writeFileSync(path.join(OUT, `favicon-${VERSION}.svg`), tab)
  const sizes = await Promise.all([16, 32, 48].map(async size => ({ size, data: await png(tab, size) })))
  fs.writeFileSync(path.join(ROOT, 'app', 'favicon.ico'), ico(sizes))
}

main().catch(err => { console.error(err); process.exit(1) })
