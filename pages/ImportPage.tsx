import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { db } from '../db';
import { GradeLevel, Student, Teacher, AppointmentStatus, Schedule, Section, Shift, StudentFamily } from '../types';
import { parseSF1SheetRows } from '../utils/sf1Parser';
import { parseSF2SheetRows } from '../utils/sf2Parser';
import DataTable from '../components/DataTable';
import { StatusBadge } from '../components/EnterpriseUI';

interface ImportPageProps {
  schoolYear: string;
}

const ImportPage: React.FC<ImportPageProps> = ({ schoolYear }) => {
  const [dragActive, setDragActive] = useState(false);
  const [importType, setImportType] = useState<'STUDENTS' | 'SF1_REGISTER' | 'SF2_ATTENDANCE' | 'TEACHERS' | 'TEACHING_LOAD' | 'SCHEDULES' | 'SECTIONS_ADVISERS'>('STUDENTS');
  const [logs, setLogs] = useState<{ msg: string, time: string, type: 'success' | 'error' | 'info' }[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [pendingDiscovered, setPendingDiscovered] = useState<any[]>([]);
  const [previewSchedules, setPreviewSchedules] = useState<Schedule[]>([]);
  const [previewSections, setPreviewSections] = useState<Section[]>([]);

  const addLog = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [...prev, { msg, type, time }]);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    setLogs([]);
    setPendingDiscovered([]);
    addLog(`Initiating batch scan for ${files.length} file(s)...`, 'info');
    
    Array.from(files).forEach((file: any) => {
      processFile(file as File);
    });
  };

  const processFile = (file: File) => {
    setIsProcessing(true);
    addLog(`Initiating smart scan for ${file.name}...`, 'info');

    const reader = new FileReader();
    const extension = file.name.split('.').pop()?.toLowerCase();

    reader.onload = (e) => {
      const data = e.target?.result;
      try {
        if (extension === 'csv') {
          parseCSV(data as string, file.name);
        } else if (extension === 'xlsx' || extension === 'xls') {
          parseExcel(data, file.name);
        } else {
          addLog(`Unsupported file format: ${file.name}`, "error");
          setIsProcessing(false);
        }
      } catch (err) {
        addLog(`Error processing ${file.name}: ${err instanceof Error ? err.message : String(err)}`, "error");
        setIsProcessing(false);
      }
    };


    if (extension === 'csv') {
      reader.readAsText(file);
    } else {
      reader.readAsArrayBuffer(file);
    }
  };

  const parseCSV = (content: string, fileName: string) => {
    Papa.parse(content, {
      header: false, // Read as arrays first to find the header row
      skipEmptyLines: true,
      complete: (results: any) => {
        const discovered =
          importType === 'SF1_REGISTER'
            ? discoverSF1Table(results.data)
            : importType === 'SF2_ATTENDANCE'
              ? discoverSF2Table(results.data)
              : importType === 'SCHEDULES'
                ? discoverScheduleMatrix(results.data, fileName)
                : discoverTable(results.data);
        if (discovered) {
          setPendingDiscovered(prev => [...prev, { ...discovered, fileName }]);
          addLog(`File '${fileName}' successfully parsed.`, "info");
          setIsProcessing(false);
        } else {
          addLog("Could not find a valid data table in this file.", "error");
          setIsProcessing(false);
        }
      },
      error: (err: any) => {
        addLog(`CSV Parser Error: ${err.message}`, "error");
        setIsProcessing(false);
      }
    });
  };

  const parseExcel = (data: any, fileName: string) => {
    const workbook = XLSX.read(data, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];

    // Read as array of arrays to find where the table actually starts
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" }) as any[][];

    const discovered =
      importType === 'SF1_REGISTER'
        ? discoverSF1Table(rawRows)
        : importType === 'SF2_ATTENDANCE'
          ? discoverSF2Table(rawRows)
          : importType === 'SCHEDULES'
            ? discoverScheduleMatrix(rawRows, fileName)
            : discoverTable(rawRows);
    if (discovered) {
      addLog(`Table detected in '${fileName}' starting at row ${discovered.headerIndex + 1}`, "info");
      setPendingDiscovered(prev => [...prev, { ...discovered, fileName }]);
      setIsProcessing(false);
    } else {
      addLog("Failed to detect a table header. Please check your column names.", "error");
      setIsProcessing(false);
    }
  };

  /**
   * Scans rows to find which row contains the actual headers
   * based on common DepEd keywords.
   */
  const discoverTable = (rows: any[][]) => {
    const keywords = ['id', 'lrn', 'name', 'sex', 'gender', 'teacher', 'personnel', 'employee', 'first', 'middle', 'last', 'fund', 'position'];
    let headerIndex = -1;

    // Scan the first 20 rows for the header row
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const row = rows[i].map(cell => String(cell).toLowerCase().trim());
      const matches = row.filter(cell => keywords.some(k => cell.includes(k)));

      if (matches.length >= 2) { // Found at least 2 header keywords
        headerIndex = i;
        break;
      }
    }

    if (headerIndex === -1) {
      // SMART FALLBACK: If we're looking for SECTIONS_ADVISERS and no header found, 
      // check if row 0 looks like "Grade X, SectionName, FullName, Adviser..."
      if (importType === 'SECTIONS_ADVISERS' && rows.length > 0) {
        const firstRow = rows[0].map(cell => String(cell).toLowerCase());
        if (firstRow[0].includes('grade') || firstRow[2].includes('grade')) {
          addLog("Headerless data detected. Applying Smart Section Mapping...", "info");
          const dataRows = rows.map(row => ({
            'Grade Level': row[0],
            'Section Name': row[1],
            'Full Section Name': row[2],
            'Adviser Name': row[3],
            'Employee Code': row[4],
            'Floor': row[5],
            'Location': row[6],
            'Room': row[7]
          }));
          return { headerIndex: -1, data: dataRows, metadata: { headerless: true } };
        }
      }
      return null;
    }

    const headers = rows[headerIndex].map(h => String(h).trim());
    const dataRows = rows.slice(headerIndex + 1)
      .filter(row => row.some(cell => cell !== "")) // Remove empty rows
      .map(row => {
        const obj: any = {};
        headers.forEach((h, idx) => {
          if (h) obj[h] = row[idx];
        });
        return obj;
      });

    // Try to extract Grade Level from rows above the table
    let sheetGradeLevel: GradeLevel | string | null = null;
    for (let i = 0; i < headerIndex; i++) {
      const row = rows[i];
      for (let j = 0; j < row.length; j++) {
        const cell = String(row[j]).toLowerCase().trim();
        if (cell === 'grade level' || cell === 'grade') {
          const nextCell = String(row[j + 1] || '');
          const normalized = normalizeGradeLevel(nextCell);
          if (normalized) {
            sheetGradeLevel = normalized;
            break;
          }
        }
      }
      if (sheetGradeLevel) break;
    }

    return { headerIndex, data: dataRows, metadata: { sheetGradeLevel } };
  };

  /**
   * Specialized discovery for 2D schedule matrices
   */
  const discoverScheduleMatrix = (rows: any[][], fileName: string = '') => {
    let headerIndex = -1;
    let timeColIndex = -1;

    // Scan for "TIME" or a time-like string in column 0 or 1
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const row = rows[i].map(cell => String(cell).toLowerCase().trim());
      const tIdx = row.findIndex(cell => cell.includes('time') || /\d{1,2}:\d{2}/.test(cell));
      if (tIdx !== -1) {
        headerIndex = i;
        timeColIndex = tIdx;
        break;
      }
    }

    if (headerIndex === -1) return null;

    return { headerIndex, timeColIndex, rawRows: rows, fileName };
  };

  /**
   * Specialized discovery for DepEd SF5 reports (Report on Promotion)
   */
  const discoverSF5Table = (rows: any[][]) => {
    let headerIndex = -1;
    // Scan for LRN header
    for (let i = 0; i < Math.min(rows.length, 100); i++) {
      if (rows[i].some((cell: any) => String(cell).toUpperCase().includes('LRN'))) {
        headerIndex = i;
        break;
      }
    }

    if (headerIndex === -1) return null;

    const headers = rows[headerIndex].map((h: any) => String(h).toUpperCase().trim());
    const dataRows = rows.slice(headerIndex + 1);

    // Context-aware header scanning for merged cells
    const headerContextRows = rows.slice(Math.max(0, headerIndex - 1), Math.min(rows.length, headerIndex + 2));
    const combinedHeaders = headers.map((h, i) => {
      return headerContextRows.map(r => String(r[i] || '').toUpperCase().trim()).join(' ');
    });

    const findBestIndex = (keys: string[]) => {
      return combinedHeaders.findIndex(h => keys.some(k => h.includes(k)));
    };

    const colMap = (importType as string) === 'SF5_KINDER' ? {
      lrn: findBestIndex(['LRN']),
      name: findBestIndex(['NAME', 'LEARNER', 'LEARNER\'S']),
      standardScore: findBestIndex(['STANDARD', 'SCORE', 'SUMMATIVE', 'ASSESSMENT']),
      interpretation: findBestIndex(['INTERPRETATION']),
      appraisal: findBestIndex(['APPRAISED', 'APPRAISAL', 'GRADE ONE READY'])
    } : {
      lrn: findBestIndex(['LRN']),
      name: findBestIndex(['NAME', 'LEARNER', 'LEARNER\'S']),
      ave: findBestIndex(['GENERAL', 'AVE', 'AVERAGE', 'GA']),
      action: findBestIndex(['ACTION', 'TAKEN', 'PROMOTED', 'RETAINED', 'STATUS']),
      expectations: findBestIndex(['EXPECTATIONS', 'LEARNING AREA', 'SUBJECTS', 'FAILED'])
    };

    // Defaults for missing columns
    if (colMap.lrn === -1) colMap.lrn = headers.findIndex(h => h.includes('LRN')) || 1;
    if (colMap.name === -1) colMap.name = 2;
    if (colMap.ave === -1) colMap.ave = 3;
    if (colMap.action === -1) colMap.action = 4;

    return { headerIndex, data: dataRows, colMap, metadata: { type: importType, fileName: "" } };
  };

  const normalizeGradeLevel = (val: any): GradeLevel | string | null => {
    if (!val) return null;
    const raw = String(val).trim();
    const lower = raw.toLowerCase();
    if (lower.includes('kinder')) return GradeLevel.KINDER;
    // Use word-boundary regex to avoid substring mismatches (e.g. '1' matching inside '10').
    const numMatch = raw.match(/\b(1[012]|[1-9])\b/) || raw.match(/(1[012]|[1-9])/);
    if (numMatch) {
      const num = parseInt(numMatch[1], 10);
      const gradeMap: Record<number, GradeLevel> = {
        1: GradeLevel.G1,  2: GradeLevel.G2,  3: GradeLevel.G3,
        4: GradeLevel.G4,  5: GradeLevel.G5,  6: GradeLevel.G6,
        7: GradeLevel.G7,  8: GradeLevel.G8,  9: GradeLevel.G9,
        10: GradeLevel.G10, 11: GradeLevel.G11, 12: GradeLevel.G12,
      };
      if (gradeMap[num]) return gradeMap[num];
    }
    if (lower.includes('grade')) return raw;
    return null;
  };

  /**
   * Fuzzy matches headers by stripping non-alphanumeric chars
   */
  const getValue = (row: any, keys: string[]) => {
    const rowKeys = Object.keys(row);
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

    const cleanTargetKeys = keys.map(clean);

    for (const rk of rowKeys) {
      if (cleanTargetKeys.includes(clean(rk))) {
        const val = row[rk];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return val;
        }
      }
    }
    return null;
  };

  const discoverSF1Table = (rawRows: any[][]) => {
    const parsed = parseSF1SheetRows(rawRows);
    if (!parsed) return null;
    return {
      headerIndex: parsed.headerIndex,
      data: parsed.rows,
      metadata: {
        detectedGrade: parsed.detectedGrade,
        detectedSection: parsed.detectedSection,
      },
    };
  };

  const importSF1Register = async (discovered: any) => {
    const parsedRows = discovered.data || [];
    const { detectedGrade, detectedSection } = discovered.metadata || {};
    if (parsedRows.length === 0) {
      addLog('No SF1 learner rows detected.', 'error');
      return;
    }

    const [existingStudents, sections] = await Promise.all([
      db.getStudents(schoolYear),
      db.getSections(schoolYear),
    ]);

    const normalizedGrade = normalizeGradeLevel(detectedGrade);
    const matchedSection = sections.find(
      s =>
        detectedSection &&
        s.name.toLowerCase() === String(detectedSection).toLowerCase() &&
        (!normalizedGrade || s.gradeLevel === normalizedGrade)
    );

    const studentsToSave: Student[] = parsedRows.map((item: any, idx: number) => {
      const existing = existingStudents.find(s => s.lrn === item.student.lrn);
      const targetSecId = matchedSection?.id ?? existing?.sectionId ?? null;
      return {
        ...(existing || {}),
        id: existing?.id || `sf1-imp-${Date.now()}-${idx}`,
        lrn: String(item.student.lrn),
        firstName: item.student.firstName || existing?.firstName || '',
        middleName: item.student.middleName ?? existing?.middleName ?? null,
        lastName: item.student.lastName || existing?.lastName || '',
        gender: (item.student.gender || existing?.gender || 'Male') as 'Male' | 'Female',
        dateOfBirth: item.student.dateOfBirth ?? existing?.dateOfBirth ?? null,
        placeOfBirth: item.student.placeOfBirth ?? existing?.placeOfBirth ?? null,
        motherTongue: item.student.motherTongue ?? existing?.motherTongue ?? null,
        ipGroup: item.student.ipGroup ?? existing?.ipGroup ?? null,
        religion: item.student.religion ?? existing?.religion ?? null,
        addressStreet: item.student.addressStreet ?? existing?.addressStreet ?? null,
        addressBarangay: item.student.addressBarangay ?? existing?.addressBarangay ?? null,
        addressCity: item.student.addressCity ?? existing?.addressCity ?? null,
        addressProvince: item.student.addressProvince ?? existing?.addressProvince ?? null,
        address: item.student.address ?? existing?.address ?? null,
        contactNumber: item.student.contactNumber ?? existing?.contactNumber ?? null,
        sf1Remarks: item.student.sf1Remarks ?? existing?.sf1Remarks ?? null,
        gradeLevel: (matchedSection?.gradeLevel || existing?.gradeLevel || normalizedGrade || GradeLevel.G1) as GradeLevel,
        schoolYear,
        sectionId: targetSecId,
        enrolledAt: existing?.enrolledAt || new Date().toISOString().slice(0, 10),
        enrollmentStatus: targetSecId ? 'ENROLLED' : 'DRAFT',
      };
    });

    const saved = await db.saveStudents(studentsToSave);
    const familyBatch: StudentFamily[] = parsedRows.map((item: any, idx: number) => ({
      studentId: saved[idx]?.id || studentsToSave[idx].id,
      fatherName: item.family?.fatherName || null,
      motherName: item.family?.motherName || null,
      guardianName: item.family?.guardianName || null,
      guardianRelationship: item.family?.guardianRelationship || null,
      guardianContact: item.family?.guardianContact || null,
    }));
    await db.saveStudentFamiliesBatch(familyBatch);

    addLog(
      `SF1 Import complete (${discovered.fileName || 'SF1'}): ${saved.length} learner & family records synced${
        matchedSection ? ` to ${matchedSection.gradeLevel} - ${matchedSection.name}` : ''
      }.`,
      'success'
    );
  };

  const discoverSF2Table = (rawRows: any[][]) => {
    const parsed = parseSF2SheetRows(rawRows, schoolYear);
    if (!parsed) return null;
    return {
      headerIndex: parsed.headerIndex,
      data: parsed.rows,
      metadata: {
        detectedGrade: parsed.detectedGrade,
        detectedSection: parsed.detectedSection,
        monthKey: parsed.monthKey,
        schoolDays: parsed.schoolDays,
      },
    };
  };

  const importSF2Attendance = async (discovered: any) => {
    const parsedRows = discovered.data || [];
    const { detectedGrade, detectedSection, monthKey, schoolDays } = discovered.metadata || {};
    if (parsedRows.length === 0) {
      addLog('No SF2 learner attendance rows detected.', 'error');
      return;
    }

    const [sections, students] = await Promise.all([
      db.getSections(schoolYear),
      db.getStudents(schoolYear),
    ]);

    const normalizedGrade = normalizeGradeLevel(detectedGrade);
    const matchedSection =
      sections.find(
        s =>
          detectedSection &&
          s.name.toLowerCase() === String(detectedSection).toLowerCase() &&
          (!normalizedGrade || s.gradeLevel === normalizedGrade)
      ) || sections[0];

    if (!matchedSection) {
      addLog('No target section found for SF2 import.', 'error');
      return;
    }

    const targetStudents = students.filter(s => s.sectionId === matchedSection.id);
    const matchedRecords: any[] = [];
    parsedRows.forEach((row: any) => {
      const match = targetStudents.find(
        s =>
          s.lastName.toLowerCase() === String(row.lastName || '').toLowerCase() &&
          String(row.firstName || '').toLowerCase().includes(s.firstName.toLowerCase().split(' ')[0])
      );
      if (match) {
        matchedRecords.push({
          studentId: match.id,
          dailyCodes: row.dailyCodes || {},
          remarks: row.remarks || '',
          syncToStudent: Boolean(row.remarks),
        });
      }
    });

    await db.saveSF2Attendance({
      schoolYear,
      sectionId: matchedSection.id,
      monthKey,
      records: matchedRecords,
      schoolDays,
    });

    addLog(
      `SF2 Import complete (${discovered.fileName || 'SF2'}): synced ${matchedRecords.length} of ${parsedRows.length} learner attendance records for ${matchedSection.gradeLevel} - ${matchedSection.name} (${monthKey}).`,
      'success'
    );
  };

  const handleImportData = async () => {
    setIsProcessing(true);
    addLog(`Starting batch import of ${pendingDiscovered.length} file(s)...`, "info");
    
    for (const discovered of pendingDiscovered) {
      addLog(`Processing ${discovered.fileName || 'file'}...`, "info");
      if (importType === 'STUDENTS') {
        await importStudents(discovered.data, discovered.metadata);
      } else if (importType === 'SF1_REGISTER') {
        await importSF1Register(discovered);
      } else if (importType === 'SF2_ATTENDANCE') {
        await importSF2Attendance(discovered);
      } else if (importType === 'TEACHERS') {
        await importTeachers(discovered.data);
      } else if (importType === 'TEACHING_LOAD') {
        await importTeachingLoad(discovered.data);
      } else if (importType === 'SCHEDULES') {
        await importSchedules(discovered.rawRows, discovered.headerIndex, discovered.timeColIndex, discovered.fileName);
      } else if (importType === 'SECTIONS_ADVISERS') {
        await importSectionsAdvisers(discovered.data);
      }
    }
    
    setPendingDiscovered([]);
    setIsProcessing(false);
    addLog("Batch import complete.", "success");
  };

  const getPromotedGradeLevel = (grade: GradeLevel | string): GradeLevel | string => {
    switch (grade) {
      case GradeLevel.KINDER: return GradeLevel.G1;
      case GradeLevel.G1: return GradeLevel.G2;
      case GradeLevel.G2: return GradeLevel.G3;
      case GradeLevel.G3: return GradeLevel.G4;
      case GradeLevel.G4: return GradeLevel.G5;
      case GradeLevel.G5: return GradeLevel.G6;
      case GradeLevel.G6: return GradeLevel.G7;
      case GradeLevel.G7: return GradeLevel.G8;
      case GradeLevel.G8: return GradeLevel.G9;
      case GradeLevel.G9: return GradeLevel.G10;
      case GradeLevel.G10: return GradeLevel.G11;
      case GradeLevel.G11: return GradeLevel.G12;
      case GradeLevel.G12: return GradeLevel.G12;
      default: return grade;
    }
  };

  const importStudents = async (data: any[], metadata?: any) => {
    const existing = await db.getStudents(schoolYear);
    const newStudents: Student[] = [];
    let skippedCount = 0;
    let duplicateCount = 0;

    data.forEach((row, index) => {
      const lrn = getValue(row, ['LRN', 'StudentID', 'IDNumber', 'LRNNumber', 'StudentNo', 'No']);
      const firstName = getValue(row, ['FirstName', 'GivenName', 'Firstname']);
      const lastName = getValue(row, ['LastName', 'Surname', 'FamilyName', 'Lastname']);
      const fullName = getValue(row, ['Name', 'FullName', 'StudentName', 'NameofStudent', 'LearnersName']);
      const gender = getValue(row, ['Gender', 'Sex', 'GenderSex']);
      let grade = normalizeGradeLevel(getValue(row, ['Grade', 'GradeLevel', 'Level', 'GradeYear', 'YearLevel'])) || metadata?.sheetGradeLevel;
      const actionTaken = getValue(row, ['ActionTaken', 'Status', 'Remarks', 'Promoted']);
      const generalAverage = getValue(row, ['GeneralAverage', 'GenAve', 'Average', 'GPA']);

      let finalFirstName = firstName;
      let finalLastName = lastName;

      if ((!firstName || !lastName) && fullName) {
        const parts = String(fullName).split(',');
        if (parts.length > 1) {
          finalLastName = parts[0].trim();
          finalFirstName = parts[1].trim();
        } else {
          const spaceParts = String(fullName).trim().split(' ');
          finalFirstName = spaceParts[0];
          finalLastName = spaceParts.slice(1).join(' ');
        }
      }

      if (!lrn || !finalFirstName || !finalLastName || !grade) {
        skippedCount++;
        return;
      }

      // Check for promotion
      if (actionTaken && String(actionTaken).toUpperCase().includes('PROMOTED')) {
        grade = getPromotedGradeLevel(grade);
      }

      const lrnStr = String(lrn).trim();
      const isDuplicate = existing.some(s => s.lrn === lrnStr) || newStudents.some(s => s.lrn === lrnStr);
      if (isDuplicate) {
        duplicateCount++;
        return;
      }

      newStudents.push({
        id: `imp-${Date.now()}-${index}`,
        lrn: lrnStr,
        firstName: String(finalFirstName).trim(),
        lastName: String(finalLastName).trim(),
        gender: (String(gender).toLowerCase().startsWith('f')) ? 'Female' : 'Male',
        schoolYear: schoolYear,
        gradeLevel: grade,
        sectionId: null,
        enrolledAt: new Date().toISOString(),
        generalAverage: generalAverage ? parseFloat(String(generalAverage)) : null,
        actionTaken: actionTaken ? String(actionTaken).trim() : null
      });
    });

    const final = [...existing, ...newStudents];
    await db.saveStudents(final);

    addLog(`Import complete. Parsed ${data.length} records.`, "success");
    addLog(`Successfully enrolled: ${newStudents.length}`, "success");
    if (duplicateCount > 0) addLog(`Skipped existing LRNs: ${duplicateCount}`, "info");
    if (skippedCount > 0) addLog(`Skipped invalid data rows: ${skippedCount}`, "error");
    setIsProcessing(false);
  };

  const importSF5Students = async (dataRows: any[], colMap: any, fileName: string) => {
    const existing = await db.getStudents(schoolYear);
    const sections = await db.getSections(schoolYear);
    const newStudents: Student[] = [];
    let updatedCount = 0;
    let createCount = 0;
    let currentGender: 'Male' | 'Female' = 'Male';

    const summaries: Record<string, string> = {};
    let inSummaryTable = false;
    let inProgressTable = false;

    // Detect Grade and Section from headers if possible
    let fileGradeLevel: string | null = null;
    let fileSectionName: string | null = null;
    
    for (let i = 0; i < Math.min(dataRows.length, 50); i++) {
       const rowText = dataRows[i].join(' ').toUpperCase();
       if (rowText.includes('GRADE LEVEL') || rowText.includes('GRADE:')) {
          const g = dataRows[i].find((c: any) => normalizeGradeLevel(c));
          if (g) fileGradeLevel = normalizeGradeLevel(g);
       }
       if (rowText.includes('SECTION')) {
          const matched = sections.find(sec => rowText.includes(sec.name.toUpperCase()));
          if (matched) fileSectionName = matched.name;
       }
    }

    dataRows.forEach((row, idx) => {
      const rowText = row.join(' ').toUpperCase();
      const firstThreeCells = row.slice(0, 3).join(' ').toUpperCase();

      // A. Aggregate Table Detection
      if (rowText.includes('SUMMARY TABLE')) {
        inSummaryTable = true;
        inProgressTable = false;
      }
      if (rowText.includes('LEVEL OF PROGRESS') || rowText.includes('LEVEL OF PROFICIENCY')) {
        inProgressTable = true;
        inSummaryTable = false;
      }

      // Skip student processing for header rows
      if (rowText.includes('SUMMARY TABLE') || rowText.includes('LEVEL OF PROGRESS') || rowText.includes('LEVEL OF PROFICIENCY')) return;

      // B. Aggregate Data Extraction
      if (inSummaryTable) {
        const label = String(row[0] || '').toUpperCase();
        const m = String(row[1] || '').trim();
        const f = String(row[2] || '').trim();
        const t = String(row[3] || '').trim();

        if (label.includes('PROMOTED') && !label.includes('CONDITIONALLY')) {
          summaries['p_m'] = m; summaries['p_f'] = f; summaries['p_t'] = t;
        } else if (label.includes('CONDITIONALLY') || label.includes('FURTHER INTERVENTION')) {
          summaries['c_m'] = m; summaries['c_f'] = f; summaries['c_t'] = t;
        } else if (label.includes('RETAINED')) {
          summaries['r_m'] = m; summaries['r_f'] = f; summaries['r_t'] = t;
        }
      }

      if (inProgressTable) {
        const label = String(row[0] || '').toUpperCase();
        const m = String(row[1] || '').trim();
        const f = String(row[2] || '').trim();
        const t = String(row[3] || '').trim();
        
        if (label.includes('EXPECTATIONS') || label.includes('130')) {
          summaries['l_dnme_m'] = m; summaries['l_dnme_f'] = f; summaries['l_dnme_t'] = t;
        } else if (label.includes('FAIRLY') || label.includes('120')) {
          summaries['l_fs_m'] = m; summaries['l_fs_f'] = f; summaries['l_fs_t'] = t;
        } else if (label.includes('SATISFACTORY') && !label.includes('FAIRLY') && !label.includes('VERY') && (label.includes('80-84') || label.includes('80-119'))) {
          summaries['l_s_m'] = m; summaries['l_s_f'] = f; summaries['l_s_t'] = t;
        } else if (label.includes('VERY SATISFACTORY') || label.includes('70-79')) {
          summaries['l_vs_m'] = m; summaries['l_vs_f'] = f; summaries['l_vs_t'] = t;
        } else if (label.includes('OUTSTANDING') || label.includes('69')) {
          summaries['l_o_m'] = m; summaries['l_o_f'] = f; summaries['l_o_t'] = t;
        }
      }

      // 1. GENDER DETECTION (Row-based)
      if ((firstThreeCells.includes('FEMALE') || firstThreeCells.includes('F E M A L E')) && !firstThreeCells.includes('TOTAL')) {
        currentGender = 'Female';
        return;
      } else if ((firstThreeCells.includes('MALE') || firstThreeCells.includes('M A L E')) && !firstThreeCells.includes('TOTAL')) {
        currentGender = 'Male';
        return;
      }

      // 2. LRN EXTRACTION (Content-First)
      let lrn = '';
      const cellWithLRN = row.find((cell: any) => {
        const s = String(cell || '').trim().replace(/\D/g, '');
        return s.length === 12;
      });
      if (cellWithLRN) lrn = String(cellWithLRN).trim().replace(/\D/g, '');
      
      if (!lrn || lrn.length < 10) {
        if (colMap.lrn !== -1) lrn = String(row[colMap.lrn] || '').trim().replace(/\D/g, '');
      }

      const name = colMap.name !== -1 ? String(row[colMap.name]).trim() : '';
      if (!lrn && !name) return; // Skip if neither LRN nor Name found
      if (lrn && lrn.length < 10) lrn = ''; // Invalidate too short LRNs but keep the row if name exists
      let finalFirstName = '';
      let finalLastName = '';

      if (name.includes(',')) {
        const parts = name.split(',');
        finalLastName = parts[0].trim();
        finalFirstName = parts[1].trim();
      } else {
        const spaceParts = name.split(/\s+/);
        if (spaceParts.length >= 2) {
          finalLastName = spaceParts[spaceParts.length - 1];
          finalFirstName = spaceParts.slice(0, spaceParts.length - 1).join(' ');
        } else {
          finalLastName = spaceParts[0];
          finalFirstName = 'Learner';
        }
      }

      // Check if student exists
      const existingIdx = existing.findIndex(s => s.lrn === lrn);
      const student = existingIdx !== -1 ? existing[existingIdx] : null;

      const updatedStudent: Partial<Student> = {
        lrn,
        firstName: finalFirstName || (student?.firstName || ''),
        lastName: finalLastName || (student?.lastName || ''),
        gender: currentGender,
        schoolYear: schoolYear,
        enrolledAt: student?.enrolledAt || new Date().toISOString()
      };

      if ((importType as string) === 'SF5_KINDER') {
        updatedStudent.kinderStandardScore = colMap.standardScore !== -1 ? parseInt(String(row[colMap.standardScore]).replace(/[^0-9]/g, '')) || null : null;
        updatedStudent.kinderInterpretation = colMap.interpretation !== -1 ? String(row[colMap.interpretation]).trim().toUpperCase() : null;
        const appraisal = colMap.appraisal !== -1 ? String(row[colMap.appraisal]).trim() : null;
        updatedStudent.kinderAppraisal = appraisal;
        // Preserve original grade level. Promotion happens in the SF5 Transfer workflow, not here.
        updatedStudent.gradeLevel = student?.gradeLevel || GradeLevel.KINDER;
      } else {
        updatedStudent.generalAverage = colMap.ave !== -1 ? parseFloat(String(row[colMap.ave]).replace(/[^0-9.]/g, '')) || null : null;
        const action = colMap.action !== -1 ? String(row[colMap.action]).trim().toUpperCase() : null;
        updatedStudent.actionTaken = action;
        updatedStudent.didNotMeetExpectations = colMap.expectations !== -1 ? String(row[colMap.expectations]).trim() : null;
        // Preserve original grade level. Promotion happens in the SF5 Transfer workflow, not here.
        updatedStudent.gradeLevel = student?.gradeLevel || fileGradeLevel || GradeLevel.G1;
      }

      if (existingIdx !== -1) {
        existing[existingIdx] = { ...existing[existingIdx], ...updatedStudent } as Student;
        updatedCount++;
      } else {
        newStudents.push({
          id: `imp-sf5-${Date.now()}-${idx}`,
          ...updatedStudent,
          sectionId: null,
          enrollmentStatus: 'DRAFT',
          importBatch: fileName
        } as Student);
        createCount++;
      }
    });

    // Save Digital Copy
    await db.saveSF5Imports([{
       filename: fileName,
       gradeLevel: fileGradeLevel || 'Unknown',
       section: fileSectionName || 'Unknown',
       schoolYear: schoolYear,
       data: JSON.stringify(dataRows)
    }]);

    // Save Summaries if any were found
    if (Object.keys(summaries).length > 0) {
      let detectedSectionId: string | null = null;
      if (fileSectionName) {
         detectedSectionId = sections.find(s => s.name === fileSectionName)?.id || null;
      }

      if (detectedSectionId) {
        const settingsToSave = Object.entries(summaries).map(([key, value]) => ({
          setting_key: `sf5_sum_${schoolYear}_${detectedSectionId}_${key}`,
          setting_value: value
        }));
        await db.saveSettings(settingsToSave);
        addLog(`Summary table data preserved for ${fileSectionName}.`, "success");
      }
    }

    const final = [...existing, ...newStudents];
    await db.saveStudents(final);

    addLog(`SF5 Import complete for ${fileName}. Processed ${dataRows.length} rows.`, "success");
    addLog(`Successfully updated: ${updatedCount}`, "success");
    addLog(`Successfully added new: ${createCount}`, "success");
  };

  const importTeachers = async (data: any[]) => {
    const existing = await db.getTeachers();
    const newTeachers: Teacher[] = [];
    let skippedCount = 0;
    let duplicateCount = 0;

    data.forEach((row, index) => {
      const empId = getValue(row, [
        'EmployeeID', 'ID', 'EmployeeNo', 'EmployeeNumber', 'IDNumber', 'StaffID',
        'PersonnelID', 'EmpID', 'No', 'RefNo'
      ]);
      const name = getValue(row, [
        'Name', 'FullName', 'NameofTeacher', 'TeacherName', 'PersonnelName',
        'NameofPersonnel', 'StaffName'
      ]);
      const pos = getValue(row, ['Position', 'Rank', 'Designation', 'Title']);
      const gender = getValue(row, ['Gender', 'Sex']);
      const status = getValue(row, ['Status', 'AppointmentStatus', 'NatureofAppointment']);

      if (!empId || !name) {
        skippedCount++;
        return;
      }

      const empIdStr = String(empId).trim();
      const isDuplicate = existing.some(t => t.employeeId === empIdStr) || newTeachers.some(t => t.employeeId === empIdStr);
      if (isDuplicate) {
        duplicateCount++;
        return;
      }

      let finalStatus = AppointmentStatus.REGULAR;
      if (status) {
        const s = String(status).toLowerCase();
        if (s.includes('prov')) finalStatus = AppointmentStatus.PROVISIONAL;
        else if (s.includes('sub')) finalStatus = AppointmentStatus.SUBSTITUTE;
        else if (s.includes('cont')) finalStatus = AppointmentStatus.CONTRACTUAL;
      }

      newTeachers.push({
        id: `imp-${Date.now()}-${index}`,
        employeeId: empIdStr,
        name: String(name).trim(),
        gender: (String(gender).toLowerCase().startsWith('f')) ? 'Female' : 'Male',
        position: String(pos || 'Teacher I'),
        status: finalStatus,
        isAdviserEligible: true,
        specialization: [],
        degree: '',
        yearsInService: 0,
        availability: []
      });
    });

    const final = [...existing, ...newTeachers];
    await db.saveTeachers(final);

    addLog(`SF7 Import complete. Parsed ${data.length} records.`, "success");
    addLog(`Successfully added teachers: ${newTeachers.length}`, "success");
    if (duplicateCount > 0) addLog(`Skipped existing IDs: ${duplicateCount}`, "info");
    if (skippedCount > 0) addLog(`Skipped records with missing headers: ${skippedCount}`, "error");
    setIsProcessing(false);
  };

  const importTeachingLoad = async (data: any[]) => {
    const existing = await db.getTeachers();
    const newTeachers: Teacher[] = [];
    let skippedCount = 0;
    let duplicateCount = 0;

    data.forEach((row, index) => {
      const firstName = getValue(row, ['FIRST', 'FirstName', 'First']);
      const middleName = getValue(row, ['MIDDLE', 'MiddleName', 'Middle']);
      const lastName = getValue(row, ['LAST', 'LastName', 'Last']);
      const fullName = getValue(row, ['FULLNAME', 'Name', 'FullName']);
      const gender = getValue(row, ['GENDER', 'Sex']);
      const fundSource = getValue(row, ['FUNDSOURCE', 'Fund', 'Source']);
      const position = getValue(row, ['POSITION', 'Rank']);
      const natureOfAppointment = getValue(row, ['NATUREOFAPPOINTMENT', 'Nature']);
      const baccalaureate = getValue(row, ['DEGREEFINISHEDBACCALAUREATE', 'Baccalaureate', 'Degree']);
      const major = getValue(row, ['MAJORSPECIALIZATION', 'Major', 'Specialization']);
      const minor = getValue(row, ['MINOR', 'Minor']);
      const postGraduate = getValue(row, ['POSTGRADUATEDEGREE', 'PostGraduate']);
      const learningAreas = getValue(row, ['LEARNINGAREASTAUGHT', 'LearningAreas']);
      const others = getValue(row, ['OTHERS', 'Others']);
      const adviserStr = String(getValue(row, ['NONADVISERS', 'Advisers', 'Adviser']) || '').toLowerCase();
      const dateOfAppointment = getValue(row, ['DATEOFPERMANENTAPPOINTMENT', 'DateOfAppointment']);
      const dateOfBirth = getValue(row, ['DATEOFBIRTH', 'DOB']);

      if (!firstName && !lastName && !fullName) {
        skippedCount++;
        return;
      }

      let finalFirst = firstName;
      let finalLast = lastName;
      if (!firstName && !lastName && fullName) {
        const parts = String(fullName).trim().split(' ');
        finalFirst = parts[0];
        finalLast = parts.slice(1).join(' ');
      }

      const generatedName = `${finalFirst || ''} ${middleName || ''} ${finalLast || ''}`.trim().replace(/\s+/g, ' ');
      const providedFullName = fullName ? String(fullName).trim().replace(/\s+/g, ' ') : '';
      
      // Identify existing teacher by name (either generated or provided)
      const existingTeacher = existing.find(t => 
        t.name.toLowerCase() === generatedName.toLowerCase() ||
        (providedFullName && t.name.toLowerCase() === providedFullName.toLowerCase()) ||
        (t.firstName && t.lastName && t.firstName.toLowerCase() === (finalFirst || '').toLowerCase() && t.lastName.toLowerCase() === (finalLast || '').toLowerCase())
      );
      
      const isAdviserEligible = !adviserStr.includes('non');
      let status = AppointmentStatus.REGULAR;
      if (String(natureOfAppointment).toLowerCase().includes('prov')) status = AppointmentStatus.PROVISIONAL;

      if (existingTeacher) {
        // Update existing
        const updated = {
          ...existingTeacher,
          firstName: finalFirst,
          middleName: middleName,
          lastName: finalLast,
          gender: String(gender).toLowerCase().startsWith('m') ? 'Male' as const : 'Female' as const,
          fundSource,
          position: position || existingTeacher.position,
          natureOfAppointment,
          status,
          baccalaureate,
          major,
          minor,
          postGraduate,
          learningAreas,
          others,
          isAdviserEligible,
          dateOfAppointment,
          dateOfBirth
        };
        newTeachers.push(updated);
        duplicateCount++; // Tracking as updated
      } else {
        // Create new
        newTeachers.push({
          id: `imp-${Date.now()}-${index}`,
          employeeId: `EMP-${Date.now()}-${index}`,
          name: generatedName,
          firstName: finalFirst,
          middleName: middleName,
          lastName: finalLast,
          gender: String(gender).toLowerCase().startsWith('m') ? 'Male' : 'Female',
          fundSource,
          position: String(position || 'Teacher I'),
          natureOfAppointment,
          status,
          isAdviserEligible,
          specialization: [],
          degree: baccalaureate || null,
          baccalaureate,
          major,
          minor,
          postGraduate,
          learningAreas,
          others,
          yearsInService: 0,
          availability: [],
          dateOfAppointment,
          dateOfBirth
        });
      }
    });

    if (newTeachers.length > 0) {
      await db.saveTeachers(newTeachers);
    }

    addLog(`Teaching Load Import complete. Parsed ${data.length} records.`, "success");
    addLog(`New teachers created: ${newTeachers.length - duplicateCount}`, "success");
    addLog(`Existing teachers updated: ${duplicateCount}`, "info");
    if (skippedCount > 0) addLog(`Skipped records with missing names: ${skippedCount}`, "error");
    setIsProcessing(false);
  };

  const importSchedules = async (rows: any[][], headerIndex: number, firstTimeCol: number, fileName: string = '') => {
    const teachers = await db.getTeachers();
    const sections = await db.getSections(schoolYear);
    const newSchedules: Schedule[] = [];
    const sectionUpdates: Partial<Section>[] = [];

    const normalizeTime = (t: string, shift?: 'AM' | 'PM') => {
      if (!t) return "00:00:00";
      let time = t.trim().toUpperCase().replace('NN', 'PM').replace(/\s+/g, '').replace('.', ':');
      
      // If it's just a number like "1", convert to "01:00"
      if (/^\d{1,2}$/.test(time)) time = time.padStart(2, '0') + ':00';
      
      // If it's HMM format like "145", convert to "01:45"
      if (/^\d{3,4}$/.test(time) && !time.includes(':')) {
        const h = time.length === 3 ? '0' + time[0] : time.slice(0, 2);
        const m = time.slice(-2);
        time = `${h}:${m}`;
      }

      const isPM = time.includes('PM') || shift === 'PM';
      const isAM = time.includes('AM') || shift === 'AM';
      
      // Remove all letters
      let clean = time.replace(/[A-Z]/g, '').trim();
      if (!clean.includes(':')) clean += ':00';
      
      const parts = clean.split(':');
      let h = parseInt(parts[0] || '0');
      let m = parts[1] || '00';
      
      if (isPM && h !== 12) h += 12;
      if (isAM && h === 12) h = 0;
      
      // Extra safety for school hours: 1:00-6:59 without AM/PM is usually PM
      if (!time.includes('AM') && !time.includes('PM') && !shift) {
          if (h >= 1 && h <= 6) h += 12;
      }

      return `${h.toString().padStart(2, '0')}:${m.padStart(2, '0')}:00`;
    };

    const findTeacher = (input: string) => {
      if (!input) return null;
      const cleanInput = input.trim().toUpperCase().replace(/[\.\,]/g, '');
      
      // 1. Exact or Partial Name Match
      let found = teachers.find(t => 
        t.name.toUpperCase().includes(cleanInput) || 
        cleanInput.includes(t.lastName?.toUpperCase() || "___")
      );
      if (found) return found;

      // 2. Initials Match (e.g., "JSC" for "Juan S. Cruz")
      found = teachers.find(t => {
        const parts = t.name.toUpperCase().split(' ').filter(p => p.length > 0);
        const initials = parts.map(p => p[0]).join('');
        const initialsWithMiddle = parts.length > 2 ? parts[0][0] + parts[parts.length - 2][0] + parts[parts.length - 1][0] : '';
        return initials === cleanInput || initialsWithMiddle === cleanInput;
      });
      if (found) return found;

      // 3. Last Name + First Initial (e.g., "CRUZ J")
      found = teachers.find(t => {
        const lastName = t.lastName?.toUpperCase() || "";
        const firstInitial = t.name.toUpperCase()[0];
        const combined = (lastName + firstInitial).replace(/\s/g, '');
        const combinedAlt = (lastName + " " + firstInitial).replace(/\s/g, '');
        return cleanInput === combined || cleanInput === combinedAlt;
      });

      return found;
    };

    addLog(`Analyzing multi-grid structure...`, "info");

    // 1. Identify all 'TIME' columns and map Sections/Advisers
    const timeCols: number[] = [];
    const colToSection: { [key: number]: Section } = {};
    const colToAdviser: { [key: number]: string } = {};

    const headerRow = rows[headerIndex];
    const prevRow = headerIndex > 0 ? rows[headerIndex - 1] : [];
    const adviserRow = rows[headerIndex + 1] || [];

    headerRow.forEach((cell, i) => {
      const val = String(cell || '').trim().toUpperCase();
      if (val === 'TIME') {
        timeCols.push(i);
      }
    });

    if (timeCols.length === 0) timeCols.push(firstTimeCol);

    let teacherColIndex = -1;

    // INFER SECTION FROM FILENAME
    let inferredSection: Section | undefined;
    const sectionMatch = fileName.match(/\((.*?)\)/);
    if (sectionMatch) {
       const secName = sectionMatch[1].toUpperCase();
       addLog(`Extracted target Section from filename: ${secName}`, "info");
       
       inferredSection = sections.find(s => s.name.toUpperCase() === secName);
       if (!inferredSection) {
         addLog(`Section ${secName} not found in Registry. Auto-creating virtual section.`, "info");
         const isPM = secName.startsWith('PM');
          let grade = GradeLevel.G10;
          const parts = secName.toUpperCase().split('-');
          const numPart = parts.find(p => !isNaN(parseInt(p)));
          if (parts.includes('K')) grade = GradeLevel.KINDER;
          else if (numPart) grade = `Grade ${parseInt(numPart)}` as GradeLevel;
         inferredSection = {
            id: `s-imp-${Date.now()}`,
            name: secName,
            gradeLevel: grade,
            schoolYear: schoolYear,
            shift: isPM ? Shift.PM : Shift.AM,
            adviserId: null,
            room: '',
            capacity: 40,
            status: 'OK'
         };
         sectionUpdates.push(inferredSection);
         sections.push(inferredSection);
       }
    }

    // Map columns to Sections (Check current row and row above)
    headerRow.forEach((cell, i) => {
      if (timeCols.includes(i)) return;
      
      const val = String(cell || '').trim().toUpperCase();
      const upperVal = val.toUpperCase();
      const prevVal = String(prevRow[i] || '').trim().toUpperCase();

      if (upperVal.includes('TEACHER')) {
         teacherColIndex = i;
         return;
      }

      if (inferredSection && upperVal.includes('SUBJECT')) {
         colToSection[i] = inferredSection;
         addLog(`Mapped Subject column ${i} to inferred Section: ${inferredSection.name}`, "info");
         return;
      }

      // Try finding section name in current row or row above
      let section = sections.find(s => s.name.toUpperCase() === upperVal || s.name.toUpperCase() === prevVal);
      
      if (section) {
        colToSection[i] = section;
        addLog(`Mapped Column ${i} to Section: ${section.name}`, "info");

        // The value in the headerRow might be the adviser if section name was in prevRow
        let adviserName = "";
        if (sections.find(s => s.name.toUpperCase() === prevVal)) {
          adviserName = String(cell || '').trim(); // Current row has adviser
        } else if (sections.find(s => s.name.toUpperCase() === upperVal)) {
          adviserName = String(adviserRow[i] || '').trim(); // Row below has adviser
        }

        const teacher = findTeacher(adviserName);
        if (teacher) {
          colToAdviser[i] = teacher.id;
          if (section.adviserId !== teacher.id) {
            sectionUpdates.push({ id: section.id, adviserId: teacher.id });
          }
        }
      }
    });

    // 2. Process Data Rows
    const dataStartOffset = (teacherColIndex !== -1 || inferredSection) ? 1 : 2;
    const dataRows = rows.slice(headerIndex + dataStartOffset);
    
    dataRows.forEach((row, rowIndex) => {
      let currentTime = "";
      
      row.forEach((cell, colIndex) => {
        if (timeCols.includes(colIndex)) {
          const val = String(cell || '').trim();
          if (val && /\d/.test(val)) {
            currentTime = val.replace(/[^\d:APM\s\-–—\.]/gi, '-').replace(/\-+/g, '-').trim();
          }
          return;
        }

        if (!currentTime) return;
        const section = colToSection[colIndex];
        if (!section) return;

        const cellValue = String(cell || '').trim();
        if (!cellValue) return;

        const timeParts = currentTime.split(/[^0-9:APM\.]+/i).filter(p => p.length > 0);
        let fallbackShift = "";
        if (currentTime.toUpperCase().includes('PM')) fallbackShift = "PM";
        else if (currentTime.toUpperCase().includes('AM')) fallbackShift = "AM";

        const startTime = normalizeTime(timeParts[0], (fallbackShift || section.shift) as any);
        const endTime = normalizeTime(timeParts[1] || timeParts[0], (fallbackShift || section.shift) as any);

        let subject = cellValue.toUpperCase();
        let teacherId: string | null = null;

        if (teacherColIndex !== -1 && row[teacherColIndex]) {
          const tVal = String(row[teacherColIndex]).trim();
          const teacher = findTeacher(tVal);
          if (teacher) teacherId = teacher.id;
        }

        if (!teacherId) {
          const splitters = [' - ', '-', '–', '/', '\n'];
          for (const s of splitters) {
            if (cellValue.includes(s)) {
              const parts = cellValue.split(s).map(p => p.trim());
              const teacher = findTeacher(parts[parts.length - 1]);
              if (teacher) {
                subject = parts.slice(0, -1).join(' ').toUpperCase();
                teacherId = teacher.id;
                break;
              }
            }
          }
          if (!teacherId) {
            const words = cellValue.split(' ');
            if (words.length > 1) {
              const teacher = findTeacher(words[words.length - 1]);
              if (teacher) {
                subject = words.slice(0, -1).join(' ').toUpperCase();
                teacherId = teacher.id;
              }
            }
          }
        }

        if (['RECESS', 'FLAG', 'PREPARATION', 'LUNCH', 'BREAK'].some(k => subject.includes(k))) {
          teacherId = null;
        }

        newSchedules.push({
          id: `new-imp-${Date.now()}-${rowIndex}-${colIndex}`,
          sectionId: section.id,
          subject,
          teacherId: teacherId as any,
          schoolYear: schoolYear,
          startTime,
          endTime,
          days: ['M', 'T', 'W', 'Th', 'F']
        });
      });
    });

    if (newSchedules.length > 0) {
      setPreviewSchedules(newSchedules);
      setPreviewSections(sectionUpdates as Section[]);
      addLog(`Parsed ${newSchedules.length} schedules. Review them below before executing.`, "info");
    } else {
      addLog(`No valid data found. Check if Section names match your Registry.`, "error");
    }
    setIsProcessing(false);
  };

  const handleFinalizeScheduleImport = async () => {
    setIsProcessing(true);
    
    try {
      if (previewSections.length > 0) {
        addLog(`Creating/Updating ${previewSections.length} sections...`, "info");
        await db.saveSections(previewSections);
      }

      addLog(`Injecting ${previewSchedules.length} schedules...`, "info");
      await db.saveSchedules(previewSchedules);
      
      addLog(`Master Registry Updated Successfully!`, "success");
      setPreviewSchedules([]);
      setPreviewSections([]);
    } catch (err) {
      addLog(`Import Failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
    setIsProcessing(false);
  };

  const importSectionsAdvisers = async (data: any[]) => {
    addLog("Analyzing Sections and Advisers...", "info");
    const sections = await db.getSections(schoolYear);
    const teachers = await db.getTeachers();
    
    const newSections: Section[] = [];
    const newTeachers: Teacher[] = [];
    const sectionUpdates: Section[] = [];
    
    let createdCount = 0;
    let updatedCount = 0;

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const rawGrade = getValue(row, ['Grade Level', 'Grade', 'Level']);
      const sectionName = String(getValue(row, ['Section Name', 'Section']) || '').trim();
      const adviserName = String(getValue(row, ['Adviser Name', 'Adviser', 'Teacher']) || '').trim();
      const room = String(getValue(row, ['Room', 'RoomNo']) || '').trim();
      const location = String(getValue(row, ['Location', 'Building', 'Floor']) || '').trim();

      const gradeLevel = normalizeGradeLevel(rawGrade);
      if (!gradeLevel || !sectionName) continue;

      // Find or Prepare Teacher
      let teacherId: string | null = null;
      if (adviserName) {
        const existingTeacher = teachers.find(t => t.name.toLowerCase() === adviserName.toLowerCase()) ||
                               newTeachers.find(t => t.name.toLowerCase() === adviserName.toLowerCase());
        
        if (existingTeacher) {
          teacherId = existingTeacher.id;
        } else {
          // Create placeholder teacher
          const tempId = `t-imp-${Date.now()}-${i}`;
          const placeholder: Teacher = {
            id: tempId,
            employeeId: getValue(row, ['Employee Code', 'EmpID', 'ID']) || `EMP-AUTO-${Date.now()}-${i}`,
            name: adviserName,
            gender: 'Female', // Default, user can fix later
            position: 'Teacher I',
            status: AppointmentStatus.REGULAR,
            isAdviserEligible: true,
            specialization: [],
            degree: '',
            yearsInService: 0,
            availability: []
          };
          newTeachers.push(placeholder);
          teacherId = tempId;
          addLog(`New teacher detected: ${adviserName}`, "info");
        }
      }

      // Find or Prepare Section
      const existingSection = sections.find(s => s.name.toLowerCase() === sectionName.toLowerCase() && s.gradeLevel === gradeLevel) ||
                             newSections.find(s => s.name.toLowerCase() === sectionName.toLowerCase() && s.gradeLevel === gradeLevel);

      if (existingSection) {
        // Update existing section
        const updated: Section = {
          ...existingSection,
          adviserId: teacherId || existingSection.adviserId,
          room: room || existingSection.room,
          status: 'OK'
        };
        // If it was already in sections, add to updates
        if (sections.includes(existingSection)) {
          sectionUpdates.push(updated);
          updatedCount++;
        } else {
          // If it was in newSections, update it there
          const idx = newSections.findIndex(s => s.id === existingSection.id);
          newSections[idx] = updated;
        }
      } else {
        // Create new section
        const newSec: Section = {
          id: `s-imp-${Date.now()}-${i}`,
          name: sectionName,
          gradeLevel,
          schoolYear,
          adviserId: teacherId,
          room: room,
          shift: Shift.AM, // Default
          capacity: 45,
          status: 'OK'
        };
        newSections.push(newSec);
        createdCount++;
        addLog(`New section detected: ${gradeLevel} - ${sectionName}`, "info");
      }
    }

    try {
      // 1. Save new teachers first to get their real IDs
      if (newTeachers.length > 0) {
        addLog(`Saving ${newTeachers.length} new teachers...`, "info");
        const savedTeachers = await db.saveTeachers(newTeachers);
        
        // Map placeholder IDs to real IDs
        newSections.forEach(s => {
          if (s.adviserId?.startsWith('t-imp-')) {
            const t = savedTeachers.find(st => st.name === newTeachers.find(nt => nt.id === s.adviserId)?.name);
            if (t) s.adviserId = t.id;
          }
        });
        sectionUpdates.forEach(s => {
          if (s.adviserId?.startsWith('t-imp-')) {
            const t = savedTeachers.find(st => st.name === newTeachers.find(nt => nt.id === s.adviserId)?.name);
            if (t) s.adviserId = t.id;
          }
        });
      }

      // 2. Save Sections
      const allSectionChanges = [...newSections, ...sectionUpdates];
      if (allSectionChanges.length > 0) {
        addLog(`Injecting ${allSectionChanges.length} section records...`, "info");
        await db.saveSections(allSectionChanges);
      }

      addLog(`Import Complete! Created ${createdCount} sections, Updated ${updatedCount}.`, "success");
    } catch (err) {
      addLog(`Import Failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }

    setIsProcessing(false);
  };

  const importModeOptions: Array<{ id: 'STUDENTS' | 'SF1_REGISTER' | 'SF2_ATTENDANCE' | 'TEACHERS' | 'TEACHING_LOAD' | 'SCHEDULES' | 'SECTIONS_ADVISERS'; label: string }> = [
    { id: 'STUDENTS', label: 'Students Enrollment' },
    { id: 'SF1_REGISTER', label: 'SF1 School Register' },
    { id: 'SF2_ATTENDANCE', label: 'SF2 Daily Attendance' },
    { id: 'TEACHERS', label: 'Teacher SF7 Master' },
    { id: 'TEACHING_LOAD', label: 'Teaching Load Data' },
    { id: 'SCHEDULES', label: 'Class Schedules' },
    { id: 'SECTIONS_ADVISERS', label: 'Sections & Advisers' },
  ];

  return (
    <div className="space-y-3">
      {/* Mode & Action Bar */}
      <div className="page-toolbar">
        <div className="inline-flex flex-wrap rounded-md border border-slate-300 bg-slate-100 p-0.5">
          {importModeOptions.map(opt => (
            <button
              key={opt.id}
              onClick={() => setImportType(opt.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                importType === opt.id ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="action-group">
          {importType === 'SCHEDULES' && (
            <button
              onClick={() => {
                const csvData =
                  'AM SHIFT,,,,,,,\nGRADE 7,JOY,LOVE,Grade 9,HOPE,FAITH,,\nTIME,ADVISER,ADVISER,Time,ADVISER,ADVISER,,\n5:30AM-6:00AM,FLAG CEREMONY,,5:30AM-6:00AM,FLAG CEREMONY,,\n6:00AM-6:45AM,FILIPINO-TEACHER,MAPEH-TEACHER,6:00AM-6:45AM,VE-TEACHER,AP-TEACHER,,\n9:00AM-9:15AM,RECESS,,9:00AM-9:15AM,RECESS,,';
                const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.setAttribute('href', url);
                link.setAttribute('download', 'Schedule_Template.csv');
                link.click();
              }}
              className="btn-ghost"
            >
              Download Schedule Template
            </button>
          )}
          {pendingDiscovered.length > 0 && !isProcessing && previewSchedules.length === 0 && (
            <button onClick={handleImportData} className="btn-success">
              Execute Batch Import ({pendingDiscovered.length} {pendingDiscovered.length === 1 ? 'file' : 'files'})
            </button>
          )}
        </div>
      </div>

      {/* Compact Forms Notice */}
      <div className="px-3.5 py-2 rounded-md border border-indigo-200 bg-indigo-50/70 flex items-center gap-2.5 text-xs text-indigo-800">
        <span className="font-semibold uppercase text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 border border-indigo-200">DepEd Forms</span>
        <span>
          <strong>SF1 School Register</strong> imports learners, addresses &amp; parents; <strong>SF2 Daily Attendance</strong> imports monthly daily attendance sheets. For SF5 files, use the <strong>Report on Promotion (SF5)</strong> module.
        </span>
      </div>

      {/* Upload Dropzone */}
      <div className="enterprise-panel p-4">
        <div
          className={`relative border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
            dragActive ? 'border-blue-500 bg-blue-50/60' : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50/70'
          } ${isProcessing ? 'opacity-50 pointer-events-none' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={e => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files[0]) processFile(e.dataTransfer.files[0]);
          }}
        >
          <input
            type="file"
            className="absolute inset-0 opacity-0 cursor-pointer"
            multiple
            onChange={handleFileUpload}
            accept=".csv, .xlsx, .xls"
          />
          <div className="flex flex-col items-center gap-2">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${isProcessing ? 'bg-slate-100 text-slate-400' : 'bg-blue-600 text-white'}`}>
              <svg className={`w-5 h-5 ${isProcessing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {isProcessing ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                )}
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {isProcessing ? 'Scanning Spreadsheet Structure…' : `Drop ${importModeOptions.find(m => m.id === importType)?.label} file(s) or click to browse`}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Auto-detects DepEd headers, trims whitespace, and maps fuzzy columns (.xlsx, .xls, .csv)
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Queued Parsed Files DataTable */}
      {pendingDiscovered.length > 0 && !isProcessing && previewSchedules.length === 0 && (
        <DataTable
          title="Staged Files Ready for Import"
          subtitle="Verify detected rows before committing to the database"
          data={pendingDiscovered}
          getRowId={(d, ) => d.fileName + '-' + d.headerIndex}
          enableColumnVisibility={false}
          enableDensityToggle={false}
          enableCsvExport={false}
          defaultPageSize={-1}
          toolbarRight={
            <>
              <button onClick={() => setPendingDiscovered([])} className="btn-ghost">Clear Queue</button>
              <button onClick={handleImportData} className="btn-success">
                Execute Batch Import ({pendingDiscovered.length})
              </button>
            </>
          }
          columns={[
            {
              id: 'fileName',
              header: 'Source File',
              sortValue: d => d.fileName,
              cell: d => <span className="font-semibold text-slate-900">{d.fileName || 'Uploaded File'}</span>,
            },
            {
              id: 'headerRow',
              header: 'Header Row',
              align: 'center',
              sortValue: d => d.headerIndex,
              cell: d => <span className="tabular-nums text-slate-600">{d.headerIndex >= 0 ? `Row ${d.headerIndex + 1}` : 'Headerless'}</span>,
            },
            {
              id: 'rows',
              header: 'Detected Records',
              align: 'right',
              sortValue: d => d.data?.length || d.rawRows?.length || 0,
              cell: d => <span className="tabular-nums font-semibold text-blue-700">{d.data?.length || d.rawRows?.length || 0}</span>,
            },
            {
              id: 'status',
              header: 'Status',
              align: 'center',
              sortable: false,
              cell: () => <StatusBadge tone="green" dot>Parsed &amp; Ready</StatusBadge>,
            },
            {
              id: 'remove',
              header: 'Action',
              align: 'right',
              sortable: false,
              cell: (d, idx) => (
                <button
                  onClick={() => setPendingDiscovered(prev => prev.filter((_, i) => i !== idx))}
                  className="text-[11px] font-semibold text-rose-600 hover:underline"
                >
                  Remove
                </button>
              ),
            },
          ]}
        />
      )}

      {/* Schedule Review DataTable */}
      {previewSchedules.length > 0 && !isProcessing && (
        <DataTable
          title="Review Imported Schedules"
          subtitle="Edit time slots or subjects before applying to the schedule matrix"
          data={previewSchedules}
          getRowId={s => s.id}
          enableColumnVisibility={false}
          enableCsvExport={false}
          defaultPageSize={50}
          toolbarRight={
            <>
              <button onClick={() => setPreviewSchedules([])} className="btn-ghost">Cancel</button>
              <button onClick={handleFinalizeScheduleImport} className="btn-primary">Execute All ({previewSchedules.length})</button>
            </>
          }
          columns={[
            {
              id: 'time',
              header: 'Time Range',
              sortValue: s => s.startTime,
              cell: (sch, i) => (
                <input
                  className="enterprise-input py-1 font-mono"
                  value={`${sch.startTime.slice(0, 5)} - ${sch.endTime.slice(0, 5)}`}
                  onChange={e => {
                    const parts = e.target.value.split(/[^0-9:]+/);
                    const updated = [...previewSchedules];
                    updated[i] = {
                      ...sch,
                      startTime: parts[0]?.includes(':') ? parts[0] + ':00' : sch.startTime,
                      endTime: (parts[1] || parts[0])?.includes(':') ? (parts[1] || parts[0]) + ':00' : sch.endTime,
                    };
                    setPreviewSchedules(updated);
                  }}
                />
              ),
            },
            {
              id: 'section',
              header: 'Section',
              sortValue: s => previewSections.find(sec => sec.id === s.sectionId)?.name || s.sectionId,
              cell: sch => (
                <span className="font-semibold text-slate-800">
                  {previewSections.find(s => s.id === sch.sectionId)?.name || sch.sectionId}
                </span>
              ),
            },
            {
              id: 'subject',
              header: 'Subject',
              sortValue: s => s.subject,
              cell: (sch, i) => (
                <input
                  className="enterprise-input py-1 uppercase font-semibold text-indigo-700"
                  value={sch.subject}
                  onChange={e => {
                    const updated = [...previewSchedules];
                    updated[i] = { ...sch, subject: e.target.value.toUpperCase() };
                    setPreviewSchedules(updated);
                  }}
                />
              ),
            },
            {
              id: 'actions',
              header: 'Remove',
              align: 'right',
              sortable: false,
              cell: (_, i) => (
                <button
                  onClick={() => setPreviewSchedules(previewSchedules.filter((_, idx) => idx !== i))}
                  className="text-[11px] font-semibold text-rose-600 hover:underline"
                >
                  Remove
                </button>
              ),
            },
          ]}
        />
      )}

      {/* Import Console Log */}
      {logs.length > 0 && (
        <div className="enterprise-panel overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">Import Process Log</span>
            <div className="flex items-center gap-2">
              {isProcessing && <StatusBadge tone="blue" dot>Scanning…</StatusBadge>}
              <button onClick={() => setLogs([])} className="text-[11px] font-semibold text-slate-500 hover:text-slate-800">
                Clear Log
              </button>
            </div>
          </div>
          <div className="bg-slate-950 p-3 max-h-56 overflow-y-auto font-mono text-[11px] space-y-1">
            {logs.map((log, i) => (
              <div
                key={i}
                className={`flex items-start gap-2 ${
                  log.type === 'success' ? 'text-emerald-400' : log.type === 'error' ? 'text-rose-400' : 'text-sky-400'
                }`}
              >
                <span className="opacity-50 flex-shrink-0">[{log.time}]</span>
                <span>{log.msg}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ImportPage;
