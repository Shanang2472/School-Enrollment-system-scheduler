import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { db } from '../db';
import {
  Student,
  Section,
  Teacher,
  SF2AttendanceCode,
  SF2SchoolDay,
  SF2AttendanceRecord,
  SF2_DROPOUT_REASONS,
  getDefaultSF2SchoolDays,
  countMaxConsecutiveAbsences,
} from '../types';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';
import { parseSF2SheetRows, ParsedSF2Sheet } from '../utils/sf2Parser';

interface SF2ReportProps {
  schoolYear: string;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const formatMonthName = (monthKey: string) => {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const idx = parseInt(m[2], 10) - 1;
  return `${MONTH_NAMES[idx] || monthKey} ${m[1]}`;
};

const cycleCode = (current: SF2AttendanceCode): SF2AttendanceCode => {
  if (!current) return 'A';
  if (current === 'A') return 'TL';
  if (current === 'TL') return 'TC';
  return '';
};

const SF2CellMark: React.FC<{ code: SF2AttendanceCode; printMode?: boolean }> = ({ code, printMode }) => {
  if (!code) {
    return printMode ? (
      <span className="inline-block w-3 h-3" />
    ) : (
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400/70" title="Present" />
    );
  }
  if (code === 'A') {
    return (
      <span className="font-bold text-[11px] leading-none text-rose-600 print:text-black" title="Absent (x)">
        x
      </span>
    );
  }
  if (code === 'TL') {
    // Upper half-shaded for Late Comer (per DepEd SF2 Legend 1)
    return (
      <span
        className="inline-flex flex-col w-3.5 h-3.5 border border-amber-600 print:border-black overflow-hidden rounded-[2px]"
        title="Tardy — Late Comer (Upper shaded)"
      >
        <span className="h-1/2 w-full bg-amber-600 print:bg-black" />
        <span className="h-1/2 w-full bg-white" />
      </span>
    );
  }
  // Lower half-shaded for Cutting Classes (per DepEd SF2 Legend 1)
  return (
    <span
      className="inline-flex flex-col w-3.5 h-3.5 border border-orange-600 print:border-black overflow-hidden rounded-[2px]"
      title="Tardy — Cutting Classes (Lower shaded)"
    >
      <span className="h-1/2 w-full bg-white" />
      <span className="h-1/2 w-full bg-orange-600 print:bg-black" />
    </span>
  );
};

const SF2Report: React.FC<SF2ReportProps> = ({ schoolYear }) => {
  const now = new Date();
  const defaultMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [settings, setSettings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [monthKey, setMonthKey] = useState<string>(defaultMonthKey);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeBrush, setActiveBrush] = useState<'CYCLE' | SF2AttendanceCode>('CYCLE');

  const [schoolDays, setSchoolDays] = useState<SF2SchoolDay[]>(() => getDefaultSF2SchoolDays(defaultMonthKey));
  const [attendanceMap, setAttendanceMap] = useState<Record<string, { dailyCodes: Record<string, SF2AttendanceCode>; remarks: string }>>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [dirtyStudentIds, setDirtyStudentIds] = useState<Set<string>>(new Set());
  const [configDirty, setConfigDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Modals
  const [isDaysModalOpen, setIsDaysModalOpen] = useState(false);
  const [remarkModalStudent, setRemarkModalStudent] = useState<Student | null>(null);
  const [remarkCategory, setRemarkCategory] = useState<'DRP' | 'T/O' | 'T/I' | 'LE' | 'NOTE'>('DRP');
  const [dropoutCode, setDropoutCode] = useState<string>('b.1');
  const [remarkDetail, setRemarkDetail] = useState<string>('');
  const [syncRemarkToSF1, setSyncRemarkToSF1] = useState<boolean>(true);
  const [showLegendModal, setShowLegendModal] = useState(false);

  // Import modal
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<(ParsedSF2Sheet & { filename: string; targetSectionId: string }) | null>(null);
  const [importing, setImporting] = useState(false);

  // Base data load
  useEffect(() => {
    const loadBase = async () => {
      setLoading(true);
      try {
        const [secs, studs, teachs, sett] = await Promise.all([
          db.getSections(schoolYear),
          db.getStudents(schoolYear),
          db.getTeachers(),
          db.getSettings(),
        ]);
        setSections(secs);
        setStudents(studs);
        setTeachers(teachs);
        setSettings(sett);
        if (secs.length > 0 && !selectedSectionId) {
          setSelectedSectionId(secs[0].id);
        }
      } catch (e) {
        console.error('Failed to load SF2 base data:', e);
      } finally {
        setLoading(false);
      }
    };
    loadBase();
  }, [schoolYear]);

  // Load SF2 attendance whenever section or month changes
  useEffect(() => {
    if (!selectedSectionId) return;
    const loadMonth = async () => {
      try {
        const res = await db.getSF2Attendance(schoolYear, selectedSectionId, monthKey);
        const days =
          res.config?.schoolDays && Array.isArray(res.config.schoolDays) && res.config.schoolDays.length > 0
            ? res.config.schoolDays
            : getDefaultSF2SchoolDays(monthKey);
        setSchoolDays(days);
        setOverrides(res.config?.overrides || {});

        const nextMap: Record<string, { dailyCodes: Record<string, SF2AttendanceCode>; remarks: string }> = {};
        (res.records || []).forEach((r: SF2AttendanceRecord) => {
          nextMap[r.studentId] = {
            dailyCodes: r.dailyCodes || {},
            remarks: r.remarks || '',
          };
        });
        setAttendanceMap(nextMap);
        setDirtyStudentIds(new Set());
        setConfigDirty(false);
      } catch (e) {
        console.error('Failed to fetch SF2 month data:', e);
      }
    };
    loadMonth();
  }, [schoolYear, selectedSectionId, monthKey]);

  const getSetting = (key: string, fallback = '') =>
    settings.find(s => s.setting_key === key)?.setting_value || fallback;

  const schoolId = getSetting('school_id', '300000');
  const schoolName = getSetting('school_name', getSetting('system_name', 'DepEd Public School'));
  const schoolHead = getSetting('school_head_name', 'School Principal');

  const activeSection = useMemo(
    () => sections.find(s => s.id === selectedSectionId) || null,
    [sections, selectedSectionId]
  );

  const adviser = useMemo(
    () => (activeSection?.adviserId ? teachers.find(t => t.id === activeSection.adviserId) : null),
    [activeSection, teachers]
  );

  const sectionStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
      .filter(s => s.sectionId === selectedSectionId)
      .filter(s => {
        if (!q) return true;
        const full = `${s.lastName}, ${s.firstName} ${s.middleName || ''} ${s.lrn}`.toLowerCase();
        return full.includes(q);
      })
      .sort((a, b) => {
        if (a.gender !== b.gender) return a.gender === 'Male' ? -1 : 1;
        return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);
      });
  }, [students, selectedSectionId, searchQuery]);

  const maleStudents = useMemo(() => sectionStudents.filter(s => s.gender === 'Male'), [sectionStudents]);
  const femaleStudents = useMemo(() => sectionStudents.filter(s => s.gender === 'Female'), [sectionStudents]);

  const getStudentRemark = (s: Student) =>
    attendanceMap[s.id]?.remarks ?? s.sf1Remarks ?? '';

  const getDailyCode = (studentId: string, dateKey: string): SF2AttendanceCode =>
    attendanceMap[studentId]?.dailyCodes?.[dateKey] || '';

  const setStudentDayCode = (studentId: string, dateKey: string, nextCode: SF2AttendanceCode) => {
    setAttendanceMap(prev => {
      const curr = prev[studentId] || { dailyCodes: {}, remarks: '' };
      return {
        ...prev,
        [studentId]: {
          ...curr,
          dailyCodes: { ...curr.dailyCodes, [dateKey]: nextCode },
        },
      };
    });
    setDirtyStudentIds(prev => new Set(prev).add(studentId));
  };

  const handleCellClick = (studentId: string, dateKey: string) => {
    const curr = getDailyCode(studentId, dateKey);
    const next = activeBrush === 'CYCLE' ? cycleCode(curr) : activeBrush;
    setStudentDayCode(studentId, dateKey, next);
  };

  const markDayAllPresent = (dateKey: string) => {
    setAttendanceMap(prev => {
      const copy = { ...prev };
      sectionStudents.forEach(s => {
        const curr = copy[s.id] || { dailyCodes: {}, remarks: s.sf1Remarks || '' };
        copy[s.id] = {
          ...curr,
          dailyCodes: { ...curr.dailyCodes, [dateKey]: '' },
        };
      });
      return copy;
    });
    setDirtyStudentIds(prev => {
      const next = new Set(prev);
      sectionStudents.forEach(s => next.add(s.id));
      return next;
    });
  };

  const toggleCalendarDate = (dateKey: string, label: string, dayShort: string) => {
    setSchoolDays(prev => {
      const exists = prev.some(d => d.date === dateKey);
      if (exists) {
        return prev.filter(d => d.date !== dateKey);
      }
      if (prev.length >= 25) {
        alert('Official DepEd SF2 sheets hold up to 25 school day columns per month.');
        return prev;
      }
      return [...prev, { date: dateKey, label, dayShort }].sort((a, b) => a.date.localeCompare(b.date));
    });
    setConfigDirty(true);
  };

  // Monthly statistics & daily totals
  const stats = useMemo(() => {
    const isDroppedOrOut = (s: Student) => {
      const rem = getStudentRemark(s).toUpperCase();
      return s.enrollmentStatus === 'WITHDRAWN' || rem.includes('DRP') || rem.includes('T/O');
    };
    const isLateOrIn = (s: Student) => {
      const rem = getStudentRemark(s).toUpperCase();
      return rem.includes('LE') || rem.includes('T/I');
    };

    const maleDaily: Record<string, number> = {};
    const femaleDaily: Record<string, number> = {};
    const combinedDaily: Record<string, number> = {};

    let maleAttendanceSum = 0;
    let femaleAttendanceSum = 0;
    let totalAbsences = 0;
    let totalTardies = 0;
    let consecutive5Male = 0;
    let consecutive5Female = 0;

    schoolDays.forEach(day => {
      let mPresent = 0;
      let fPresent = 0;
      maleStudents.forEach(s => {
        const c = getDailyCode(s.id, day.date);
        if (c === 'A') totalAbsences++;
        else {
          mPresent++;
          if (c === 'TL' || c === 'TC') totalTardies++;
        }
      });
      femaleStudents.forEach(s => {
        const c = getDailyCode(s.id, day.date);
        if (c === 'A') totalAbsences++;
        else {
          fPresent++;
          if (c === 'TL' || c === 'TC') totalTardies++;
        }
      });
      maleDaily[day.date] = mPresent;
      femaleDaily[day.date] = fPresent;
      combinedDaily[day.date] = mPresent + fPresent;
      maleAttendanceSum += mPresent;
      femaleAttendanceSum += fPresent;
    });

    const studentMetrics: Record<string, { absent: number; tardy: number; maxConsec: number }> = {};
    sectionStudents.forEach(s => {
      const codes = attendanceMap[s.id]?.dailyCodes || {};
      let absent = 0;
      let tardy = 0;
      schoolDays.forEach(d => {
        const c = codes[d.date];
        if (c === 'A') absent++;
        else if (c === 'TL' || c === 'TC') tardy++;
      });
      const maxConsec = countMaxConsecutiveAbsences(codes, schoolDays);
      if (maxConsec >= 5) {
        if (s.gender === 'Male') consecutive5Male++;
        else consecutive5Female++;
      }
      studentMetrics[s.id] = { absent, tardy, maxConsec };
    });

    const daysCount = schoolDays.length || 1;
    const bosyM = maleStudents.filter(s => !isLateOrIn(s)).length;
    const bosyF = femaleStudents.filter(s => !isLateOrIn(s)).length;
    const regM = maleStudents.filter(s => !isDroppedOrOut(s)).length;
    const regF = femaleStudents.filter(s => !isDroppedOrOut(s)).length;

    const lateM = maleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('LE')).length;
    const lateF = femaleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('LE')).length;
    const drpM = maleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('DRP')).length;
    const drpF = femaleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('DRP')).length;
    const toM = maleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('T/O')).length;
    const toF = femaleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('T/O')).length;
    const tiM = maleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('T/I')).length;
    const tiF = femaleStudents.filter(s => getStudentRemark(s).toUpperCase().includes('T/I')).length;

    const adaM = Number((maleAttendanceSum / daysCount).toFixed(2));
    const adaF = Number((femaleAttendanceSum / daysCount).toFixed(2));
    const adaTotal = Number(((maleAttendanceSum + femaleAttendanceSum) / daysCount).toFixed(2));

    const pctEnrolM = bosyM > 0 ? ((regM / bosyM) * 100).toFixed(1) : '0.0';
    const pctEnrolF = bosyF > 0 ? ((regF / bosyF) * 100).toFixed(1) : '0.0';
    const pctEnrolT = bosyM + bosyF > 0 ? (((regM + regF) / (bosyM + bosyF)) * 100).toFixed(1) : '0.0';

    const pctAttM = regM > 0 ? ((adaM / regM) * 100).toFixed(1) : '0.0';
    const pctAttF = regF > 0 ? ((adaF / regF) * 100).toFixed(1) : '0.0';
    const pctAttT = regM + regF > 0 ? ((adaTotal / (regM + regF)) * 100).toFixed(1) : '0.0';

    return {
      maleDaily,
      femaleDaily,
      combinedDaily,
      studentMetrics,
      totalAbsences,
      totalTardies,
      bosyM, bosyF, bosyT: bosyM + bosyF,
      lateM, lateF, lateT: lateM + lateF,
      regM, regF, regT: regM + regF,
      pctEnrolM, pctEnrolF, pctEnrolT,
      adaM, adaF, adaTotal,
      pctAttM, pctAttF, pctAttT,
      consec5M: consecutive5Male,
      consec5F: consecutive5Female,
      consec5T: consecutive5Male + consecutive5Female,
      drpM, drpF, drpT: drpM + drpF,
      toM, toF, toT: toM + toF,
      tiM, tiF, tiT: tiM + tiF,
    };
  }, [sectionStudents, maleStudents, femaleStudents, schoolDays, attendanceMap]);

  const handleSave = async () => {
    if (!selectedSectionId) return;
    setIsSaving(true);
    try {
      const studentIdsToSave = Array.from(new Set([...Array.from(dirtyStudentIds), ...sectionStudents.map(s => s.id)]));
      const records = studentIdsToSave
        .filter(id => attendanceMap[id])
        .map(id => ({
          studentId: id,
          dailyCodes: attendanceMap[id].dailyCodes || {},
          remarks: attendanceMap[id].remarks || '',
          syncToStudent: dirtyStudentIds.has(id) && Boolean(attendanceMap[id].remarks),
        }));

      await db.saveSF2Attendance({
        schoolYear,
        sectionId: selectedSectionId,
        monthKey,
        records,
        schoolDays,
        overrides,
      });

      setDirtyStudentIds(new Set());
      setConfigDirty(false);
      alert('SF2 Daily Attendance saved successfully.');
    } catch (e) {
      console.error('Failed to save SF2 attendance:', e);
      alert('Failed to save SF2 Daily Attendance.');
    } finally {
      setIsSaving(false);
    }
  };

  const openRemarkModal = (s: Student) => {
    const existing = getStudentRemark(s);
    setRemarkModalStudent(s);
    setRemarkDetail(existing);
    if (existing.toUpperCase().startsWith('DRP')) setRemarkCategory('DRP');
    else if (existing.toUpperCase().startsWith('T/O')) setRemarkCategory('T/O');
    else if (existing.toUpperCase().startsWith('T/I')) setRemarkCategory('T/I');
    else if (existing.toUpperCase().startsWith('LE')) setRemarkCategory('LE');
    else setRemarkCategory('NOTE');
  };

  const applyRemark = () => {
    if (!remarkModalStudent) return;
    let formatted = remarkDetail.trim();
    if (remarkCategory === 'DRP') {
      const reason = SF2_DROPOUT_REASONS.find(r => r.code === dropoutCode);
      formatted = `DRP (${dropoutCode} - ${reason?.label || ''})${remarkDetail.trim() ? `: ${remarkDetail.trim()}` : ''}`;
    } else if (remarkCategory === 'T/O' || remarkCategory === 'T/I' || remarkCategory === 'LE') {
      if (!formatted.toUpperCase().startsWith(remarkCategory)) {
        formatted = formatted ? `${remarkCategory} - ${formatted}` : remarkCategory;
      }
    }

    setAttendanceMap(prev => {
      const curr = prev[remarkModalStudent.id] || { dailyCodes: {}, remarks: '' };
      return {
        ...prev,
        [remarkModalStudent.id]: { ...curr, remarks: formatted },
      };
    });
    if (syncRemarkToSF1) {
      setStudents(prev => prev.map(st => (st.id === remarkModalStudent.id ? { ...st, sf1Remarks: formatted } : st)));
    }
    setDirtyStudentIds(prev => new Set(prev).add(remarkModalStudent.id));
    setRemarkModalStudent(null);
    setRemarkDetail('');
  };

  // Upload Official SF2 Workbook
  const handleSF2Upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();

    const finishParse = (rawRows: any[][]) => {
      const parsed = parseSF2SheetRows(rawRows, schoolYear);
      if (!parsed || parsed.rows.length === 0) {
        alert('Could not locate SF2 learner attendance grid in this file.');
        return;
      }
      const matchedSec = sections.find(
        s =>
          parsed.detectedSection &&
          s.name.toLowerCase() === parsed.detectedSection.toLowerCase() &&
          (!parsed.detectedGrade || s.gradeLevel.toLowerCase().includes(parsed.detectedGrade.toLowerCase()))
      );
      setImportPreview({
        ...parsed,
        filename: file.name,
        targetSectionId: matchedSec?.id || selectedSectionId || sections[0]?.id || '',
      });
    };

    const reader = new FileReader();
    reader.onload = ev => {
      if (ext === 'csv') {
        Papa.parse(ev.target?.result as string, {
          header: false,
          complete: res => finishParse(res.data as any[][]),
        });
      } else {
        const wb = XLSX.read(ev.target?.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as any[][];
        finishParse(rows);
      }
    };
    if (ext === 'csv') reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  };

  const commitSF2Import = async () => {
    if (!importPreview || !importPreview.targetSectionId) return;
    setImporting(true);
    try {
      const targetStudents = students.filter(s => s.sectionId === importPreview.targetSectionId);
      const matchedRecords: any[] = [];

      importPreview.rows.forEach(row => {
        const match = targetStudents.find(
          s =>
            s.lastName.toLowerCase() === row.lastName.toLowerCase() &&
            row.firstName.toLowerCase().includes(s.firstName.toLowerCase().split(' ')[0])
        );
        if (match) {
          matchedRecords.push({
            studentId: match.id,
            dailyCodes: row.dailyCodes,
            remarks: row.remarks,
            syncToStudent: Boolean(row.remarks),
          });
        }
      });

      await db.saveSF2Attendance({
        schoolYear,
        sectionId: importPreview.targetSectionId,
        monthKey: importPreview.monthKey,
        records: matchedRecords,
        schoolDays: importPreview.schoolDays,
      });

      setSelectedSectionId(importPreview.targetSectionId);
      setMonthKey(importPreview.monthKey);
      alert(`Imported ${matchedRecords.length} of ${importPreview.rows.length} SF2 learner records into section.`);
      setImportPreview(null);
      setIsImportOpen(false);
    } catch (e) {
      console.error('SF2 import failed:', e);
      alert('Failed to import SF2 records.');
    } finally {
      setImporting(false);
    }
  };

  // Export Official DepEd SF2 Excel
  const handleExportExcel = () => {
    const aoa: any[][] = [
      ['School Form 2 (SF2) Daily Attendance Report of Learners'],
      ['(This replaced Form 1, Form 2 & STS Form 4 - Absenteeism and Dropout Profile)'],
      [],
      ['School ID:', schoolId, '', 'School Year:', schoolYear, '', 'Report for the Month of:', formatMonthName(monthKey)],
      ['Name of School:', schoolName, '', 'Grade Level:', activeSection?.gradeLevel || '', '', 'Section:', activeSection?.name || ''],
      [],
    ];

    const dateHeader = ["LEARNER'S NAME (Last Name, First Name, Middle Name)", '', '', ...schoolDays.map(d => d.label), 'Total for the Month', '', 'REMARK/S'];
    const dayHeader = ['', '', '', ...schoolDays.map(d => d.dayShort), 'ABSENT', 'TARDY', ''];
    aoa.push(dateHeader);
    aoa.push(dayHeader);

    const buildStudentRow = (s: Student, idx: number) => {
      const m = stats.studentMetrics[s.id] || { absent: 0, tardy: 0 };
      return [
        idx + 1,
        `${s.lastName}, ${s.firstName}${s.middleName ? ' ' + s.middleName : ''}`,
        s.gender === 'Male' ? 'M' : 'F',
        ...schoolDays.map(d => {
          const c = getDailyCode(s.id, d.date);
          return c === 'A' ? 'x' : c;
        }),
        m.absent,
        m.tardy,
        getStudentRemark(s),
      ];
    };

    maleStudents.forEach((s, idx) => aoa.push(buildStudentRow(s, idx)));
    aoa.push(['MALE | TOTAL Per Day', '', '', ...schoolDays.map(d => stats.maleDaily[d.date] ?? 0), '', '', '']);
    femaleStudents.forEach((s, idx) => aoa.push(buildStudentRow(s, idx)));
    aoa.push(['FEMALE | TOTAL Per Day', '', '', ...schoolDays.map(d => stats.femaleDaily[d.date] ?? 0), '', '', '']);
    aoa.push(['Combined TOTAL PER DAY', '', '', ...schoolDays.map(d => stats.combinedDaily[d.date] ?? 0), stats.totalAbsences, stats.totalTardies, '']);
    aoa.push([]);
    aoa.push(['Summary for the Month', 'M', 'F', 'TOTAL']);
    aoa.push(['* Enrolment as of (1st Friday of June)', stats.bosyM, stats.bosyF, stats.bosyT]);
    aoa.push(['Late Enrollment during the month (beyond cut-off)', stats.lateM, stats.lateF, stats.lateT]);
    aoa.push(['Registered Learner as of end of the month', stats.regM, stats.regF, stats.regT]);
    aoa.push(['Percentage of Enrolment as of end of the month', `${stats.pctEnrolM}%`, `${stats.pctEnrolF}%`, `${stats.pctEnrolT}%`]);
    aoa.push(['Average Daily Attendance', stats.adaM, stats.adaF, stats.adaTotal]);
    aoa.push(['Percentage of Attendance for the month', `${stats.pctAttM}%`, `${stats.pctAttF}%`, `${stats.pctAttT}%`]);
    aoa.push(['Number of students with 5 consecutive days of absences', stats.consec5M, stats.consec5F, stats.consec5T]);
    aoa.push(['Drop out', stats.drpM, stats.drpF, stats.drpT]);
    aoa.push(['Transferred out', stats.toM, stats.toF, stats.toT]);
    aoa.push(['Transferred in', stats.tiM, stats.tiF, stats.tiT]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'School Form 2 (SF2)');
    const secLabel = activeSection ? `${activeSection.gradeLevel}_${activeSection.name}`.replace(/\s+/g, '_') : 'Section';
    XLSX.writeFile(wb, `SF2_Attendance_${secLabel}_${monthKey}.xlsx`);
  };

  // Generate calendar days of month for Config modal
  const monthCalendarDays = useMemo(() => {
    const m = monthKey.match(/^(\d{4})-(\d{2})$/);
    if (!m) return [];
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const count = new Date(y, mo + 1, 0).getDate();
    const shorts = ['SU', 'M', 'T', 'W', 'TH', 'F', 'S'];
    const list: Array<{ date: string; label: string; dayShort: string; isWeekend: boolean }> = [];
    for (let d = 1; d <= count; d++) {
      const dt = new Date(y, mo, d);
      const dow = dt.getDay();
      const dd = String(d).padStart(2, '0');
      list.push({
        date: `${y}-${String(mo + 1).padStart(2, '0')}-${dd}`,
        label: dd,
        dayShort: shorts[dow],
        isWeekend: dow === 0 || dow === 6,
      });
    }
    return list;
  }, [monthKey]);

  if (loading) {
    return (
      <div className="enterprise-panel p-8 text-center text-xs text-slate-500">
        Loading School Form 2 (SF2) Daily Attendance…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* KPI Strip */}
      <KpiStrip
        items={[
          { label: 'Registered EoM', value: stats.regT, sub: `M: ${stats.regM} · F: ${stats.regF}`, tone: 'blue' },
          { label: 'Class Days', value: schoolDays.length, sub: formatMonthName(monthKey), tone: 'indigo' },
          { label: 'Avg Daily Attendance', value: `${stats.adaTotal} (${stats.pctAttT}%)`, sub: `M: ${stats.adaM} · F: ${stats.adaF}`, tone: 'emerald' },
          { label: 'Absences / Tardies', value: `${stats.totalAbsences} / ${stats.totalTardies}`, sub: 'Monthly totals', tone: 'amber' },
          {
            label: '5+ Consec. Absences',
            value: stats.consec5T,
            sub: stats.consec5T > 0 ? 'Intervention required' : 'No alerts',
            tone: stats.consec5T > 0 ? 'rose' : 'neutral',
          },
        ]}
      />

      {/* Enterprise Toolbar */}
      <div className="page-toolbar no-print flex-wrap gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSectionId}
            onChange={e => setSelectedSectionId(e.target.value)}
            className="enterprise-input w-56"
          >
            {sections.length === 0 && <option value="">No sections found</option>}
            {sections.map(s => (
              <option key={s.id} value={s.id}>
                {s.gradeLevel} — {s.name} ({s.shift})
              </option>
            ))}
          </select>

          <input
            type="month"
            value={monthKey}
            onChange={e => setMonthKey(e.target.value)}
            className="enterprise-input w-40"
          />

          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filter learner or LRN…"
            className="enterprise-input w-44"
          />

          <button onClick={() => setIsDaysModalOpen(true)} className="btn-ghost">
            Class Days ({schoolDays.length})
          </button>
        </div>

        <div className="action-group flex-wrap">
          <button onClick={() => setShowLegendModal(true)} className="btn-ghost">
            Legend &amp; Guidelines
          </button>
          <button onClick={() => setIsImportOpen(true)} className="btn-ghost">
            Import SF2
          </button>
          <button onClick={handleExportExcel} className="btn-ghost">
            Export .xlsx
          </button>
          <button onClick={() => window.print()} className="btn-ghost">
            Print SF2
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving || (!configDirty && dirtyStudentIds.size === 0)}
            className="btn-success disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : dirtyStudentIds.size > 0 || configDirty ? `Save Changes (${dirtyStudentIds.size || 1})` : 'Saved'}
          </button>
        </div>
      </div>

      {/* Attendance Mark Brush Bar */}
      <div className="enterprise-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-slate-600 mr-1">Click-Mark Tool:</span>
          {[
            { id: 'CYCLE' as const, label: 'Cycle (P → x → TL → TC)' },
            { id: '' as const, label: 'Present (Blank)' },
            { id: 'A' as const, label: 'Absent (x)' },
            { id: 'TL' as const, label: 'Late Comer (Upper)' },
            { id: 'TC' as const, label: 'Cutting Class (Lower)' },
          ].map(tool => (
            <button
              key={tool.id || 'P'}
              onClick={() => setActiveBrush(tool.id)}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                activeBrush === tool.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tool.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1"><SF2CellMark code="" /> Present</span>
          <span className="inline-flex items-center gap-1"><SF2CellMark code="A" /> Absent (x)</span>
          <span className="inline-flex items-center gap-1"><SF2CellMark code="TL" /> Late Comer</span>
          <span className="inline-flex items-center gap-1"><SF2CellMark code="TC" /> Cutting Class</span>
        </div>
      </div>

      {/* Official DepEd SF2 Matrix + Print Container */}
      <div className="enterprise-panel overflow-hidden print:border-0 print:shadow-none">
        {/* Official SF2 DepEd Print / Sheet Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 print:bg-white">
          <div className="text-center mb-2">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
              School Form 2 (SF2) Daily Attendance Report of Learners
            </h2>
            <p className="text-[10px] italic text-slate-500">
              (This replaced Form 1, Form 2 &amp; STS Form 4 - Absenteeism and Dropout Profile)
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] text-slate-700">
            <div><span className="font-semibold text-slate-500">School ID:</span> {schoolId}</div>
            <div><span className="font-semibold text-slate-500">School Year:</span> {schoolYear}</div>
            <div><span className="font-semibold text-slate-500">Month of:</span> {formatMonthName(monthKey)}</div>
            <div className="sm:col-span-2"><span className="font-semibold text-slate-500">School Name:</span> {schoolName}</div>
            <div><span className="font-semibold text-slate-500">Grade &amp; Section:</span> {activeSection ? `${activeSection.gradeLevel} - ${activeSection.name}` : '—'}</div>
          </div>
        </div>

        {/* Scrollable Attendance Matrix Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-300">
                <th className="sticky left-0 z-20 bg-slate-100 border-r border-slate-300 px-2 py-1.5 text-left w-8 font-bold">#</th>
                <th className="sticky left-8 z-20 bg-slate-100 border-r border-slate-300 px-2.5 py-1.5 text-left min-w-[210px] font-bold">
                  LEARNER&apos;S NAME <span className="font-normal text-[10px] text-slate-500">(Last, First, Middle)</span>
                </th>
                {schoolDays.map(d => (
                  <th
                    key={d.date}
                    onClick={() => markDayAllPresent(d.date)}
                    title={`Click to mark all Present for ${d.date}`}
                    className="border-r border-slate-200 px-1 py-1 text-center w-8 cursor-pointer hover:bg-blue-50 select-none"
                  >
                    <div className="font-bold text-slate-800 leading-tight">{d.label}</div>
                    <div className="text-[9px] font-semibold text-slate-500">{d.dayShort}</div>
                  </th>
                ))}
                <th className="border-r border-slate-300 bg-rose-50/70 px-2 py-1 text-center font-bold text-rose-800 w-12">
                  ABSENT
                </th>
                <th className="border-r border-slate-300 bg-amber-50/70 px-2 py-1 text-center font-bold text-amber-800 w-12">
                  TARDY
                </th>
                <th className="px-2.5 py-1 text-left font-bold min-w-[180px]">
                  REMARK/S <span className="font-normal text-[10px] text-slate-500">(Drop-out cause / Transfer)</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sectionStudents.length === 0 ? (
                <tr>
                  <td colSpan={schoolDays.length + 5} className="px-4 py-8 text-center text-slate-500">
                    No learners assigned to this section for SY {schoolYear}.
                  </td>
                </tr>
              ) : (
                <>
                  {/* MALE GROUP */}
                  <tr className="bg-blue-50/60">
                    <td colSpan={schoolDays.length + 5} className="px-2.5 py-1 font-bold text-blue-900 text-[10px] uppercase tracking-wider">
                      Male Learners ({maleStudents.length})
                    </td>
                  </tr>
                  {maleStudents.map((s, idx) => {
                    const m = stats.studentMetrics[s.id] || { absent: 0, tardy: 0, maxConsec: 0 };
                    const rem = getStudentRemark(s);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="sticky left-0 z-10 bg-white border-r border-slate-200 px-2 py-1 text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="sticky left-8 z-10 bg-white border-r border-slate-300 px-2.5 py-1 font-medium text-slate-900 whitespace-nowrap">
                          <div className="flex items-center justify-between gap-1.5">
                            <span>{s.lastName}, {s.firstName} {s.middleName ? `${s.middleName.charAt(0)}.` : ''}</span>
                            {m.maxConsec >= 5 && (
                              <span className="no-print px-1 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-bold" title="5+ consecutive absences — Intervention required">
                                {m.maxConsec}d!
                              </span>
                            )}
                          </div>
                        </td>
                        {schoolDays.map(d => {
                          const code = getDailyCode(s.id, d.date);
                          return (
                            <td
                              key={d.date}
                              onClick={() => handleCellClick(s.id, d.date)}
                              className={`border-r border-slate-200 text-center cursor-pointer select-none py-1 transition-colors ${
                                code === 'A'
                                  ? 'bg-rose-50/80 hover:bg-rose-100'
                                  : code === 'TL' || code === 'TC'
                                    ? 'bg-amber-50/80 hover:bg-amber-100'
                                    : 'hover:bg-blue-50/70'
                              }`}
                            >
                              <div className="flex items-center justify-center">
                                <SF2CellMark code={code} />
                              </div>
                            </td>
                          );
                        })}
                        <td className="border-r border-slate-300 px-2 py-1 text-center font-bold tabular-nums text-rose-700 bg-rose-50/30">
                          {m.absent}
                        </td>
                        <td className="border-r border-slate-300 px-2 py-1 text-center font-bold tabular-nums text-amber-700 bg-amber-50/30">
                          {m.tardy}
                        </td>
                        <td className="px-2 py-1">
                          <button
                            type="button"
                            onClick={() => openRemarkModal(s)}
                            className="w-full text-left truncate text-[11px] hover:underline text-slate-700"
                            title={rem || 'Click to set SF2 Remark / Dropout Cause'}
                          >
                            {rem ? <StatusBadge tone={rem.toUpperCase().includes('DRP') ? 'red' : 'amber'}>{rem}</StatusBadge> : <span className="text-slate-400 no-print">+ Add remark</span>}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-blue-50/80 font-bold text-slate-800 border-t border-b border-slate-300">
                    <td colSpan={2} className="sticky left-0 z-10 bg-blue-50 border-r border-slate-300 px-2.5 py-1.5 text-right uppercase text-[10px]">
                      MALE | TOTAL Per Day
                    </td>
                    {schoolDays.map(d => (
                      <td key={d.date} className="border-r border-slate-200 text-center tabular-nums py-1">
                        {stats.maleDaily[d.date] ?? 0}
                      </td>
                    ))}
                    <td colSpan={3} className="px-2 py-1 text-left text-[10px] text-slate-500">
                      ADA (M): {stats.adaM}
                    </td>
                  </tr>

                  {/* FEMALE GROUP */}
                  <tr className="bg-rose-50/50">
                    <td colSpan={schoolDays.length + 5} className="px-2.5 py-1 font-bold text-rose-900 text-[10px] uppercase tracking-wider">
                      Female Learners ({femaleStudents.length})
                    </td>
                  </tr>
                  {femaleStudents.map((s, idx) => {
                    const m = stats.studentMetrics[s.id] || { absent: 0, tardy: 0, maxConsec: 0 };
                    const rem = getStudentRemark(s);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="sticky left-0 z-10 bg-white border-r border-slate-200 px-2 py-1 text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="sticky left-8 z-10 bg-white border-r border-slate-300 px-2.5 py-1 font-medium text-slate-900 whitespace-nowrap">
                          <div className="flex items-center justify-between gap-1.5">
                            <span>{s.lastName}, {s.firstName} {s.middleName ? `${s.middleName.charAt(0)}.` : ''}</span>
                            {m.maxConsec >= 5 && (
                              <span className="no-print px-1 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-bold" title="5+ consecutive absences — Intervention required">
                                {m.maxConsec}d!
                              </span>
                            )}
                          </div>
                        </td>
                        {schoolDays.map(d => {
                          const code = getDailyCode(s.id, d.date);
                          return (
                            <td
                              key={d.date}
                              onClick={() => handleCellClick(s.id, d.date)}
                              className={`border-r border-slate-200 text-center cursor-pointer select-none py-1 transition-colors ${
                                code === 'A'
                                  ? 'bg-rose-50/80 hover:bg-rose-100'
                                  : code === 'TL' || code === 'TC'
                                    ? 'bg-amber-50/80 hover:bg-amber-100'
                                    : 'hover:bg-blue-50/70'
                              }`}
                            >
                              <div className="flex items-center justify-center">
                                <SF2CellMark code={code} />
                              </div>
                            </td>
                          );
                        })}
                        <td className="border-r border-slate-300 px-2 py-1 text-center font-bold tabular-nums text-rose-700 bg-rose-50/30">
                          {m.absent}
                        </td>
                        <td className="border-r border-slate-300 px-2 py-1 text-center font-bold tabular-nums text-amber-700 bg-amber-50/30">
                          {m.tardy}
                        </td>
                        <td className="px-2 py-1">
                          <button
                            type="button"
                            onClick={() => openRemarkModal(s)}
                            className="w-full text-left truncate text-[11px] hover:underline text-slate-700"
                            title={rem || 'Click to set SF2 Remark / Dropout Cause'}
                          >
                            {rem ? <StatusBadge tone={rem.toUpperCase().includes('DRP') ? 'red' : 'amber'}>{rem}</StatusBadge> : <span className="text-slate-400 no-print">+ Add remark</span>}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-rose-50/70 font-bold text-slate-800 border-t border-b border-slate-300">
                    <td colSpan={2} className="sticky left-0 z-10 bg-rose-50 border-r border-slate-300 px-2.5 py-1.5 text-right uppercase text-[10px]">
                      FEMALE | TOTAL Per Day
                    </td>
                    {schoolDays.map(d => (
                      <td key={d.date} className="border-r border-slate-200 text-center tabular-nums py-1">
                        {stats.femaleDaily[d.date] ?? 0}
                      </td>
                    ))}
                    <td colSpan={3} className="px-2 py-1 text-left text-[10px] text-slate-500">
                      ADA (F): {stats.adaF}
                    </td>
                  </tr>

                  {/* COMBINED TOTAL */}
                  <tr className="bg-slate-800 text-white font-bold">
                    <td colSpan={2} className="sticky left-0 z-10 bg-slate-800 border-r border-slate-700 px-2.5 py-1.5 text-right uppercase text-[10px]">
                      Combined TOTAL PER DAY
                    </td>
                    {schoolDays.map(d => (
                      <td key={d.date} className="border-r border-slate-700 text-center tabular-nums py-1">
                        {stats.combinedDaily[d.date] ?? 0}
                      </td>
                    ))}
                    <td className="border-r border-slate-700 px-2 py-1 text-center tabular-nums">{stats.totalAbsences}</td>
                    <td className="border-r border-slate-700 px-2 py-1 text-center tabular-nums">{stats.totalTardies}</td>
                    <td className="px-2 py-1 text-[10px]">Combined ADA: {stats.adaTotal}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Official Summary for the Month & Signatories */}
        <div className="p-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white">
          <div className="border border-slate-300 rounded overflow-hidden">
            <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 flex items-center justify-between text-xs font-bold text-slate-800">
              <span>Summary for the Month ({formatMonthName(monthKey)})</span>
              <span>No. of Days of Classes: {schoolDays.length}</span>
            </div>
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-2.5 py-1 text-left">Metric</th>
                  <th className="px-2.5 py-1 text-center w-16">M</th>
                  <th className="px-2.5 py-1 text-center w-16">F</th>
                  <th className="px-2.5 py-1 text-center w-16">TOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {[
                  ['* Enrolment as of (1st Friday of June)', stats.bosyM, stats.bosyF, stats.bosyT],
                  ['Late Enrollment during the month (beyond cut-off)', stats.lateM, stats.lateF, stats.lateT],
                  ['Registered Learner as of end of the month', stats.regM, stats.regF, stats.regT],
                  ['Percentage of Enrolment as of end of the month', `${stats.pctEnrolM}%`, `${stats.pctEnrolF}%`, `${stats.pctEnrolT}%`],
                  ['Average Daily Attendance', stats.adaM, stats.adaF, stats.adaTotal],
                  ['Percentage of Attendance for the month', `${stats.pctAttM}%`, `${stats.pctAttF}%`, `${stats.pctAttT}%`],
                  ['Number of students with 5 consecutive days of absences', stats.consec5M, stats.consec5F, stats.consec5T],
                  ['Drop out', stats.drpM, stats.drpF, stats.drpT],
                  ['Transferred out', stats.toM, stats.toF, stats.toT],
                  ['Transferred in', stats.tiM, stats.tiF, stats.tiT],
                ].map(([label, m, f, t]) => (
                  <tr key={String(label)}>
                    <td className="px-2.5 py-1 text-slate-700">{label}</td>
                    <td className="px-2.5 py-1 text-center tabular-nums font-medium">{m}</td>
                    <td className="px-2.5 py-1 text-center tabular-nums font-medium">{f}</td>
                    <td className="px-2.5 py-1 text-center tabular-nums font-bold text-slate-900">{t}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col justify-between gap-3 text-[11px] text-slate-700">
            <div className="border border-slate-200 rounded p-3 bg-slate-50/60 space-y-1.5">
              <div className="font-bold text-slate-800 uppercase text-[10px]">DepEd SF2 Key Formulas &amp; Guidelines</div>
              <p><strong>% Enrolment</strong> = (Registered Learner EoM ÷ Enrolment as of 1st Friday of June) × 100</p>
              <p><strong>Average Daily Attendance (ADA)</strong> = Total Daily Attendance ÷ Number of School Days in month</p>
              <p><strong>% Attendance</strong> = (Average Daily Attendance ÷ Registered Learner EoM) × 100</p>
              <p className="text-slate-500">
                <strong>Guideline #5:</strong> Extend home visitation / intervention to learners with 5 consecutive days of absences.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 pt-6 px-2">
              <div className="text-center">
                <p className="text-[10px] text-slate-500 mb-6 text-left">I certify that this is a true and correct report.</p>
                <div className="border-b border-slate-800 font-bold text-xs pb-0.5 uppercase">
                  {adviser?.name || 'Class Adviser'}
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">(Signature of Teacher over Printed Name)</p>
              </div>
              <div className="text-center">
                <p className="text-[10px] text-slate-500 mb-6 text-left">Attested by:</p>
                <div className="border-b border-slate-800 font-bold text-xs pb-0.5 uppercase">
                  {schoolHead}
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">(Signature of School Head over Printed Name)</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Configure School Days Modal */}
      <EnterpriseModal
        open={isDaysModalOpen}
        onClose={() => setIsDaysModalOpen(false)}
        title={`Configure Class Days — ${formatMonthName(monthKey)}`}
        subtitle="Select active school days for SF2 (up to 25 columns; deselect holidays)"
        footer={
          <button onClick={() => setIsDaysModalOpen(false)} className="btn-primary">Done ({schoolDays.length} days)</button>
        }
      >
        <div className="grid grid-cols-7 gap-1.5">
          {monthCalendarDays.map(d => {
            const active = schoolDays.some(s => s.date === d.date);
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => toggleCalendarDate(d.date, d.label, d.dayShort)}
                className={`p-2 rounded border text-center text-xs transition-colors ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 font-bold'
                    : d.isWeekend
                      ? 'bg-slate-100 text-slate-400 border-slate-200 hover:border-slate-300'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div>{d.label}</div>
                <div className="text-[9px] opacity-80">{d.dayShort}</div>
              </button>
            );
          })}
        </div>
      </EnterpriseModal>

      {/* SF2 Remark & Legend 2 Reason Picker Modal */}
      <EnterpriseModal
        open={!!remarkModalStudent}
        onClose={() => setRemarkModalStudent(null)}
        title={`SF2 Remark — ${remarkModalStudent?.lastName || ''}, ${remarkModalStudent?.firstName || ''}`}
        subtitle="Select Dropout Cause (DepEd SF2 Legend 2) or Transfer School Remark"
        footer={
          <>
            <button onClick={() => setRemarkModalStudent(null)} className="btn-ghost">Cancel</button>
            <button onClick={applyRemark} className="btn-primary">Apply Remark</button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="enterprise-label">Category</label>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'DRP' as const, label: 'Dropped Out (DRP)' },
                { id: 'T/O' as const, label: 'Transferred Out (T/O)' },
                { id: 'T/I' as const, label: 'Transferred In (T/I)' },
                { id: 'LE' as const, label: 'Late Enrollment (LE)' },
                { id: 'NOTE' as const, label: 'Custom / Home Visit Note' },
              ].map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setRemarkCategory(cat.id)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                    remarkCategory === cat.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {remarkCategory === 'DRP' && (
            <div>
              <label className="enterprise-label">2. Reasons/Causes of Drop-Outs (DepEd SF2 Legend)</label>
              <select
                value={dropoutCode}
                onChange={e => setDropoutCode(e.target.value)}
                className="enterprise-input"
              >
                {SF2_DROPOUT_REASONS.map(r => (
                  <option key={r.code} value={r.code}>
                    [{r.group}] {r.code}. {r.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="enterprise-label">
              {remarkCategory === 'T/O' || remarkCategory === 'T/I'
                ? 'Name of Receiving / Origin School & Date'
                : 'Additional Details / Notes'}
            </label>
            <input
              type="text"
              value={remarkDetail}
              onChange={e => setRemarkDetail(e.target.value)}
              placeholder="e.g. San Jose NHS (2025-07-15) or Home visit conducted"
              className="enterprise-input"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={syncRemarkToSF1}
              onChange={e => setSyncRemarkToSF1(e.target.checked)}
            />
            Also sync this remark to Learner SF1 Profile (`sf1Remarks`) when saving
          </label>
        </div>
      </EnterpriseModal>

      {/* Legend & Guidelines Reference Modal */}
      <EnterpriseModal
        open={showLegendModal}
        onClose={() => setShowLegendModal(false)}
        title="DepEd SF2 Legend, Formulas & Guidelines"
        size="lg"
        footer={<button onClick={() => setShowLegendModal(false)} className="btn-primary">Close</button>}
      >
        <div className="space-y-3 text-xs text-slate-700 max-h-[65vh] overflow-y-auto pr-1">
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
            <div className="font-bold text-slate-900 mb-1">1. Codes for Checking Attendance</div>
            <p><strong>blank</strong> — Present &nbsp;|&nbsp; <strong>(x)</strong> — Absent &nbsp;|&nbsp; <strong>Upper half shaded (TL)</strong> — Tardy Late Comer &nbsp;|&nbsp; <strong>Lower half shaded (TC)</strong> — Tardy Cutting Classes</p>
          </div>
          <div>
            <div className="font-bold text-slate-900 mb-1">2. Reasons/Causes of Drop-Outs</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {SF2_DROPOUT_REASONS.map(r => (
                <div key={r.code} className="px-2 py-1 border border-slate-200 rounded bg-white">
                  <span className="font-bold text-blue-700">{r.code}.</span> {r.label} <span className="text-[10px] text-slate-400">({r.group})</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </EnterpriseModal>

      {/* Import SF2 Modal */}
      <EnterpriseModal
        open={isImportOpen}
        onClose={() => { setIsImportOpen(false); setImportPreview(null); }}
        title="Import School Form 2 (SF2) Workbook"
        subtitle="Upload an official DepEd SF2 Excel or CSV sheet to load daily attendance"
        footer={
          <>
            <button onClick={() => { setIsImportOpen(false); setImportPreview(null); }} className="btn-ghost">Cancel</button>
            {importPreview && (
              <button onClick={commitSF2Import} disabled={importing} className="btn-success">
                {importing ? 'Importing…' : `Import Matched Learners`}
              </button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleSF2Upload}
            className="enterprise-input py-2"
          />
          {importPreview && (
            <div className="p-3 rounded border border-slate-200 bg-slate-50 text-xs space-y-2">
              <div className="font-semibold text-slate-900">{importPreview.filename}</div>
              <div className="text-slate-600">
                Detected Month: <strong>{importPreview.detectedMonth || importPreview.monthKey}</strong> ·
                Section: <strong>{importPreview.detectedSection || 'Not specified'}</strong> ·
                Rows: <strong>{importPreview.rows.length}</strong> · Days: <strong>{importPreview.schoolDays.length}</strong>
              </div>
              <div>
                <label className="enterprise-label">Target Section</label>
                <select
                  value={importPreview.targetSectionId}
                  onChange={e => setImportPreview({ ...importPreview, targetSectionId: e.target.value })}
                  className="enterprise-input"
                >
                  {sections.map(s => (
                    <option key={s.id} value={s.id}>{s.gradeLevel} — {s.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      </EnterpriseModal>
    </div>
  );
};

export default SF2Report;
