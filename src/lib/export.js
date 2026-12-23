// CSV, Excel (.xlsx) and PDF exports. Heavy libraries load only when used.
import { fromPaise } from './money.js';
import { formatDate } from './dates.js';
import { PAYMENT_MODE_LABELS } from './defaults.js';

export function download(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const csvCell = (v) => {
  if (v == null) return '';
  const s = String(v);
  // Neutralise spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** sheet: { name, columns: [{ header, key, money? }], rows: [obj] } */
export function exportCSV(filename, sheet) {
  const lines = [sheet.columns.map((c) => csvCell(c.header)).join(',')];
  for (const r of sheet.rows) lines.push(sheet.columns.map((c) => csvCell(c.money ? fromPaise(r[c.key] || 0).toFixed(2) : r[c.key])).join(','));
  download(filename, new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
}

export async function exportExcel(filename, sheets) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ledgerly';
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = sh.columns.map((c) => ({ header: c.header, key: c.key, width: c.width || (c.money ? 16 : 22) }));
    for (const r of sh.rows) {
      const row = {};
      for (const c of sh.columns) row[c.key] = c.money ? fromPaise(r[c.key] || 0) : r[c.key];
      const added = ws.addRow(row);
      if (r._bold) added.font = { bold: true };
    }
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1736' } };
    sh.columns.forEach((c, i) => { if (c.money) ws.getColumn(i + 1).numFmt = '[$₹-4009] #,##0.00;[Red]-[$₹-4009] #,##0.00'; });
  }
  const buf = await wb.xlsx.writeBuffer();
  download(filename, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

// The built-in PDF fonts have no ₹ glyph, so PDFs use "Rs.".
const pdfMoney = (p) => `${p < 0 ? '-' : ''}Rs. ${Math.abs(fromPaise(p)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function exportPDF(filename, { title, subtitle, sheets, landscape }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(11, 23, 54);
  doc.rect(0, 0, W, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
  doc.text(title, 32, 30);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(subtitle || `Generated ${new Date().toLocaleString('en-IN')}`, 32, 47);
  let y = 84;
  for (const sh of sheets) {
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    if (sheets.length > 1) { doc.text(sh.name, 32, y); y += 8; }
    autoTable(doc, {
      startY: y,
      head: [sh.columns.map((c) => c.header)],
      body: sh.rows.map((r) => sh.columns.map((c) => (c.money ? pdfMoney(r[c.key] || 0) : r[c.key] ?? ''))),
      margin: { left: 32, right: 32 },
      styles: { fontSize: sh.columns.length > 9 ? 6.5 : 8, cellPadding: 4, textColor: [30, 41, 59] },
      headStyles: { fillColor: [29, 78, 216], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 248, 252] },
      columnStyles: Object.fromEntries(sh.columns.map((c, i) => [i, c.money ? { halign: 'right' } : {}])),
      didParseCell: (d) => { if (d.section === 'body' && sh.rows[d.row.index]?._bold) d.cell.styles.fontStyle = 'bold'; },
    });
    y = doc.lastAutoTable.finalY + 28;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(148, 163, 184);
    doc.text(`Ledgerly · Page ${i} of ${pages}`, W - 32, doc.internal.pageSize.getHeight() - 16, { align: 'right' });
  }
  doc.save(filename);
}

export function transactionSheet(transactions, data) {
  const { lookup } = data;
  return {
    name: 'Transactions',
    columns: [
      { header: 'Date', key: 'date', width: 14 }, { header: 'Type', key: 'type', width: 10 },
      { header: 'Category / Source', key: 'label', width: 24 }, { header: 'Account', key: 'account', width: 20 },
      { header: 'To account', key: 'to', width: 20 }, { header: 'Payment mode', key: 'mode', width: 14 },
      { header: 'Amount', key: 'amount', money: true }, { header: 'Description', key: 'description', width: 36 },
    ],
    rows: transactions.map((t) => ({
      date: formatDate(t.date), type: t.type[0].toUpperCase() + t.type.slice(1), label: t.type === 'transfer' ? '' : lookup.label(t),
      account: lookup.accountName(t.accountId), to: lookup.accountName(t.toAccountId), mode: PAYMENT_MODE_LABELS[t.paymentMode] || '',
      amount: t.amount, description: t.description || '',
    })),
  };
}
