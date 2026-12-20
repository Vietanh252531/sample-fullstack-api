const state = { token: localStorage.getItem("token") || "" };
const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", ...(state.token ? { authorization: `Bearer ${state.token}` } : {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

async function refresh() {
  if (!state.token) return;
  const q = encodeURIComponent($("search").value.trim());
  const [me, dashboard, list] = await Promise.all([
    api("/api/auth/me"), api("/api/dashboard"), api(`/api/items?pageSize=50&q=${q}`),
  ]);
  $("session").textContent = `${me.user.username} · ${me.user.role}`;
  $("metric-items").textContent = dashboard.totals.items;
  $("metric-stock").textContent = dashboard.totals.stock;
  $("metric-value").textContent = money.format(dashboard.totals.inventoryValue);
  $("metric-active").textContent = dashboard.totals.active;
  $("items").innerHTML = list.items.map((item) => `<tr><td><strong>${escapeHtml(item.name)}</strong></td><td>${escapeHtml(item.sku)}</td><td>${escapeHtml(item.category)}</td><td>${money.format(item.price)}</td><td>${item.stock}</td><td><span class="status ${item.status}">${item.status}</span></td></tr>`).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

$("login").addEventListener("click", async () => {
  try {
    const data = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ username: $("username").value, password: $("password").value }) });
    state.token = data.token;
    localStorage.setItem("token", state.token);
    $("message").textContent = "Signed in successfully.";
    await refresh();
  } catch (error) { $("message").textContent = error.message; }
});
let timer;
$("search").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => refresh().catch(() => {}), 250); });
refresh().catch(() => { localStorage.removeItem("token"); state.token = ""; });
