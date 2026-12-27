// ============================================================
// Admin TEKO TUKU
// Terhubung ke Google Sheets lewat Apps Script.
// Alamat Web App (apiUrl) diatur di products-data.js.
// Password diperiksa oleh Apps Script.
// ============================================================

const DATA = window.TEKO_DATA || {};

const API = String(
    DATA.apiUrl ||
    "AKfycbwvKIcgFSc_A9pAIi21uDHmkBzGRxp3ZAj9d5iLAVA4Bwt8xjAFhqMdr6K1p7V_2jGdgg"
).trim();

const TOKEN_KEY = "tekoAdminToken";
const $ = id => document.getElementById(id);

const SOLD_LIKE = [
    "0",
    "habis",
    "kosong",
    "sold out",
    "soldout"
];

let token = "";

try {
    token = sessionStorage.getItem(TOKEN_KEY) || "";
} catch (e) {
    /* abaikan */
}

let items = [];
let busy = false;

const rupiah = n => new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
}).format(n);

const esc = s => String(s ?? "").replace(
    /[&<>"']/g,
    c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[c])
);

function imageUrl(v) {
    const s = String(v || "").trim();

    if (!s || /^(javascript|data|vbscript):/i.test(s)) {
        return "";
    }

    const m = s.match(
        /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]+)/
    );

    return m
        ? "https://drive.google.com/thumbnail?id=" + m[1] + "&sz=w800"
        : s;
}

/* ---------- Tampilan ---------- */

let statusTimer = null;

function setStatus(msg, type) {
    const el = $("adm-status");

    clearTimeout(statusTimer);

    if (!msg) {
        el.classList.add("hidden");
        return;
    }

    el.textContent = msg;
    el.className = "adm-status " + (type || "info");

    if (type === "ok") {
        statusTimer = setTimeout(
            () => el.classList.add("hidden"),
            3500
        );
    }
}

function show(view) {
    ["setup-view", "login-view", "app-view"].forEach(id => {
        $(id).classList.toggle("hidden", id !== view);
    });

    $("logout-btn").classList.toggle(
        "hidden",
        view !== "app-view"
    );
}

function setBusy(b) {
    busy = b;

    document.querySelectorAll(
        "#app-view button, #login-btn"
    ).forEach(x => {
        x.disabled = b;
    });
}

/* ---------- Komunikasi dengan Apps Script ---------- */

function apiUrlProblem() {
    if (/\/dev(\?|$)/.test(API)) {
        return 'apiUrl memakai alamat /dev (mode uji). ' +
            'Pakai URL "Aplikasi web" yang berakhiran /exec.';
    }

    if (!/^https:\/\/script\.google\.com\/macros\/(?:a\/[^/]+\/)?s\/[\w-]+\/exec/.test(API)) {
        return "apiUrl tidak terlihat seperti URL Aplikasi web " +
            "Apps Script (harus diawali " +
            "https://script.google.com/macros/s/ " +
            "dan berakhiran /exec).";
    }

    return "";
}

function explainBadResponse(text, status) {
    const t = String(text || "");
    let msg;

    if (/Script function not found/i.test(t)) {
        msg = "Penghubung belum benar: fungsi doPost tidak ditemukan. " +
            "Tempel ulang apps-script/Code.gs di Apps Script, " +
            "simpan, lalu Terapkan > Kelola deployment > Versi baru.";
    } else if (/accounts\.google\.com|ServiceLogin|Sign in|Masuk ke Akun/i.test(t)) {
        msg = 'Web app belum terbuka untuk umum. ' +
            'Di deployment, atur "Yang memiliki akses" = "Siapa saja", ' +
            'lalu deploy versi baru.';
    } else if (/authorization|authorize|izin akses|permission/i.test(t)) {
        msg = 'Skrip belum diberi izin. Di editor Apps Script ' +
            'jalankan fungsi "siapkan" lalu izinkan, ' +
            'kemudian deploy versi baru.';
    } else if (/<html|<!doctype/i.test(t)) {
        const title = (
            t.match(/<title>([^<]*)<\/title>/i) || []
        )[1];

        msg = "Balasan bukan data JSON" +
            (title ? ` (halaman Google: "${title.trim().slice(0, 80)}")` : "") +
            ". Periksa apiUrl dan pengaturan deployment (lihat PANDUAN).";
    } else {
        msg = "Balasan server tidak valid" +
            (status ? ` (HTTP ${status})` : "") +
            ": " + t.replace(/\s+/g, " ").slice(0, 120);
    }

    const p = apiUrlProblem();

    return p ? msg + " " + p : msg;
}

async function api(payload) {
    const body = JSON.stringify(
        Object.assign(
            {},
            payload,
            payload.action === "login" ? {} : { token }
        )
    );

    let res;
    let text;

    try {
        res = await fetch(API, {
            method: "POST",
            body
        });

        text = await res.text();
    } catch (e) {
        const p = apiUrlProblem();

        throw new Error(
            "Tidak bisa terhubung ke Google. " +
            "Periksa koneksi internet dan alamat apiUrl." +
            (p ? " " + p : "")
        );
    }

    let data;

    try {
        data = JSON.parse(text);
    } catch (e) {
        console.warn(
            "Balasan dari apiUrl (bukan JSON):",
            String(text).slice(0, 400)
        );

        throw new Error(explainBadResponse(text, res && res.status));
    }

    if (data.code === "AUTH") {
        logoutLocal();
        showLogin(data.error);
        throw new Error(data.error);
    }

    if (!data.ok) {
        throw new Error(data.error || "Terjadi kesalahan.");
    }

    return data;
}

function logoutLocal() {
    token = "";

    try {
        sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) {
        /* abaikan */
    }
}

function showLogin(msg) {
    show("login-view");
    setStatus(msg || "", msg ? "error" : "");

    $("password").value = "";
    $("username").value = "";
    $("username").focus();
}

/* ---------- Login ---------- */

$("login-form").addEventListener("submit", async e => {
    e.preventDefault();

    if (busy) {
        return;
    }

    setBusy(true);
    setStatus("Memeriksa akun…", "info");

    try {
        const r = await api({
            action: "login",
            username: $("username").value.trim(),
            password: $("password").value
        });

        token = r.token;

        try {
            sessionStorage.setItem(TOKEN_KEY, token);
        } catch (err) {
            /* abaikan */
        }

        $("password").value = "";
        $("username").value = "";

        setBusy(false);
        await loadList();
    } catch (err) {
        setStatus(err.message, "error");
    } finally {
        setBusy(false);
    }
});

$("logout-btn").addEventListener("click", async () => {
    try {
        await api({ action: "logout" });
    } catch (e) {
        /* abaikan */
    }

    logoutLocal();
    showLogin("");
    setStatus("Kamu sudah keluar.", "ok");
});

/* ---------- Daftar produk ---------- */

async function loadList() {
    setBusy(true);
    setStatus("Memuat produk…", "info");

    try {
        items = (await api({ action: "list" })).products || [];

        show("app-view");
        render();
        setStatus("", "");
    } catch (err) {
        if (!/Sesi berakhir/.test(err.message)) {
            setStatus(err.message, "error");
        }
    } finally {
        setBusy(false);
    }
}

function isSoldLike(v) {
    return SOLD_LIKE.includes(
        String(v || "").trim().toLowerCase()
    );
}

let view = "list";
let catFilter = "";

try {
    if (localStorage.getItem("tt_adm_view") === "grid") {
        view = "grid";
    }
} catch (err) {
    /* abaikan */
}

function actionsHtml(p) {
    return `
        <button type="button" class="small-btn" data-act="edit">
            Edit
        </button>
        <button type="button" class="small-btn" data-act="sold">
            ${p.soldOut ? "Tersedia" : "Habis"}
        </button>
        <button type="button" class="small-btn" data-act="visible">
            ${p.visible ? "Sembunyikan" : "Tampilkan"}
        </button>
        <button type="button" class="small-btn danger" data-act="delete">
            Hapus
        </button>
    `;
}

function badgesHtml(p) {
    return [
        p.visible
            ? ""
            : '<span class="adm-badge off">Disembunyikan</span>',
        p.soldOut
            ? '<span class="adm-badge sold">Stok habis</span>'
            : "",
        p.priceOk === false
            ? '<span class="adm-badge warn">Harga belum diisi</span>'
            : ""
    ].join("");
}

function thumbHtml(p) {
    const img = imageUrl(splitImages(p.image)[0]);

    return img
        ? `<img src="${esc(img)}" alt="" loading="lazy"
            referrerpolicy="no-referrer"
            onerror="this.replaceWith(document.createTextNode('▦'))">`
        : "▦";
}

function render() {
    $("stat-total").textContent = items.length;

    $("stat-visible").textContent =
        items.filter(p => p.visible).length;

    $("stat-sold").textContent =
        items.filter(p => p.soldOut).length;

    const q = $("search").value.toLowerCase().trim();

    const byQ = items.filter(p =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
    );

    const cats = [
        ...new Set(items.map(p => p.category).filter(Boolean))
    ].sort((a, b) => a.localeCompare(b, "id"));

    const noCat = items.some(p => !p.category);

    if (catFilter && catFilter !== "__none" && !cats.includes(catFilter)) {
        catFilter = "";
    }

    if (catFilter === "__none" && !noCat) {
        catFilter = "";
    }

    const list = byQ.filter(p =>
        !catFilter ||
        (catFilter === "__none"
            ? !p.category
            : p.category === catFilter)
    );

    $("count").textContent = items.length
        ? (list.length === items.length
            ? `(${items.length})`
            : `(${list.length} dari ${items.length})`)
        : "";

    $("category-options").innerHTML = cats
        .map(c => `<option value="${esc(c)}">`)
        .join("");

    const chip = (val, label, n) => `
        <button type="button"
            class="adm-chip${catFilter === val ? " on" : ""}"
            data-cat="${esc(val)}"
            aria-pressed="${catFilter === val}">
            ${esc(label)} <span>${n}</span>
        </button>
    `;

    $("cat-chips").innerHTML = items.length
        ? chip("", "Semua", byQ.length) +
          cats.map(c =>
              chip(c, c, byQ.filter(p => p.category === c).length)
          ).join("") +
          (noCat
              ? chip("__none", "Tanpa kategori",
                  byQ.filter(p => !p.category).length)
              : "")
        : "";

    document.querySelectorAll(".adm-view-btn").forEach(b => {
        const on = b.dataset.view === view;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
    });

    $("list-wrap").classList.toggle("hidden", view === "grid");
    $("grid").classList.toggle("hidden", view !== "grid");

    const empty = items.length
        ? "Produk tidak ditemukan."
        : "Belum ada produk. Tambahkan lewat form di atas.";

    $("rows").innerHTML = view === "grid"
        ? ""
        : (list.length
            ? list.map(p => `
                <tr data-id="${esc(p.id)}">
                    <td class="adm-thumb">${thumbHtml(p)}</td>
                    <td>
                        <b>${esc(p.name)}</b>
                        <small>${esc(p.category || "Tanpa kategori")}</small>
                        ${badgesHtml(p)}
                    </td>
                    <td class="adm-price">
                        ${p.priceOk === false ? "-" : rupiah(p.price)}
                    </td>
                    <td class="adm-row-actions">${actionsHtml(p)}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="4" class="adm-empty">${empty}</td></tr>`);

    $("grid").innerHTML = view !== "grid"
        ? ""
        : (list.length
            ? list.map(p => `
                <article class="adm-gcard" data-id="${esc(p.id)}">
                    <div class="adm-gimg">${thumbHtml(p)}</div>
                    <div class="adm-gbody">
                        <small>${esc(p.category || "Tanpa kategori")}</small>
                        <b>${esc(p.name)}</b>
                        <span class="adm-price">
                            ${p.priceOk === false ? "-" : rupiah(p.price)}
                        </span>
                        ${badgesHtml(p)}
                    </div>
                    <div class="adm-row-actions">${actionsHtml(p)}</div>
                </article>
            `).join("")
            : `<p class="adm-empty adm-empty-grid">${empty}</p>`);
}

$("cat-chips").addEventListener("click", e => {
    const b = e.target.closest(".adm-chip");

    if (!b) {
        return;
    }

    catFilter = b.dataset.cat;
    render();
});

document.querySelector(".adm-view").addEventListener("click", e => {
    const b = e.target.closest(".adm-view-btn");

    if (!b) {
        return;
    }

    view = b.dataset.view;

    try {
        localStorage.setItem("tt_adm_view", view);
    } catch (err) {
        /* abaikan */
    }

    render();
});

$("search").addEventListener("input", render);
$("refresh-btn").addEventListener("click", loadList);

const onListClick = async e => {
    const btn = e.target.closest("button[data-act]");

    if (!btn || busy) {
        return;
    }

    const id = btn.closest("[data-id]").dataset.id;
    const p = items.find(x => x.id === id);

    if (!p) {
        return;
    }

    const act = btn.dataset.act;

    if (act === "edit") {
        return fillForm(p);
    }

    if (act === "delete") {
        if (!confirm(`Hapus "${p.name}" dari toko? Tindakan ini tidak bisa dibatalkan.`)) {
            return;
        }

        return run("Menghapus…", async () => {
            await api({ action: "delete", id: p.id });

            if ($("product-id").value === p.id) {
                resetForm();
            }

            await refreshList(`"${p.name}" dihapus.`);
        });
    }

    if (act === "sold") {
        const next = Object.assign({}, p, {
            stock: p.soldOut
                ? (isSoldLike(p.stock) ? "" : p.stock)
                : "habis"
        });

        return run("Menyimpan…", async () => {
            await api({ action: "save", product: next });

            await refreshList(
                p.soldOut
                    ? `"${p.name}" tersedia lagi.`
                    : `"${p.name}" ditandai stok habis.`
            );
        });
    }

    if (act === "visible") {
        const next = Object.assign({}, p, {
            visible: !p.visible
        });

        return run("Menyimpan…", async () => {
            await api({ action: "save", product: next });

            await refreshList(
                p.visible
                    ? `"${p.name}" disembunyikan.`
                    : `"${p.name}" ditampilkan.`
            );
        });
    }
};

$("rows").addEventListener("click", onListClick);
$("grid").addEventListener("click", onListClick);

async function run(msg, fn) {
    if (busy) {
        return;
    }

    setBusy(true);
    setStatus(msg, "info");

    try {
        await fn();
    } catch (err) {
        if (!/Sesi berakhir/.test(err.message)) {
            setStatus(err.message, "error");
        }
    } finally {
        setBusy(false);
    }
}

async function refreshList(okMsg) {
    items = (await api({ action: "list" })).products || [];
    render();
    setStatus(okMsg, "ok");
}

/* ---------- Form ---------- */

const MAX_IMG = 3;

let imgs = [];
const previews = {};

function splitImages(v) {
    return String(v || "")
        .split("|")
        .map(x => x.trim())
        .filter(Boolean)
        .slice(0, MAX_IMG);
}

function renderThumbs() {
    $("thumbs").innerHTML = imgs.map((u, i) => `
        <div class="adm-thumbbox">
            <img src="${esc(previews[u] || imageUrl(u))}"
                alt="Foto ${i + 1}" referrerpolicy="no-referrer">
            ${i === 0 ? "<span>Utama</span>" : ""}
            <button type="button" data-rm="${i}"
                aria-label="Hapus foto ${i + 1}">✕</button>
        </div>
    `).join("");

    $("img-count").textContent = `(${imgs.length}/${MAX_IMG})`;

    $("upload-label").style.display =
        imgs.length >= MAX_IMG ? "none" : "";
}

function updatePreview() {
    renderThumbs();
}

$("thumbs").addEventListener("click", e => {
    const b = e.target.closest("[data-rm]");

    if (!b) {
        return;
    }

    imgs.splice(Number(b.dataset.rm), 1);
    renderThumbs();
});

$("image-add").addEventListener("click", () => {
    const v = $("image-link").value.trim().replace(/\|/g, "");

    if (!v) {
        return;
    }

    if (imgs.length >= MAX_IMG) {
        setStatus("Maksimal 3 foto per produk.", "error");
        return;
    }

    imgs.push(v);
    $("image-link").value = "";
    renderThumbs();
});

function fillForm(p) {
    $("product-id").value = p.id;
    $("name").value = p.name;
    $("price").value = p.priceOk === false ? "" : p.price;
    $("category").value = p.category || "";

    imgs = splitImages(p.image);

    $("description").value = p.description || "";
    $("visible").checked = p.visible !== false;
    $("sold").checked = !!p.soldOut;

    $("form-title").textContent = "Edit produk";
    $("save-btn").textContent = "Simpan perubahan";

    updatePreview();

    $("product-form").scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

    $("name").focus({ preventScroll: true });
}

function resetForm() {
    $("product-form").reset();

    imgs = [];

    $("product-id").value = "";
    $("visible").checked = true;
    $("form-title").textContent = "Tambah produk";
    $("save-btn").textContent = "Simpan produk";

    updatePreview();
}

$("reset-btn").addEventListener("click", resetForm);

$("product-form").addEventListener("submit", e => {
    e.preventDefault();

    const id = $("product-id").value;
    const prev = items.find(x => x.id === id);
    const price = Number($("price").value);

    if (!$("name").value.trim() || !Number.isFinite(price) || price < 0) {
        setStatus("Isi nama dan harga dengan benar.", "error");
        return;
    }

    let stock = prev ? prev.stock : "";

    if ($("sold").checked) {
        stock = "habis";
    } else if (isSoldLike(stock)) {
        stock = "";
    }

    const product = {
        id: id || undefined,
        name: $("name").value.trim(),
        price,
        category: $("category").value.trim(),
        image: imgs.join("|"),
        description: $("description").value.trim(),
        visible: $("visible").checked,
        stock
    };

    run("Menyimpan…", async () => {
        await api({ action: "save", product });
        resetForm();
        await refreshList(`"${product.name}" tersimpan di Google Sheets.`);
    });
});

/* ---------- Upload foto ---------- */

function shrinkImage(file, maxSide, quality) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {
            const scale = Math.min(
                1,
                maxSide / Math.max(img.width, img.height)
            );

            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));

            const c = document.createElement("canvas");
            c.width = w;
            c.height = h;

            const ctx = c.getContext("2d");

            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            URL.revokeObjectURL(url);

            const dataUrl = c.toDataURL("image/jpeg", quality);

            resolve({
                dataUrl,
                base64: dataUrl.split(",")[1]
            });
        };

        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error(
                "Foto tidak bisa dibaca. Gunakan JPG, PNG, atau WebP."
            ));
        };

        img.src = url;
    });
}

$("image-file").addEventListener("change", async e => {
    const files = [...(e.target.files || [])];
    e.target.value = "";

    if (!files.length || busy) {
        return;
    }

    const room = MAX_IMG - imgs.length;

    if (room <= 0) {
        setStatus("Maksimal 3 foto per produk.", "error");
        return;
    }

    const list = files.slice(0, room);

    await run("Mengupload foto…", async () => {
        for (const file of list) {
            if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
                throw new Error("Format foto harus JPG, PNG, atau WebP.");
            }

            const small = await shrinkImage(file, 900, 0.82);

            const r = await api({
                action: "upload",
                name: file.name.replace(/\.[^.]+$/, ""),
                mime: "image/jpeg",
                data: small.base64
            });

            previews[r.url] = small.dataUrl;
            imgs.push(r.url);
            renderThumbs();
        }

        setStatus(
            files.length > room
                ? `Hanya ${room} foto diupload (maksimal ${MAX_IMG}). Klik "Simpan" untuk menerapkan.`
                : 'Foto terupload. Klik "Simpan" untuk menerapkannya.',
            "ok"
        );
    });
});

/* ---------- Mulai ---------- */

(function boot() {
    if (!API) {
        show("setup-view");
        return;
    }

    if (token) {
        loadList();
    } else {
        showLogin("");
    }
})();