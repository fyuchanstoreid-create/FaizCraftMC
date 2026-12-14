// Menyisipkan gambar, nama, dan deskripsi pack ke shared.html untuk pratinjau WhatsApp dll.
const slugify = (t) => String(t || '').toLowerCase().trim().replace(/\s+/g, '-')
  .replace(/[^\w\-]+/g, '').replace(/\-\-+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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
      for (const k of ['title', 'slug', 'description', 'imageUrl']) item[k] = f[k]?.stringValue || '';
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
      const b64 = item.imageUrl.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/s);
      if (req.query.img) {
        if (!b64) return res.status(404).end();
        res.setHeader('Content-Type', b64[1]);
        res.setHeader('Cache-Control', 's-maxage=600');
        return res.status(200).send(Buffer.from(b64[2], 'base64'));
      }
      const pageUrl = `${origin}/shared/${encodeURIComponent(slug)}`;
      let image = '';
      if (b64) image = `${origin}/api/share?img=1&slug=${encodeURIComponent(slug)}`;
      else if (item.imageUrl && !item.imageUrl.includes('drive.google.com')) {
        try { image = new URL(item.imageUrl, origin + '/').href; } catch (e) {}
      }
      const title = esc(item.title);
      let desc = item.description.replace(/\s+/g, ' ').trim();
      if (desc.length > 200) desc = desc.slice(0, 197) + '...';
      desc = esc(desc || 'FaizCraftMC Marketplace');
      const meta = [
        `<title>${title}</title>`,
        `<meta name="description" content="${desc}">`,
        `<meta property="og:type" content="website">`,
        `<meta property="og:site_name" content="FaizCraftMC Marketplace">`,
        `<meta property="og:url" content="${esc(pageUrl)}">`,
        `<meta property="og:title" content="${title}">`,
        `<meta property="og:description" content="${desc}">`,
        image && `<meta property="og:image" content="${esc(image)}">`,
        image && `<meta name="twitter:card" content="summary_large_image">`,
      ].filter(Boolean).join('\n    ');
      html = html.replace(/<title>[\s\S]*?<\/title>/i, () => meta);
      res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=86400');
    }
  } catch (e) {
    console.error(e); // halaman tetap tampil walau pratinjau gagal
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(html);
}
