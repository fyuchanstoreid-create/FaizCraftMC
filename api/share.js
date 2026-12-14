// Menyisipkan gambar, nama, dan deskripsi pack ke shared.html untuk pratinjau WhatsApp dll.
const slugify = (t) => String(t || '').toLowerCase().trim().replace(/\s+/g, '-')
  .replace(/[^\w\-]+/g, '').replace(/\-\-+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const FALLBACK = 'https://picsum.photos/id/20/800/400';

// Gambar utama, lalu gambar tambahan, lalu thumbnail video YouTube
function pickImage(item, origin) {
  const yt = item.videoUrl.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  const list = [item.imageUrl, ...item.extraImages, yt ? `https://img.youtube.com/vi/${yt[1]}/hqdefault.jpg` : ''];
  for (let u of list) {
    u = String(u || '').trim();
    if (!u || /^([a-z]:\\|file:)/i.test(u)) continue;
    if (u.startsWith('data:image/')) return u;
    const drive = u.includes('drive.google.com') && u.match(/(?:\/d\/|[?&]id=)([\w-]{20,})/);
    if (drive) return `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w1200`;
    try {
      const url = new URL(u, origin + '/');
      if (/^https?:$/.test(url.protocol)) return url.href;
    } catch (e) {}
  }
  return FALLBACK;
}

async function findPack(origin, slug) {
  const { firebase: cfg } = await (await fetch(origin + '/api/config')).json();
  let token = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/items`
      + `?pageSize=300&key=${cfg.apiKey}` + (token ? '&pageToken=' + encodeURIComponent(token) : '');
    const r = await fetch(url, { headers: { Referer: origin + '/' } });
    if (!r.ok) throw new Error('Firestore ' + r.status);
    const data = await r.json();
    for (const doc of data.documents || []) {
      const f = doc.fields || {};
      const item = {};
      for (const k of ['title', 'slug', 'description', 'imageUrl', 'videoUrl']) item[k] = f[k]?.stringValue || '';
      const extra = f.extraImages;
      item.extraImages = extra?.arrayValue
        ? (extra.arrayValue.values || []).map((v) => v.stringValue || '')
        : (extra?.stringValue || '').split(',');
      if (slugify(item.slug.trim() ? item.slug : item.title) === slug) return item;
    }
    token = data.nextPageToken || '';
  } while (token);
  return null;
}

export default async function handler(req, res) {
  const origin = 'https://' + req.headers.host;
  const slug = String(req.query.slug || '');

  let html;
  try {
    const page = await fetch(origin + '/shared.html');
    if (!page.ok) throw new Error('shared.html ' + page.status);
    html = await page.text();
  } catch (e) {
    console.error(e);
    return res.status(500).send('Halaman tidak bisa dimuat');
  }

  try {
    const item = await findPack(origin, slugify(slug));
    if (item) {
      // Gambar yang disimpan sebagai base64 dikirim sebagai file gambar
      const source = pickImage(item, origin);
      const b64 = source.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/s);
      if (req.query.img) {
        if (!b64) return res.status(404).end();
        res.setHeader('Content-Type', b64[1]);
        res.setHeader('Cache-Control', 's-maxage=600');
        return res.status(200).send(Buffer.from(b64[2], 'base64'));
      }
      const pageUrl = `${origin}/shared/${encodeURIComponent(slug)}`;
      // Semua gambar dikecilkan jadi JPG supaya diterima WhatsApp
      const original = b64 ? `${origin}/api/share?img=1&slug=${encodeURIComponent(slug)}` : source;
      const image = 'https://wsrv.nl/?url=' + encodeURIComponent(original)
        + '&w=800&output=jpg&q=75&default=' + encodeURIComponent(FALLBACK);
      // Cek: /api/share?slug=nama-pack&debug=1
      if (req.query.debug) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ versi: 3, title: item.title, gambar: source.slice(0, 200), pakaiCadangan: source === FALLBACK, pratinjau: image });
      }
      const title = esc(item.title);
      let desc = item.description.replace(/\s+/g, ' ').trim();
      if (desc.length > 50) desc = desc.slice(0, 47).trim() + '...';
      desc = esc(desc || 'FaizCraftMC Marketplace');
      const meta = [
        `<title>${title}</title>`,
        `<meta name="description" content="${desc}">`,
        `<meta property="og:type" content="website">`,
        `<meta property="og:site_name" content="FaizCraftMC Marketplace">`,
        `<meta property="og:url" content="${esc(pageUrl)}">`,
        `<meta property="og:title" content="${title}">`,
        `<meta property="og:description" content="${desc}">`,
        `<meta property="og:image" content="${esc(image)}">`,
        `<meta name="twitter:card" content="summary_large_image">`,
      ].filter(Boolean).join('\n    ');
      html = html.replace(/<title>[\s\S]*?<\/title>/i, () => meta);
      res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=86400');
    }
    if (!item && req.query.debug) return res.status(404).json({ versi: 3, error: 'pack tidak ditemukan', slug });
  } catch (e) {
    if (req.query.debug) return res.status(500).json({ versi: 3, error: String(e.message || e) });
    console.error(e); // halaman tetap tampil walau pratinjau gagal
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(html);
}
