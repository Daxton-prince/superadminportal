import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDzIrjSQRox22p8u-v8bkXDX1xqyOGr6Us",
  authDomain: "techbyprince-cloud.firebaseapp.com",
  projectId: "techbyprince-cloud",
  storageBucket: "techbyprince-cloud.firebasestorage.app",
  messagingSenderId: "738917119933",
  appId: "1:738917119933:web:8c269a9232a001e94444d4"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

let currentShopHash = "";
let currentSystemId = "";
let shopData = {};
let allSales = [];
let allProducts = [];
let allExpenses = [];
let allStockHistory = [];
let allAuditLogs = [];
let currentSecurity = {};
let refreshInterval = null;

let trendChartInstance = null;
let bestSellingChartInstance = null;

// 1. Hash System ID
async function hashSystemId(systemId) {
    const msgBuffer = new TextEncoder().encode(systemId);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// 2. Login
window.login = async function() {
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    const systemId = document.getElementById('loginSystemId').value.trim().toUpperCase();
    const errorEl = document.getElementById('loginError');
    const btn = document.getElementById('loginBtn');

    if (!email || !systemId) return showError("Enter Email and System ID");

    btn.innerText = "Verifying...";
    btn.disabled = true;

    try {
        const hashedId = await hashSystemId(systemId);
        const userSnap = await getDoc(doc(db, "users", email));

        if (userSnap.exists() && userSnap.data().systemIdHash === hashedId) {
            shopData = userSnap.data();
            currentShopHash = hashedId;
            currentSystemId = systemId;
            
            document.getElementById('dashShopName').innerText = shopData.shopName;
            document.getElementById('dashShopLocation').innerText = shopData.location || "No Location";
            
            // Set System Info Tab Data
            document.getElementById('sysShopName').innerText = shopData.shopName;
            document.getElementById('sysEmail').innerText = shopData.email;
            document.getElementById('sysPhone').innerText = shopData.phone;
            document.getElementById('sysLocation').innerText = shopData.location;
            document.getElementById('sysHash').innerText = shopData.systemIdHash;
            
            document.getElementById('loginScreen').classList.add('hidden');
            document.getElementById('dashboardScreen').classList.remove('hidden');
            
            await fetchAllData();
            if (refreshInterval) clearInterval(refreshInterval);
            refreshInterval = setInterval(fetchAllData, 5000);
            // 🚀 FORCE CHARTS TO RENDER ON INITIAL LOAD
            setTimeout(() => {
                updateCharts();
            }, 500); // Auto-refresh 5s
        } else {
            showError("Invalid System ID or Email.");
        }
    } catch (err) {
        showError("Connection error.");
    } finally {
        btn.innerText = "Login";
        btn.disabled = false;
    }
};

function showError(msg) {
    const e = document.getElementById('loginError');
    e.innerText = msg;
    e.classList.remove('hidden');
}

// 3. Tab Switching
window.switchTab = function(tabName, el) {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    
    document.querySelectorAll('[id^="tab-"]').forEach(t => t.classList.add('hidden'));
    document.getElementById(`tab-${tabName}`).classList.remove('hidden');
};

// 4. Fetch All Data
async function fetchAllData() {
    if (!currentShopHash) return;

    try {
        // Sales
        const salesSnap = await getDocs(query(collection(db, "sales"), where("systemIdHash", "==", currentShopHash)));
        allSales = salesSnap.docs.map(d => d.data()).sort((a,b) => b.timestamp - a.timestamp);

        // Inventory
        const invSnap = await getDoc(doc(db, "inventory", currentShopHash));
        allProducts = invSnap.exists() ? invSnap.data().products : [];

        // Expenses
        const expSnap = await getDoc(doc(db, "expenses", currentShopHash));
        allExpenses = expSnap.exists() ? expSnap.data().expenses : [];

        // Stock History
        const histSnap = await getDoc(doc(db, "stock_history", currentShopHash));
        allStockHistory = histSnap.exists() ? histSnap.data().history : [];

        // Audit Logs
        const auditSnap = await getDoc(doc(db, "audit_logs", currentShopHash));
        allAuditLogs = auditSnap.exists() ? auditSnap.data().logs : [];

        // Security Settings
        const secSnap = await getDoc(doc(db, "security_settings", currentShopHash));
        currentSecurity = secSnap.exists() ? secSnap.data().security : {};

        updateDashboardUI();
    } catch (e) {
        console.error("Fetch Error:", e);
    }
}

// 5. Update UI
function updateDashboardUI() {
    const today = new Date().toDateString();
    const todaySales = allSales.filter(s => new Date(s.timestamp).toDateString() === today && !s.revoked);
    const todayExpenses = allExpenses.filter(e => new Date(e.timestamp).toDateString() === today);

    let salesTotal = 0, itemsSold = 0, debtTotal = 0, profitTotal = 0;
    todaySales.forEach(s => {
        salesTotal += Number(s.total);
        if (s.isDebt) debtTotal += Number(s.total);
        if (s.items) s.items.forEach(i => itemsSold += Number(i.qty));
        profitTotal += Number(s.total) * 0.2; 
    });

    const expenseTotal = todayExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    
    let stockVal = 0, lowStock = 0, outStock = 0, expired = 0, expiring = 0;
    allProducts.forEach(p => {
        const stock = Number(p.stock) || 0;
        stockVal += (stock * Number(p.price));
        if (stock === 0) outStock++;
        else if (stock < 10) lowStock++;
        if (p.expiryDate) {
            const daysLeft = Math.ceil((new Date(p.expiryDate) - new Date()) / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) expired++;
            else if (daysLeft <= 30) expiring++;
        }
    });

    const revokedToday = allSales.filter(s => s.revoked && new Date(s.timestamp).toDateString() === today).length;

    document.getElementById('cardTodaySales').innerText = `KES ${salesTotal.toFixed(2)}`;
    document.getElementById('cardItemsSold').innerText = itemsSold;
    document.getElementById('cardExpenses').innerText = `KES ${expenseTotal.toFixed(2)}`;
    document.getElementById('cardDebt').innerText = `KES ${debtTotal.toFixed(2)}`;
    document.getElementById('cardProfit').innerText = `KES ${(profitTotal - expenseTotal).toFixed(2)}`;
    document.getElementById('cardStock').innerText = `${allProducts.reduce((s,p)=>s+Number(p.stock),0)} pcs`;
    document.getElementById('cardStockValue').innerText = `KES ${stockVal.toFixed(2)}`;
    document.getElementById('cardLowStock').innerText = lowStock;
    document.getElementById('cardOutOfStock').innerText = outStock;
    document.getElementById('cardExpired').innerText = expired;
    document.getElementById('cardExpiring').innerText = expiring;
    document.getElementById('cardRevoked').innerText = revokedToday;

    // Render Sub-Tabs
    renderAllSales();
    renderInventory();
    renderAuditLog();
    renderSecurity();
    updateCharts();
}

// 6. Render Tables
function renderAllSales() {
    const tbody = document.getElementById('allSalesBody');
    tbody.innerHTML = allSales.map(s => {
        const d = new Date(s.timestamp);
        const dateStr = `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}`;
        return `
            <tr class="border-b border-gray-700 hover:bg-[#1a2c4a]">
                <td class="px-3 py-2">${dateStr}</td>
                <td class="px-3 py-2">${s.customer || 'Walk-in'}</td>
                <td class="px-3 py-2">${s.items ? s.items.length : 0} items</td>
                <td class="px-3 py-2">${s.payment || 'Cash'}</td>
                <td class="px-3 py-2">
                    <span class="${s.revoked ? 'text-red-400' : 'text-green-400'} text-xs font-bold">
                        ${s.revoked ? 'REVOKED' : 'COMPLETED'}
                    </span>
                </td>
                <td class="px-3 py-2 text-right font-bold text-green-400">${Number(s.total).toFixed(2)}</td>
            </tr>
        `;
    }).join('') || `<tr><td colspan="6" class="text-center py-4 text-gray-500">No sales history yet</td></tr>`;
}

function renderInventory() {
    // Current Stock
    const stBody = document.getElementById('stockListBody');
    const sortedProducts = [...allProducts].sort((a,b) => a.name.localeCompare(b.name));
    stBody.innerHTML = sortedProducts.map(p => `
        <tr class="border-b border-gray-700">
            <td class="px-3 py-2">${p.name}</td>
            <td class="px-3 py-2 text-right font-bold ${Number(p.stock) < 10 ? 'text-red-400' : 'text-blue-400'}">${p.stock}</td>
        </tr>
    `).join('');

    // Stock History
    const hBody = document.getElementById('stockHistoryBody');
    const sortedHistory = [...allStockHistory].sort((a,b) => b.timestamp - a.timestamp);
    hBody.innerHTML = sortedHistory.map(h => `
        <tr class="border-b border-gray-700">
            <td class="px-3 py-2">${h.productName}</td>
            <td class="px-3 py-2 text-gray-400 text-xs">${h.supplier || 'Unknown'}</td>
            <td class="px-3 py-2 text-right font-bold text-blue-400">+${h.addedStock}</td>
        </tr>
    `).join('');
}

function renderAuditLog() {
    const tbody = document.getElementById('auditLogBody');
    const sorted = [...allAuditLogs].sort((a,b) => b.timestamp - a.timestamp);
    tbody.innerHTML = sorted.map(l => `
        <tr class="border-b border-gray-700">
            <td class="px-3 py-2 text-xs">${l.date}</td>
            <td class="px-3 py-2 font-bold ${l.action === 'Auto Lock' ? 'text-red-400' : 'text-blue-400'}">${l.action}</td>
            <td class="px-3 py-2 text-xs text-gray-400">${l.details}</td>
            <td class="px-3 py-2 text-xs">${l.user}</td>
        </tr>
    `).join('');
}

function renderSecurity() {
    const statusEl = document.getElementById('secStatus');
    if (currentSecurity.enabled) {
        statusEl.innerText = "ENABLED (PIN Locked)";
        statusEl.className = "font-bold text-green-400";
    } else {
        statusEl.innerText = "DISABLED (No PIN Required)";
        statusEl.className = "font-bold text-red-400";
    }

    // Show locked pages
    const lockedEl = document.getElementById('lockedPagesList');
    if (currentSecurity.lockedNavs && currentSecurity.lockedNavs.length > 0) {
        lockedEl.innerText = currentSecurity.lockedNavs.join(', ');
    } else {
        lockedEl.innerText = "No pages locked";
    }
}

// 7. Remote PIN Change
window.changePin = async function() {
    const newPin = document.getElementById('newPinInput').value.trim();
    if (!newPin || newPin.length < 4) return alert("PIN must be at least 4 digits");

    try {
        // 1. Send command to POS
        const cmdRef = doc(db, "commands", currentShopHash);
        await setDoc(cmdRef, {
            action: "change_pin",
            newPin: newPin,
            timestamp: Date.now(),
            processed: false
        });

        // 2. Update Security Settings DB immediately
        const secRef = doc(db, "security_settings", currentShopHash);
        await setDoc(secRef, {
            security: { ...currentSecurity, pin: newPin },
            lastUpdated: new Date().toISOString()
        }, { merge: true });

        alert("Remote PIN updated! The POS will sync this within 5 seconds.");
        document.getElementById('newPinInput').value = '';
    } catch (e) {
        alert("Error updating PIN: " + e.message);
    }
};

// 8. Charts
window.updateCharts = function() {
    const timeframe = document.getElementById('chartTimeframe').value;
    const trendCtx = document.getElementById('salesTrendChart').getContext('2d');
    let labels = [], data = [];

    if (timeframe === 'days') {
        for (let i = 6; i >= 0; i--) {
            const d = new Date(); d.setDate(d.getDate() - i);
            labels.push(d.toLocaleDateString('en', { weekday: 'short' }));
            data.push(allSales.filter(s => new Date(s.timestamp).toDateString() === d.toDateString()).reduce((sum, s) => sum + Number(s.total), 0));
        }
    } else {
        for (let i = 11; i >= 0; i--) {
            const d = new Date(); d.setMonth(d.getMonth() - i);
            labels.push(d.toLocaleDateString('en', { month: 'short' }));
            data.push(allSales.filter(s => {
                const sd = new Date(s.timestamp);
                return sd.getMonth() === d.getMonth() && sd.getFullYear() === d.getFullYear();
            }).reduce((sum, s) => sum + Number(s.total), 0));
        }
    }

    if (trendChartInstance) trendChartInstance.destroy();
    trendChartInstance = new Chart(trendCtx, {
        type: 'line',
        data: { labels: labels, datasets: [{ label: 'Sales (KES)', data: data, borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.2)', fill: true, tension: 0.4 }] },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: '#2a3e5c' } }, x: { grid: { display: false } } } }
    });

    const bestCtx = document.getElementById('bestSellingChart').getContext('2d');
    const productCount = {};
    allSales.forEach(s => { if (s.items) s.items.forEach(i => { productCount[i.name] = (productCount[i.name] || 0) + Number(i.qty); }); });
    const topProducts = Object.entries(productCount).sort((a,b) => b[1] - a[1]).slice(0, 5);

    if (bestSellingChartInstance) bestSellingChartInstance.destroy();
    bestSellingChartInstance = new Chart(bestCtx, {
        type: 'bar',
        data: { labels: topProducts.map(t => t[0].length > 10 ? t[0].substring(0,10)+'...' : t[0]), datasets: [{ label: 'Units Sold', data: topProducts.map(t => t[1]), backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'] }] },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: '#2a3e5c' } }, x: { grid: { display: false } } } }
    });
};

// 9. Historical Report
window.generateReport = function() {
    const dateStr = document.getElementById('reportDatePicker').value;
    if (!dateStr) return;
    const selectedDate = new Date(dateStr).toDateString();
    const daySales = allSales.filter(s => new Date(s.timestamp).toDateString() === selectedDate && !s.revoked);
    const dayExp = allExpenses.filter(e => new Date(e.timestamp).toDateString() === selectedDate);
    const dayStock = allStockHistory.filter(h => new Date(h.timestamp).toDateString() === selectedDate);

    document.getElementById('repSales').innerText = `KES ${daySales.reduce((s, x) => s + Number(x.total), 0).toFixed(2)}`;
    document.getElementById('repExpenses').innerText = `KES ${dayExp.reduce((s, x) => s + Number(x.amount), 0).toFixed(2)}`;
    document.getElementById('repProfit').innerText = `KES ${((daySales.reduce((s, x) => s + Number(x.total), 0) * 0.2) - dayExp.reduce((s, x) => s + Number(x.amount), 0)).toFixed(2)}`;
    document.getElementById('repReceived').innerText = dayStock.reduce((s, x) => s + Number(x.addedStock), 0);
    document.getElementById('reportResult').classList.remove('hidden');
};
// 11. Debt Modal Functions
window.openDebtModal = function() {
    const today = new Date().toDateString();
    // Find all unpaid debt sales for today
    const debtSales = allSales.filter(s => s.isDebt && !s.revoked && new Date(s.timestamp).toDateString() === today);
    
    const tbody = document.getElementById('debtListBody');
    
    if (debtSales.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-gray-500">No debts today</td></tr>`;
    } else {
        tbody.innerHTML = debtSales.map(s => {
            const time = new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return `
                <tr class="border-b border-gray-700 hover:bg-[#1a2c4a]">
                    <td class="px-3 py-2 font-bold text-white">${s.customer || 'Unknown'}</td>
                    <td class="px-3 py-2 text-xs text-gray-400">${time}</td>
                    <td class="px-3 py-2 text-right font-bold text-orange-400">${Number(s.total).toFixed(2)}</td>
                </tr>
            `;
        }).join('');
    }
    
    document.getElementById('debtModal').classList.remove('hidden');
};

window.closeDebtModal = function() {
    document.getElementById('debtModal').classList.add('hidden');
};
async function fetchAllData() {
    if (!currentShopHash) return;
    console.log("Fetching data for shop:", currentShopHash); // 👈 DEBUG

    try {
        // Inventory
        const invSnap = await getDoc(doc(db, "inventory", currentShopHash));
        if (invSnap.exists()) {
            console.log("Inventory data found:", invSnap.data()); // 👈 DEBUG
            allProducts = invSnap.data().products || [];
        } else {
            console.log("❌ No inventory found for this shop hash"); // 👈 DEBUG
            allProducts = [];
        }

        // ... (rest of the code)
// 10. Logout
window.logout = function() {
    if (refreshInterval) clearInterval(refreshInterval);
    document.getElementById('dashboardScreen').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('loginEmail').value = '';
    document.getElementById('loginSystemId').value = '';
    currentShopHash = "";
};
