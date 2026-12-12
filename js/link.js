/**
 * Упаковка лайков в ссылку.
 * Формат до сжатия: [версия=1][uid: 4 байта][длина имени][имя UTF-8][битовая маска id лайков].
 * Сжатие deflate-raw (CompressionStream) + base64url, префикс 'z'. Если сжатия нет, префикс 'p'.
 */
(function () {
  const b64u = (bytes) => { let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b))); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
  async function pipe(bytes, Stream) { const s = new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }

  function encodeRaw({ uid, name, likes }) {
    const nm = new TextEncoder().encode(String(name || '').slice(0, 20));
    const max = likes.length ? Math.max(...likes) : 0;
    const bits = new Uint8Array((max >> 3) + 1);
    likes.forEach((id) => { bits[id >> 3] |= 1 << (id & 7); });
    const out = new Uint8Array(1 + 4 + 1 + nm.length + bits.length);
    out[0] = 1;
    for (let i = 0; i < 4; i++) out[1 + i] = (uid >>> (8 * i)) & 255;
    out[5] = nm.length; out.set(nm, 6); out.set(bits, 6 + nm.length);
    return out;
  }
  function decodeRaw(b) {
    if (!b || b[0] !== 1 || b.length < 6) return null;
    const uid = (b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24)) >>> 0;
    const n = b[5]; const name = new TextDecoder().decode(b.slice(6, 6 + n));
    const likes = [];
    for (let i = 6 + n, k = 0; i < b.length; i++, k++) for (let j = 0; j < 8; j++) if (b[i] & (1 << j)) likes.push(k * 8 + j);
    return { uid, name, likes };
  }
  async function pack(data) {
    const raw = encodeRaw(data);
    if (typeof CompressionStream === 'function') { try { return 'z' + b64u(await pipe(raw, CompressionStream)); } catch (e) {} }
    return 'p' + b64u(raw);
  }
  async function unpack(code) {
    try {
      let bytes = unb64u(code.slice(1));
      if (code[0] === 'z') bytes = await pipe(bytes, DecompressionStream);
      else if (code[0] !== 'p') return null;
      return decodeRaw(bytes);
    } catch (e) { return null; }
  }
  window.KinoLink = { pack, unpack, encodeRaw, decodeRaw };
})();
