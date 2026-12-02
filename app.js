import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, doc, getDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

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
let allSales = [];
let allProducts = [];
let allExpenses = [];
let allStockHistory = [];
let refreshInterval = null;

// Charts instances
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
            const data = userSnap.data();
            currentShopHash = hashedId;
            
            // Set Shop Name as Logo
            document.getElementById('dashShopName').innerText = data.shopName;
            document.getElementById('dashShopLocation').innerText = data.location || "No Location Set";
            
            document.getElementById('loginScreen').classList.add('hidden');
            document.getElementById('dashboardScreen').classList.remove('hidden');
            
            // Initial Fetch & Start Auto-Refresh
            await fetchAllData();
            if (refreshInterval) clearInterval(refreshInterval);
            refreshInterval = setInterval(fetchAllData, 5000); // Auto-refresh every 5s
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

// 3. Fetch All Data
async function fetchAllData() {
    if (!currentShopHash) return;

    try {
        // A. Fetch Sales
        const salesSnap = await getDocs(query(collection(db, "sales"), where("systemIdHash", "==", currentShopHash)));
        allSales = salesSnap.docs.map(d => d.data());

        // B. Fetch Inventory
        const invSnap = await getDoc(doc(db, "inventory", currentShopHash));
        allProducts = invSnap.exists() ? invSnap.data().products : [];

        // C. Fetch Expenses
        const expSnap = await getDoc(doc(db, "expenses", currentShopHash));
        allExpenses = expSnap.exists() ? expSnap.data().expenses : [];

        // D. Fetch Stock History
        const histSnap = await getDoc(doc(db, "stock_history", currentShopHash));
        allStockHistory = histSnap.exists() ? histSnap.data().history : [];

        updateDashboardUI();
    } catch (e) {
        console.error("Fetch Error:", e);
    }
}

// 4. Update UI
function updateDashboardUI() {
    const today = new Date().toDateString();
    
    // Filter Today's Data
    const todaySales = allSales.filter(s => new Date(s.timestamp).toDateString() === today && !s.revoked);
    const todayExpenses = allExpenses.filter(e => new Date(e.timestamp).toDateString() === today);

    // Calculate Stats
    let salesTotal = 0, itemsSold = 0, debtTotal = 0, profitTotal = 0;
    todaySales.forEach(s => {
        salesTotal += Number(s.total);
        if (s.isDebt) debtTotal += Number(s.total);
        if (s.items) s.items.forEach(i => itemsSold += Number(i.qty));
        // Rough profit estimation (assuming 20% margin if buy price not stored in sale)
        profitTotal += Number(s.total) * 0.2; 
    });

    const expenseTotal = todayExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    
    // Stock Stats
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

    // Revoked Today
    const revokedToday = allSales.filter(s => s.revoked && new Date(s.timestamp).toDateString() === today).length;

    // Update Cards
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

    // Update Recent Tables
    renderRecentSales(todaySales);
    renderStockHistory();

    // Update Charts
    updateCharts();
}

// 5. Render Tables
function renderRecentSales(sales) {
    const tbody = document.getElementById('recentTxBody');
    const sorted = sales.sort((a,b) => b.timestamp - a.timestamp).slice(0, 10);
    
    if (sorted.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-gray-500">No sales today</td></tr>`;
        return;
    }

    tbody.innerHTML = sorted.map(s => {
        const time = new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return `
            <tr class="border-b border-gray-700 hover:bg-[#1a2c4a]">
                <td class="px-3 py-2">${time}</td>
                <td class="px-3 py-2">${s.items ? s.items.length : 0} items</td>
                <td class="px-3 py-2 text-right font-bold text-green-400">${Number(s.total).toFixed(2)}</td>
            </tr>
        `;
    }).join('');
}

function renderStockHistory() {
    const tbody = document.getElementById('stockHistoryBody');
    const sorted = allStockHistory.sort((a,b) => b.timestamp - a.timestamp).slice(0, 10);

    if (sorted.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-gray-500">No stock additions</td></tr>`;
        return;
    }

    tbody.innerHTML = sorted.map(h => `
        <tr class="border-b border-gray-700 hover:bg-[#1a2c4a]">
            <td class="px-3 py-2">${h.productName}</td>
            <td class="px-3 py-2 text-gray-400 text-xs">${h.supplier || 'Unknown'}</td>
            <td class="px-3 py-2 text-right font-bold text-blue-400">+${h.addedStock}</td>
        </tr>
    `).join('');
}

// 6. Charts
window.updateCharts = function() {
    const timeframe = document.getElementById('chartTimeframe').value;
    
    // --- Sales Trend Chart ---
    const trendCtx = document.getElementById('salesTrendChart').getContext('2d');
    let labels = [], data = [];

    if (timeframe === 'days') {
        for (let i = 6; i >= 0; i--) {
            const d = new Date(); d.setDate(d.getDate() - i);
            labels.push(d.toLocaleDateString('en', { weekday: 'short' }));
            const total = allSales.filter(s => new Date(s.timestamp).toDateString() === d.toDateString()).reduce((sum, s) => sum + Number(s.total), 0);
            data.push(total);
        }
    } else if (timeframe === 'months') {
        for (let i = 11; i >= 0; i--) {
            const d = new Date(); d.setMonth(d.getMonth() - i);
            labels.push(d.toLocaleDateString('en', { month: 'short' }));
            const total = allSales.filter(s => {
                const sd = new Date(s.timestamp);
                return sd.getMonth() === d.getMonth() && sd.getFullYear() === d.getFullYear();
            }).reduce((sum, s) => sum + Number(s.total), 0);
            data.push(total);
        }
    }

    if (trendChartInstance) trendChartInstance.destroy();
    trendChartInstance = new Chart(trendCtx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{ label: 'Sales (KES)', data: data, borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.2)', fill: true, tension: 0.4 }]
        },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: '#2a3e5c' } }, x: { grid: { display: false } } } }
    });

    // --- Best Selling Chart ---
    const bestCtx = document.getElementById('bestSellingChart').getContext('2d');
    const productCount = {};
    allSales.forEach(s => {
        if (s.items) s.items.forEach(i => {
            productCount[i.name] = (productCount[i.name] || 0) + Number(i.qty);
        });
    });
    const topProducts = Object.entries(productCount).sort((a,b) => b[1] - a[1]).slice(0, 5);

    if (bestSellingChartInstance) bestSellingChartInstance.destroy();
    bestSellingChartInstance = new Chart(bestCtx, {
        type: 'bar',
        data: {
            labels: topProducts.map(t => t[0].length > 10 ? t[0].substring(0,10)+'...' : t[0]),
            datasets: [{ label: 'Units Sold', data: topProducts.map(t => t[1]), backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'] }]
        },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: '#2a3e5c' } }, x: { grid: { display: false } } } }
    });
};

// 7. Historical Report
window.generateReport = function() {
    const dateStr = document.getElementById('reportDatePicker').value;
    if (!dateStr) return;

    const selectedDate = new Date(dateStr).toDateString();
    const daySales = allSales.filter(s => new Date(s.timestamp).toDateString() === selectedDate && !s.revoked);
    const dayExp = allExpenses.filter(e => new Date(e.timestamp).toDateString() === selectedDate);
    const dayStock = allStockHistory.filter(h => new Date(h.timestamp).toDateString() === selectedDate);

    const totalSales = daySales.reduce((s, x) => s + Number(x.total), 0);
    const totalExp = dayExp.reduce((s, x) => s + Number(x.amount), 0);
    const profit = (totalSales * 0.2) - totalExp; // Rough profit

    document.getElementById('repSales').innerText = `KES ${totalSales.toFixed(2)}`;
    document.getElementById('repExpenses').innerText = `KES ${totalExp.toFixed(2)}`;
    document.getElementById('repProfit').innerText = `KES ${profit.toFixed(2)}`;
    document.getElementById('repReceived').innerText = dayStock.reduce((s, x) => s + Number(x.addedStock), 0);

    document.getElementById('reportResult').classList.remove('hidden');
};

// 8. Logout
window.logout = function() {
    if (refreshInterval) clearInterval(refreshInterval);
    document.getElementById('dashboardScreen').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('loginEmail').value = '';
    document.getElementById('loginSystemId').value = '';
    currentShopHash = "";
};
