// 1. Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyDzIrjSQRox22p8u-v8bkXDX1xqyOGr6Us",
  authDomain: "techbyprince-cloud.firebaseapp.com",
  projectId: "techbyprince-cloud",
  storageBucket: "techbyprince-cloud.firebasestorage.app",
  messagingSenderId: "738917119933",
  appId: "1:738917119933:web:8c269a9232a001e94444d4"
};

// 2. Initialize Firebase (Using browser modules)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, doc, getDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

let currentShopHash = "";

// 3. The SHA-256 Hashing function (to match the app)
async function hashSystemId(systemId) {
    const msgBuffer = new TextEncoder().encode(systemId);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// 4. Login Function
window.login = async function() {
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    const systemId = document.getElementById('loginSystemId').value.trim().toUpperCase();
    const errorEl = document.getElementById('loginError');
    const btn = document.getElementById('loginBtn');

    if (!email || !systemId) {
        errorEl.innerText = "Please enter both Email and System ID";
        errorEl.classList.remove('hidden');
        return;
    }

    btn.innerText = "Verifying...";
    btn.disabled = true;

    try {
        // A. Hash the System ID
        const hashedId = await hashSystemId(systemId);
        
        // B. Check against Firebase
        const userRef = doc(db, "users", email);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
            const data = userSnap.data();
            if (data.systemIdHash === hashedId) {
                // Success!
                currentShopHash = hashedId;
                document.getElementById('dashShopName').innerText = data.shopName;
                document.getElementById('dashShopLocation').innerText = data.location || "No Location Set";
                
                document.getElementById('loginScreen').classList.add('hidden');
                document.getElementById('dashboardScreen').classList.remove('hidden');
                
                // Load the data
                loadDashboardData(hashedId);
            } else {
                errorEl.innerText = "Invalid System ID. Please check and try again.";
                errorEl.classList.remove('hidden');
            }
        } else {
            errorEl.innerText = "No account found with this email.";
            errorEl.classList.remove('hidden');
        }
    } catch (err) {
        console.error(err);
        errorEl.innerText = "Connection error. Please try again.";
        errorEl.classList.remove('hidden');
    } finally {
        btn.innerText = "Login to Dashboard";
        btn.disabled = false;
    }
};

// 5. Load Dashboard Data
async function loadDashboardData(shopHash) {
    const today = new Date().toDateString(); // e.g., "Mon Dec 02 2026"
    let todayTotal = 0;
    let txCount = 0;
    let rowsHtml = "";

    try {
        // Query sales matching this shop
        const salesRef = collection(db, "sales");
        const q = query(salesRef, where("systemIdHash", "==", shopHash));
        const querySnapshot = await getDocs(q);

        const salesData = [];
        querySnapshot.forEach((doc) => {
            salesData.push(doc.data());
        });

        // Sort by newest first
        salesData.sort((a, b) => b.timestamp - a.timestamp);

        salesData.forEach(sale => {
            // Check if sale is today
            const saleDate = new Date(sale.timestamp).toDateString();
            if (saleDate === today) {
                todayTotal += Number(sale.total);
                txCount++;
                
                // Create table row
                const time = new Date(sale.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const itemsCount = sale.items ? sale.items.length : 0;
                const payment = sale.payment || 'Cash';
                const customer = sale.customer || 'Walk-in';

                rowsHtml += `
                    <tr class="border-b border-gray-700">
                        <td class="px-4 py-3">${time}</td>
                        <td class="px-4 py-3">${customer}</td>
                        <td class="px-4 py-3">${itemsCount} items</td>
                        <td class="px-4 py-3"><span class="px-2 py-1 bg-gray-700 rounded text-xs">${payment}</span></td>
                        <td class="px-4 py-3 text-right font-bold text-green-400">${Number(sale.total).toFixed(2)}</td>
                    </tr>
                `;
            }
        });

        // Update UI
        document.getElementById('dashTodaySales').innerText = `KES ${todayTotal.toFixed(2)}`;
        document.getElementById('dashTotalTx').innerText = txCount;
        
        if (rowsHtml === "") {
            rowsHtml = `<tr><td colspan="5" class="text-center py-4 text-gray-500">No sales recorded today yet.</td></tr>`;
        }
        document.getElementById('salesTableBody').innerHTML = rowsHtml;

    } catch (error) {
        console.error("Error loading data: ", error);
    }
}

// 6. Logout Function
window.logout = function() {
    document.getElementById('dashboardScreen').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('loginEmail').value = '';
    document.getElementById('loginSystemId').value = '';
    currentShopHash = "";
};
