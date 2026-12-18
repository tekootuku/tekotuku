// ============================================================
// PENGATURAN TOKO TEKO TUKU
//
// apiUrl   : alamat "Web app" Google Apps Script (lihat PANDUAN-GOOGLE-SHEETS.txt).
//            Dipakai toko untuk membaca produk DAN halaman admin untuk mengedit.
// sheetUrl : (opsional) link CSV "Publikasikan ke web" sebagai cadangan jika apiUrl gagal.
//            Kalau apiUrl dan sheetUrl KOSONG, website memakai data contoh di bawah ini.
// whatsapp : nomor WhatsApp toko, format 62 + nomor tanpa 0 di depan.
// ============================================================
window.TEKO_DATA = {
  "storeName": "TEKO TUKU",
  "whatsapp": "6281393332644",
  "apiUrl": "https://script.google.com/macros/s/AKfycbwvKIcgFSc_A9pAIi21uDHmkBzGRxp3ZAj9d5iLAVA4Bwt8xjAFhqMdr6K1p7V_2jGdgg/exec",
  "sheetUrl": "https://script.google.com/macros/s/AKfycbwvKIcgFSc_A9pAIi21uDHmkBzGRxp3ZAj9d5iLAVA4Bwt8xjAFhqMdr6K1p7V_2jGdgg/exec",

  // Data contoh: hanya dipakai kalau sheetUrl di atas masih kosong.
  "products": [
    {"id": "ram-ddr4-8gb", "name": "RAM DDR4 8GB", "price": 175000, "category": "RAM", "image": "", "description": "RAM DDR4 8GB untuk komputer desktop."},
    {"id": "ssd-nvme-512gb", "name": "SSD NVMe M.2 512GB", "price": 450000, "category": "Storage", "image": "", "description": "Penyimpanan cepat untuk laptop dan PC."},
    {"id": "printer-canon-ip2770", "name": "Printer Canon iP2770", "price": 650000, "category": "Printer", "image": "", "description": "Printer inkjet untuk kebutuhan rumah dan kantor."},
    {"id": "router-wifi", "name": "Router WiFi", "price": 250000, "category": "Networking", "image": "", "description": "Router untuk koneksi internet di rumah."},
    {"id": "adaptor-5v-2a", "name": "Adaptor 5V 2A", "price": 35000, "category": "Aksesoris", "image": "", "description": "Adaptor daya 5V 2A."}
  ]
};
