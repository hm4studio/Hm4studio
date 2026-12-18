'use strict';
// Albümcü cari hesap: borç (laba giden albümler + devir), ödeme; bakiye tarih sırasıyla yürür.
const db = require('./db');

const KINDS = { album: 'Albüm', odeme: 'Ödeme', devir: 'Devreden bakiye' };
const METHODS = ['Havale', 'Nakit', 'Kart'];
const sign = (r) => (r.kind === 'odeme' ? -1 : 1);

// Bütün hareketler, her satırda o ana kadarki bakiye
function ledger() {
  let bal = 0;
  return db.listAlbumcu().map((r) => { bal += sign(r) * r.amount; return { ...r, debt: r.kind === 'odeme' ? 0 : r.amount, paid: r.kind === 'odeme' ? r.amount : 0, balance: bal }; });
}

function overview(year) {
  const all = ledger();
  const y = String(year || '');
  const rows = y ? all.filter((r) => r.on_date.startsWith(y)) : all;
  const albums = rows.filter((r) => r.kind === 'album');
  const pays = rows.filter((r) => r.kind === 'odeme');
  return {
    all, rows,
    debt: rows.filter((r) => r.kind !== 'odeme').reduce((s, r) => s + r.amount, 0),
    albumCost: albums.reduce((s, r) => s + r.amount, 0),
    albumCount: albums.length,
    paid: pays.reduce((s, r) => s + r.amount, 0),
    payCount: pays.length,
    balance: all.length ? all[all.length - 1].balance : 0,
    pending: db.albumcuPending().map((p) => ({ ...p, sum: require('./orders').summary(p) })),
  };
}

module.exports = { KINDS, METHODS, ledger, overview };
