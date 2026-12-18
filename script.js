// ============================================================
// Script toko TEKO TUKU (index, produk, tentang)
// Pengaturan & nomor WhatsApp dari products-data.js; produk dari Google Sheets (lewat Apps Script)
// ============================================================
const DATA = window.TEKO_DATA || {};
const WHATSAPP_NUMBER = String(DATA.whatsapp || "6281393332644").replace(/\D/g, "");

/* ---------- Penyimpanan aman (tidak crash jika diblokir / rusak) ---------- */
function readStore(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { return fallback; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* abaikan */ }
}

/* ---------- Data produk (dari Google Sheets atau data contoh) ---------- */
const SHEET_CACHE_KEY = "tekoSheetCache";
let products = [];
let loadState = "ready"; // "loading" | "ready" | "error"

function slugify(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function parsePrice(v) {
  let s = String(v ?? "").trim().replace(/[,.]\d{1,2}$/, ""); // buang desimal seperti ,00
  const digits = s.replace(/\D/g, "");
  return digits ? Number(digits) : NaN;
}
function normalizeImage(v) {
  const s = String(v ?? "").trim();
  if (!s || /^(javascript|data|vbscript):/i.test(s)) return "";
  // Link Google Drive -> link gambar langsung
  const m = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]+)/);
  if (m) return "https://drive.google.com/thumbnail?id=" + m[1] + "&sz=w800";
  return s;
}
function imgsOf(p) {
  const raw = p && p.images && p.images.join ? p.images.join("|") : (p && p.image);
  return String(raw || "").split("|").map(normalizeImage).filter(Boolean).slice(0, 3);
}
function normalizeList(list) {
  const used = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach(p => {
    const name = String((p && p.name) || "").trim();
    const price = Number(p && p.price);
    if (!name || !Number.isFinite(price)) return;
    let id = String((p && p.id) || slugify(name) || "produk");
    let base = id, n = 2;
    while (used.has(id)) id = base + "-" + n++;
    used.add(id);
    out.push({
      id, name, price,
      category: String((p && p.category) || "").trim(),
      images: imgsOf(p), image: imgsOf(p)[0] || "",
      description: String((p && p.description) || "").trim(),
      soldOut: !!(p && p.soldOut)
    });
  });
  return out;
}

/* ---------- Membaca Google Sheets (CSV) ---------- */
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); f = ""; rows.push(row); row = [];
    } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}
const HEADER_ALIASES = {
  id: ["id", "kode"],
  name: ["nama", "name", "produk", "nama produk"],
  price: ["harga", "price"],
  category: ["kategori", "category"],
  image: ["gambar", "image", "foto"],
  description: ["deskripsi", "description", "keterangan"],
  visible: ["tampil", "aktif", "visible"],
  stock: ["stok", "stock"]
};
function parseSheet(text) {
  if (/^\s*</.test(text)) throw new Error("Bukan CSV (mungkin sheet belum dipublikasikan)");
  const rows = parseCSV(text);
  if (!rows.length) return [];
  const header = rows[0].map(h => h.trim().toLowerCase());
  const col = {};
  Object.keys(HEADER_ALIASES).forEach(k => {
    const i = header.findIndex(h => HEADER_ALIASES[k].includes(h));
    if (i >= 0) col[k] = i;
  });
  if (col.name === undefined || col.price === undefined) throw new Error("Kolom 'nama' dan 'harga' tidak ditemukan");
  const get = (r, k) => (col[k] === undefined ? "" : String(r[col[k]] ?? "").trim());
  const HIDE = ["tidak", "no", "n", "false", "0", "sembunyi", "hide", "nonaktif"];
  const SOLD = ["0", "habis", "kosong", "sold out", "soldout"];
  const list = [];
  rows.slice(1).forEach(r => {
    if (HIDE.includes(get(r, "visible").toLowerCase())) return;
    const price = parsePrice(get(r, "price"));
    if (!get(r, "name") || !Number.isFinite(price)) return;
    list.push({
      id: get(r, "id"), name: get(r, "name"), price,
      category: get(r, "category"), image: get(r, "image"), description: get(r, "description"),
      soldOut: SOLD.includes(get(r, "stock").toLowerCase())
    });
  });
  return normalizeList(list);
}
async function fetchText(url) {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
  try {
    const res = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.text();
  } finally { if (timer) clearTimeout(timer); }
}
async function fetchSheet(url) {
  return parseSheet(await fetchText(url));
}
// Web app Google Apps Script (dipakai juga oleh admin.html)
async function fetchApi(url) {
  const data = JSON.parse(await fetchText(url + (url.includes("?") ? "&" : "?") + "action=products"));
  if (!data || !data.ok || !Array.isArray(data.products)) throw new Error("Respons API tidak valid");
  return normalizeList(data.products);
}
// Coba API dulu (selalu terbaru), lalu CSV Google Sheets sebagai cadangan
async function fetchFresh(apiUrl, sheetUrl) {
  const tries = [];
  if (apiUrl) tries.push(() => fetchApi(apiUrl));
  if (sheetUrl) tries.push(() => fetchSheet(sheetUrl));
  let lastErr = new Error("Tidak ada sumber data");
  for (const t of tries) { try { return await t(); } catch (e) { lastErr = e; } }
  throw lastErr;
}

/* ---------- Keranjang (id produk berupa teks) ---------- */
let cart = [];
function loadCart() {
  const raw = readStore("tekoCart", []);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(x => ({ id: String(x && x.id), qty: Math.floor(Number(x && x.qty)) }))
    .filter(x => x.qty > 0 && products.some(p => p.id === x.id));
}

const rupiah = n => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
const rupiahText = n => rupiah(n).replace(/\u00a0/g, " ");

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- WhatsApp ---------- */
function waLink(text) {
  return "https://wa.me/" + WHATSAPP_NUMBER + (text ? "?text=" + encodeURIComponent(text) : "");
}
function setupWhatsAppLinks() {
  const local = "0" + WHATSAPP_NUMBER.replace(/^62/, "");
  const pretty = local.replace(/^(\d{4})(\d{4})(\d+)$/, "$1 $2 $3");
  document.querySelectorAll("[data-wa]").forEach(a => {
    a.href = waLink(a.dataset.wa || "Halo TEKO TUKU, saya ingin bertanya.");
    a.target = "_blank";
    a.rel = "noopener";
  });
  document.querySelectorAll("[data-wa-number]").forEach(el => { el.textContent = pretty; });
}

/* ---------- Kategori & produk ---------- */
function allCategories() {
  return [...new Set(products.map(p => p.category).filter(Boolean))];
}
function renderCategoryFilters() {
  const values = allCategories();
  document.querySelectorAll("#category-filter").forEach(sel => {
    const current = sel.value || "Semua";
    sel.innerHTML = '<option value="Semua">Semua kategori</option>' +
      values.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    sel.value = current === "Semua" || values.includes(current) ? current : "Semua";
  });
}
const ICONS = {
  ram: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>',
  drive: '<path d="M22 12H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M6 16h.01M10 16h.01"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><path d="M12 20h.01"/>',
  plug: '<path d="M12 22v-5M9 8V2M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  keyboard: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/>',
  laptop: '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>'
};
// Mengembalikan ikon SVG garis tipis sesuai kategori
function emojiFor(cat) {
  const c = String(cat || "").toLowerCase();
  const map = [["ram", "ram"], ["ssd", "drive"], ["storage", "drive"], ["disk", "drive"], ["printer", "printer"], ["router", "wifi"], ["network", "wifi"], ["wifi", "wifi"], ["mouse", "mouse"], ["keyboard", "keyboard"], ["laptop", "laptop"], ["monitor", "monitor"], ["kabel", "plug"], ["aksesoris", "plug"], ["adaptor", "plug"]];
  const hit = map.find(m => c.includes(m[0]));
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[hit ? hit[1] : "monitor"]}</svg>`;
}
function placeholderHtml(cat) { return `<span class="product-placeholder">${emojiFor(cat)}</span>`; }
function renderCategoryTiles() {
  const box = document.getElementById("category-tiles"); if (!box) return;
  const cats = allCategories();
  document.getElementById("category-section")?.classList.toggle("hidden", !cats.length);
  box.innerHTML = cats.map(c => `<a class="cat-tile" href="produk.html#kategori=${encodeURIComponent(c)}"><span class="cat-emoji">${emojiFor(c)}</span><b>${escapeHtml(c)}</b><small>${products.filter(p => p.category === c).length} produk</small></a>`).join("");
}
let urlApplied = false;
function applyUrlFilters() {
  const m = location.hash.match(/^#kategori=(.+)$/);
  const q = new URLSearchParams(location.search).get("q");
  const sel = document.getElementById("category-filter");
  if (m && sel) { let v = m[1]; try { v = decodeURIComponent(v); } catch (e) { /* abaikan */ } if ([...sel.options].some(o => o.value === v)) sel.value = v; }
  const si = document.getElementById("search-input");
  if (q && si) si.value = q;
}
function imgFail(img) {
  const s = document.createElement("span");
  s.className = "product-placeholder";
  s.innerHTML = emojiFor(img.dataset.cat);
  img.replaceWith(s);
}
function renderProducts() {
  const grid = document.getElementById("product-grid");
  if (!grid) return;
  if (loadState === "loading") { grid.innerHTML = '<div class="empty-state">Memuat produk…</div>'; return; }
  if (loadState === "error") {
    grid.innerHTML = `<div class="empty-state">Produk belum bisa dimuat. Periksa koneksi internet lalu muat ulang, atau <a href="${waLink("Halo TEKO TUKU, saya ingin menanyakan produk.")}" target="_blank" rel="noopener"><b>hubungi kami lewat WhatsApp</b></a>.</div>`;
    return;
  }
  const q = (document.getElementById("search-input")?.value || "").toLowerCase().trim();
  const cat = document.getElementById("category-filter")?.value || "Semua";
  let list = products.filter(p => p.name.toLowerCase().includes(q) && (cat === "Semua" || p.category === cat));
  const limit = Number(grid.dataset.limit) || 0;
  if (limit) list = list.slice(0, limit);
  grid.innerHTML = list.length ? list.map(p => `
    <article class="product-card${p.soldOut ? " is-sold" : ""}">
      <button type="button" class="product-open" data-open="${escapeHtml(p.id)}" aria-label="Lihat detail ${escapeHtml(p.name)}">
        <span class="product-image">${p.image
          ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" referrerpolicy="no-referrer" data-cat="${escapeHtml(p.category)}" onerror="imgFail(this)">`
          : placeholderHtml(p.category)}${p.soldOut ? '<span class="sold-badge">Stok habis</span>' : ""}</span>
        <span class="product-info">
          <span class="product-category">${escapeHtml(p.category)}</span>
          <span class="product-name">${escapeHtml(p.name)}</span>
          <span class="price">${rupiah(p.price)}</span>
        </span>
      </button>
      <div class="product-buy"><button type="button" class="add-btn" data-add="${escapeHtml(p.id)}"${p.soldOut ? " disabled" : ""}>${p.soldOut ? "Stok habis" : "+ Keranjang"}</button></div>
    </article>`).join("") : '<div class="empty-state">Produk tidak ditemukan.</div>';
}
document.getElementById("product-grid")?.addEventListener("click", e => {
  const open = e.target.closest("[data-open]");
  if (open) { openProduct(open.dataset.open); return; }
  const add = e.target.closest("[data-add]");
  if (add && !add.disabled) addToCart(add.dataset.add);
});

/* ---------- Keranjang ---------- */
function saveCart() { writeStore("tekoCart", cart); renderCart(); }
function addToCart(id) {
  const p = products.find(x => x.id === id); if (!p || p.soldOut) return;
  const item = cart.find(x => x.id === id);
  item ? item.qty++ : cart.push({ id: p.id, qty: 1 });
  saveCart();
  showToast("Produk ditambahkan ke keranjang");
}
function changeQty(id, d) {
  const x = cart.find(y => y.id === id); if (!x) return;
  x.qty += d;
  if (x.qty <= 0) cart = cart.filter(y => y.id !== id);
  saveCart();
}
function removeFromCart(id) {
  const p = products.find(x => x.id === id);
  cart = cart.filter(x => x.id !== id);
  saveCart();
  showToast(p ? `${p.name} dihapus dari keranjang` : "Produk dihapus dari keranjang");
}
function renderCart() {
  const count = cart.reduce((s, x) => s + x.qty, 0);
  const countEl = document.getElementById("cart-count");
  if (countEl) countEl.textContent = count;
  const items = document.getElementById("cart-items");
  if (!items) return;
  items.innerHTML = cart.length ? cart.map(x => {
    const p = products.find(y => y.id === x.id); if (!p) return "";
    const id = escapeHtml(x.id);
    return `<div class="cart-row"><div><b>${escapeHtml(p.name)}</b><small>${rupiah(p.price)} × ${x.qty}</small><div class="qty-controls"><button type="button" data-cart-action="qty-down" data-id="${id}" aria-label="Kurangi jumlah">−</button>${x.qty}<button type="button" data-cart-action="qty-up" data-id="${id}" aria-label="Tambah jumlah">+</button></div></div><div class="cart-row-right"><b>${rupiah(p.price * x.qty)}</b><button type="button" class="remove-btn" data-cart-action="remove" data-id="${id}" aria-label="Hapus ${escapeHtml(p.name)}">Hapus</button></div></div>`;
  }).join("") : '<p class="empty-state">Keranjang masih kosong.</p>';
  const total = cart.reduce((s, x) => { const p = products.find(y => y.id === x.id); return s + (p ? p.price * x.qty : 0); }, 0);
  const totalEl = document.getElementById("cart-total");
  if (totalEl) totalEl.textContent = rupiah(total);
}
function setCartOpen(open) {
  const panel = document.getElementById("cart-panel"); if (!panel) return;
  panel.classList.toggle("hidden", !open);
  document.querySelectorAll(".cart-button").forEach(b => b.setAttribute("aria-expanded", String(open)));
}
function closeCart() { setCartOpen(false); }
function toggleCart() {
  const panel = document.getElementById("cart-panel"); if (!panel) return;
  setCartOpen(panel.classList.contains("hidden"));
  renderCart();
}
function checkoutWhatsApp() {
  if (!cart.length) { showToast("Keranjang masih kosong"); return; }
  const lines = cart.map(x => {
    const p = products.find(y => y.id === x.id);
    return p ? `- ${p.name} (${x.qty} x ${rupiahText(p.price)}) = ${rupiahText(p.price * x.qty)}` : "";
  }).filter(Boolean);
  const total = cart.reduce((s, x) => s + (products.find(p => p.id === x.id)?.price || 0) * x.qty, 0);
  const text = `Halo TEKO TUKU, saya ingin memesan:\n${lines.join("\n")}\n\nTotal: ${rupiahText(total)}`;
  window.open(waLink(text), "_blank", "noopener");
}
document.getElementById("cart-items")?.addEventListener("click", e => {
  const btn = e.target.closest("button[data-cart-action]"); if (!btn) return;
  const id = btn.dataset.id;
  if (btn.dataset.cartAction === "remove") removeFromCart(id);
  if (btn.dataset.cartAction === "qty-up") changeQty(id, 1);
  if (btn.dataset.cartAction === "qty-down") changeQty(id, -1);
});
// Sinkronkan keranjang antar tab
window.addEventListener("storage", e => {
  if (e.key === "tekoCart") { cart = loadCart(); renderCart(); }
});

/* ---------- Modal detail produk ---------- */
let lastFocus = null;
let galList = [], galIdx = 0;
function openProduct(id) {
  const p = products.find(x => x.id === id); if (!p) return;
  const modal = document.getElementById("product-modal"); if (!modal) return;
  lastFocus = document.activeElement;
  const imageEl = document.getElementById("detail-image");
  const gal = p.images && p.images.length ? p.images : (p.image ? [p.image] : []);
  galList = gal.slice(); galIdx = 0;
  imageEl.classList.toggle("multi", gal.length > 1);
  modal.classList.toggle("multi", gal.length > 1);
  const thumbsInner = gal.length > 1 ? gal.map((u, i) => `<button type="button" class="detail-thumb${i ? "" : " on"}" data-i="${i}" aria-label="Foto ${i + 1}"><img src="${escapeHtml(u)}" alt="" referrerpolicy="no-referrer"></button>`).join("") : "";
  imageEl.innerHTML = gal.length
    ? `<div class="gal-stage"><img class="detail-main" src="${escapeHtml(gal[0])}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" data-cat="${escapeHtml(p.category)}" onerror="imgFail(this)" draggable="false">` +
      (gal.length > 1 ? `<button type="button" class="gal-nav prev" aria-label="Foto sebelumnya">‹</button><button type="button" class="gal-nav next" aria-label="Foto berikutnya">›</button><span class="gal-count">1 / ${gal.length}</span>` : "") +
      `</div>` + (gal.length > 1 ? `<div class="detail-thumbs t-mobile">${thumbsInner}</div>` : "")
    : placeholderHtml(p.category);
  const bodyEl = modal.querySelector(".detail-body");
  bodyEl.querySelectorAll(".t-desk").forEach(x => x.remove());
  if (gal.length > 1) { const d = document.createElement("div"); d.className = "detail-thumbs t-desk"; d.innerHTML = thumbsInner; bodyEl.insertBefore(d, document.getElementById("detail-add")); }
  document.getElementById("detail-category").textContent = p.category;
  document.getElementById("detail-name").textContent = p.name;
  document.getElementById("detail-price").textContent = rupiah(p.price);
  document.getElementById("detail-description").textContent = p.description || "Deskripsi belum tersedia.";
  const addBtn = document.getElementById("detail-add");
  addBtn.disabled = p.soldOut;
  addBtn.textContent = p.soldOut ? "Stok habis" : "+ Keranjang";
  addBtn.onclick = ev => { ev.stopPropagation(); addToCart(p.id); };
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  document.getElementById("detail-close").focus();
}
function closeProduct() {
  const modal = document.getElementById("product-modal"); if (!modal) return;
  if (modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  document.body.style.overflow = "";
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  lastFocus = null;
}
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { closeProduct(); closeCart(); }
  if (e.key === "Tab") {
    const modal = document.getElementById("product-modal");
    if (modal && !modal.classList.contains("hidden")) {
      const f = [...modal.querySelectorAll("button")];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }
});

/* ---------- Menu mobile ---------- */
function toggleMenu() {
  const nav = document.getElementById("main-nav"); if (!nav) return;
  const open = nav.classList.toggle("open");
  document.querySelectorAll(".menu-toggle").forEach(b => {
    b.setAttribute("aria-expanded", String(open));
    b.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
    b.textContent = open ? "✕" : "☰";
  });
}

/* ---------- Kritik & saran (dikirim lewat WhatsApp) ---------- */
function submitFeedback(e) {
  e.preventDefault();
  const form = e.target;
  const name = document.getElementById("feedback-name").value.trim();
  const email = document.getElementById("feedback-email").value.trim();
  const message = document.getElementById("feedback-message").value.trim();
  if (!name || !message) return;
  const text = ["Kritik & Saran TEKO TUKU", "Nama: " + name, "Email: " + (email || "-"), "", message].join("\n");
  window.open(waLink(text), "_blank", "noopener");
  const success = document.getElementById("feedback-success");
  if (success) success.classList.remove("hidden");
  form.reset();
  showToast("WhatsApp dibuka. Tekan kirim di sana ya.");
}

/* ---------- Toast ---------- */
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toast"); if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}

/* ---------- Galeri foto di modal produk: tombol, thumbnail, geser (swipe), panah keyboard ---------- */
function showGal(i, dir) {
  const n = galList.length; if (n < 2) return;
  galIdx = (i + n) % n;
  const wrap = document.getElementById("detail-image"); if (!wrap) return;
  const m = wrap.querySelector(".detail-main"); if (!m) return;
  m.src = galList[galIdx];
  m.classList.remove("from-l", "from-r"); void m.offsetWidth;
  if (dir) m.classList.add(dir > 0 ? "from-r" : "from-l");
  document.querySelectorAll("#product-modal .detail-thumb").forEach(x => {
    const on = +x.dataset.i === galIdx;
    x.classList.toggle("on", on);
    if (on && x.offsetParent && x.scrollIntoView) x.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  });
  const c = wrap.querySelector(".gal-count"); if (c) c.textContent = (galIdx + 1) + " / " + n;
}
(function () {
  const wrap = document.getElementById("detail-image"); if (!wrap) return;
  const mod = document.getElementById("product-modal");
  mod.addEventListener("click", e => {
    const t = e.target.closest(".detail-thumb");
    if (t) return showGal(+t.dataset.i, +t.dataset.i > galIdx ? 1 : -1);
    if (e.target.closest(".gal-nav.prev")) showGal(galIdx - 1, -1);
    else if (e.target.closest(".gal-nav.next")) showGal(galIdx + 1, 1);
  });
  let x0 = 0, y0 = 0, on = false;
  wrap.addEventListener("touchstart", e => {
    if (!e.target.closest(".gal-stage") || e.touches.length !== 1) { on = false; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; on = true;
  }, { passive: true });
  wrap.addEventListener("touchend", e => {
    if (!on) return; on = false;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) showGal(galIdx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener("keydown", e => {
    const modal = document.getElementById("product-modal");
    if (!modal || modal.classList.contains("hidden")) return;
    if (e.key === "ArrowLeft") showGal(galIdx - 1, -1);
    else if (e.key === "ArrowRight") showGal(galIdx + 1, 1);
  });
})();

/* ---------- Animasi muncul saat scroll (halaman depan) ---------- */
(function () {
  if (!("IntersectionObserver" in window) || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
  const els = document.querySelectorAll(".home .section-heading, .home .cat-grid, .home #product-grid, .home .steps-grid, .home .cta-band, .home .bento");
  if (!els.length) return;
  const io = new IntersectionObserver(list => list.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: 0.1 });
  els.forEach(el => { el.classList.add("reveal"); io.observe(el); });
})();

/* ---------- Mulai ---------- */
function setProducts(list) {
  products = list;
  loadState = "ready";
  cart = loadCart();
  renderCategoryFilters();
  if (!urlApplied) { applyUrlFilters(); urlApplied = true; }
  renderCategoryTiles();
  renderProducts();
  renderCart();
}
async function init() {
  document.getElementById("year")?.append(new Date().getFullYear());
  setupWhatsAppLinks();
  const apiUrl = String(DATA.apiUrl || "").trim();
  const sheetUrl = String(DATA.sheetUrl || "").trim();
  if (!apiUrl && !sheetUrl) { setProducts(normalizeList(DATA.products)); return; } // data contoh
  // Pakai salinan terakhir yang berhasil dimuat (agar cepat & tetap jalan saat offline)
  const cached = readStore(SHEET_CACHE_KEY, null);
  const hasCache = !!(cached && Array.isArray(cached.products));
  if (hasCache) setProducts(normalizeList(cached.products));
  else { loadState = "loading"; renderProducts(); renderCart(); }
  try {
    const fresh = await fetchFresh(apiUrl, sheetUrl);
    writeStore(SHEET_CACHE_KEY, { time: Date.now(), products: fresh });
    setProducts(fresh);
  } catch (e) {
    if (!hasCache) { loadState = "error"; renderProducts(); }
  }
}
init();
