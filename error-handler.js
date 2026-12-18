// Penanganan error sederhana untuk semua halaman TEKO TUKU.
// Hanya menampilkan pesan jika script penting gagal dimuat atau ada error JavaScript.
// Gambar produk yang rusak dan font yang gagal dimuat ditangani tersendiri (tanpa popup).
(function () {
  var shown = false;

  function showError(message) {
    if (shown) return;
    shown = true;

    var box = document.createElement("div");
    box.className = "app-error";
    box.setAttribute("role", "alert");
    box.innerHTML =
      '<div class="app-error-content">' +
      "<b>Terjadi kesalahan</b>" +
      "<span></span>" +
      '<div class="app-error-actions">' +
      '<button type="button" class="app-error-reload">Muat ulang</button>' +
      '<button type="button" class="app-error-close">Tutup</button>' +
      "</div>" +
      "</div>";

    box.querySelector("span").textContent = message;
    box.querySelector(".app-error-reload").addEventListener("click", function () {
      location.reload();
    });
    box.querySelector(".app-error-close").addEventListener("click", function () {
      box.remove();
    });

    (document.body || document.documentElement).appendChild(box);
  }

  window.addEventListener("error", function (event) {
    var target = event.target;
    if (target && target !== window) {
      if (target.tagName === "SCRIPT") {
        showError("Ada file penting yang gagal dimuat. Periksa koneksi, lalu muat ulang halaman.");
      }
      return; // gambar / font / link lain: abaikan
    }
    showError("Ada kesalahan pada halaman. Silakan muat ulang atau coba lagi nanti.");
  }, true);

  window.addEventListener("unhandledrejection", function () {
    showError("Ada proses yang tidak selesai. Silakan muat ulang halaman.");
  });
})();
