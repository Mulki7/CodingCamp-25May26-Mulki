/* =============================================
   Expense & Budget Visualizer — script.js
   ============================================= */

// ── Constants ──────────────────────────────────
const DEFAULT_CATEGORIES = ['Food', 'Transport', 'Fun'];
const LS_TRANSACTIONS    = 'ebv_transactions';
const LS_CATEGORIES      = 'ebv_categories';
const LS_THEME           = 'ebv_theme';

// Chart.js color palette (cycles if more categories added)
const CHART_COLORS = [
  '#4f46e5', '#7c3aed', '#db2777', '#ea580c',
  '#16a34a', '#0891b2', '#ca8a04', '#9333ea',
  '#e11d48', '#0284c7', '#15803d', '#b45309',
];

// ── State ──────────────────────────────────────
let transactions = [];
let categories   = [...DEFAULT_CATEGORIES];
let chartInstance = null;

// ── DOM References ─────────────────────────────
const form            = document.getElementById('transactionForm');
const itemNameInput   = document.getElementById('itemName');
const amountInput     = document.getElementById('amount');
const categorySelect  = document.getElementById('category');
const formError       = document.getElementById('formError');
const totalBalanceEl  = document.getElementById('totalBalance');
const transactionList = document.getElementById('transactionList');
const emptyState      = document.getElementById('emptyState');
const chartCanvas     = document.getElementById('spendingChart');
const chartEmpty      = document.getElementById('chartEmpty');
const newCategoryInput= document.getElementById('newCategory');
const addCategoryBtn  = document.getElementById('addCategoryBtn');
const categoryError   = document.getElementById('categoryError');
const monthlySummary  = document.getElementById('monthlySummary');
const monthlyEmpty    = document.getElementById('monthlyEmpty');
const toggleMonthly   = document.getElementById('toggleMonthly');
const themeToggle     = document.getElementById('themeToggle');

// ── Initialise ─────────────────────────────────
function init() {
  loadFromStorage();
  applyTheme();
  renderAll();
  attachEventListeners();
}

// ── Storage ────────────────────────────────────
function loadFromStorage() {
  const storedTx   = localStorage.getItem(LS_TRANSACTIONS);
  const storedCats = localStorage.getItem(LS_CATEGORIES);

  transactions = storedTx   ? JSON.parse(storedTx)   : [];
  const savedCats = storedCats ? JSON.parse(storedCats) : [];

  // Merge saved custom categories (avoid duplicates with defaults)
  savedCats.forEach(cat => {
    if (!categories.includes(cat)) categories.push(cat);
  });
}

function saveTransactions() {
  localStorage.setItem(LS_TRANSACTIONS, JSON.stringify(transactions));
}

function saveCategories() {
  // Only persist non-default categories
  const custom = categories.filter(c => !DEFAULT_CATEGORIES.includes(c));
  localStorage.setItem(LS_CATEGORIES, JSON.stringify(custom));
}

// ── Render All ─────────────────────────────────
function renderAll() {
  renderCategoryDropdown();
  renderTransactionList();
  renderBalance();
  renderChart();
  renderMonthlySummary();
}

// ── Category Dropdown ──────────────────────────
function renderCategoryDropdown() {
  const current = categorySelect.value;
  categorySelect.innerHTML = '';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    categorySelect.appendChild(opt);
  });
  // Restore previous selection if still valid
  if (categories.includes(current)) categorySelect.value = current;
}

// ── Transaction List ───────────────────────────
function renderTransactionList() {
  // Remove all items except the empty-state placeholder
  Array.from(transactionList.querySelectorAll('.transaction-item')).forEach(el => el.remove());

  if (transactions.length === 0) {
    emptyState.style.display = 'block';
    return;
  }
  emptyState.style.display = 'none';

  // Render newest first
  [...transactions].reverse().forEach(tx => {
    const li = document.createElement('li');
    li.className = 'transaction-item';
    li.dataset.id = tx.id;

    li.innerHTML = `
      <div class="transaction-info">
        <span class="transaction-name">${escapeHtml(tx.name)}</span>
        <span class="transaction-meta">${escapeHtml(tx.category)} · ${formatDate(tx.date)}</span>
      </div>
      <span class="transaction-amount">$${tx.amount.toFixed(2)}</span>
      <button class="btn-delete" data-id="${tx.id}" aria-label="Delete ${escapeHtml(tx.name)}">Delete</button>
    `;
    transactionList.appendChild(li);
  });
}

// ── Balance ────────────────────────────────────
function renderBalance() {
  const total = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  totalBalanceEl.textContent = `$${total.toFixed(2)}`;
}

// ── Pie Chart ──────────────────────────────────
function renderChart() {
  // Aggregate by category
  const totals = {};
  transactions.forEach(tx => {
    totals[tx.category] = (totals[tx.category] || 0) + tx.amount;
  });

  const labels = Object.keys(totals);
  const data   = Object.values(totals);

  if (labels.length === 0) {
    chartEmpty.style.display = 'block';
    chartCanvas.style.display = 'none';
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    return;
  }

  chartEmpty.style.display = 'none';
  chartCanvas.style.display = 'block';

  const colors = labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]);

  if (chartInstance) {
    chartInstance.data.labels = labels;
    chartInstance.data.datasets[0].data   = data;
    chartInstance.data.datasets[0].backgroundColor = colors;
    chartInstance.update();
  } else {
    chartInstance = new Chart(chartCanvas, {
      type: 'pie',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          borderWidth: 2,
          borderColor: getComputedStyle(document.body).getPropertyValue('--bg-card').trim() || '#fff',
        }],
      },
      options: {
        responsive: true,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: getComputedStyle(document.body).getPropertyValue('--text-primary').trim() || '#1e1e2e',
              padding: 14,
              font: { size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label: ctx => ` ${ctx.label}: $${ctx.parsed.toFixed(2)}`,
            },
          },
        },
      },
    });
  }
}

// ── Monthly Summary ────────────────────────────
function renderMonthlySummary() {
  // Group transactions by "Month YYYY"
  const groups = {};
  transactions.forEach(tx => {
    const key = getMonthKey(tx.date);
    if (!groups[key]) groups[key] = {};
    groups[key][tx.category] = (groups[key][tx.category] || 0) + tx.amount;
  });

  // Remove old month groups
  Array.from(monthlySummary.querySelectorAll('.month-group')).forEach(el => el.remove());

  const keys = Object.keys(groups).sort((a, b) => new Date(b) - new Date(a));

  if (keys.length === 0) {
    monthlyEmpty.style.display = 'block';
    return;
  }
  monthlyEmpty.style.display = 'none';

  keys.forEach(key => {
    const catData = groups[key];
    const total   = Object.values(catData).reduce((s, v) => s + v, 0);

    const div = document.createElement('div');
    div.className = 'month-group';

    const catRows = Object.entries(catData)
      .map(([cat, amt]) => `
        <div class="month-cat-row">
          <span>${escapeHtml(cat)}</span>
          <span>$${amt.toFixed(2)}</span>
        </div>`)
      .join('');

    div.innerHTML = `
      <div class="month-title">
        <span>${key}</span>
        <span>$${total.toFixed(2)}</span>
      </div>
      <div class="month-categories">${catRows}</div>
    `;
    monthlySummary.appendChild(div);
  });
}

// ── Event Listeners ────────────────────────────
function attachEventListeners() {

  // Add Transaction
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name   = itemNameInput.value.trim();
    const amount = parseFloat(amountInput.value);
    const cat    = categorySelect.value;

    // Validation
    if (!name || isNaN(amount) || amount <= 0 || !cat) {
      formError.textContent = 'Please fill in all fields with valid values.';
      return;
    }
    formError.textContent = '';

    const tx = {
      id:       Date.now().toString(),
      name,
      amount,
      category: cat,
      date:     new Date().toISOString(),
    };

    transactions.push(tx);
    saveTransactions();
    renderAll();

    // Clear form
    itemNameInput.value = '';
    amountInput.value   = '';
    categorySelect.value = categories[0];
    itemNameInput.focus();
  });

  // Delete Transaction (event delegation)
  transactionList.addEventListener('click', e => {
    if (e.target.classList.contains('btn-delete')) {
      const id = e.target.dataset.id;
      transactions = transactions.filter(tx => tx.id !== id);
      saveTransactions();
      renderAll();
    }
  });

  // Add Custom Category
  addCategoryBtn.addEventListener('click', () => {
    const val = newCategoryInput.value.trim();
    if (!val) {
      categoryError.textContent = 'Category name cannot be empty.';
      return;
    }
    if (categories.map(c => c.toLowerCase()).includes(val.toLowerCase())) {
      categoryError.textContent = 'Category already exists.';
      return;
    }
    categoryError.textContent = '';
    categories.push(val);
    saveCategories();
    renderCategoryDropdown();
    categorySelect.value = val;
    newCategoryInput.value = '';
    newCategoryInput.focus();
  });

  // Allow Enter key in custom category input
  newCategoryInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addCategoryBtn.click(); }
  });

  // Toggle Monthly Summary
  toggleMonthly.addEventListener('click', () => {
    const isHidden = monthlySummary.classList.toggle('hidden');
    toggleMonthly.textContent = isHidden ? 'Show' : 'Hide';
  });

  // Dark / Light Mode Toggle
  themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('dark');
    const isDark = document.body.classList.contains('dark');
    themeToggle.textContent = isDark ? '☀️' : '🌙';
    localStorage.setItem(LS_THEME, isDark ? 'dark' : 'light');
    // Re-render chart so legend colors update
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    renderChart();
  });
}

// ── Theme ──────────────────────────────────────
function applyTheme() {
  const saved = localStorage.getItem(LS_THEME);
  if (saved === 'dark') {
    document.body.classList.add('dark');
    themeToggle.textContent = '☀️';
  } else {
    themeToggle.textContent = '🌙';
  }
}

// ── Helpers ────────────────────────────────────
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getMonthKey(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// ── Boot ───────────────────────────────────────
init();
