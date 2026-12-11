// ---------- Constants ----------
const STORAGE_KEY = 'transactions';
const THEME_KEY = 'theme';
const API_URL = 'https://open.er-api.com/v6/latest/INR';

const CATEGORIES = {
  income: ['Salary', 'Pocket money', 'Scholarship', 'Freelance', 'Other'],
  expense: ['Food', 'Travel', 'Rent', 'Education', 'Shopping', 'Entertainment', 'Other'],
};

// ---------- DOM helpers and elements ----------
const $ = (selector) => document.querySelector(selector);

const form = $('#transaction-form');
const { description, amount, type, category, date } = form.elements;
const fields = [description, amount, type, category, date];

const submitBtn = $('#submit-btn');
const cancelBtn = $('#cancel-btn');
const filterSelect = $('#filter');
const list = $('#transaction-list');
const template = $('#transaction-template');
const themeToggle = $('#theme-toggle');
const currencySelect = $('#currency');
const convertedText = $('#converted');

// ---------- Storage ----------
// localStorage can throw (blocked or full) and saved text can be damaged
const loadTransactions = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

const save = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('Could not save data:', error);
  }
};

// ---------- App state ----------
let transactions = loadTransactions();
let editingId = null; // id of the transaction being edited, or null when adding

// ---------- Helpers ----------
const formatMoney = (value, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(value);

// Today's date as YYYY-MM-DD in the user's own time zone
const today = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

// Add up in paise (whole numbers) to avoid errors like 0.1 + 0.2
const sumByType = (wantedType) =>
  transactions
    .filter((item) => item.type === wantedType)
    .reduce((total, item) => total + Math.round(item.amount * 100), 0) / 100;

const getBalance = () =>
  Math.round((sumByType('income') - sumByType('expense')) * 100) / 100;

// ---------- Rendering ----------
const renderSummary = () => {
  const balance = getBalance();

  $('#total-income').textContent = formatMoney(sumByType('income'));
  $('#total-expense').textContent = formatMoney(sumByType('expense'));
  $('#balance').textContent = formatMoney(balance);
  $('#balance').classList.toggle('expense', balance < 0);
};

const createListItem = ({ id, description: title, amount: value, type: kind, category: group, date: day }) => {
  const item = template.content.firstElementChild.cloneNode(true);
  const sign = kind === 'income' ? '+' : '−';
  const amountText = item.querySelector('.amount');

  item.dataset.id = id;
  item.classList.add(`is-${kind}`);
  // textContent (not innerHTML) so user input is never run as HTML
  item.querySelector('.title').textContent = title;
  item.querySelector('.meta').textContent = `${group} · ${day} · ${kind === 'income' ? 'Income' : 'Expense'}`;
  amountText.textContent = `${sign}${formatMoney(value)}`;
  amountText.classList.add(kind);
  item.querySelector('[data-action="edit"]').setAttribute('aria-label', `Edit ${title}`);
  item.querySelector('[data-action="delete"]').setAttribute('aria-label', `Delete ${title}`);

  return item;
};

const renderList = () => {
  const filter = filterSelect.value;
  const visible = transactions
    .filter((item) => filter === 'all' || item.type === filter)
    .sort((a, b) => b.date.localeCompare(a.date)); // newest first

  list.replaceChildren(...visible.map(createListItem));

  const emptyState = $('#empty-state');
  emptyState.hidden = visible.length > 0;
  emptyState.textContent = transactions.length === 0
    ? 'No transactions yet. Add your first one to get started!'
    : 'No transactions match this filter.';
};

const renderChart = () => {
  const totals = transactions
    .filter((item) => item.type === 'expense')
    .reduce((result, { category: name, amount: value }) => {
      result[name] = (result[name] || 0) + value;
      return result;
    }, {});

  const entries = Object.entries(totals).sort(([, a], [, b]) => b - a);
  const total = sumByType('expense');

  const rows = entries.map(([name, value]) => {
    const percent = Math.round((value / total) * 100);
    const row = document.createElement('li');
    row.innerHTML = `
      <div class="chart-label"><span></span><span></span></div>
      <div class="bar" aria-hidden="true"><div class="bar-fill"></div></div>`;

    const [nameText, valueText] = row.querySelectorAll('span');
    nameText.textContent = name;
    valueText.textContent = `${formatMoney(value)} (${percent}%)`;
    row.querySelector('.bar-fill').style.width = `${percent}%`;
    return row;
  });

  $('#chart').replaceChildren(...rows);
  $('#chart-empty').hidden = entries.length > 0;
};

const render = () => {
  renderSummary();
  renderList();
  renderChart();
  convertedText.textContent = ''; // the old converted value is now out of date
};

const saveAndRender = () => {
  save(STORAGE_KEY, JSON.stringify(transactions));
  render();
};

// ---------- Validation ----------
const getError = (field) => {
  const value = field.value.trim();

  switch (field.name) {
    case 'description':
      return value ? '' : 'Please enter a description.';
    case 'amount': {
      if (!value) return 'Please enter an amount.';
      const number = Number(value);
      if (number <= 0) return 'Amount must be greater than 0.';
      return Math.round(number * 100) / 100 === number ? '' : 'Use at most 2 decimal places.';
    }
    case 'type':
      return value ? '' : 'Please choose Income or Expense.';
    case 'category':
      return value ? '' : 'Please choose a category.';
    case 'date':
      return value ? '' : 'Please pick a valid date.';
    default:
      return '';
  }
};

const showError = (field, message) => {
  $(`#${field.id}-error`).textContent = message;
  field.setAttribute('aria-invalid', String(Boolean(message)));
};

const validateForm = () => {
  fields.forEach((field) => showError(field, getError(field)));
  const firstInvalid = fields.find((field) => getError(field));
  firstInvalid?.focus();
  return !firstInvalid;
};

// ---------- Form actions ----------
const fillCategories = (kind, selected = '') => {
  const names = CATEGORIES[kind] ?? [];
  const placeholder = new Option(names.length ? 'Select category' : 'Select type first', '');

  category.replaceChildren(placeholder, ...names.map((name) => new Option(name, name)));
  category.value = selected;
};

const resetForm = () => {
  form.reset();
  editingId = null;
  fillCategories('');
  fields.forEach((field) => showError(field, ''));
  date.value = today();
  $('#form-title').textContent = 'Add transaction';
  submitBtn.textContent = 'Add transaction';
  cancelBtn.hidden = true;
};

const startEdit = (id) => {
  const item = transactions.find((entry) => entry.id === id);
  if (!item) return;

  resetForm();
  editingId = id;
  description.value = item.description;
  amount.value = item.amount;
  type.value = item.type;
  fillCategories(item.type, item.category);
  date.value = item.date;

  $('#form-title').textContent = 'Edit transaction';
  submitBtn.textContent = 'Save changes';
  cancelBtn.hidden = false;
  description.focus();
};

const handleSubmit = (event) => {
  event.preventDefault();
  if (!validateForm()) return;

  const entry = {
    id: editingId ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    description: description.value.trim(),
    amount: Number(amount.value),
    type: type.value,
    category: category.value,
    date: date.value,
  };

  transactions = editingId
    ? transactions.map((item) => (item.id === editingId ? entry : item))
    : [...transactions, entry];

  resetForm();
  saveAndRender();
};

const deleteTransaction = (id) => {
  transactions = transactions.filter((item) => item.id !== id);
  if (id === editingId) resetForm();
  saveAndRender();
};

// One listener on the list handles every Edit and Delete button (event delegation)
const handleListClick = ({ target }) => {
  const button = target.closest('button[data-action]');
  if (!button) return;

  const { id } = button.closest('li').dataset;
  if (button.dataset.action === 'edit') startEdit(id);
  else deleteTransaction(id);
};

// ---------- CSV export ----------
const toCsvCell = (value) => {
  let text = String(value);
  // Stop spreadsheet apps from treating user text as a formula
  if (typeof value === 'string' && /^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

const exportCsv = () => {
  if (transactions.length === 0) {
    alert('There are no transactions to export.');
    return;
  }

  const header = ['Date', 'Description', 'Type', 'Category', 'Amount'];
  const rows = transactions.map((item) =>
    [item.date, item.description, item.type, item.category, item.amount]);
  const csv = [header, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\n');

  // The ﻿ mark helps Excel read non-English characters correctly
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'transactions.csv';
  link.click();
  URL.revokeObjectURL(url);
};

// ---------- Currency conversion ----------
const convertBalance = async () => {
  const currency = currencySelect.value;
  convertedText.textContent = 'Fetching the latest rate…';

  try {
    const response = await fetch(API_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const { rates } = await response.json();
    const rate = rates?.[currency];
    if (!rate) throw new Error('Rate not available');

    convertedText.textContent = formatMoney(getBalance() * rate, currency);
  } catch (error) {
    console.error(error);
    convertedText.textContent = 'Could not get the exchange rate. Check your internet and try again.';
  }
};

// ---------- Theme ----------
const applyTheme = (theme) => {
  const isDark = theme === 'dark';
  document.body.classList.toggle('dark', isDark);
  themeToggle.textContent = isDark ? 'Light mode' : 'Dark mode';
  themeToggle.setAttribute('aria-pressed', String(isDark));
};

const toggleTheme = () => {
  const theme = document.body.classList.contains('dark') ? 'light' : 'dark';
  applyTheme(theme);
  save(THEME_KEY, theme);
};

const loadTheme = () => {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
};

// ---------- Event listeners ----------
form.addEventListener('submit', handleSubmit);
cancelBtn.addEventListener('click', resetForm);
type.addEventListener('change', () => fillCategories(type.value));
list.addEventListener('click', handleListClick);
filterSelect.addEventListener('change', renderList);
$('#export-btn').addEventListener('click', exportCsv);
$('#convert-btn').addEventListener('click', convertBalance);
currencySelect.addEventListener('change', () => { convertedText.textContent = ''; });
themeToggle.addEventListener('click', toggleTheme);

// Clear a field's error as soon as the user fixes it
fields.forEach((field) => {
  field.addEventListener('input', () => {
    if (field.getAttribute('aria-invalid') === 'true') showError(field, getError(field));
  });
});

// ---------- Start ----------
applyTheme(loadTheme());
resetForm();
render();
