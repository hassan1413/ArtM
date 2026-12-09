import * as XLSX from 'xlsx';
import { auth } from '../firebase';

export interface ReportTableData {
  title: string;
  subtitle: string;
  columns: string[];
  rows: (string | number)[][];
  summaryCards?: { label: string; value: string }[];
}

async function auditExportOnServer(reportType: string, format: 'excel' | 'pdf') {
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    await fetch('/api/reports/audit-export', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reportType, format }),
    });
  } catch {
    // Non-blocking audit notification
  }
}

export async function exportReportToExcel(report: ReportTableData, fileSlug: string) {
  await auditExportOnServer(fileSlug, 'excel');

  const sheetRows: (string | number)[][] = [
    [report.title],
    [report.subtitle],
    [],
    report.columns,
    ...report.rows,
  ];

  if (report.summaryCards && report.summaryCards.length > 0) {
    sheetRows.push([]);
    sheetRows.push(['الملخص التنفيذي']);
    for (const card of report.summaryCards) {
      sheetRows.push([card.label, card.value]);
    }
  }

  const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);
  worksheet['!views'] = [{ rightToLeft: true }];
  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'ART MOMENT Report');
  XLSX.writeFile(workbook, `ART_MOMENT_${fileSlug}.xlsx`);
}

export async function triggerReportPdfPrint(reportSlug: string) {
  await auditExportOnServer(reportSlug, 'pdf');
  window.print();
}
