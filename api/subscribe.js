import { createHash } from 'crypto';
import { firebaseAdmin } from './_firebase.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();
    const { token, on, welcome, lang } = req.body || {};
    if (typeof token !== 'string' || token.length < 50 || token.length > 4096) {
        return res.status(400).json({ error: 'token tidak valid' });
    }
    try {
        const { db, messaging } = firebaseAdmin();
        const ref = db.collection('push_tokens').doc(createHash('sha256').update(token).digest('hex'));
        if (!on) {
            await ref.delete();
        } else {
            await ref.set({ token, at: Date.now() });
            if (welcome) {
                await messaging.send({
                    token,
                    data: {
                        title: 'FaizCraftMC',
                        body: lang === 'en' ? 'Notifications are on.' : 'Notifikasi sudah aktif.',
                        url: '/'
                    }
                });
            }
        }
        res.status(200).json({ ok: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'gagal' });
    }
}
