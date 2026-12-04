import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { db } from '../db';
import {
  Student,
  Section,
  Teacher,
  GradeLevel,
  StudentFamily,
  SF1_INDICATORS,
  computeAgeAsOfFirstFridayJune,
} from '../types';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';
import { parseSF1SheetRows } from '../utils/sf1Parser';

interface SF1ReportProps {
  schoolYear: string;
}

const formatDisplayDate = (iso?: string | null) => {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[2]}/${m[3]}/${m[1].slice(2)}`;
};

const SF1Report: React.FC<SF1ReportProps> = ({ schoolYear }) => {
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [families, setFamilies] = useState<Record<string, StudentFamily>>({});
  const [settings, setSettings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedSectionId, setSelectedSectionId] = useState<string>('ALL_SECTIONS');
  const [searchQuery, setSearchQuery] = useState('');
  const [indicatorFilter, setIndicatorFilter] = useState<string>('ALL');

  const [unsavedStudentIds, setUnsavedStudentIds] = useState<Set<string>>(new Set());
  const [unsavedFamilyIds, setUnsavedFamilyIds] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);

  // Header metadata
  const [schoolId, setSchoolId] = useState('502553');
  const [region, setRegion] = useState('Region IV-A');
  const [division, setDivision] = useState('Binan City');
  const [district, setDistrict] = useState('Binan');
  const [schoolName, setSchoolName] = useState('St. Anthony Integrated School');
  const [principalName, setPrincipalName] = useState('');
  const [bosyDate, setBosyDate] = useState('');
  const [eosyDate, setEosyDate] = useState('');
  const [summaryOverrides, setSummaryOverrides] = useState<Record<string, string>>({});

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newLearner, setNewLearner] = useState<Partial<Student> & Partial<StudentFamily>>({
    lrn: '',
    lastName: '',
    firstName: '',
    middleName: '',
    gender: 'Male',
    dateOfBirth: '',
    placeOfBirth: '',
    motherTongue: '',
    ipGroup: '',
    religion: '',
    addressStreet: '',
    addressBarangay: '',
    addressCity: '',
    addressProvince: '',
    fatherName: '',
    motherName: '',
    guardianName: '',
    guardianRelationship: '',
    contactNumber: '',
    sf1Remarks: '',
    gradeLevel: GradeLevel.G1,
    sectionId: '',
  });

  const [remarkPickerStudent, setRemarkPickerStudent] = useState<Student | null>(null);
  const [remarkCode, setRemarkCode] = useState('T/I');
  const [remarkDetail, setRemarkDetail] = useState('');

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    filename: string;
    detectedSection: string;
    detectedGrade: string;
    targetSectionId: string;
    rows: Array<{ student: Partial<Student>; family: Partial<StudentFamily> }>;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      try {
        const [secData, stuData, teachData, famData, setData] = await Promise.all([
          db.getSections(schoolYear),
          db.getStudents(schoolYear),
          db.getTeachers(),
          db.getStudentFamilies(schoolYear),
          db.getSettings(),
        ]);
        setSections(secData);
        setStudents(stuData);
        setTeachers(teachData);
        setSettings(setData);

        const famMap: Record<string, StudentFamily> = {};
        (famData || []).forEach((f: StudentFamily) => {
          if (f.studentId) famMap[f.studentId] = f;
        });
        setFamilies(famMap);

        const getSetting = (k: string) => setData.find((s: any) => s.setting_key === k)?.setting_value;
        if (getSetting('header_school_id')) setSchoolId(getSetting('header_school_id'));
        if (getSetting('header_region')) setRegion(getSetting('header_region'));
        if (getSetting('header_division')) setDivision(getSetting('header_division'));
        if (getSetting('header_district')) setDistrict(getSetting('header_district'));
        if (getSetting('header_school_name')) setSchoolName(getSetting('header_school_name'));
        if (getSetting('certificate_principal_name')) setPrincipalName(getSetting('certificate_principal_name'));
        if (secData.length > 0 && selectedSectionId === 'ALL_SECTIONS') {
          setSelectedSectionId(secData[0].id);
        }
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, [schoolYear]);

  useEffect(() => {
    const prefix = `sf1_sum_${schoolYear}_${selectedSectionId}_`;
    const overrides: Record<string, string> = {};
    settings.forEach((s: any) => {
      if (s.setting_key.startsWith(prefix)) {
        overrides[s.setting_key.replace(prefix, '')] = s.setting_value;
      }
    });
    setSummaryOverrides(overrides);
    setBosyDate(overrides['bosy_date'] || '');
    setEosyDate(overrides['eosy_date'] || '');
  }, [selectedSectionId, schoolYear, settings]);

  const activeSection = useMemo(() => {
    if (selectedSectionId === 'ALL_SECTIONS') return { id: 'ALL_SECTIONS', name: 'ALL SECTIONS', gradeLevel: 'ALL' } as Section;
    if (selectedSectionId === 'UNASSIGNED') return { id: 'UNASSIGNED', name: 'UNASSIGNED / STAGING', gradeLevel: 'N/A' } as Section;
    if (selectedSectionId.startsWith('GRADE_')) {
      const gl = selectedSectionId.replace('GRADE_', '');
      return { id: selectedSectionId, name: `ALL ${gl}`, gradeLevel: gl } as Section;
    }
    return sections.find(s => s.id === selectedSectionId) || null;
  }, [selectedSectionId, sections]);

  const activeAdviser = useMemo(
    () => teachers.find(t => t.id === activeSection?.adviserId),
    [activeSection, teachers]
  );

  const sectionStudents = useMemo(() => {
    let list = students;
    if (selectedSectionId === 'ALL_SECTIONS') {
      list = students.filter(s => !!s.sectionId);
    } else if (selectedSectionId === 'UNASSIGNED') {
      list = students.filter(s => !s.sectionId);
    } else if (selectedSectionId.startsWith('GRADE_')) {
      const gl = selectedSectionId.replace('GRADE_', '');
      list = students.filter(s => s.gradeLevel === gl);
    } else {
      list = students.filter(s => s.sectionId === selectedSectionId);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(s => {
        const fam = families[s.id];
        return (
          `${s.lastName}, ${s.firstName} ${s.middleName || ''}`.toLowerCase().includes(q) ||
          s.lrn.toLowerCase().includes(q) ||
          (s.addressBarangay || '').toLowerCase().includes(q) ||
          (s.addressCity || '').toLowerCase().includes(q) ||
          (fam?.fatherName || '').toLowerCase().includes(q) ||
          (fam?.motherName || '').toLowerCase().includes(q) ||
          (s.sf1Remarks || '').toLowerCase().includes(q)
        );
      });
    }

    if (indicatorFilter !== 'ALL') {
      list = list.filter(s => (s.sf1Remarks || '').toUpperCase().includes(indicatorFilter));
    }

    return [...list].sort((a, b) => {
      if (a.gender !== b.gender) return a.gender === 'Male' ? -1 : 1;
      return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);
    });
  }, [students, families, selectedSectionId, searchQuery, indicatorFilter]);

  const counts = useMemo(() => {
    const maleAll = sectionStudents.filter(s => s.gender === 'Male');
    const femaleAll = sectionStudents.filter(s => s.gender === 'Female');
    const isDroppedOrOut = (s: Student) => {
      const r = (s.sf1Remarks || '').toUpperCase();
      return s.enrollmentStatus === 'WITHDRAWN' || r.includes('T/O') || r.includes('DRP');
    };
    const isLateOrIn = (s: Student) => {
      const r = (s.sf1Remarks || '').toUpperCase();
      return r.includes('T/I') || r.includes('LE');
    };

    const bosyMale = maleAll.filter(s => !isLateOrIn(s)).length;
    const bosyFemale = femaleAll.filter(s => !isLateOrIn(s)).length;
    const eosyMale = maleAll.filter(s => !isDroppedOrOut(s)).length;
    const eosyFemale = femaleAll.filter(s => !isDroppedOrOut(s)).length;
    const withIndicators = sectionStudents.filter(s => (s.sf1Remarks || '').trim() !== '').length;

    return {
      bosyMale,
      bosyFemale,
      bosyTotal: bosyMale + bosyFemale,
      eosyMale,
      eosyFemale,
      eosyTotal: eosyMale + eosyFemale,
      withIndicators,
    };
  }, [sectionStudents]);

  const updateStudentField = (studentId: string, field: keyof Student, value: any) => {
    setStudents(prev => prev.map(s => (s.id === studentId ? { ...s, [field]: value } : s)));
    setUnsavedStudentIds(prev => new Set(prev).add(studentId));
  };

  const updateFamilyField = (studentId: string, field: keyof StudentFamily, value: string) => {
    setFamilies(prev => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { studentId }),
        studentId,
        [field]: value,
      },
    }));
    setUnsavedFamilyIds(prev => new Set(prev).add(studentId));
  };

  const updateSummaryOverride = async (key: string, value: string) => {
    setSummaryOverrides(prev => ({ ...prev, [key]: value }));
    const settingKey = `sf1_sum_${schoolYear}_${selectedSectionId}_${key}`;
    try {
      await db.saveSettings([{ setting_key: settingKey, setting_value: value, description: 'SF1 Summary Override' }]);
    } catch (e) {
      console.error('Failed to save SF1 override', e);
    }
  };

  const saveAllChanges = async () => {
    if (unsavedStudentIds.size === 0 && unsavedFamilyIds.size === 0) return;
    setIsSaving(true);
    try {
      if (unsavedStudentIds.size > 0) {
        const toSaveStudents = students.filter(s => unsavedStudentIds.has(s.id));
        await db.saveStudents(toSaveStudents);
      }
      if (unsavedFamilyIds.size > 0) {
        const toSaveFamilies = Array.from(unsavedFamilyIds).map(id => families[id]).filter(Boolean);
        await db.saveStudentFamiliesBatch(toSaveFamilies);
      }
      setUnsavedStudentIds(new Set());
      setUnsavedFamilyIds(new Set());
      alert('SF1 Register changes saved successfully.');
    } catch (e) {
      console.error('Failed to save SF1 changes', e);
      alert('Failed to save SF1 Register changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddLearner = async () => {
    if (!newLearner.lrn || !newLearner.firstName || !newLearner.lastName) {
      return alert('LRN, First Name, and Last Name are required.');
    }
    const targetSecId =
      newLearner.sectionId ||
      (!['ALL_SECTIONS', 'UNASSIGNED'].includes(selectedSectionId) && !selectedSectionId.startsWith('GRADE_')
        ? selectedSectionId
        : null);
    const sec = sections.find(s => s.id === targetSecId);

    const studentPayload: Student = {
      id: `sf1-${Date.now()}`,
      lrn: String(newLearner.lrn).trim(),
      firstName: String(newLearner.firstName).trim(),
      middleName: newLearner.middleName || null,
      lastName: String(newLearner.lastName).trim(),
      gender: (newLearner.gender || 'Male') as 'Male' | 'Female',
      dateOfBirth: newLearner.dateOfBirth || null,
      placeOfBirth: newLearner.placeOfBirth || null,
      motherTongue: newLearner.motherTongue || null,
      ipGroup: newLearner.ipGroup || null,
      religion: newLearner.religion || null,
      addressStreet: newLearner.addressStreet || null,
      addressBarangay: newLearner.addressBarangay || null,
      addressCity: newLearner.addressCity || null,
      addressProvince: newLearner.addressProvince || null,
      address: [newLearner.addressStreet, newLearner.addressBarangay, newLearner.addressCity, newLearner.addressProvince]
        .filter(Boolean)
        .join(', ') || null,
      contactNumber: newLearner.contactNumber || null,
      sf1Remarks: newLearner.sf1Remarks || null,
      gradeLevel: (sec?.gradeLevel || newLearner.gradeLevel || GradeLevel.G1) as GradeLevel,
      schoolYear,
      sectionId: targetSecId,
      enrolledAt: new Date().toISOString().slice(0, 10),
      enrollmentStatus: targetSecId ? 'ENROLLED' : 'DRAFT',
    };

    try {
      const saved = await db.saveStudents([studentPayload]);
      const realId = saved[0]?.id || studentPayload.id;
      const famPayload: StudentFamily = {
        studentId: realId,
        fatherName: newLearner.fatherName || null,
        motherName: newLearner.motherName || null,
        guardianName: newLearner.guardianName || null,
        guardianRelationship: newLearner.guardianRelationship || null,
        guardianContact: newLearner.contactNumber || null,
      };
      await db.saveStudentFamiliesBatch([famPayload]);

      setStudents(prev => [...prev, { ...studentPayload, id: realId }]);
      setFamilies(prev => ({ ...prev, [realId]: famPayload }));
      setIsAddModalOpen(false);
    } catch (e) {
      console.error('Failed to add SF1 learner', e);
      alert('Failed to add learner.');
    }
  };

  const handleApplyRemarkCode = () => {
    if (!remarkPickerStudent) return;
    const formatted = remarkDetail.trim() ? `${remarkCode}: ${remarkDetail.trim()}` : remarkCode;
    updateStudentField(remarkPickerStudent.id, 'sf1Remarks', formatted);
    setRemarkPickerStudent(null);
    setRemarkDetail('');
  };

  // Parse uploaded official SF1 Excel/CSV
  const handleSF1Upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();

    const processRows = (rawRows: any[][]) => {
      const parsed = parseSF1SheetRows(rawRows);
      if (!parsed) {
        alert('Could not locate SF1 table header (LRN column) in this file.');
        return;
      }

      const { detectedGrade, detectedSection, rows: parsedRows } = parsed;
      const matchedSec = sections.find(
        s =>
          detectedSection &&
          s.name.toLowerCase() === detectedSection.toLowerCase() &&
          (!detectedGrade || s.gradeLevel.toLowerCase().includes(detectedGrade.toLowerCase()))
      );

      setImportPreview({
        filename: file.name,
        detectedSection: detectedSection || 'Not specified',
        detectedGrade: detectedGrade || '',
        targetSectionId: matchedSec?.id || (!['ALL_SECTIONS', 'UNASSIGNED'].includes(selectedSectionId) && !selectedSectionId.startsWith('GRADE_') ? selectedSectionId : ''),
        rows: parsedRows,
      });
    };

    const reader = new FileReader();
    reader.onload = ev => {
      if (ext === 'csv') {
        Papa.parse(ev.target?.result as string, {
          header: false,
          complete: res => processRows(res.data as any[][]),
        });
      } else {
        const wb = XLSX.read(ev.target?.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as any[][];
        processRows(rows);
      }
    };
    if (ext === 'csv') reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  };

  const commitSF1Import = async () => {
    if (!importPreview || importPreview.rows.length === 0) return;
    setImporting(true);
    try {
      const targetSec = sections.find(s => s.id === importPreview.targetSectionId);
      const studentsToSave: Student[] = importPreview.rows.map((item, idx) => {
        const existing = students.find(s => s.lrn === item.student.lrn);
        return {
          ...(existing || {}),
          id: existing?.id || `sf1-imp-${Date.now()}-${idx}`,
          lrn: item.student.lrn!,
          firstName: item.student.firstName || '',
          middleName: item.student.middleName ?? existing?.middleName ?? null,
          lastName: item.student.lastName || '',
          gender: (item.student.gender || 'Male') as 'Male' | 'Female',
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
          gradeLevel: (targetSec?.gradeLevel || existing?.gradeLevel || importPreview.detectedGrade || GradeLevel.G1) as GradeLevel,
          schoolYear,
          sectionId: targetSec?.id || existing?.sectionId || null,
          enrolledAt: existing?.enrolledAt || new Date().toISOString().slice(0, 10),
          enrollmentStatus: targetSec?.id || existing?.sectionId ? 'ENROLLED' : 'DRAFT',
        };
      });

      const saved = await db.saveStudents(studentsToSave);
      const familyBatch: StudentFamily[] = importPreview.rows.map((item, idx) => ({
        studentId: saved[idx]?.id || studentsToSave[idx].id,
        fatherName: item.family.fatherName || null,
        motherName: item.family.motherName || null,
        guardianName: item.family.guardianName || null,
        guardianRelationship: item.family.guardianRelationship || null,
        guardianContact: item.family.guardianContact || null,
      }));
      await db.saveStudentFamiliesBatch(familyBatch);

      // Refresh local data
      const [freshStudents, freshFamilies] = await Promise.all([
        db.getStudents(schoolYear),
        db.getStudentFamilies(schoolYear),
      ]);
      setStudents(freshStudents);
      const famMap: Record<string, StudentFamily> = {};
      freshFamilies.forEach((f: StudentFamily) => { if (f.studentId) famMap[f.studentId] = f; });
      setFamilies(famMap);

      alert(`Imported ${saved.length} SF1 learner records successfully.`);
      setImportPreview(null);
      setIsImportOpen(false);
    } catch (err) {
      console.error('SF1 import failed:', err);
      alert('Failed to import SF1 file.');
    } finally {
      setImporting(false);
    }
  };

  // Export Official DepEd SF1 Excel Workbook
  const handleExportExcel = () => {
    const aoa: any[][] = [
      ['School Form 1 (SF 1) School Register'],
      ['(This replaced Form 1, Master List & STS Form 2-Family Background and Profile)'],
      [],
      ['School ID:', schoolId, '', 'Region:', region, '', 'Division:', division, '', 'District:', district],
      ['School Name:', schoolName, '', 'School Year:', schoolYear, '', 'Grade Level:', activeSection?.gradeLevel || '', '', 'Section:', activeSection?.name || ''],
      [],
      [
        'NO.', 'LRN', 'NAME (Last Name, First Name, Middle Name)', 'Sex (M/F)', 'BIRTH DATE (mm/dd/yy)',
        'AGE as of 1st Friday of June', 'BIRTH PLACE (Province)', 'MOTHER TONGUE', 'IP (Specify Ethnic Group)', 'RELIGION',
        'ADDRESS', '', '', '', 'NAME OF PARENTS', '', 'GUARDIAN (If not Parent)', '', 'Contact Number (Parent/Guardian)', 'REMARK/S',
      ],
      [
        '', '', '', '', '', '', '', '', '', '',
        'House # / Street / Sitio / Purok', 'Barangay', 'Municipality / City', 'Province',
        'Father (1st name only if family name identical)', 'Mother (Maiden: 1st, Middle & Last Name)',
        'Name', 'Relationship', '', '(Refer to legend)',
      ],
    ];

    sectionStudents.forEach((s, idx) => {
      const fam = families[s.id] || ({} as StudentFamily);
      const age = computeAgeAsOfFirstFridayJune(s.dateOfBirth, schoolYear);
      aoa.push([
        idx + 1,
        s.lrn,
        `${s.lastName}, ${s.firstName}${s.middleName ? ' ' + s.middleName : ''}`,
        s.gender === 'Male' ? 'M' : 'F',
        formatDisplayDate(s.dateOfBirth),
        age,
        s.placeOfBirth || '',
        s.motherTongue || '',
        s.ipGroup || '',
        s.religion || '',
        s.addressStreet || s.address || '',
        s.addressBarangay || '',
        s.addressCity || '',
        s.addressProvince || '',
        fam.fatherName || '',
        fam.motherName || '',
        fam.guardianName || '',
        fam.guardianRelationship || '',
        s.contactNumber || fam.guardianContact || '',
        s.sf1Remarks || '',
      ]);
    });

    aoa.push([]);
    aoa.push(['SUMMARY', 'BoSY', 'EoSY']);
    aoa.push(['MALE', summaryOverrides['bosy_m'] ?? counts.bosyMale, summaryOverrides['eosy_m'] ?? counts.eosyMale]);
    aoa.push(['FEMALE', summaryOverrides['bosy_f'] ?? counts.bosyFemale, summaryOverrides['eosy_f'] ?? counts.eosyFemale]);
    aoa.push(['TOTAL', summaryOverrides['bosy_t'] ?? counts.bosyTotal, summaryOverrides['eosy_t'] ?? counts.eosyTotal]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 19 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 19 } },
      { s: { r: 6, c: 10 }, e: { r: 6, c: 13 } },
      { s: { r: 6, c: 14 }, e: { r: 6, c: 15 } },
      { s: { r: 6, c: 16 }, e: { r: 6, c: 17 } },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'School Form 1 (SF1)');
    XLSX.writeFile(wb, `SF1_${activeSection?.name || 'All'}_${schoolYear}.xlsx`);
  };

  const handleExportCSV = () => {
    const headers = [
      'NO', 'LRN', 'NAME', 'SEX', 'BIRTH DATE', 'AGE (JUNE)', 'BIRTH PLACE', 'MOTHER TONGUE',
      'IP GROUP', 'RELIGION', 'STREET/PUROK', 'BARANGAY', 'CITY/MUNICIPALITY', 'PROVINCE',
      'FATHER', 'MOTHER', 'GUARDIAN NAME', 'GUARDIAN RELATIONSHIP', 'CONTACT NO', 'REMARKS',
    ];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = sectionStudents.map((s, idx) => {
      const fam = families[s.id] || ({} as StudentFamily);
      return [
        idx + 1, s.lrn, `${s.lastName}, ${s.firstName}${s.middleName ? ' ' + s.middleName : ''}`,
        s.gender === 'Male' ? 'M' : 'F', formatDisplayDate(s.dateOfBirth),
        computeAgeAsOfFirstFridayJune(s.dateOfBirth, schoolYear),
        s.placeOfBirth || '', s.motherTongue || '', s.ipGroup || '', s.religion || '',
        s.addressStreet || s.address || '', s.addressBarangay || '', s.addressCity || '', s.addressProvince || '',
        fam.fatherName || '', fam.motherName || '', fam.guardianName || '', fam.guardianRelationship || '',
        s.contactNumber || fam.guardianContact || '', s.sf1Remarks || '',
      ].map(esc).join(',');
    });
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SF1_${activeSection?.name || 'All'}_${schoolYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Loading School Form 1 (SF 1) Register…</div>;
  }

  const totalUnsaved = unsavedStudentIds.size + unsavedFamilyIds.size;

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Active Section', value: activeSection?.name || 'All', sub: activeSection?.gradeLevel || '', tone: 'blue' },
          { label: 'BoSY Count', value: counts.bosyTotal, sub: `${counts.bosyMale}M · ${counts.bosyFemale}F`, tone: 'indigo' },
          { label: 'EoSY Count', value: counts.eosyTotal, sub: `${counts.eosyMale}M · ${counts.eosyFemale}F`, tone: 'emerald' },
          { label: 'SF1 Indicators', value: counts.withIndicators, sub: 'Learners with remarks', tone: counts.withIndicators > 0 ? 'amber' : 'neutral' },
          { label: 'Unsaved Edits', value: totalUnsaved, sub: totalUnsaved > 0 ? 'Click Save Changes' : 'All synced', tone: totalUnsaved > 0 ? 'amber' : 'emerald' },
        ]}
      />

      {/* Enterprise Command Toolbar */}
      <div className="page-toolbar">
        <div className="filter-group">
          <select
            value={selectedSectionId}
            onChange={e => setSelectedSectionId(e.target.value)}
            className="enterprise-select min-w-[200px]"
          >
            <optgroup label="Global Views">
              <option value="ALL_SECTIONS">All Enrolled Sections</option>
              <option value="UNASSIGNED">Unassigned / Staging</option>
            </optgroup>
            <optgroup label="By Grade Level">
              {Object.values(GradeLevel).map(gl => (
                <option key={gl} value={`GRADE_${gl}`}>All {gl}</option>
              ))}
            </optgroup>
            <optgroup label="Specific Sections">
              {sections.map(s => (
                <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name} ({s.shift})</option>
              ))}
            </optgroup>
          </select>

          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search LRN, name, address, parent..."
            className="enterprise-input w-56"
          />

          <select
            value={indicatorFilter}
            onChange={e => setIndicatorFilter(e.target.value)}
            className="enterprise-select"
          >
            <option value="ALL">All Remarks</option>
            {SF1_INDICATORS.map(ind => (
              <option key={ind.code} value={ind.code}>{ind.code} — {ind.label}</option>
            ))}
          </select>
        </div>

        <div className="action-group">
          <button onClick={() => setIsImportOpen(true)} className="btn-ghost">Import SF1</button>
          <button
            onClick={() => {
              setNewLearner({
                lrn: '', lastName: '', firstName: '', middleName: '', gender: 'Male',
                dateOfBirth: '', placeOfBirth: '', motherTongue: '', ipGroup: '', religion: '',
                addressStreet: '', addressBarangay: '', addressCity: '', addressProvince: '',
                fatherName: '', motherName: '', guardianName: '', guardianRelationship: '',
                contactNumber: '', sf1Remarks: '', gradeLevel: (activeSection?.gradeLevel as GradeLevel) || GradeLevel.G1,
                sectionId: activeSection?.id && !['ALL_SECTIONS', 'UNASSIGNED'].includes(activeSection.id) && !activeSection.id.startsWith('GRADE_') ? activeSection.id : '',
              });
              setIsAddModalOpen(true);
            }}
            className="btn-primary"
          >
            + Add Learner
          </button>
          <button
            onClick={saveAllChanges}
            disabled={totalUnsaved === 0 || isSaving}
            className="btn-success"
          >
            {isSaving ? 'Saving…' : `Save Changes (${totalUnsaved})`}
          </button>
          <button onClick={handleExportExcel} className="btn-ghost">Excel</button>
          <button onClick={handleExportCSV} className="btn-ghost">CSV</button>
          <button onClick={() => window.print()} className="btn-dark">Print SF1</button>
        </div>
      </div>

      {/* Official DepEd SF1 Register Worksheet */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 print:border-none print:p-0 overflow-x-auto sf1-print-scale">
        <div className="min-w-[1480px]">
          {/* Official Header */}
          <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-3">
            <div className="w-16 h-16 flex items-center justify-center">
              <img
                src="/uploads/logos/500px-Seal_of_the_Department_of_Education_of_the_Philippines.png"
                alt="DepEd Seal"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex-1 text-center px-4">
              <h2 className="text-base font-black uppercase tracking-wide text-black">
                School Form 1 (SF 1) School Register
              </h2>
              <p className="text-[10px] italic text-gray-700">
                (This replaced Form 1, Master List &amp; STS Form 2-Family Background and Profile)
              </p>

              <div className="grid grid-cols-12 gap-x-2 gap-y-1 text-[10px] mt-2 items-center">
                <div className="col-span-1 text-right font-bold">School ID</div>
                <input className="col-span-2 border border-black px-1.5 py-0.5 text-center font-bold bg-transparent" value={schoolId} onChange={e => setSchoolId(e.target.value)} />
                <div className="col-span-1 text-right font-bold">Region</div>
                <input className="col-span-2 border border-black px-1.5 py-0.5 text-center font-bold bg-transparent" value={region} onChange={e => setRegion(e.target.value)} />
                <div className="col-span-1 text-right font-bold">Division</div>
                <input className="col-span-2 border border-black px-1.5 py-0.5 text-center font-bold bg-transparent" value={division} onChange={e => setDivision(e.target.value)} />
                <div className="col-span-1 text-right font-bold">District</div>
                <input className="col-span-2 border border-black px-1.5 py-0.5 text-center font-bold bg-transparent" value={district} onChange={e => setDistrict(e.target.value)} />

                <div className="col-span-1 text-right font-bold">School Name</div>
                <input className="col-span-4 border border-black px-1.5 py-0.5 text-center font-bold uppercase bg-transparent" value={schoolName} onChange={e => setSchoolName(e.target.value)} />
                <div className="col-span-1 text-right font-bold">School Year</div>
                <div className="col-span-2 border border-black px-1.5 py-0.5 text-center font-bold">{schoolYear}</div>
                <div className="col-span-1 text-right font-bold">Grade Level</div>
                <div className="col-span-1 border border-black px-1.5 py-0.5 text-center font-bold uppercase">{activeSection?.gradeLevel || 'ALL'}</div>
                <div className="col-span-1 text-right font-bold">Section</div>
                <div className="col-span-1 border border-black px-1.5 py-0.5 text-center font-bold uppercase">{activeSection?.name || 'ALL'}</div>
              </div>
            </div>
            <div className="w-24 h-14 flex items-center justify-center">
              <img
                src="/uploads/logos/Department-of-Education-DepEd-Logo-1024x521-removebg-preview.png"
                alt="DepEd Logo"
                className="w-full h-full object-contain"
              />
            </div>
          </div>

          {/* SF1 20-Column Register Table */}
          <table className="w-full border-collapse border-2 border-black text-[10px]">
            <thead>
              <tr className="bg-slate-100 print:bg-gray-100 text-center font-bold">
                <th rowSpan={2} className="border border-black p-1 w-8">NO.</th>
                <th rowSpan={2} className="border border-black p-1 w-24">LRN</th>
                <th rowSpan={2} className="border border-black p-1 min-w-[170px]">
                  NAME<br /><span className="font-normal text-[8px]">(Last Name, First Name, Middle Name)</span>
                </th>
                <th rowSpan={2} className="border border-black p-1 w-9">Sex<br />(M/F)</th>
                <th rowSpan={2} className="border border-black p-1 w-24">BIRTH DATE<br /><span className="font-normal text-[8px]">(mm/dd/yy)</span></th>
                <th rowSpan={2} className="border border-black p-1 w-14 leading-tight">
                  AGE as of 1st Friday of June<br /><span className="font-normal text-[7px]">(last birthday)</span>
                </th>
                <th rowSpan={2} className="border border-black p-1 w-24">BIRTH PLACE<br /><span className="font-normal text-[8px]">(Province)</span></th>
                <th rowSpan={2} className="border border-black p-1 w-20">MOTHER TONGUE</th>
                <th rowSpan={2} className="border border-black p-1 w-20">IP<br /><span className="font-normal text-[8px]">(Ethnic Group)</span></th>
                <th rowSpan={2} className="border border-black p-1 w-20">RELIGION</th>
                <th colSpan={4} className="border border-black p-1">ADDRESS</th>
                <th colSpan={2} className="border border-black p-1">NAME OF PARENTS</th>
                <th colSpan={2} className="border border-black p-1">GUARDIAN <span className="font-normal">(If not Parent)</span></th>
                <th rowSpan={2} className="border border-black p-1 w-24">Contact Number<br /><span className="font-normal text-[8px]">(Parent/Guardian)</span></th>
                <th rowSpan={2} className="border border-black p-1 w-32">REMARK/S<br /><span className="font-normal text-[8px]">(Refer to legend)</span></th>
              </tr>
              <tr className="bg-slate-50 print:bg-gray-50 text-center font-bold text-[9px]">
                <th className="border border-black p-1 w-28">House # / Street / Sitio / Purok</th>
                <th className="border border-black p-1 w-24">Barangay</th>
                <th className="border border-black p-1 w-24">Municipality / City</th>
                <th className="border border-black p-1 w-24">Province</th>
                <th className="border border-black p-1 w-28">Father <span className="font-normal text-[8px]">(1st name if same surname)</span></th>
                <th className="border border-black p-1 w-28">Mother <span className="font-normal text-[8px]">(Maiden: 1st, Mid, Last)</span></th>
                <th className="border border-black p-1 w-24">Name</th>
                <th className="border border-black p-1 w-20">Relationship</th>
              </tr>
            </thead>
            <tbody>
              {sectionStudents.map((s, idx) => {
                const fam = families[s.id] || ({} as StudentFamily);
                const age = computeAgeAsOfFirstFridayJune(s.dateOfBirth, schoolYear);
                return (
                  <tr key={s.id} className="hover:bg-blue-50/40 print:break-inside-avoid">
                    <td className="border border-black px-1 py-1 text-center font-semibold tabular-nums">{idx + 1}</td>
                    <td className="border border-black px-1 py-1 font-mono tabular-nums text-[9px]">{s.lrn}</td>
                    <td className="border border-black px-1.5 py-1 font-bold uppercase">
                      {s.lastName}, {s.firstName} {s.middleName || ''}
                    </td>
                    <td className="border border-black px-1 py-1 text-center font-bold">
                      {s.gender === 'Male' ? 'M' : 'F'}
                    </td>
                    <td className="border border-black px-0.5 py-0.5 text-center">
                      <input
                        type="date"
                        className="w-full text-center bg-transparent outline-none text-[9px] no-print"
                        value={s.dateOfBirth || ''}
                        onChange={e => updateStudentField(s.id, 'dateOfBirth', e.target.value)}
                      />
                      <span className="hidden print:inline text-[9px]">{formatDisplayDate(s.dateOfBirth)}</span>
                    </td>
                    <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">{age}</td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.placeOfBirth || ''}
                        onChange={e => updateStudentField(s.id, 'placeOfBirth', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.motherTongue || ''}
                        onChange={e => updateStudentField(s.id, 'motherTongue', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.ipGroup || ''}
                        onChange={e => updateStudentField(s.id, 'ipGroup', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.religion || ''}
                        onChange={e => updateStudentField(s.id, 'religion', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.addressStreet ?? s.address ?? ''}
                        onChange={e => updateStudentField(s.id, 'addressStreet', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.addressBarangay || ''}
                        onChange={e => updateStudentField(s.id, 'addressBarangay', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.addressCity || ''}
                        onChange={e => updateStudentField(s.id, 'addressCity', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={s.addressProvince || ''}
                        onChange={e => updateStudentField(s.id, 'addressProvince', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={fam.fatherName || ''}
                        onChange={e => updateFamilyField(s.id, 'fatherName', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={fam.motherName || ''}
                        onChange={e => updateFamilyField(s.id, 'motherName', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={fam.guardianName || ''}
                        onChange={e => updateFamilyField(s.id, 'guardianName', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px]"
                        value={fam.guardianRelationship || ''}
                        onChange={e => updateFamilyField(s.id, 'guardianRelationship', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <input
                        type="text"
                        className="w-full bg-transparent outline-none text-[9px] tabular-nums"
                        value={s.contactNumber || fam.guardianContact || ''}
                        onChange={e => updateStudentField(s.id, 'contactNumber', e.target.value)}
                      />
                    </td>
                    <td className="border border-black px-1 py-0.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          className="w-full bg-transparent outline-none text-[9px] font-semibold"
                          value={s.sf1Remarks || ''}
                          onChange={e => updateStudentField(s.id, 'sf1Remarks', e.target.value)}
                          placeholder="Code: Details"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setRemarkPickerStudent(s);
                            setRemarkCode('T/I');
                            setRemarkDetail('');
                          }}
                          className="no-print px-1 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-[8px] font-bold text-slate-600"
                          title="Insert SF1 Indicator Code"
                        >
                          Code
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {sectionStudents.length === 0 && (
                <tr>
                  <td colSpan={20} className="border border-black py-10 text-center text-xs text-slate-400">
                    No learners found in this view. Select a section, import an SF1 file, or add a learner.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Official Footer: Indicators Legend + BoSY/EoSY Summary + Signatories */}
          <div className="mt-4 grid grid-cols-12 gap-4 items-start text-[9px]">
            {/* Legend Table */}
            <div className="col-span-6">
              <p className="font-bold text-center text-[10px] mb-1">
                List and Code of Indicators under REMARK column
              </p>
              <table className="w-full border-collapse border border-black">
                <thead>
                  <tr className="bg-slate-100 print:bg-gray-100 font-bold">
                    <th className="border border-black p-1 text-left">Indicator</th>
                    <th className="border border-black p-1 w-10">Code</th>
                    <th className="border border-black p-1 text-left">Required Information</th>
                    <th className="border border-black p-1 text-left">Indicator</th>
                    <th className="border border-black p-1 w-10">Code</th>
                    <th className="border border-black p-1 text-left">Required Information</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2, 3].map(idx => {
                    const left = SF1_INDICATORS[idx];
                    const right = SF1_INDICATORS[idx + 4];
                    return (
                      <tr key={idx}>
                        <td className="border border-black p-1 font-semibold">{left.label}</td>
                        <td className="border border-black p-1 text-center font-bold">{left.code}</td>
                        <td className="border border-black p-1">{left.requiredInfo}</td>
                        <td className="border border-black p-1 font-semibold">{right.label}</td>
                        <td className="border border-black p-1 text-center font-bold">{right.code}</td>
                        <td className="border border-black p-1">{right.requiredInfo}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* BoSY / EoSY Summary Box */}
            <div className="col-span-2">
              <table className="w-full border-collapse border border-black text-center">
                <thead>
                  <tr className="bg-slate-100 print:bg-gray-100 font-bold">
                    <th className="border border-black p-1">REGISTER</th>
                    <th className="border border-black p-1">BoSY</th>
                    <th className="border border-black p-1">EoSY</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black p-1 font-bold text-left">MALE</td>
                    <td className="border border-black p-0.5">
                      <input className="w-full text-center bg-transparent outline-none font-bold" value={summaryOverrides['bosy_m'] ?? counts.bosyMale} onChange={e => updateSummaryOverride('bosy_m', e.target.value)} />
                    </td>
                    <td className="border border-black p-0.5">
                      <input className="w-full text-center bg-transparent outline-none font-bold" value={summaryOverrides['eosy_m'] ?? counts.eosyMale} onChange={e => updateSummaryOverride('eosy_m', e.target.value)} />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1 font-bold text-left">FEMALE</td>
                    <td className="border border-black p-0.5">
                      <input className="w-full text-center bg-transparent outline-none font-bold" value={summaryOverrides['bosy_f'] ?? counts.bosyFemale} onChange={e => updateSummaryOverride('bosy_f', e.target.value)} />
                    </td>
                    <td className="border border-black p-0.5">
                      <input className="w-full text-center bg-transparent outline-none font-bold" value={summaryOverrides['eosy_f'] ?? counts.eosyFemale} onChange={e => updateSummaryOverride('eosy_f', e.target.value)} />
                    </td>
                  </tr>
                  <tr className="bg-slate-50 font-bold">
                    <td className="border border-black p-1 text-left">TOTAL</td>
                    <td className="border border-black p-0.5">
                      <input className="w-full text-center bg-transparent outline-none font-black" value={summaryOverrides['bosy_t'] ?? counts.bosyTotal} onChange={e => updateSummaryOverride('bosy_t', e.target.value)} />
                    </td>
                    <td className="border border-black p-0.5">
                      <input className="w-full text-center bg-transparent outline-none font-black" value={summaryOverrides['eosy_t'] ?? counts.eosyTotal} onChange={e => updateSummaryOverride('eosy_t', e.target.value)} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Signatories */}
            <div className="col-span-4 grid grid-cols-2 gap-4">
              <div>
                <p className="font-bold mb-5">Prepared by:</p>
                <div className="border-b border-black text-center font-bold uppercase pb-0.5">
                  {activeAdviser?.name || '______________________'}
                </div>
                <p className="text-center text-[8px] mt-0.5">(Signature of Adviser over Printed Name)</p>
                <div className="mt-2 flex items-center gap-1 text-[8px]">
                  <span>BoSY Date:</span>
                  <input className="border-b border-black w-16 text-center bg-transparent outline-none" value={bosyDate} onChange={e => { setBosyDate(e.target.value); updateSummaryOverride('bosy_date', e.target.value); }} />
                  <span>EoSY Date:</span>
                  <input className="border-b border-black w-16 text-center bg-transparent outline-none" value={eosyDate} onChange={e => { setEosyDate(e.target.value); updateSummaryOverride('eosy_date', e.target.value); }} />
                </div>
              </div>
              <div>
                <p className="font-bold mb-5">Certified Correct:</p>
                <div className="border-b border-black text-center font-bold uppercase pb-0.5">
                  {principalName || '______________________'}
                </div>
                <p className="text-center text-[8px] mt-0.5">(Signature of School Head over Printed Name)</p>
                <div className="mt-2 flex items-center gap-1 text-[8px]">
                  <span>BoSY Date:</span>
                  <input className="border-b border-black w-16 text-center bg-transparent outline-none" value={bosyDate} onChange={e => { setBosyDate(e.target.value); updateSummaryOverride('bosy_date', e.target.value); }} />
                  <span>EoSY Date:</span>
                  <input className="border-b border-black w-16 text-center bg-transparent outline-none" value={eosyDate} onChange={e => { setEosyDate(e.target.value); updateSummaryOverride('eosy_date', e.target.value); }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Learner Modal */}
      <EnterpriseModal
        open={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add Learner to SF1 Register"
        subtitle={`SY ${schoolYear}`}
        size="xl"
        footer={
          <>
            <button onClick={() => setIsAddModalOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAddLearner} className="btn-primary">Add Learner</button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="enterprise-label">LRN *</label>
            <input type="text" className="enterprise-input font-mono" value={newLearner.lrn || ''} onChange={e => setNewLearner({ ...newLearner, lrn: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Last Name *</label>
            <input type="text" className="enterprise-input" value={newLearner.lastName || ''} onChange={e => setNewLearner({ ...newLearner, lastName: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">First Name *</label>
            <input type="text" className="enterprise-input" value={newLearner.firstName || ''} onChange={e => setNewLearner({ ...newLearner, firstName: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Middle Name</label>
            <input type="text" className="enterprise-input" value={newLearner.middleName || ''} onChange={e => setNewLearner({ ...newLearner, middleName: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Sex</label>
            <select className="enterprise-input" value={newLearner.gender || 'Male'} onChange={e => setNewLearner({ ...newLearner, gender: e.target.value as any })}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>
          <div>
            <label className="enterprise-label">Birth Date</label>
            <input type="date" className="enterprise-input" value={newLearner.dateOfBirth || ''} onChange={e => setNewLearner({ ...newLearner, dateOfBirth: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Birth Place (Province)</label>
            <input type="text" className="enterprise-input" value={newLearner.placeOfBirth || ''} onChange={e => setNewLearner({ ...newLearner, placeOfBirth: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Mother Tongue</label>
            <input type="text" className="enterprise-input" value={newLearner.motherTongue || ''} onChange={e => setNewLearner({ ...newLearner, motherTongue: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">IP (Ethnic Group)</label>
            <input type="text" className="enterprise-input" value={newLearner.ipGroup || ''} onChange={e => setNewLearner({ ...newLearner, ipGroup: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Religion</label>
            <input type="text" className="enterprise-input" value={newLearner.religion || ''} onChange={e => setNewLearner({ ...newLearner, religion: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">House # / Street / Purok</label>
            <input type="text" className="enterprise-input" value={newLearner.addressStreet || ''} onChange={e => setNewLearner({ ...newLearner, addressStreet: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Barangay</label>
            <input type="text" className="enterprise-input" value={newLearner.addressBarangay || ''} onChange={e => setNewLearner({ ...newLearner, addressBarangay: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Municipality / City</label>
            <input type="text" className="enterprise-input" value={newLearner.addressCity || ''} onChange={e => setNewLearner({ ...newLearner, addressCity: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Province</label>
            <input type="text" className="enterprise-input" value={newLearner.addressProvince || ''} onChange={e => setNewLearner({ ...newLearner, addressProvince: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Father&apos;s Name</label>
            <input type="text" className="enterprise-input" value={newLearner.fatherName || ''} onChange={e => setNewLearner({ ...newLearner, fatherName: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Mother&apos;s Maiden Name</label>
            <input type="text" className="enterprise-input" value={newLearner.motherName || ''} onChange={e => setNewLearner({ ...newLearner, motherName: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Guardian Name</label>
            <input type="text" className="enterprise-input" value={newLearner.guardianName || ''} onChange={e => setNewLearner({ ...newLearner, guardianName: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Guardian Relationship</label>
            <input type="text" className="enterprise-input" value={newLearner.guardianRelationship || ''} onChange={e => setNewLearner({ ...newLearner, guardianRelationship: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Contact Number</label>
            <input type="text" className="enterprise-input" value={newLearner.contactNumber || ''} onChange={e => setNewLearner({ ...newLearner, contactNumber: e.target.value })} />
          </div>
          <div>
            <label className="enterprise-label">Section</label>
            <select className="enterprise-input" value={newLearner.sectionId || ''} onChange={e => setNewLearner({ ...newLearner, sectionId: e.target.value })}>
              <option value="">Unassigned (Draft)</option>
              {sections.map(s => <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="enterprise-label">SF1 Remark</label>
            <input type="text" className="enterprise-input" placeholder="e.g., T/I: School Name" value={newLearner.sf1Remarks || ''} onChange={e => setNewLearner({ ...newLearner, sf1Remarks: e.target.value })} />
          </div>
        </div>
      </EnterpriseModal>

      {/* SF1 Remark Code Picker Modal */}
      <EnterpriseModal
        open={!!remarkPickerStudent}
        onClose={() => setRemarkPickerStudent(null)}
        title="Insert SF1 Indicator Code"
        subtitle={remarkPickerStudent ? `${remarkPickerStudent.lastName}, ${remarkPickerStudent.firstName}` : ''}
        size="md"
        footer={
          <>
            <button onClick={() => setRemarkPickerStudent(null)} className="btn-ghost">Cancel</button>
            <button onClick={handleApplyRemarkCode} className="btn-primary">Apply Remark</button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="enterprise-label">Indicator Code</label>
            <select className="enterprise-input" value={remarkCode} onChange={e => setRemarkCode(e.target.value)}>
              {SF1_INDICATORS.map(ind => (
                <option key={ind.code} value={ind.code}>{ind.code} — {ind.label}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Required Info: {SF1_INDICATORS.find(i => i.code === remarkCode)?.requiredInfo}
            </p>
          </div>
          <div>
            <label className="enterprise-label">Required Details</label>
            <input
              type="text"
              className="enterprise-input"
              value={remarkDetail}
              onChange={e => setRemarkDetail(e.target.value)}
              placeholder="School name / date / reason / CCT ref #"
            />
          </div>
        </div>
      </EnterpriseModal>

      {/* SF1 Import Modal */}
      <EnterpriseModal
        open={isImportOpen}
        onClose={() => { setIsImportOpen(false); setImportPreview(null); }}
        title="Import Official School Form 1 (SF 1)"
        subtitle={`SY ${schoolYear} • Imports learner profile, address, parents, guardian & remarks`}
        size="lg"
        footer={
          importPreview ? (
            <>
              <button onClick={() => setImportPreview(null)} className="btn-ghost">Back</button>
              <button onClick={commitSF1Import} disabled={importing} className="btn-success">
                {importing ? 'Importing…' : `Import ${importPreview.rows.length} Learners`}
              </button>
            </>
          ) : (
            <button onClick={() => setIsImportOpen(false)} className="btn-ghost">Close</button>
          )
        }
      >
        {!importPreview ? (
          <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center">
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSF1Upload} className="block mx-auto text-xs text-slate-600" />
            <p className="text-[11px] text-slate-500 mt-2">
              Upload official DepEd School Form 1 (SF 1) Excel (.xlsx/.xls) or CSV file.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3 rounded-md border border-slate-200 bg-slate-50 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                File: <strong>{importPreview.filename}</strong> · Detected: <strong>{importPreview.detectedGrade} {importPreview.detectedSection}</strong>
              </span>
              <StatusBadge tone="green">{importPreview.rows.length} learners parsed</StatusBadge>
            </div>
            <div>
              <label className="enterprise-label">Target Section Assignment</label>
              <select
                className="enterprise-input"
                value={importPreview.targetSectionId}
                onChange={e => setImportPreview({ ...importPreview, targetSectionId: e.target.value })}
              >
                <option value="">Keep Unassigned (Staging) / Existing</option>
                {sections.map(s => <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name}</option>)}
              </select>
            </div>
          </div>
        )}
      </EnterpriseModal>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: legal landscape; margin: 0.2in; }
          .no-print { display: none !important; }
          .sf1-print-scale { zoom: 0.72; }
        }
      `,
      }} />
    </div>
  );
};

export default SF1Report;
