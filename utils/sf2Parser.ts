import { SF2AttendanceCode, SF2SchoolDay, getDefaultSF2SchoolDays } from '../types';

export interface ParsedSF2Row {
  rawName: string;
  lastName: string;
  firstName: string;
  middleName: string;
  gender: 'Male' | 'Female';
  dailyCodes: Record<string, SF2AttendanceCode>;
  remarks: string;
}

export interface ParsedSF2Sheet {
  headerIndex: number;
  detectedGrade: string;
  detectedSection: string;
  detectedMonth: string;
  monthKey: string;
  schoolDays: SF2SchoolDay[];
  rows: ParsedSF2Row[];
}

const MONTH_MAP: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
};

const normalizeSF2Code = (val: any): SF2AttendanceCode => {
  const raw = String(val ?? '').trim().toUpperCase();
  if (!raw || raw === 'P' || raw === '/' || raw === '✓' || raw === '1') return '';
  if (raw === 'X' || raw === 'A' || raw === '(X)' || raw === 'ABSENT') return 'A';
  if (raw === 'TL' || raw === 'L' || raw.includes('LATE')) return 'TL';
  if (raw === 'TC' || raw === 'C' || raw.includes('CUT')) return 'TC';
  return '';
};

const parseMonthKey = (monthText: string, syText: string): string => {
  const m = monthText.toLowerCase().trim();
  let monthNum = '';
  for (const [k, v] of Object.entries(MONTH_MAP)) {
    if (m.includes(k)) {
      monthNum = v;
      break;
    }
  }
  const syMatch = syText.match(/(\d{4})\s*-\s*(\d{4})/);
  const startYear = syMatch ? parseInt(syMatch[1], 10) : new Date().getFullYear();
  const endYear = syMatch ? parseInt(syMatch[2], 10) : startYear + 1;
  if (!monthNum) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  const mInt = parseInt(monthNum, 10);
  // Jun-Dec belong to startYear; Jan-May belong to endYear
  const calYear = mInt >= 6 ? startYear : endYear;
  return `${calYear}-${monthNum}`;
};

/**
 * Parses an official DepEd School Form 2 (SF2) Daily Attendance Report spreadsheet grid.
 */
export function parseSF2SheetRows(rawRows: any[][], fallbackSchoolYear = ''): ParsedSF2Sheet | null {
  let detectedGrade = '';
  let detectedSection = '';
  let detectedMonth = '';
  let detectedSY = fallbackSchoolYear;

  for (let i = 0; i < Math.min(rawRows.length, 15); i++) {
    const row = rawRows[i] || [];
    for (let j = 0; j < row.length; j++) {
      const cell = String(row[j] || '').trim().toLowerCase();
      if (cell.includes('grade level')) {
        const val = row.slice(j + 1, j + 5).find(v => String(v || '').trim() !== '');
        if (val) detectedGrade = String(val).trim();
      }
      if (cell === 'section' || cell === 'section:') {
        const val = row.slice(j + 1, j + 6).find(v => String(v || '').trim() !== '');
        if (val) detectedSection = String(val).trim();
      }
      if (cell.includes('month of')) {
        const val = row.slice(j + 1, j + 6).find(v => String(v || '').trim() !== '');
        if (val) detectedMonth = String(val).trim();
      }
      if (cell.includes('school year')) {
        const val = row.slice(j + 1, j + 5).find(v => String(v || '').trim() !== '');
        if (val) detectedSY = String(val).trim();
      }
    }
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawRows.length, 20); i++) {
    const text = (rawRows[i] || []).join(' ').toUpperCase();
    if (text.includes("LEARNER'S NAME") || text.includes('LEARNERS NAME') || (text.includes('ABSENT') && text.includes('TARDY'))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return null;

  const monthKey = parseMonthKey(detectedMonth, detectedSY);
  const defaultDays = getDefaultSF2SchoolDays(monthKey);

  // Locate daily columns (D=3 .. AB=27 in official SF2)
  const dateRow = rawRows[headerIdx + 1] || [];
  const dowRow = rawRows[headerIdx + 2] || [];
  const startDayCol = 3;
  const endDayCol = 27; // inclusive -> 25 slots

  const schoolDays: SF2SchoolDay[] = [];
  const [calYear, calMonth] = monthKey.split('-');
  for (let c = startDayCol; c <= endDayCol; c++) {
    const dateVal = String(dateRow[c] ?? '').trim();
    const dowVal = String(dowRow[c] ?? '').trim().toUpperCase();
    if (dateVal) {
      const ddMatch = dateVal.match(/(\d{1,2})/);
      const dd = ddMatch ? ddMatch[1].padStart(2, '0') : String(c - startDayCol + 1).padStart(2, '0');
      schoolDays.push({
        date: `${calYear}-${calMonth}-${dd}`,
        label: dd,
        dayShort: dowVal || 'M',
      });
    }
  }

  const activeDays = schoolDays.length > 0 ? schoolDays : defaultDays;

  // Remarks column is AE (col 30) or fallback after TARDY
  const remarkHeaderRow = rawRows[headerIdx] || [];
  let colRemark = remarkHeaderRow.findIndex(c => String(c || '').toUpperCase().includes('REMARK'));
  if (colRemark === -1) colRemark = 30;

  let startDataRow = headerIdx + 3;
  if (startDataRow < rawRows.length) {
    const maybeSub = (rawRows[startDataRow] || []).join(' ').toUpperCase();
    if (maybeSub.includes('ABSENT') || maybeSub.includes('TARDY')) startDataRow++;
  }

  let currentGender: 'Male' | 'Female' = 'Male';
  const parsedRows: ParsedSF2Row[] = [];

  for (let r = startDataRow; r < rawRows.length; r++) {
    const row = rawRows[r] || [];
    const rowText = row.join(' ').toUpperCase();
    if (rowText.includes('GUIDELINES') || rowText.includes('COMBINED TOTAL')) break;
    if (!rowText.includes('FEMALE') && rowText.includes('MALE') && rowText.includes('TOTAL PER DAY')) {
      currentGender = 'Female';
      continue;
    }

    const rawName = String(row[0] ?? row[1] ?? '').trim();
    if (!rawName || /^\d+$/.test(rawName)) {
      const col1Name = String(row[1] ?? '').trim();
      if (!col1Name) continue;
    }
    const candidateName = String(row[0] ?? '').trim().length > 2 ? String(row[0] ?? '').trim() : String(row[1] ?? '').trim();
    if (!candidateName || candidateName.toUpperCase().includes('TOTAL PER DAY')) continue;

    let lastName = '';
    let firstName = '';
    let middleName = '';
    if (candidateName.includes(',')) {
      const [ln, rest] = candidateName.split(',', 2);
      lastName = ln.trim();
      const parts = (rest || '').trim().split(/\s+/);
      firstName = parts[0] || '';
      middleName = parts.slice(1).join(' ');
    } else {
      const parts = candidateName.split(/\s+/);
      firstName = parts[0] || '';
      lastName = parts.slice(1).join(' ');
    }

    const dailyCodes: Record<string, SF2AttendanceCode> = {};
    for (let idx = 0; idx < activeDays.length && startDayCol + idx <= endDayCol; idx++) {
      const colIdx = startDayCol + idx;
      const code = normalizeSF2Code(row[colIdx]);
      if (code) {
        dailyCodes[activeDays[idx].date] = code;
      }
    }

    parsedRows.push({
      rawName: candidateName,
      lastName,
      firstName,
      middleName,
      gender: currentGender,
      dailyCodes,
      remarks: String(row[colRemark] ?? '').trim(),
    });
  }

  return {
    headerIndex: headerIdx,
    detectedGrade,
    detectedSection,
    detectedMonth,
    monthKey,
    schoolDays: activeDays,
    rows: parsedRows,
  };
}
