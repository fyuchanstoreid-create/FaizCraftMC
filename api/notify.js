import { createHash } from 'crypto';
import { firebaseAdmin } from './_firebase.js';

const SITE = 'https://www.faizcraftmc.my.id';
const NOTIFY_UPDATES = true; // false = notif hanya untuk pack baru
// Hanya perubahan di field ini yang dianggap "update" (download & rating tidak dihitung)
const FIELDS = ['title', 'slug', 'category', 'description', 'downloadUrl', 'imageUrl', 'videoUrl', 'extraImages', 'creator', 'version', 'files', 'fileUrl'];

const hash = item => createHash('sha1').update(JSON.stringify(FIELDS.map(f => item[f] ?? null))).digest('hex');
const slugify = s => String(s || '').toLowerCase().trim().replace(/\s+/g, '-').replace(/[^\w\-]+/g, '').replace(/\-\-+/g, '-').replace(/^-+|-+$/g, '');

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();
    try {
        const { db, messaging } = firebaseAdmin();
        const stateRef = db.collection('push_state').doc('items');
        const snap = await db.collection('items').get();
        const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => i.visible !== false);

        // Transaksi supaya satu perubahan tidak terkirim dua kali
        const { added, updated } = await db.runTransaction(async tx => {
            const doc = await tx.get(stateRef);
            const hashes = doc.exists ? doc.data().hashes : {};
            const added = [], updated = [];
            let dirty = !doc.exists;
            for (const item of items) {
                const h = hash(item);
                if (hashes[item.id] === h) continue;
                if (doc.exists) (hashes[item.id] ? updated : added).push(item);
                hashes[item.id] = h;
                dirty = true;
            }
            if (dirty) tx.set(stateRef, { hashes });
            return { added, updated };
        });

        for (const item of updated) {
            await db.collection('items').doc(item.id).update({ updatedAt: Date.now() });
        }

        const notes = [];
        const add = (list, one, many) => {
            if (!list.length) return;
            const first = list[0];
            notes.push({
                title: list.length === 1 ? one : `${list.length} ${many}`,
                body: list.map(i => i.title).join(', ').slice(0, 180),
                url: list.length === 1 ? `${SITE}/shared/${encodeURIComponent(slugify(first.slug || first.title))}` : SITE,
                image: String(first.imageUrl || '')
            });
        };
        add(added, 'Pack baru!', 'pack baru!');
        if (NOTIFY_UPDATES) add(updated, 'Pack diupdate', 'pack diupdate');

        let devices = 0, delivered = 0;
        if (notes.length) {
            const tokenDocs = (await db.collection('push_tokens').get()).docs;
            devices = tokenDocs.length;
            for (const data of notes) {
                for (let i = 0; i < tokenDocs.length; i += 500) {
                    const group = tokenDocs.slice(i, i + 500);
                    const result = await messaging.sendEachForMulticast({
                        tokens: group.map(d => d.data().token),
                        data,
                        webpush: { headers: { Urgency: 'high' } }
                    });
                    delivered += result.successCount;
                    // Buang token yang sudah mati
                    await Promise.all(result.responses.map((r, n) =>
                        r.error?.code === 'messaging/registration-token-not-registered' ? group[n].ref.delete() : null));
                }
            }
        }
        res.status(200).json({ added: added.length, updated: updated.length, devices, delivered });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'gagal' });
    }
}
