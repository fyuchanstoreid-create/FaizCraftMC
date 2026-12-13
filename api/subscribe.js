import { createHash } from 'crypto';
import { firebaseAdmin } from './_firebase.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();
    const { token, on, test, lang } = req.body || {};
    if (typeof token !== 'string' || token.length < 50 || token.length > 4096) {
        return res.status(400).json({ error: 'token tidak valid' });
    }
    // Pesan diagnosa tidak pernah memuat isi service account
    let account;
    if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
        return res.status(500).json({ error: 'FIREBASE_SERVICE_ACCOUNT tidak terbaca, isi lalu redeploy' });
    }
    try {
        account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } catch (e) {
        return res.status(500).json({ error: 'FIREBASE_SERVICE_ACCOUNT bukan JSON utuh, tempel ulang seluruh isi file' });
    }
    if (!account.project_id || !account.client_email || !account.private_key) {
        return res.status(500).json({ error: 'FIREBASE_SERVICE_ACCOUNT bukan file service account' });
    }
    try {
        const { db, messaging } = firebaseAdmin();
        const ref = db.collection('push_tokens').doc(createHash('sha256').update(token).digest('hex'));
        if (!on) {
            await ref.delete();
        } else {
            await ref.set({ token, at: Date.now() });
            if (test) {
                await messaging.send({
                    token,
                    data: {
                        title: 'FaizCraftMC',
                        body: lang === 'en' ? 'Test notification received.' : 'Notif tes berhasil masuk.',
                        url: '/'
                    },
                    webpush: { headers: { Urgency: 'high' } }
                });
            }
        }
        res.status(200).json({ ok: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Firebase menolak, kode: ' + (e.code ?? 'tidak diketahui') });
    }
}
