import { GradeLevel, Student, StudentFamily } from '../types';

export const normalizeSF1Header = (s: any): string =>
  String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const parseSF1ExcelDate = (val: any): string => {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 1000 && val < 90000) {
    const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(utc.getTime())) return utc.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const slashMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (slashMatch) {
    const m = slashMatch[1].padStart(2, '0');
    const d = slashMatch[2].padStart(2, '0');
    let y = slashMatch[3];
    if (y.length === 2) y = parseInt(y, 10) > 40 ? `19${y}` : `20${y}`;
    return `${y}-${m}-${d}`;
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
};

export interface ParsedSF1Row {
  student: Partial<Student>;
  family: Partial<StudentFamily>;
}

export interface ParsedSF1Sheet {
  headerIndex: number;
  detectedGrade: string;
  detectedSection: string;
  rows: ParsedSF1Row[];
}

/**
 * Parses an official DepEd School Form 1 (SF 1) School Register spreadsheet grid.
 */
export function parseSF1SheetRows(rawRows: any[][]): ParsedSF1Sheet | null {
  let detectedGrade = '';
  let detectedSection = '';
  for (let i = 0; i < Math.min(rawRows.length, 15); i++) {
    const row = rawRows[i] || [];
    for (let j = 0; j < row.length; j++) {
      const cell = String(row[j] || '').trim().toLowerCase();
      if (cell.includes('grade level')) {
        const val = row.slice(j + 1, j + 4).find(v => String(v || '').trim() !== '');
        if (val) detectedGrade = String(val).trim();
      }
      if (cell === 'section' || cell === 'section:') {
        const val = row.slice(j + 1, j + 5).find(v => String(v || '').trim() !== '');
        if (val) detectedSection = String(val).trim();
      }
    }
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawRows.length, 25); i++) {
    if ((rawRows[i] || []).some(c => normalizeSF1Header(c) === 'lrn')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return null;

  const topHeaders = rawRows[headerIdx] || [];
  const subHeaders = rawRows[headerIdx + 1] || [];
  const colCount = Math.max(topHeaders.length, subHeaders.length);

  const findCol = (keys: string[], preferSub = false) => {
    const cleanKeys = keys.map(normalizeSF1Header);
    for (let c = 0; c < colCount; c++) {
      const hTop = normalizeSF1Header(topHeaders[c]);
      const hSub = normalizeSF1Header(subHeaders[c]);
      const target = preferSub ? hSub || hTop : hTop || hSub;
      if (cleanKeys.some(k => target.includes(k))) return c;
      if (!preferSub && cleanKeys.some(k => hSub.includes(k))) return c;
    }
    return -1;
  };

  const colLrn = findCol(['lrn']);
  const colName = findCol(['name']);
  const colSex = findCol(['sex']);
  const colDob = findCol(['birthdate']);
  const colBirthPlace = findCol(['birthplace']);
  const colMotherTongue = findCol(['mothertongue']);
  const colIp = findCol(['ethnicgroup', 'ip']);
  const colReligion = findCol(['religion']);
  const colStreet = findCol(['house', 'street', 'sitio', 'purok'], true);
  const colBarangay = findCol(['barangay'], true);
  const colCity = findCol(['municipality', 'city'], true);
  const colProvince = findCol(['province'], true);
  const colFather = findCol(['father'], true);
  const colMother = findCol(['mother'], true);
  const colGuardianName = findCol(['name'], true);
  const colGuardianRel = findCol(['relationship'], true);
  const colContact = findCol(['contactnumber']);
  const colRemarks = findCol(['remark']);

  const guardianCol =
    colGuardianRel > 0 && (colGuardianName === -1 || colGuardianName <= colMother)
      ? colGuardianRel - 1
      : colGuardianName;

  const startDataRow = subHeaders.some(
    c => normalizeSF1Header(c).includes('barangay') || normalizeSF1Header(c).includes('father')
  )
    ? headerIdx + 2
    : headerIdx + 1;

  const parsedRows: ParsedSF1Row[] = [];
  for (let r = startDataRow; r < rawRows.length; r++) {
    const row = rawRows[r] || [];
    const lrn = colLrn >= 0 ? String(row[colLrn] ?? '').trim() : '';
    const rawName = colName >= 0 ? String(row[colName] ?? '').trim() : '';
    const rowText = row.join(' ').toUpperCase();
    if (rowText.includes('LIST AND CODE OF INDICATORS') || rowText.includes('INDICATOR')) break;
    if (!lrn && !rawName) continue;
    if (!rawName) continue;

    let lastName = '';
    let firstName = '';
    let middleName = '';
    if (rawName.includes(',')) {
      const [ln, rest] = rawName.split(',', 2);
      lastName = ln.trim();
      const parts = (rest || '').trim().split(/\s+/);
      firstName = parts[0] || '';
      middleName = parts.slice(1).join(' ');
    } else {
      const parts = rawName.split(/\s+/);
      firstName = parts[0] || '';
      lastName = parts.slice(1).join(' ');
    }

    const sexRaw = colSex >= 0 ? String(row[colSex] ?? '').trim().toUpperCase() : '';
    const gender: 'Male' | 'Female' = sexRaw.startsWith('F') ? 'Female' : 'Male';
    const dob = colDob >= 0 ? parseSF1ExcelDate(row[colDob]) : '';
    const street = colStreet >= 0 ? String(row[colStreet] ?? '').trim() : '';
    const brgy = colBarangay >= 0 ? String(row[colBarangay] ?? '').trim() : '';
    const city = colCity >= 0 ? String(row[colCity] ?? '').trim() : '';
    const prov = colProvince >= 0 ? String(row[colProvince] ?? '').trim() : '';
    const contact = colContact >= 0 ? String(row[colContact] ?? '').trim() : '';

    parsedRows.push({
      student: {
        lrn: lrn || `TEMP-${Date.now()}-${r}`,
        firstName,
        middleName: middleName || null,
        lastName,
        gender,
        dateOfBirth: dob || null,
        placeOfBirth: colBirthPlace >= 0 ? String(row[colBirthPlace] ?? '').trim() || null : null,
        motherTongue: colMotherTongue >= 0 ? String(row[colMotherTongue] ?? '').trim() || null : null,
        ipGroup: colIp >= 0 ? String(row[colIp] ?? '').trim() || null : null,
        religion: colReligion >= 0 ? String(row[colReligion] ?? '').trim() || null : null,
        addressStreet: street || null,
        addressBarangay: brgy || null,
        addressCity: city || null,
        addressProvince: prov || null,
        address: [street, brgy, city, prov].filter(Boolean).join(', ') || null,
        contactNumber: contact || null,
        sf1Remarks: colRemarks >= 0 ? String(row[colRemarks] ?? '').trim() || null : null,
      },
      family: {
        fatherName: colFather >= 0 ? String(row[colFather] ?? '').trim() || null : null,
        motherName: colMother >= 0 ? String(row[colMother] ?? '').trim() || null : null,
        guardianName: guardianCol >= 0 ? String(row[guardianCol] ?? '').trim() || null : null,
        guardianRelationship: colGuardianRel >= 0 ? String(row[colGuardianRel] ?? '').trim() || null : null,
        guardianContact: contact || null,
      },
    });
  }

  return {
    headerIndex: headerIdx,
    detectedGrade,
    detectedSection,
    rows: parsedRows,
  };
}
