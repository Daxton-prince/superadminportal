// /api/uninstall-status?requestId=xxx — verify.exe polls this

import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) {
    initializeApp({
        credential: cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')
        })
    });
}

const db = getFirestore();

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { requestId } = req.query;

    if (!requestId) {
        return res.status(400).json({ error: 'Missing requestId' });
    }

    try {
        const doc = await db.collection('uninstall_requests').doc(requestId).get();

        if (!doc.exists) {
            return res.status(404).json({ error: 'Request not found' });
        }

        const data = doc.data();

        return res.status(200).json({
            requestId,
            status: data.status, // 'pending' | 'approved' | 'denied' | 'expired'
            decidedAt: data.decidedAt,
            decidedBy: data.decidedBy
        });

    } catch (err) {
        console.error('Status check error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
}
