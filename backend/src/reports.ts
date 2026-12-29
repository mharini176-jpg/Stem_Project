import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface ReportRow {
  studentName: string;
  rollNumber: string;
  department: string;
  sessionTitle: string;
  status: string;
  confidence: string;
  framesValidated: number;
  isManualOverride: string;
  markedAt: string;
}

export function buildCsv(rows: ReportRow[]): string {
  const headers = [
    'Roll Number',
    'Student Name',
    'Department',
    'Session',
    'Status',
    'LBPH Distance',
    'Frames Validated',
    'Manual Override',
    'Marked At',
  ];
  const escape = (val: unknown) => {
    const str = String(val ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.rollNumber,
        r.studentName,
        r.department,
        r.sessionTitle,
        r.status,
        r.confidence,
        r.framesValidated,
        r.isManualOverride,
        r.markedAt,
      ]
        .map(escape)
        .join(',')
    ),
  ];
  return lines.join('\r\n');
}

export async function buildXlsxBuffer(reportType: string, rows: ReportRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'FaceAttend AI';
  const ws = wb.addWorksheet(`${reportType.toUpperCase()} Report`);
  ws.columns = [
    { header: 'Roll Number', key: 'rollNumber', width: 15 },
    { header: 'Student Name', key: 'studentName', width: 24 },
    { header: 'Department', key: 'department', width: 14 },
    { header: 'Session', key: 'sessionTitle', width: 32 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'LBPH Distance', key: 'confidence', width: 14 },
    { header: 'Frames Validated', key: 'framesValidated', width: 16 },
    { header: 'Manual Override', key: 'isManualOverride', width: 16 },
    { header: 'Marked At', key: 'markedAt', width: 24 },
  ];
  ws.getRow(1).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}

export function buildPdfBuffer(reportType: string, rows: ReportRow[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).fillColor('#1e293b').text(`FaceAttend AI — ${reportType.toUpperCase()} Attendance Report`);
    doc.fontSize(9).fillColor('#64748b').text(`Generated: ${new Date().toISOString()}  |  Total Records: ${rows.length}`);
    doc.moveDown();

    doc.fontSize(8).fillColor('#0f172a');
    rows.slice(0, 60).forEach((r, idx) => {
      doc.text(
        `${idx + 1}. [${r.rollNumber}] ${r.studentName} (${r.department}) — ${r.status} | Frames: ${r.framesValidated} | Dist: ${r.confidence} | ${r.sessionTitle}`
      );
    });
    if (rows.length > 60) {
      doc.moveDown().text(`... and ${rows.length - 60} more records (export CSV/XLSX for full dataset).`);
    }
    doc.end();
  });
}
