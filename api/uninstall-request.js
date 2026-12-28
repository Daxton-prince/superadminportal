// /api/uninstall-request — cashier's POS calls this to request uninstall
// POST body: { systemId, pin, machineId, shopName }

import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

// Reuse Firebase admin if already initialized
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
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { systemId, pin, machineId, shopName } = req.body;

    if (!systemId || !pin) {
        return res.status(400).json({ error: 'Missing systemId or pin' });
    }

    try {
        // Hash the System ID the same way the app does (SHA-256)
        const crypto = await import('crypto');
        const systemIdHash = crypto.createHash('sha256').update(String(systemId)).digest('hex');

        // Find the shop by hash in the users collection
        const usersRef = db.collection('users');
        const snapshot = await usersRef.where('systemIdHash', '==', systemIdHash).limit(1).get();

        if (snapshot.empty) {
            return res.status(401).json({ error: 'Invalid System ID' });
        }

        const userData = snapshot.docs[0].data();
        const userEmail = snapshot.docs[0].id;

        // Verify the PIN against security_settings
        const secDoc = await db.collection('security_settings').doc(systemIdHash).get();
        if (!secDoc.exists) {
            return res.status(401).json({ error: 'Security not configured for this shop' });
        }

        const securityData = secDoc.data();
        const storedPin = securityData?.security?.pin;

        if (!storedPin || storedPin !== String(pin)) {
            return res.status(401).json({ error: 'Invalid PIN' });
        }

        // Create the uninstall request
        const requestId = `REQ_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await db.collection('uninstall_requests').doc(requestId).set({
            requestId,
            userEmail,
            shopName: userData.shopName || shopName || 'Unknown',
            systemIdHash,
            systemIdMasked: systemId.substring(0, 4) + '****',
            machineId: machineId || 'unknown',
            status: 'pending',
            requestedAt: new Date().toISOString(),
            decidedAt: null,
            decidedBy: null,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hour
        });

        return res.status(200).json({
            success: true,
            requestId,
            status: 'pending',
            message: 'Request sent to admin. Please wait for approval.'
        });

    } catch (err) {
        console.error('Uninstall request error:', err);
        return res.status(500).json({ error: 'Internal server error', details: err.message });
    }
}
