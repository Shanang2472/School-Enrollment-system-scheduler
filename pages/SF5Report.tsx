import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { db } from '../db';
import { Section, Student, Teacher, GradeLevel } from '../types';

interface SF5ReportProps {
  schoolYear: string;
}

const getNextGradeLevel = (current: string): string => {
  if (current === GradeLevel.KINDER) return GradeLevel.G1;
  if (current === GradeLevel.G1) return GradeLevel.G2;
  if (current === GradeLevel.G2) return GradeLevel.G3;
  if (current === GradeLevel.G3) return GradeLevel.G4;
  if (current === GradeLevel.G4) return GradeLevel.G5;
  if (current === GradeLevel.G5) return GradeLevel.G6;
  if (current === GradeLevel.G6) return GradeLevel.G7;
  if (current === GradeLevel.G7) return GradeLevel.G8;
  if (current === GradeLevel.G8) return GradeLevel.G9;
  if (current === GradeLevel.G9) return GradeLevel.G10;
  if (current === GradeLevel.G10) return GradeLevel.G11;
  if (current === GradeLevel.G11) return GradeLevel.G12;
  return current;
};

const normalizeStr = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
const getPreviousSchoolYear = (sy: string): string => {
  const parts = String(sy || '').split('-');
  if (parts.length === 2) {
    const start = parseInt(parts[0], 10);
    const end = parseInt(parts[1], 10);
    if (!Number.isNaN(start) && !Number.isNaN(end)) {
      return `${start - 1}-${end - 1}`;
    }
  }
  return sy;
};
const buildPreviousSectionLabel = (gradeLevel?: string, section?: string) => {
  const g = (gradeLevel || '').trim();
  const s = (section || '').trim();
  if (g && s) return `${g} - ${s}`;
  return g || s || '';
};

const SF5Report: React.FC<SF5ReportProps> = ({ schoolYear: currentSchoolYear }) => {
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [manualStudent, setManualStudent] = useState<Partial<Student>>({
    lrn: '',
    firstName: '',
    lastName: '',
    gender: 'Male',
    gradeLevel: GradeLevel.G1,
    schoolYear: currentSchoolYear,
    actionTaken: 'PROMOTED',
    generalAverage: null,
    previousSection: ''
  });
  const [modalSections, setModalSections] = useState<Section[]>([]);

  const [summaryOverrides, setSummaryOverrides] = useState<Record<string, string>>({});
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [targetSY, setTargetSY] = useState(currentSchoolYear);
  const [targetSectionId, setTargetSectionId] = useState<string>('');
  const [unsavedIds, setUnsavedIds] = useState<string[]>([]);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [useManualSection, setUseManualSection] = useState(false);
  const [manualSectionName, setManualSectionName] = useState('');
  const [manualGradeLevel, setManualGradeLevel] = useState<GradeLevel>(GradeLevel.G1);
  const [targetSections, setTargetSections] = useState<Section[]>([]);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [promoteSY, setPromoteSY] = useState('');

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importLogs, setImportLogs] = useState<{ msg: string, type: 'success' | 'error' | 'info' }[]>([]);
  const [importType, setImportType] = useState<'STANDARD' | 'KINDER'>('STANDARD');
  const [isImportDropdownOpen, setIsImportDropdownOpen] = useState(false);
  const [templateOverride, setTemplateOverride] = useState<'AUTO' | 'KINDER' | 'STANDARD'>('AUTO');
  const [isTransferOnly, setIsTransferOnly] = useState(false);
  const [selectedImportSections, setSelectedImportSections] = useState<string[]>([]);
  const [targetSectionQuery, setTargetSectionQuery] = useState('');
  const [previousSYMappings, setPreviousSYMappings] = useState<Array<{
    id: string;
    previousGradeLevel: string;
    previousSection: string;
    targetSectionId: string;
  }>>([
    { id: `prev-map-${Date.now()}`, previousGradeLevel: '', previousSection: '', targetSectionId: '' }
  ]);
  const [previousSYSections, setPreviousSYSections] = useState<Section[]>([]);
  const [previousSectionsLoading, setPreviousSectionsLoading] = useState(false);
  const [selectedPreviousSectionIds, setSelectedPreviousSectionIds] = useState<string[]>([]);
  const [isImportingBatch, setIsImportingBatch] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importPreviewData, setImportPreviewData] = useState<{
    batchName: string;
    newCount: number;
    updateCount: number;
    touchedIds: string[];
    detectedSection: string | null;
    detectedSectionId: string | null;
    students: Student[];
    summaries?: Record<string, string>;
    parseStats?: {
      totalRows: number;
      processedRows: number;
      skippedNoIdentity: number;
      skippedAggregateRows: number;
      skippedInvalidName: number;
    };
  } | null>(null);
  const [lastImportIds, setLastImportIds] = useState<string[]>([]);

  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIds(prev => 
      prev.includes(id) ? prev.filter(sid => sid !== id) : [...prev, id]
    );
  };

  const selectAllInView = (select: boolean) => {
    if (select) {
      setSelectedStudentIds(prev => [...new Set([...prev, ...sectionStudents.map(s => s.id)])]);
    } else {
      const currentIds = sectionStudents.map(s => s.id);
      setSelectedStudentIds(prev => prev.filter(id => !currentIds.includes(id)));
    }
  };

  const addImportLog = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setImportLogs(prev => [...prev, { msg, type }]);
  };

  const filteredImportSections = useMemo(() => {
    const q = normalizeStr(targetSectionQuery);
    if (!q) return sections;
    return sections.filter(s =>
      normalizeStr(`${s.gradeLevel} ${s.name}`).includes(q)
    );
  }, [sections, targetSectionQuery]);

  const addPreviousMapping = () => {
    setPreviousSYMappings(prev => [
      ...prev,
      { id: `prev-map-${Date.now()}-${prev.length}`, previousGradeLevel: '', previousSection: '', targetSectionId: '' }
    ]);
  };

  const removePreviousMapping = (id: string) => {
    setPreviousSYMappings(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter(map => map.id !== id);
    });
  };

  const updatePreviousMapping = (id: string, field: 'previousGradeLevel' | 'previousSection' | 'targetSectionId', value: string) => {
    setPreviousSYMappings(prev => prev.map(map => map.id === id ? { ...map, [field]: value } : map));
  };

  const setMappingFromPreviousSection = (id: string, previousSectionId: string) => {
    const selected = previousSYSections.find(sec => sec.id === previousSectionId);
    if (!selected) return;
    setPreviousSYMappings(prev => prev.map(map => {
      if (map.id !== id) return map;
      const autoTarget = sections.find(s => normalizeStr(s.name) === normalizeStr(selected.name))?.id || map.targetSectionId;
      return {
        ...map,
        previousGradeLevel: String(selected.gradeLevel || ''),
        previousSection: String(selected.name || ''),
        targetSectionId: autoTarget
      };
    }));
  };

  const useAllPreviousSections = () => {
    if (previousSYSections.length === 0) return;
    const nextMappings = previousSYSections.map((sec, idx) => {
      const autoTarget = sections.find(s => normalizeStr(s.name) === normalizeStr(sec.name))?.id || '';
      return {
        id: `prev-map-auto-${Date.now()}-${idx}`,
        previousGradeLevel: String(sec.gradeLevel || ''),
        previousSection: String(sec.name || ''),
        targetSectionId: autoTarget
      };
    });
    setPreviousSYMappings(nextMappings);
  };

  const applySelectedPreviousSections = () => {
    if (selectedPreviousSectionIds.length === 0) return;
    const selectedSections = previousSYSections.filter(sec => selectedPreviousSectionIds.includes(sec.id));
    if (selectedSections.length === 0) return;
    const nextMappings = selectedSections.map((sec, idx) => {
      const autoTarget = sections.find(s => normalizeStr(s.name) === normalizeStr(sec.name))?.id || '';
      return {
        id: `prev-map-selected-${Date.now()}-${idx}`,
        previousGradeLevel: String(sec.gradeLevel || ''),
        previousSection: String(sec.name || ''),
        targetSectionId: autoTarget
      };
    });
    setPreviousSYMappings(nextMappings);
  };

  const getPreviousContextFromMapping = (detectedSectionName: string | null, detectedSectionId: string | null) => {
    const normalizedDetected = normalizeStr(detectedSectionName || '');
    const selectedMappings = previousSYMappings.filter(map =>
      map.previousGradeLevel.trim() || map.previousSection.trim() || map.targetSectionId
    );

    const matched = selectedMappings.find(map => {
      if (map.targetSectionId && detectedSectionId && map.targetSectionId === detectedSectionId) return true;
      const combined = buildPreviousSectionLabel(map.previousGradeLevel, map.previousSection);
      return combined ? normalizeStr(combined) === normalizedDetected : false;
    });

    if (matched) {
      const previousSectionLabel = buildPreviousSectionLabel(matched.previousGradeLevel, matched.previousSection);
      return {
        previousSectionLabel: previousSectionLabel || detectedSectionName || null,
        previousGradeLevel: matched.previousGradeLevel || null,
        previousSection: matched.previousSection || null
      };
    }

    return {
      previousSectionLabel: detectedSectionName || null,
      previousGradeLevel: null,
      previousSection: null
    };
  };

  const buildRepositoryRowsFromStudents = (batchStudents: Student[], isKinderBatch: boolean) => {
    const header = isKinderBatch
      ? ['LRN', 'LEARNER NAME', 'SEX', 'SUMMATIVE ASSESSMENT STANDARD SCORE', 'INTERPRETATION', 'APPRAISAL']
      : ['LRN', 'LEARNER NAME', 'SEX', 'GENERAL AVERAGE', 'ACTION TAKEN', 'DID NOT MEET EXPECTATIONS'];
    const rows = batchStudents.map((s) => (isKinderBatch ? [
      s.lrn || '',
      `${s.lastName}, ${s.firstName}`.toUpperCase(),
      s.gender || '',
      s.kinderStandardScore ?? '',
      s.kinderInterpretation || '',
      s.kinderAppraisal || ''
    ] : [
      s.lrn || '',
      `${s.lastName}, ${s.firstName}`.toUpperCase(),
      s.gender || '',
      s.generalAverage ?? '',
      s.actionTaken || '',
      s.didNotMeetExpectations || ''
    ]));
    return [header, ...rows];
  };

  const [systemName, setSystemName] = useState<string>('School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement');
  const [region, setRegion] = useState<string>('Region IV-A');
  const [division, setDivision] = useState<string>('Binan City');
  const [district, setDistrict] = useState<string>('Binan');
  const [schoolId, setSchoolId] = useState<string>('502553');
  const [schoolName, setSchoolName] = useState<string>('St. Anthony Integrated School');
  const [schoolYear, setSchoolYear] = useState<string>(currentSchoolYear);
  const [curriculum, setCurriculum] = useState<string>('');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [sectionsData, studentsData, teachersData, settingsData] = await Promise.all([
          db.getSections(currentSchoolYear),
          db.getStudents(currentSchoolYear),
          db.getTeachers(),
          db.getSettings()
        ]);
        setSections(sectionsData);
        setStudents(studentsData);
        setTeachers(teachersData);

        const getSetting = (key: string) => settingsData.find((s: any) => s.setting_key === key)?.setting_value;
        if (getSetting('header_region')) setRegion(getSetting('header_region'));
        if (getSetting('header_division')) setDivision(getSetting('header_division'));
        if (getSetting('header_district')) setDistrict(getSetting('header_district'));
        if (getSetting('header_school_id')) setSchoolId(getSetting('header_school_id'));
        if (getSetting('header_curriculum')) setCurriculum(getSetting('header_curriculum'));
        if (getSetting('header_school_name')) setSchoolName(getSetting('header_school_name'));
        if (getSetting('current_school_year')) setSchoolYear(getSetting('current_school_year'));
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [currentSchoolYear]);

  // selectedSectionId must be declared BEFORE the useEffect that depends on it
  const [selectedSectionId, setSelectedSectionId] = useState<string>('GLOBAL_DRAFTS');

  // Reload summary overrides whenever the selected section or school year changes
  useEffect(() => {
    if (!selectedSectionId) return;
    const loadOverrides = async () => {
      try {
        const settingsData = await db.getSettings();
        const prefix = `sf5_sum_${currentSchoolYear}_${selectedSectionId}_`;
        const overrides: Record<string, string> = {};
        settingsData.forEach((s: any) => {
          if (s.setting_key.startsWith(prefix)) {
            overrides[s.setting_key.replace(prefix, '')] = s.setting_value;
          }
        });
        setSummaryOverrides(overrides);
      } catch (e) {
        console.error('Failed to load summary overrides', e);
      }
    };
    loadOverrides();
  }, [selectedSectionId, currentSchoolYear]);


  useEffect(() => {
    if (selectedSectionId) setTargetSectionId(selectedSectionId);
  }, [selectedSectionId]);

  const activeSection = useMemo(() => {
    if (selectedSectionId === 'manual') return { id: 'manual', name: 'MANUAL RECORDS', gradeLevel: 'N/A' } as Section;
    if (selectedSectionId === 'GLOBAL_DRAFTS') return { id: 'GLOBAL_DRAFTS', name: 'PENDING SF5 ASSIGNMENTS', gradeLevel: 'N/A' } as Section;
    if (selectedSectionId === 'ALL_SECTIONS') return { id: 'ALL_SECTIONS', name: 'ALL ENROLLED STUDENTS', gradeLevel: 'MULTIPLE' } as Section;
    if (selectedSectionId.startsWith('GRADE_')) {
      const gl = selectedSectionId.replace('GRADE_', '');
      return { id: selectedSectionId, name: `ALL ${gl} STUDENTS`, gradeLevel: gl } as Section;
    }
    return sections.find(s => s.id === selectedSectionId) || sections[0];
  }, [selectedSectionId, sections]);

  const activeAdviser = useMemo(() =>
    teachers.find(t => t.id === activeSection?.adviserId),
    [activeSection, teachers]
  );

  const isKinder = templateOverride === 'AUTO' 
    ? activeSection?.gradeLevel === GradeLevel.KINDER
    : templateOverride === 'KINDER';

  const sectionStudents = useMemo(() => {
    let filtered = students;
    if (selectedSectionId === 'manual') {
      filtered = students.filter(s => !s.sectionId);
    } else if (selectedSectionId === 'GLOBAL_DRAFTS') {
      // Show all DRAFT students that are NOT assigned to a section
      filtered = students.filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId);
    } else if (selectedSectionId === 'ALL_SECTIONS') {
      // Show all students that ARE assigned to any section
      filtered = students.filter(s => s.sectionId !== null);
    } else if (selectedSectionId.startsWith('GRADE_')) {
      const gl = selectedSectionId.replace('GRADE_', '');
      filtered = students.filter(s => s.gradeLevel === gl);
    } else {
      filtered = students.filter(s => s.sectionId === selectedSectionId);
    }
    return filtered.sort((a, b) => a.lastName.localeCompare(b.lastName));
  }, [students, selectedSectionId]);

  const maleStudents = sectionStudents.filter(s => s.gender === 'Male');
  const femaleStudents = sectionStudents.filter(s => s.gender === 'Female');

  useEffect(() => {
    const loadModalSections = async () => {
      if (manualStudent.schoolYear) {
        const secs = await db.getSections(manualStudent.schoolYear);
        setModalSections(secs);
      }
    };
    loadModalSections();
  }, [manualStudent.schoolYear]);

  useEffect(() => {
    const loadTargetSections = async () => {
      if (targetSY) {
        try {
          const secs = await db.getSections(targetSY);
          setTargetSections(secs);
          
          // If current targetSectionId is not in the new year's sections,
          // try to match by name or default to first one
          if (targetSectionId) {
            const currentSec = sections.find(s => s.id === targetSectionId);
            if (currentSec) {
               const match = secs.find(s => s.name === currentSec.name && s.gradeLevel === currentSec.gradeLevel);
               if (match) setTargetSectionId(match.id);
               else setTargetSectionId('');
            }
          }
        } catch (e) {
          console.error("Failed to load target sections", e);
        }
      }
    };
    if (isSaveModalOpen) loadTargetSections();
  }, [targetSY, isSaveModalOpen]);

  useEffect(() => {
    const loadPreviousSYSections = async () => {
      if (!isImportModalOpen) return;
      const previousSY = getPreviousSchoolYear(currentSchoolYear);
      setPreviousSectionsLoading(true);
      try {
        const prevSections = await db.getSections(previousSY);
        setPreviousSYSections(prevSections);
        setSelectedPreviousSectionIds([]);
      } catch (e) {
        console.error('Failed to load previous school year sections', e);
        setPreviousSYSections([]);
        setSelectedPreviousSectionIds([]);
      } finally {
        setPreviousSectionsLoading(false);
      }
    };
    loadPreviousSYSections();
  }, [isImportModalOpen, currentSchoolYear]);

  const updateStudentField = async (studentId: string, field: keyof Student, value: any) => {
    try {
      const studentToUpdate = students.find(s => s.id === studentId);
      if (!studentToUpdate) return;
      const updated = { ...studentToUpdate, [field]: value };
      
      // Update local state only
      setStudents(prev => prev.map(s => s.id === studentId ? updated : s));
      
      // Track as unsaved
      if (!unsavedIds.includes(studentId)) {
        setUnsavedIds(prev => [...prev, studentId]);
      }
    } catch (e) {
      console.error('Failed to update student', e);
    }
  };

  const openSaveModal = () => {
    setTargetSectionId(activeSection?.id || '');
    setTargetSY(currentSchoolYear);
    setUseManualSection(false);
    setManualSectionName('');
    setManualGradeLevel(activeSection?.gradeLevel as GradeLevel || GradeLevel.G1);
    setIsSaveModalOpen(true);
  };

  const handleDirectSave = async () => {
    if (unsavedIds.length === 0) {
      alert("No unsaved changes found.");
      return;
    }
    
    setIsSavingAll(true);
    try {
      const studentsToSave = students.filter(s => unsavedIds.includes(s.id));
      if (studentsToSave.length === 0) {
        setIsSavingAll(false);
        setUnsavedIds([]); // Cleanup stale IDs
        return;
      }

      await db.saveStudents(studentsToSave);

      const importBatches = Array.from(new Set(
        studentsToSave
          .filter(s => s.importBatch && String(s.importBatch).trim().length > 0)
          .map(s => String(s.importBatch))
      ));

      if (importBatches.length > 0) {
        const repositoryPayload = importBatches.map((batchName) => {
          const batchStudents = studentsToSave.filter(s => String(s.importBatch || '') === batchName);
          const first = batchStudents[0];
          const isKinderBatch = batchStudents.some(s =>
            String(s.gradeLevel || '').toUpperCase().includes('KINDER') ||
            s.kinderStandardScore !== null ||
            !!s.kinderInterpretation ||
            !!s.kinderAppraisal ||
            String(batchName).toUpperCase().includes('SF5K')
          );
          const previousLabel = first?.previousSection || '';
          const previousGrade = previousLabel.includes(' - ')
            ? previousLabel.split(' - ')[0].trim()
            : '';

          // Foldering logic (repository grouping):
          // - base grade level = the grade where the student belongs in the *current* SY report
          // - previous section = previous grade/section label
          const baseGrade = isKinderBatch
            ? GradeLevel.KINDER
            : String(first?.gradeLevel || previousGrade || 'N/A');

          return {
            filename: batchName,
            gradeLevel: baseGrade,
            section: previousLabel || 'PREVIOUS SECTION NOT PROVIDED',
            schoolYear: currentSchoolYear,
            data: JSON.stringify(buildRepositoryRowsFromStudents(batchStudents, isKinderBatch))
          };
        });
        await db.saveSF5Imports(repositoryPayload);
      }
      
      // Refresh data
      const studentsData = await db.getStudents(currentSchoolYear);
      setStudents(studentsData);
      setUnsavedIds([]);
      
      alert(`Successfully saved ${studentsToSave.length} records.`);
    } catch (error) {
      console.error('Failed to save SF5 data:', error);
      alert('Failed to save records.');
    } finally {
      setIsSavingAll(false);
    }
  };

  const handleCommitSave = async () => {
    if (!targetSY || (!targetSectionId && !useManualSection)) {
      alert("Please select both target Section and School Year.");
      return;
    }
    
    setIsSavingAll(true);
    try {
      let targetSecId: string | null = targetSectionId;
      let targetGL: string = '';
      let targetName: string = '';

      if (useManualSection) {
        if (!manualSectionName) {
            alert("Please enter a section name.");
            setIsSavingAll(false);
            return;
        }
        targetSecId = null;
        targetGL = manualGradeLevel;
        targetName = manualSectionName;
      } else {
        const targetSection = targetSections.find(s => s.id === targetSectionId);
        if (!targetSection) throw new Error("Target section not found");
        targetGL = targetSection.gradeLevel;
        targetName = targetSection.name;
      }
      
      let studentsToSaveList = sectionStudents;
      
      // Fallback: If current section view is empty, but we have unsaved students, 
      // allow saving all unsaved ones to the target.
      if (studentsToSaveList.length === 0 && unsavedIds.length > 0) {
        studentsToSaveList = students.filter(s => unsavedIds.includes(s.id));
      }

      const studentsToSave = studentsToSaveList.map(s => {
        // If moving to a different year, use a temp ID to force a POST (create/upsert) 
        // instead of a PUT (update) which might fail due to unique constraints on LRN/Year
        const isNewYear = s.schoolYear !== targetSY;
        let finalGradeLevel = targetGL;
        let finalSectionId = targetSecId;

        if (isNewYear) {
          const isPromoted = s.kinderAppraisal === 'GRADE ONE READY' || 
                             (s.actionTaken && (
                               s.actionTaken.toUpperCase().includes('PROMOTED') || 
                               s.actionTaken.toUpperCase().includes('CONDITIONAL')
                             ));
          
          const nextGL = isPromoted ? getNextGradeLevel(s.gradeLevel) : s.gradeLevel;
          
          // Logic: if we are moving to a new year, we should respect the promotion status.
          // Use the calculated next grade level.
          finalGradeLevel = nextGL;

          // If the target section's grade level doesn't match the student's calculated next grade level,
          // we unassign them from the section to avoid data mismatch.
          if (finalGradeLevel !== targetGL) {
            finalSectionId = null;
          }
        }

        return {
          ...s,
          id: isNewYear ? `temp-promo-${Date.now()}-${s.lrn}` : s.id,
          schoolYear: targetSY,
          sectionId: finalSectionId,
          gradeLevel: finalGradeLevel as GradeLevel,
          enrollmentStatus: isNewYear ? 'DRAFT' : (s.enrollmentStatus || 'ENROLLED'),
          previousSection: (s.sectionId !== targetSecId) 
            ? (activeSection?.id === 'manual' || activeSection?.id === 'GLOBAL_DRAFTS' ? s.previousSection : `${activeSection.gradeLevel} - ${activeSection.name}`) 
            : s.previousSection
        };
      });
      
      if (studentsToSave.length === 0) {
        alert("No students to save. Please add students or import data first.");
        setIsSavingAll(false);
        return;
      }

      await db.saveStudents(studentsToSave);
      
      // Refresh data to get real IDs and synced state
      const [sectionsData, studentsData] = await Promise.all([
        db.getSections(currentSchoolYear),
        db.getStudents(currentSchoolYear)
      ]);
      setSections(sectionsData);
      setStudents(studentsData);
      setUnsavedIds([]);
      
      alert(`Successfully saved ${studentsToSave.length} records to ${targetName} (SY ${targetSY})`);
      setIsSaveModalOpen(false);
    } catch (error) {
      console.error('Failed to save SF5 data:', error);
      alert('Failed to save SF5 records.');
    } finally {
      setIsSavingAll(false);
    }
  };

  const handleDeleteStudent = async (id: string) => {
    const student = students.find(s => s.id === id);
    if (!student) return;

    if (!confirm(`Are you sure you want to delete the record for ${student.lastName}, ${student.firstName}?`)) return;

    try {
      if (id.startsWith('temp')) {
        // Just remove from local state
        setStudents(prev => prev.filter(s => s.id !== id));
        setUnsavedIds(prev => prev.filter(sid => sid !== id));
      } else {
        setSavingId(id);
        await db.deleteStudent(id);
        setStudents(prev => prev.filter(s => s.id !== id));
        setUnsavedIds(prev => prev.filter(sid => sid !== id));
      }
    } catch (error) {
      console.error('Failed to delete student:', error);
      alert('Failed to delete record.');
    } finally {
      setSavingId(null);
    }
  };

  const updateSetting = async (key: string, value: string) => {
    try {
      await db.saveSettings([{ setting_key: key, setting_value: value }]);
    } catch (e) {
      console.error('Failed to save setting', e);
    }
  };

  const handleTransferToDrafts = async (studentId: string) => {
    try {
      const studentToUpdate = students.find(s => s.id === studentId);
      if (!studentToUpdate) return;
      
      if (!confirm(`Are you sure you want to transfer ${studentToUpdate.lastName}, ${studentToUpdate.firstName} to the SF5 Drafts Library?`)) return;

      const updated: Student = { ...studentToUpdate, enrollmentStatus: 'DRAFT', sectionId: null };
      
      if (studentToUpdate.id.startsWith('temp')) {
        setStudents(prev => prev.map(s => s.id === studentId ? updated : s));
        if (!unsavedIds.includes(studentId)) {
          setUnsavedIds(prev => [...prev, studentId]);
        }
      } else {
        await db.saveStudents([updated]);
        setStudents(prev => prev.map(s => s.id === studentId ? updated : s));
        setUnsavedIds(prev => prev.filter(id => id !== studentId));
        alert('Successfully transferred to SF5 Drafts Library.');
      }
    } catch (e) {
      console.error('Failed to transfer student to drafts', e);
      alert('Failed to transfer record.');
    }
  };

  const handleBatchUnenroll = async () => {
    const enrolledStudents = sectionStudents.filter(s => s.sectionId !== null || s.enrollmentStatus === 'ENROLLED');
    if (enrolledStudents.length === 0) {
      alert('No enrolled students found in this section to unenroll.');
      return;
    }

    const sectionName = activeSection?.name || 'this section';
    if (!confirm(`Unenroll all ${enrolledStudents.length} students from "${sectionName}" and return them to the SF5 Drafts Library?\n\nThis will undo any auto-sectioning or manual assignments for this section.`)) return;

    setIsSavingAll(true);
    try {
      const unenrolledStudents = enrolledStudents.map(s => ({
        ...s,
        sectionId: null,
        enrollmentStatus: 'DRAFT' as const,
      }));

      // Save temp (unsaved) students locally; save real students to DB
      const tempStudents = unenrolledStudents.filter(s => s.id.startsWith('temp'));
      const realStudents = unenrolledStudents.filter(s => !s.id.startsWith('temp'));

      if (realStudents.length > 0) {
        await db.saveStudents(realStudents);
      }

      // Update local state for all
      setStudents(prev => prev.map(s => {
        const unenrolled = unenrolledStudents.find(u => u.id === s.id);
        return unenrolled ? unenrolled : s;
      }));

      // Mark temp students as unsaved
      const tempIds = tempStudents.map(s => s.id);
      setUnsavedIds(prev => [...new Set([...prev, ...tempIds])]);

      alert(`Successfully unenrolled ${enrolledStudents.length} students. They are back in the SF5 Drafts Library.`);
    } catch (error) {
      console.error('Batch unenroll failed:', error);
      alert('Failed to unenroll students.');
    } finally {
      setIsSavingAll(false);
    }
  };

  const updateSummaryOverride = (key: string, value: string) => {
    const fullKey = `sf5_sum_${currentSchoolYear}_${selectedSectionId}_${key}`;
    setSummaryOverrides(prev => ({ ...prev, [key]: value }));
    updateSetting(fullKey, value);
  };

  const getSummaryValue = (key: string, autoValue: number) => {
    return summaryOverrides[key] !== undefined ? summaryOverrides[key] : autoValue.toString();
  };

  const handlePrint = () => {
    window.print();
  };

  const handleBulkDeleteDrafts = async () => {
    const unassigned = sectionStudents.filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId);
    if (unassigned.length === 0) return;

    if (!confirm(`Are you sure you want to permanently delete all ${unassigned.length} imported draft records?\n\nThis will allow you to re-promote students from the previous year or re-import the SF5 file.`)) return;

    setIsSavingAll(true);
    try {
      await Promise.all(unassigned.map(s => db.deleteStudent(s.id)));
      
      const idsToDelete = unassigned.map(s => s.id);
      setStudents(prev => prev.filter(s => !idsToDelete.includes(s.id)));
      setUnsavedIds(prev => prev.filter(id => !idsToDelete.includes(id)));
      
      alert(`Successfully deleted ${unassigned.length} draft records.`);
    } catch (err) {
      console.error("Bulk delete failed", err);
      alert("Failed to delete records.");
    } finally {
      setIsSavingAll(false);
    }
  };

  const handleManualSave = async () => {
    if (!manualStudent.lrn || !manualStudent.firstName || !manualStudent.lastName) {
      alert('Please fill in all required fields (LRN, Names)');
      return;
    }

    try {
      const isNew = !manualStudent.id || manualStudent.id.startsWith('temp');
      const originalStudent = students.find(s => s.id === manualStudent.id);
      
      let finalPrevSection = manualStudent.previousSection || '';
      if (originalStudent && manualStudent.sectionId !== originalStudent.sectionId && !finalPrevSection) {
        const oldSection = sections.find(s => s.id === originalStudent.sectionId);
        if (oldSection) finalPrevSection = `${oldSection.gradeLevel} - ${oldSection.name}`;
      }

      const id = (manualStudent.id || `temp-man-${Date.now()}`) as string;
      const newStudent: Student = {
        id,
        lrn: manualStudent.lrn!,
        firstName: manualStudent.firstName!,
        lastName: manualStudent.lastName!,
        gender: manualStudent.gender as 'Male' | 'Female',
        gradeLevel: manualStudent.gradeLevel!,
        schoolYear: manualStudent.schoolYear!,
        sectionId: manualStudent.sectionId || null,
        previousSection: finalPrevSection,
        enrolledAt: originalStudent?.enrolledAt || new Date().toISOString(),
        generalAverage: manualStudent.generalAverage !== undefined ? Number(manualStudent.generalAverage) : null,
        actionTaken: manualStudent.actionTaken || null,
        didNotMeetExpectations: manualStudent.didNotMeetExpectations || null
      };

      // Update local state only
      if (isNew) {
        setStudents(prev => [...prev, newStudent]);
      } else {
        setStudents(prev => prev.map(s => s.id === id ? newStudent : s));
      }
      
      // Track as unsaved
      if (!unsavedIds.includes(id)) {
        setUnsavedIds(prev => [...prev, id]);
      }
      
      setIsModalOpen(false);
      alert('Student updated in list. Don\'t forget to click "Save SF5" to persist changes.');
    } catch (error) {
      console.error('Failed to update manual student:', error);
    }
  };

  const handleAutoSectioning = async (studentsToProcess: Student[] = []) => {
    const targets = studentsToProcess.length > 0 ? studentsToProcess : sectionStudents.filter(s => !s.sectionId);
    
    if (targets.length === 0) {
      alert('No unassigned students found in this view.');
      return;
    }

    if (!confirm(`Attempt to automatically assign ${targets.length} students to available sections based on their grade level and promotion status?`)) return;

    setIsSavingAll(true);
    try {
      // Get all sections and students for the target school year to calculate current occupancy
      const [allSections, allStudents] = await Promise.all([
        db.getSections(currentSchoolYear),
        db.getStudents(currentSchoolYear)
      ]);

      const currentCounts: Record<string, number> = {};
      allSections.forEach(sec => {
        currentCounts[sec.id] = allStudents.filter(st => st.sectionId === sec.id).length;
      });

      const sectionsByGrade = allSections.reduce((acc, sec) => {
        if (!acc[sec.gradeLevel]) acc[sec.gradeLevel] = [];
        acc[sec.gradeLevel].push(sec);
        return acc;
      }, {} as Record<string, Section[]>);

      let assignedCount = 0;
      const updatedStudents = [...students];

      for (const student of targets) {
        // Use the student's current grade level as-is.
        // Promotion was already applied during the SF5 Transfer workflow —
        // re-promoting here would push grades one level too far.
        const targetGL = student.gradeLevel as string;

        // Find available sections for the target grade level
        const availableSections = sectionsByGrade[targetGL]?.filter(sec => 
          currentCounts[sec.id] < sec.capacity
        ) || [];

        if (availableSections.length > 0) {
          // Sort by occupancy to balance student distribution
          const bestSection = availableSections.sort((a, b) => currentCounts[a.id] - currentCounts[b.id])[0];
          
          const studentIdx = updatedStudents.findIndex(s => s.id === student.id);
          if (studentIdx !== -1) {
            updatedStudents[studentIdx] = {
              ...updatedStudents[studentIdx],
              gradeLevel: targetGL as GradeLevel,
              sectionId: bestSection.id,
              enrollmentStatus: 'ENROLLED'
            };
            currentCounts[bestSection.id]++;
            assignedCount++;
          }
        }
      }

      if (assignedCount > 0) {
        await db.saveStudents(updatedStudents);
        setStudents(updatedStudents);
        setUnsavedIds(prev => prev.filter(id => !updatedStudents.find(s => s.id === id && s.sectionId)));
        alert(`Successfully assigned ${assignedCount} students to sections. ${targets.length - assignedCount} students remain in drafts due to capacity limits.`);
      } else {
        alert('Could not assign any students. Please check section capacities and grade levels.');
      }
    } catch (error) {
      console.error('Auto-sectioning failed:', error);
      alert('Failed to perform auto-sectioning.');
    } finally {
      setIsSavingAll(false);
    }
  };

  const handleSF5FileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || isImportingBatch) return;
    
    setIsImportingBatch(true);
    setImporting(true);
    setImportProgress(0);
    setImportLogs([]);
    
    // Process files one by one to ensure state consistency
    let currentStudentPool = [...students];
    let totalNew = 0;
    let totalUpdates = 0;
    const touchedIds = new Set<string>();
    const detectedSections: string[] = [];
    const batchNames: string[] = [];
    let lastSummaries: Record<string, string> = {};
    let combinedStats = {
      totalRows: 0,
      processedRows: 0,
      skippedNoIdentity: 0,
      skippedAggregateRows: 0,
      skippedInvalidName: 0
    };

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setImportProgress(Math.round((i / files.length) * 100));
      addImportLog(`Scanning [${i + 1}/${files.length}] ${file.name}...`, 'info');
      batchNames.push(file.name);
      
      const result = await new Promise<any>((resolve) => {
        const reader = new FileReader();
        const extension = file.name.split('.').pop()?.toLowerCase();
        
        reader.onload = async (event) => {
          const content = event.target?.result;
          try {
            if (extension === 'csv') {
              Papa.parse(content as string, {
                header: false,
                skipEmptyLines: true,
                complete: async (results: any) => {
                  const out = await processSF5Rows(results.data, file.name, currentStudentPool);
                  resolve(out);
                }
              });
            } else if (extension === 'xlsx' || extension === 'xls') {
              const workbook = XLSX.read(content, { type: 'array' });
              const worksheet = workbook.Sheets[workbook.SheetNames[0]];
              const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
              const out = await processSF5Rows(rows, file.name, currentStudentPool);
              resolve(out);
            } else {
              addImportLog(`Unsupported format: ${file.name}`, "error");
              resolve(null);
            }
          } catch (err) {
            console.error(err);
            addImportLog(`Error processing ${file.name}`, "error");
            resolve(null);
          }
        };

        if (extension === 'csv') reader.readAsText(file);
        else reader.readAsArrayBuffer(file);
      });

      if (result) {
        currentStudentPool = result.students;
        totalNew += result.newCount;
        totalUpdates += result.updateCount;
        (result.touchedIds || []).forEach((id: string) => touchedIds.add(id));
        if (result.parseStats) {
          combinedStats = {
            totalRows: combinedStats.totalRows + (result.parseStats.totalRows || 0),
            processedRows: combinedStats.processedRows + (result.parseStats.processedRows || 0),
            skippedNoIdentity: combinedStats.skippedNoIdentity + (result.parseStats.skippedNoIdentity || 0),
            skippedAggregateRows: combinedStats.skippedAggregateRows + (result.parseStats.skippedAggregateRows || 0),
            skippedInvalidName: combinedStats.skippedInvalidName + (result.parseStats.skippedInvalidName || 0)
          };
        }
        if (result.detectedSection && !detectedSections.includes(result.detectedSection)) {
          detectedSections.push(result.detectedSection);
        }
        if (result.summaries) {
          lastSummaries = { ...lastSummaries, ...result.summaries };
        }
        addImportLog(
          `${file.name}: read ${result.parseStats?.totalRows || 0}, saved ${result.newCount + result.updateCount}, skipped ${(result.parseStats?.skippedNoIdentity || 0) + (result.parseStats?.skippedInvalidName || 0)}.`,
          'info'
        );
      }
    }

    setImportPreviewData({
      batchName: batchNames.length > 1 ? `${batchNames.length} Files (${batchNames[0]}...)` : batchNames[0],
      newCount: totalNew,
      updateCount: totalUpdates,
      touchedIds: Array.from(touchedIds),
      detectedSection: detectedSections.length > 0 ? detectedSections.join(', ') : null,
      detectedSectionId: detectedSections.length > 0 ? detectedSections[0] : null,
      students: currentStudentPool,
      summaries: lastSummaries,
      parseStats: combinedStats
    });

    setImporting(false);
    setIsImportingBatch(false);
    setImportProgress(100);
    if (e.target) e.target.value = '';
  };

  const processSF5Rows = async (rows: any[], batchName: string = 'Manual Import', baseStudents: Student[] = students) => {
    // 1. Improved Section Auto-Detection (Normalized)
    let detectedSectionId: string | null = null;
    let detectedSectionName: string | null = null;

    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const rowText = rows[i].join(' ').toUpperCase();
      if (rowText.includes('SECTION') || rowText.includes('GRADE &')) {
        const potentialSection = rows[i].find((c: any) => {
          const s = normalizeStr(String(c || ''));
          return sections.some(sec => normalizeStr(sec.name) === s || normalizeStr(`${sec.gradeLevel}${sec.name}`) === s);
        });

        if (potentialSection) {
          const norm = normalizeStr(String(potentialSection));
          const matched = sections.find(sec => normalizeStr(sec.name) === norm || normalizeStr(`${sec.gradeLevel}${sec.name}`) === norm);
          if (matched) {
            detectedSectionId = matched.id;
            detectedSectionName = `${matched.gradeLevel} - ${matched.name}`;
            break;
          }
        }
      }
    }

    const previousContext = getPreviousContextFromMapping(detectedSectionName, detectedSectionId);

    // 2. Identify Column Map (Heuristic)
    let headerRowIndex = rows.findIndex(row => row.some((c: any) => String(c).toUpperCase().includes('LRN')));
    if (headerRowIndex === -1) headerRowIndex = 0; // Fallback

    const headers = rows[headerRowIndex].map((h: any) => String(h).toUpperCase().trim());
    const findIdx = (keys: string[]) => headers.findIndex(h => keys.some(k => h.includes(k)));

    const colMap = importType === 'KINDER' ? {
      lrn: findIdx(['LRN']),
      name: findIdx(['NAME', 'LEARNER']),
      sex: findIdx(['SEX', 'GENDER']),
      standardScore: findIdx(['STANDARD', 'SCORE', 'ASSESSMENT']),
      interpretation: findIdx(['INTERPRETATION']),
      appraisal: findIdx(['APPRAISED', 'APPRAISAL', 'READY'])
    } : {
      lrn: findIdx(['LRN']),
      name: findIdx(['NAME', 'LEARNER']),
      sex: findIdx(['SEX', 'GENDER']),
      ave: findIdx(['GENERAL', 'AVE', 'AVERAGE', 'GA']),
      action: findIdx(['ACTION', 'TAKEN', 'STATUS']),
      expectations: findIdx(['EXPECTATIONS', 'FAILED', 'SUBJECTS'])
    };

    const touchedIds = new Set<string>();

    // 3. Process Rows (Content-First LRN Extraction & Aggregate Table Scanning)
    const nextStudents = [...baseStudents];
    let localUpdateCount = 0;
    let localCreateCount = 0;
    let currentGender: 'Male' | 'Female' = 'Male';
    
    // Aggregate Table States
    let inSummaryTable = false;
    let inProgressTable = false;
    const summaries: Record<string, string> = {};
    const parseStats = {
      totalRows: rows.length,
      processedRows: 0,
      skippedNoIdentity: 0,
      skippedAggregateRows: 0,
      skippedInvalidName: 0
    };

    rows.forEach((row, idx) => {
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

      // Skip student processing if we are in an aggregate table header row
      if (rowText.includes('SUMMARY TABLE') || rowText.includes('LEVEL OF PROGRESS') || rowText.includes('LEVEL OF PROFICIENCY')) {
        parseStats.skippedAggregateRows++;
        return;
      }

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
        
        // Map labels to keys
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

      // Gender Toggle (Row-based)
      if ((firstThreeCells.includes('FEMALE') || firstThreeCells.includes('F E M A L E')) && !firstThreeCells.includes('TOTAL')) {
        currentGender = 'Female';
        return;
      } else if ((firstThreeCells.includes('MALE') || firstThreeCells.includes('M A L E')) && !firstThreeCells.includes('TOTAL')) {
        currentGender = 'Male';
        return;
      }

      // C. Student Data Extraction
      let lrn = '';
      const cellWithLRN = row.find((cell: any) => {
        const s = String(cell || '').trim().replace(/\D/g, '');
        return s.length >= 10 && s.length <= 12;
      });
      if (cellWithLRN) lrn = String(cellWithLRN).trim().replace(/\D/g, '');

      const nameCell = colMap.name !== -1 ? String(row[colMap.name] || '').trim() : '';
      if (!lrn && !nameCell) {
        parseStats.skippedNoIdentity++;
        return; // Skip if neither LRN nor Name found
      }
      if (lrn && lrn.length < 10) lrn = ''; // Invalidate too short LRNs but keep the row if name exists

      // Per-row Gender Detection (if column exists)
      let rowGender = currentGender;
      if (colMap.sex !== -1) {
        const sexVal = String(row[colMap.sex] || '').toUpperCase().trim();
        if (sexVal.startsWith('M')) rowGender = 'Male';
        else if (sexVal.startsWith('F')) rowGender = 'Female';
      }

      const existingIdx = nextStudents.findIndex(s => s.lrn === lrn);
      
      if (existingIdx !== -1) {
        const s = { ...nextStudents[existingIdx] };
        s.gender = rowGender;
        s.importBatch = batchName;
        if (previousContext.previousSectionLabel) {
          s.previousSection = previousContext.previousSectionLabel;
        }
        // Do NOT auto-assign sectionId during SF5 import.
        // Section assignment is handled exclusively in the Enrollment module
        // to preserve data integrity and the enrollment workflow.
        
        if (importType === 'KINDER') {
          const scoreIdx = colMap.standardScore !== -1 ? colMap.standardScore : 3;
          const interpIdx = colMap.interpretation !== -1 ? colMap.interpretation : 4;
          const appraisalIdx = colMap.appraisal !== -1 ? colMap.appraisal : 5;
          s.kinderStandardScore = parseInt(String(row[scoreIdx] ?? '').replace(/\D/g, '')) || null;
          s.kinderInterpretation = String(row[interpIdx] ?? '').trim().toUpperCase() || null;
          s.kinderAppraisal = String(row[appraisalIdx] ?? '').trim() || null;
        } else {
          const stdMap = colMap as any;
          const aveIdx = stdMap.ave !== -1 ? stdMap.ave : 3;
          const actionIdx = stdMap.action !== -1 ? stdMap.action : 4;
          const expectationsIdx = stdMap.expectations !== -1 ? stdMap.expectations : 5;
          s.generalAverage = parseFloat(String(row[aveIdx] ?? '').replace(/[^0-9.]/g, '')) || null;
          s.actionTaken = String(row[actionIdx] ?? '').trim().toUpperCase() || null;
          s.didNotMeetExpectations = String(row[expectationsIdx] ?? '').trim() || null;
        }
        
        nextStudents[existingIdx] = s;
        localUpdateCount++;
        touchedIds.add(s.id);
        parseStats.processedRows++;
      } else if (nameCell) {
        // Create New - Accurate Name Parsing
        let firstName = '';
        let lastName = '';
        
        if (nameCell.includes(',')) {
          const parts = nameCell.split(',');
          lastName = parts[0].trim();
          firstName = parts.slice(1).join(',').trim();
        } else {
          const parts = nameCell.split(/\s+/);
          if (parts.length >= 2) {
            lastName = parts[parts.length - 1];
            firstName = parts.slice(0, parts.length - 1).join(' ');
          } else {
            firstName = nameCell;
            lastName = '---';
          }
        }

        if (!firstName.trim() && !lastName.trim()) {
          parseStats.skippedInvalidName++;
          return;
        }

        const newStudent: Student = {
          id: `temp-imp-${Date.now()}-${idx}`,
          lrn, firstName, lastName,
          gender: rowGender,
          gradeLevel: importType === 'KINDER' ? GradeLevel.KINDER : (activeSection?.gradeLevel as GradeLevel || GradeLevel.G1),
          schoolYear: currentSchoolYear,
          sectionId: null,            // Always import as unassigned DRAFT
          enrollmentStatus: 'DRAFT',  // Section assignment happens in the Enrollment module
          enrolledAt: new Date().toISOString(),
          importBatch: batchName,
          previousSection: previousContext.previousSectionLabel
        };

        if (importType === 'KINDER') {
          const kinderMap = colMap as any;
          const scoreIdx = kinderMap.standardScore !== -1 ? kinderMap.standardScore : 3;
          const interpIdx = kinderMap.interpretation !== -1 ? kinderMap.interpretation : 4;
          const appraisalIdx = kinderMap.appraisal !== -1 ? kinderMap.appraisal : 5;
          newStudent.kinderStandardScore = parseInt(String(row[scoreIdx] ?? '').replace(/\D/g, '')) || null;
          newStudent.kinderInterpretation = String(row[interpIdx] ?? '').trim().toUpperCase() || null;
          newStudent.kinderAppraisal = String(row[appraisalIdx] ?? '').trim() || null;
        } else {
          const stdMap = colMap as any;
          const aveIdx = stdMap.ave !== -1 ? stdMap.ave : 3;
          const actionIdx = stdMap.action !== -1 ? stdMap.action : 4;
          const expectationsIdx = stdMap.expectations !== -1 ? stdMap.expectations : 5;
          newStudent.generalAverage = parseFloat(String(row[aveIdx] ?? '').replace(/[^0-9.]/g, '')) || null;
          newStudent.actionTaken = String(row[actionIdx] ?? '').trim().toUpperCase() || null;
          newStudent.didNotMeetExpectations = String(row[expectationsIdx] ?? '').trim() || null;
        }

        nextStudents.push(newStudent);
        localCreateCount++;
        touchedIds.add(newStudent.id);
        parseStats.processedRows++;
      }
    });

    return {
      newCount: localCreateCount,
      updateCount: localUpdateCount,
      detectedSection: detectedSectionName,
      detectedSectionId,
      touchedIds: Array.from(touchedIds),
      students: nextStudents,
      summaries,
      parseStats
    };
  };

  const confirmImport = async () => {
    if (!importPreviewData) return;
    const newIds = importPreviewData.students.filter(s => s.id.startsWith('temp-imp')).map(s => s.id);
    
    // Save Summaries if present
    if (importPreviewData.summaries && importPreviewData.detectedSectionId) {
      const sectionId = importPreviewData.detectedSectionId;
      const settingsToSave = Object.entries(importPreviewData.summaries).map(([key, value]) => ({
        setting_key: `sf5_sum_${currentSchoolYear}_${sectionId}_${key}`,
        setting_value: value
      }));
      if (settingsToSave.length > 0) {
        await db.saveSettings(settingsToSave);
        // Update local state for immediate feedback
        setSummaryOverrides(prev => ({ ...prev, ...importPreviewData.summaries }));
      }
    }

    setStudents(importPreviewData.students);
    setUnsavedIds(prev => Array.from(new Set([...prev, ...(importPreviewData.touchedIds || []), ...newIds])));
    setLastImportIds(newIds);
    setImportPreviewData(null);
    setIsImportModalOpen(false);
    addImportLog(`Successfully imported ${importPreviewData.newCount + importPreviewData.updateCount} records.`, 'success');
    if (importPreviewData.parseStats) {
      const s = importPreviewData.parseStats;
      addImportLog(
        `Validation: rows=${s.totalRows}, processed=${s.processedRows}, skipped(no identity)=${s.skippedNoIdentity}, skipped(aggregate)=${s.skippedAggregateRows}, skipped(invalid name)=${s.skippedInvalidName}.`,
        'info'
      );
    }
  };

  const handleUndoImport = () => {
    if (lastImportIds.length === 0) return;
    if (!confirm(`Remove the last ${lastImportIds.length} newly added records? (Note: existing record updates cannot be undone automatically)`)) return;
    
    setStudents(prev => prev.filter(s => !lastImportIds.includes(s.id)));
    setUnsavedIds(prev => prev.filter(id => !lastImportIds.includes(id)));
    setLastImportIds([]);
    alert("Undo successful.");
  };

  // Summaries Calculations
  const getStatusCount = (gender: 'Male' | 'Female' | 'Total', status: string) => {
    const list = gender === 'Total' ? sectionStudents : gender === 'Male' ? maleStudents : femaleStudents;
    if (isKinder) {
      return list.filter(s => s.kinderAppraisal?.toUpperCase() === status.toUpperCase()).length;
    }
    const upperStatus = status.toUpperCase();
    // Use partial matching to capture variants like 'PROMOTED WITH HONORS'
    if (upperStatus === 'PROMOTED') {
      // Count promoted but explicitly exclude CONDITIONALLY PROMOTED
      return list.filter(s =>
        s.actionTaken?.toUpperCase().includes('PROMOTED') &&
        !s.actionTaken?.toUpperCase().includes('CONDITIONAL')
      ).length;
    }
    return list.filter(s => s.actionTaken?.toUpperCase().includes(upperStatus)).length;
  };

  const getProgressCount = (gender: 'Male' | 'Female' | 'Total', min: number, max: number) => {
    const list = gender === 'Total' ? sectionStudents : gender === 'Male' ? maleStudents : femaleStudents;
    return list.filter(s => {
      if (isKinder) {
        if (s.kinderStandardScore === undefined || s.kinderStandardScore === null) return false;
        return s.kinderStandardScore >= min && s.kinderStandardScore <= max;
      }
      if (s.generalAverage === undefined || s.generalAverage === null) return false;
      return s.generalAverage >= min && s.generalAverage <= max;
    }).length;
  };

  // ── Export helpers — SF5 exact template ──────────────────────────────────
  const getSV = (key: string, auto: number) =>
    summaryOverrides[key] !== undefined ? Number(summaryOverrides[key]) : auto;

  const buildSummaryData = () => {
    if (isKinder) {
      return {
        promoted:   { m: getSV('p_m', getStatusCount('Male','GRADE ONE READY')), f: getSV('p_f', getStatusCount('Female','GRADE ONE READY')), t: getSV('p_t', getStatusCount('Total','GRADE ONE READY')) },
        conditional:{ m: getSV('c_m', getStatusCount('Male','Needs Further Intervention')), f: getSV('c_f', getStatusCount('Female','Needs Further Intervention')), t: getSV('c_t', getStatusCount('Total','Needs Further Intervention')) },
        retained:   { m: 0, f: 0, t: 0 },
        dnme:  { m: getSV('l_dnme_m', getProgressCount('Male',130,200)),   f: getSV('l_dnme_f', getProgressCount('Female',130,200)),   t: getSV('l_dnme_t', getProgressCount('Total',130,200)) },
        fs:    { m: getSV('l_fs_m',   getProgressCount('Male',120,129.99)), f: getSV('l_fs_f',   getProgressCount('Female',120,129.99)), t: getSV('l_fs_t',   getProgressCount('Total',120,129.99)) },
        sat:   { m: getSV('l_s_m',    getProgressCount('Male',80,119.99)),  f: getSV('l_s_f',    getProgressCount('Female',80,119.99)),  t: getSV('l_s_t',    getProgressCount('Total',80,119.99)) },
        vs:    { m: getSV('l_vs_m',   getProgressCount('Male',70,79.99)),   f: getSV('l_vs_f',   getProgressCount('Female',70,79.99)),   t: getSV('l_vs_t',   getProgressCount('Total',70,79.99)) },
        out:   { m: getSV('l_o_m',    getProgressCount('Male',0,69.99)),    f: getSV('l_o_f',    getProgressCount('Female',0,69.99)),    t: getSV('l_o_t',    getProgressCount('Total',0,69.99)) },
      };
    }
    return {
      promoted:   { m: getSV('p_m', getStatusCount('Male','PROMOTED')+getStatusCount('Male','PROMOTED WITH HONORS')), f: getSV('p_f', getStatusCount('Female','PROMOTED')+getStatusCount('Female','PROMOTED WITH HONORS')), t: getSV('p_t', getStatusCount('Total','PROMOTED')+getStatusCount('Total','PROMOTED WITH HONORS')) },
      conditional:{ m: getSV('c_m', getStatusCount('Male','CONDITIONALLY PROMOTED')||getStatusCount('Male','CONDITIONAL')), f: getSV('c_f', getStatusCount('Female','CONDITIONALLY PROMOTED')||getStatusCount('Female','CONDITIONAL')), t: getSV('c_t', getStatusCount('Total','CONDITIONALLY PROMOTED')||getStatusCount('Total','CONDITIONAL')) },
      retained:   { m: getSV('r_m', getStatusCount('Male','RETAINED')), f: getSV('r_f', getStatusCount('Female','RETAINED')), t: getSV('r_t', getStatusCount('Total','RETAINED')) },
      dnme:  { m: getSV('l_dnme_m', getProgressCount('Male',0,74.99)),   f: getSV('l_dnme_f', getProgressCount('Female',0,74.99)),   t: getSV('l_dnme_t', getProgressCount('Total',0,74.99)) },
      fs:    { m: getSV('l_fs_m',   getProgressCount('Male',75,79.99)),   f: getSV('l_fs_f',   getProgressCount('Female',75,79.99)),   t: getSV('l_fs_t',   getProgressCount('Total',75,79.99)) },
      sat:   { m: getSV('l_s_m',    getProgressCount('Male',80,84.99)),   f: getSV('l_s_f',    getProgressCount('Female',80,84.99)),   t: getSV('l_s_t',    getProgressCount('Total',80,84.99)) },
      vs:    { m: getSV('l_vs_m',   getProgressCount('Male',85,89.99)),   f: getSV('l_vs_f',   getProgressCount('Female',85,89.99)),   t: getSV('l_vs_t',   getProgressCount('Total',85,89.99)) },
      out:   { m: getSV('l_o_m',    getProgressCount('Male',90,100)),     f: getSV('l_o_f',    getProgressCount('Female',90,100)),     t: getSV('l_o_t',    getProgressCount('Total',90,100)) },
    };
  };

  const handleExportCSV = () => {
    const sectionName = activeSection?.name || '';
    const gradeLevel  = activeSection?.gradeLevel || '';
    const adviser     = activeAdviser ? `${activeAdviser.lastName}, ${activeAdviser.firstName}` : '';
    const sum = buildSummaryData();
    const lines: string[] = [];

    lines.push(`"School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement"`);
    lines.push(`"(This replaces Forms 18-E1, 18-E2, 18A and List of Graduates)"`);
    lines.push('');
    lines.push(`"Region","${region}","Division","${division}","District","${district}"`);
    lines.push(`"School ID","${schoolId}","School Year","${currentSchoolYear}","Curriculum","${curriculum}"`);
    lines.push(`"School Name","${schoolName}","Grade Level","${gradeLevel}","Section","${sectionName}"`);
    lines.push('');
    if (isKinder) {
      lines.push('"#","LRN","LEARNER\'S NAME (Last Name, First Name)","Summative Assessment Standard Score","Interpretation","Appraised"');
    } else {
      lines.push('"#","LRN","LEARNER\'S NAME (Last Name, First Name)","GENERAL AVERAGE","ACTION TAKEN","DID NOT MEET EXPECTATIONS"');
    }
    lines.push('"","MALE","","","",""');
    maleStudents.forEach((s, i) => {
      if (isKinder) {
        lines.push(`"${i+1}","${s.lrn}","${s.lastName}, ${s.firstName}","${s.kinderStandardScore??''}","${s.kinderInterpretation??''}","${s.kinderAppraisal??''}"`);
      } else {
        lines.push(`"${i+1}","${s.lrn}","${s.lastName}, ${s.firstName}","${s.generalAverage??''}","${s.actionTaken??''}","${s.didNotMeetExpectations??''}"`);
      }
    });
    lines.push(`"TOTAL MALE","${maleStudents.length}","","","",""`);
    lines.push('"","FEMALE","","","",""');
    femaleStudents.forEach((s, i) => {
      if (isKinder) {
        lines.push(`"${i+1}","${s.lrn}","${s.lastName}, ${s.firstName}","${s.kinderStandardScore??''}","${s.kinderInterpretation??''}","${s.kinderAppraisal??''}"`);
      } else {
        lines.push(`"${i+1}","${s.lrn}","${s.lastName}, ${s.firstName}","${s.generalAverage??''}","${s.actionTaken??''}","${s.didNotMeetExpectations??''}"`);
      }
    });
    lines.push(`"TOTAL FEMALE","${femaleStudents.length}","","","",""`);
    lines.push(`"COMBINED TOTAL","${sectionStudents.length}","","","",""`);
    lines.push('');
    lines.push('"SUMMARY TABLE","MALE","FEMALE","TOTAL"');
    if (isKinder) {
      lines.push(`"GRADE ONE READY","${sum.promoted.m}","${sum.promoted.f}","${sum.promoted.t}"`);
      lines.push(`"Needs Further Intervention","${sum.conditional.m}","${sum.conditional.f}","${sum.conditional.t}"`);
    } else {
      lines.push(`"PROMOTED","${sum.promoted.m}","${sum.promoted.f}","${sum.promoted.t}"`);
      lines.push(`"CONDITIONALLY PROMOTED","${sum.conditional.m}","${sum.conditional.f}","${sum.conditional.t}"`);
      lines.push(`"RETAINED","${sum.retained.m}","${sum.retained.f}","${sum.retained.t}"`);
    }
    lines.push('');
    lines.push(`"${isKinder ? 'LEVEL OF PROFICIENCY' : 'LEVEL OF PROGRESS AND ACHIEVEMENT'}","MALE","FEMALE","TOTAL"`);
    if (isKinder) {
      lines.push(`"Highly Advanced Development (130+)","${sum.dnme.m}","${sum.dnme.f}","${sum.dnme.t}"`);
      lines.push(`"Slightly Advanced Development (120-129)","${sum.fs.m}","${sum.fs.f}","${sum.fs.t}"`);
      lines.push(`"Average Development (80-119)","${sum.sat.m}","${sum.sat.f}","${sum.sat.t}"`);
      lines.push(`"Slight Delay (70-79)","${sum.vs.m}","${sum.vs.f}","${sum.vs.t}"`);
      lines.push(`"Significant Delay (69 below)","${sum.out.m}","${sum.out.f}","${sum.out.t}"`);
    } else {
      lines.push(`"Did Not Meet Expectations (74 and below)","${sum.dnme.m}","${sum.dnme.f}","${sum.dnme.t}"`);
      lines.push(`"Fairly Satisfactory (75-79)","${sum.fs.m}","${sum.fs.f}","${sum.fs.t}"`);
      lines.push(`"Satisfactory (80-84)","${sum.sat.m}","${sum.sat.f}","${sum.sat.t}"`);
      lines.push(`"Very Satisfactory (85-89)","${sum.vs.m}","${sum.vs.f}","${sum.vs.t}"`);
      lines.push(`"Outstanding (90-100)","${sum.out.m}","${sum.out.f}","${sum.out.t}"`);
    }
    lines.push('');
    lines.push(`"PREPARED BY:","${adviser}","Class Adviser"`);

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SF5_${gradeLevel}_${sectionName}_${currentSchoolYear}.csv`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
    setIsExportModalOpen(false);
  };

  const handleExportXLSX = () => {
    const sectionName = activeSection?.name || '';
    const gradeLevel  = activeSection?.gradeLevel || '';
    const adviser     = activeAdviser ? `${activeAdviser.lastName}, ${activeAdviser.firstName}` : '';
    const sum = buildSummaryData();

    // Build rows array-of-arrays (AOA) matching SF5 layout
    const aoa: any[][] = [];
    const e = ''; // empty cell shorthand

    // Title
    aoa.push(['School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement']);
    aoa.push(['(This replaces Forms 18-E1, 18-E2, 18A and List of Graduates)']);
    aoa.push([]);
    // Header fields — left half (main table headers)
    aoa.push(['Region', region, e, 'Division', division, e, 'District', district]);
    aoa.push(['School ID', schoolId, e, 'School Year', currentSchoolYear, e, 'Curriculum', curriculum]);
    aoa.push(['School Name', schoolName, e, 'Grade Level', gradeLevel, e, 'Section', sectionName]);
    aoa.push([]);

    // Column headers for main table
    if (isKinder) {
      aoa.push(['#', 'LRN', "LEARNER'S NAME\n(Last Name, First Name, Middle Name)", 'Summative Assessment\nStandard Score', 'Interpretation', 'Appraised (Grade One Ready or\nneeds Further Intervention)']);
    } else {
      aoa.push(['#', 'LRN', "LEARNER'S NAME\n(Last Name, First Name, Middle Name)", 'GENERAL\nAVERAGE', 'ACTION TAKEN:\nPROMOTED, CONDITIONAL or RETAINED', 'Did Not Meet Expectations of the ff. Learning Area/s as of end of current School Year']);
    }

    // MALE block
    aoa.push([e, 'MALE', e, e, e, e]);
    maleStudents.forEach((s, i) => {
      if (isKinder) {
        aoa.push([i+1, s.lrn, `${s.lastName}, ${s.firstName}`, s.kinderStandardScore??e, s.kinderInterpretation??e, s.kinderAppraisal??e]);
      } else {
        aoa.push([i+1, s.lrn, `${s.lastName}, ${s.firstName}`, s.generalAverage??e, s.actionTaken??e, s.didNotMeetExpectations??e]);
      }
    });
    aoa.push([`${maleStudents.length} <=== TOTAL MALE`]);

    // FEMALE block
    aoa.push([e, 'FEMALE', e, e, e, e]);
    femaleStudents.forEach((s, i) => {
      if (isKinder) {
        aoa.push([i+1, s.lrn, `${s.lastName}, ${s.firstName}`, s.kinderStandardScore??e, s.kinderInterpretation??e, s.kinderAppraisal??e]);
      } else {
        aoa.push([i+1, s.lrn, `${s.lastName}, ${s.firstName}`, s.generalAverage??e, s.actionTaken??e, s.didNotMeetExpectations??e]);
      }
    });
    aoa.push([`${femaleStudents.length} <=== TOTAL FEMALE`]);
    aoa.push([`${sectionStudents.length} <=== COMBINED`]);
    aoa.push([]);

    // Summary Table
    aoa.push(['SUMMARY TABLE', 'MALE', 'FEMALE', 'TOTAL']);
    if (isKinder) {
      aoa.push(['GRADE ONE READY', sum.promoted.m, sum.promoted.f, sum.promoted.t]);
      aoa.push(['Needs Further Intervention', sum.conditional.m, sum.conditional.f, sum.conditional.t]);
    } else {
      aoa.push(['PROMOTED', sum.promoted.m, sum.promoted.f, sum.promoted.t]);
      aoa.push(['CONDITIONALLY PROMOTED', sum.conditional.m, sum.conditional.f, sum.conditional.t]);
      aoa.push(['RETAINED', sum.retained.m, sum.retained.f, sum.retained.t]);
    }
    aoa.push([]);

    // Level of Progress
    aoa.push([isKinder ? 'LEVEL OF PROFICIENCY' : 'LEVEL OF PROGRESS AND ACHIEVEMENT', 'MALE', 'FEMALE', 'TOTAL']);
    if (isKinder) {
      aoa.push(['Highly Advanced Development (130+)', sum.dnme.m, sum.dnme.f, sum.dnme.t]);
      aoa.push(['Slightly Advanced Development (120-129)', sum.fs.m, sum.fs.f, sum.fs.t]);
      aoa.push(['Average Development (80-119)', sum.sat.m, sum.sat.f, sum.sat.t]);
      aoa.push(['Slight Delay in Overall Development (70-79)', sum.vs.m, sum.vs.f, sum.vs.t]);
      aoa.push(['Significant Delay in Overall Development (69 below)', sum.out.m, sum.out.f, sum.out.t]);
    } else {
      aoa.push(['Did Not Meet Expectations (74 and below)', sum.dnme.m, sum.dnme.f, sum.dnme.t]);
      aoa.push(['Fairly Satisfactory (75-79)', sum.fs.m, sum.fs.f, sum.fs.t]);
      aoa.push(['Satisfactory (80-84)', sum.sat.m, sum.sat.f, sum.sat.t]);
      aoa.push(['Very Satisfactory (85-89)', sum.vs.m, sum.vs.f, sum.vs.t]);
      aoa.push(['Outstanding (90-100)', sum.out.m, sum.out.f, sum.out.t]);
    }
    aoa.push([]);

    // Signature
    aoa.push(['PREPARED BY:']);
    aoa.push([adviser]);
    aoa.push(['Class Adviser (Name and Signature)']);
    aoa.push([]);
    aoa.push(['CERTIFIED CORRECT & SUBMITTED BY:']);
    aoa.push(['School Head & SCC Chair (Name and Signature)']);

    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Column widths
    ws['!cols'] = [
      { wch: 6 }, { wch: 15 }, { wch: 38 }, { wch: 14 }, { wch: 28 }, { wch: 42 },
      { wch: 4 }, { wch: 18 }, { wch: 4 }, { wch: 18 },
    ];

    // Style: title row bold (row 0, cell A1)
    const setStyle = (ref: string, style: any) => {
      if (!ws[ref]) return;
      ws[ref].s = style;
    };
    const boldCenter = { font: { bold: true }, alignment: { horizontal: 'center', wrapText: true } };
    setStyle('A1', { font: { bold: true, sz: 12 }, alignment: { horizontal: 'center' } });
    ['A8','B8','C8','D8','E8','F8'].forEach(r => setStyle(r, boldCenter));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SF5');
    XLSX.writeFile(wb, `SF5_${gradeLevel}_${sectionName}_${currentSchoolYear}.xlsx`.replace(/\s+/g, '_'));
    setIsExportModalOpen(false);
  };

  const handleExportPDF = () => {
    const sectionName = activeSection?.name || '';
    const gradeLevel  = activeSection?.gradeLevel || '';
    const adviser     = activeAdviser ? `${activeAdviser.lastName}, ${activeAdviser.firstName}` : '';
    const sum = buildSummaryData();

    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth(); // ~841
    const mainW = 560; // width for student table
    const sideX = mainW + 20; // x start for right-side tables
    const sideW = pageW - sideX - 20;

    // ── Document Header ──
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isKinder ? 12 : 9);
    const titleText = isKinder ? 'School Form 5 Report on Promotion and Level of Proficiency For Kinder (SF5-K)' : 'School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement';
    const subTitleText = isKinder ? 'End of School Year Kindergarten Appraisal Report' : '(This replaces Forms 18-E1, 18-E2, 18A and List of Graduates)';
    
    doc.text(titleText, pageW / 2, 20, { align: 'center' });
    doc.setFontSize(isKinder ? 9 : 7.5);
    doc.setFont('helvetica', isKinder ? 'normal' : 'normalitalic');
    doc.text(subTitleText, pageW / 2, 28, { align: 'center' });

    // ── Header fields ──
    const hY = 40;
    doc.setFontSize(7.5);
    
    const fields = isKinder ? [
      ['School Name:', schoolName, 'District:', district, 'Division:', division, 'Region:', region],
      ['School ID:', schoolId, 'Section:', sectionName, 'School Year:', currentSchoolYear]
    ] : [
      ['Region:', region, 'Division:', division, 'District:', district],
      ['School ID:', schoolId, 'School Year:', currentSchoolYear, 'Curriculum:', curriculum],
      ['School Name:', schoolName, 'Grade Level:', gradeLevel, 'Section:', sectionName],
    ];

    fields.forEach((row, ri) => {
      let x = 20;
      const colInc = isKinder && ri === 0 ? (pageW - 40) / 4 : (pageW - 40) / 3;
      for (let i = 0; i < row.length; i += 2) {
        doc.setFont('helvetica', 'bold');
        doc.text(row[i], x, hY + ri * 9);
        doc.setFont('helvetica', 'normal');
        const valX = x + 35;
        doc.text(String(row[i+1]), valX, hY + ri * 9);
        doc.line(valX - 2, hY + ri * 9 + 1, valX + (colInc - 45), hY + ri * 9 + 1);
        x += colInc;
      }
    });

    // ── Main student table ──
    const buildStudentBody = (list: typeof sectionStudents, gender: string) => {
      const rows: any[] = [];
      // gender header row
      rows.push([{ content: gender, colSpan: isKinder ? 6 : 5, styles: { fontStyle: 'bold', fillColor: gender === 'MALE' ? [219,234,254] : [252,231,243] } }]);
      list.forEach((s, i) => {
        if (isKinder) {
          rows.push([
            i + 1,
            s.lrn,
            `${s.lastName}, ${s.firstName}`,
            s.kinderStandardScore ?? '',
            s.kinderInterpretation ?? '',
            s.kinderAppraisal ?? '',
          ]);
        } else {
          rows.push([
            i + 1,
            s.lrn,
            `${s.lastName}, ${s.firstName}`,
            s.generalAverage ?? '',
            s.actionTaken ?? '',
          ]);
        }
      });
      rows.push([{ content: `${list.length} <=== TOTAL ${gender}`, colSpan: isKinder ? 6 : 5, styles: { fontStyle: 'bold', fillColor: [219,234,254] } }]);
      return rows;
    };

    const studentBody = [
      ...buildStudentBody(maleStudents, 'MALE'),
      ...buildStudentBody(femaleStudents, 'FEMALE'),
      [{ content: `${sectionStudents.length} <=== COMBINED`, colSpan: isKinder ? 6 : 5, styles: { fontStyle: 'bold', fillColor: [237,233,254] } }],
    ];

    (doc as any).autoTable({
      head: [[
        '#', 
        'LRN', 
        "LEARNER'S NAME\n(Last Name, First Name, Middle Name)", 
        isKinder ? 'Standard Score' : 'GENERAL\nAVERAGE', 
        isKinder ? 'Interpretation' : 'ACTION TAKEN',
        ...(isKinder ? ['Appraisal'] : [])
      ]],
      body: studentBody,
      startY: hY + 38,
      tableWidth: mainW,
      margin: { left: 20, right: 0 },
      styles: { fontSize: 6.5, cellPadding: 2, lineColor: [0,0,0], lineWidth: 0.3 },
      headStyles: { fillColor: [249,250,251], textColor: [0,0,0], fontStyle: 'bold', halign: 'center', fontSize: 7 },
      columnStyles: {
        0: { cellWidth: 18, halign: 'center' },
        1: { cellWidth: 82, halign: 'center', font: 'courier' },
        2: { cellWidth: 150 },
        3: { cellWidth: 50, halign: 'center' },
        4: { cellWidth: 110, halign: 'center' },
        ...(isKinder ? { 5: { cellWidth: 150, halign: 'center' } } : {}),
      },
    });

    // ── Right side: Summary Table ──
    const tableStartY = hY + 38;
    (doc as any).autoTable({
      head: [[{ content: 'SUMMARY TABLE', colSpan: 4, styles: { halign: 'center' } }], ['STATUS', 'MALE', 'FEMALE', 'TOTAL']],
      body: isKinder ? [
        ['GRADE ONE READY', sum.promoted.m, sum.promoted.f, sum.promoted.t],
        ['Needs Further Intervention', sum.conditional.m, sum.conditional.f, sum.conditional.t],
      ] : [
        ['PROMOTED', sum.promoted.m, sum.promoted.f, sum.promoted.t],
        ['CONDITIONALLY PROMOTED', sum.conditional.m, sum.conditional.f, sum.conditional.t],
        ['RETAINED', sum.retained.m, sum.retained.f, sum.retained.t],
      ],
      startY: tableStartY,
      tableWidth: sideW,
      margin: { left: sideX, right: 20 },
      styles: { fontSize: 6.5, cellPadding: 2, lineColor: [0,0,0], lineWidth: 0.3 },
      headStyles: { fillColor: [249,250,251], textColor: [0,0,0], fontStyle: 'bold', halign: 'center', fontSize: 6.5 },
      columnStyles: {
        0: { cellWidth: sideW * 0.48 },
        1: { cellWidth: sideW * 0.17, halign: 'center' },
        2: { cellWidth: sideW * 0.17, halign: 'center' },
        3: { cellWidth: sideW * 0.17, halign: 'center' },
      },
    });

    const afterSummaryY = (doc as any).lastAutoTable.finalY + 6;

    // ── Right side: Level of Progress Table ──
    (doc as any).autoTable({
      head: [[{ content: isKinder ? 'LEVEL OF PROFICIENCY' : 'LEVEL OF PROGRESS AND ACHIEVEMENT', colSpan: 4, styles: { halign: 'center' } }], ['Descriptor / Grading', 'MALE', 'FEMALE', 'TOTAL']],
      body: isKinder ? [
        ['Highly Advanced (130+)', sum.dnme.m, sum.dnme.f, sum.dnme.t],
        ['Slightly Advanced (120-129)', sum.fs.m, sum.fs.f, sum.fs.t],
        ['Average Development (80-119)', sum.sat.m, sum.sat.f, sum.sat.t],
        ['Slight Delay (70-79)', sum.vs.m, sum.vs.f, sum.vs.t],
        ['Significant Delay (69 below)', sum.out.m, sum.out.f, sum.out.t],
      ] : [
        ['Did Not Meet Expectations\n(74 and below)', sum.dnme.m, sum.dnme.f, sum.dnme.t],
        ['Fairly Satisfactory\n(75-79)', sum.fs.m, sum.fs.f, sum.fs.t],
        ['Satisfactory\n(80-84)', sum.sat.m, sum.sat.f, sum.sat.t],
        ['Very Satisfactory\n(85-89)', sum.vs.m, sum.vs.f, sum.vs.t],
        ['Outstanding\n(90-100)', sum.out.m, sum.out.f, sum.out.t],
      ],
      startY: afterSummaryY,
      tableWidth: sideW,
      margin: { left: sideX, right: 20 },
      styles: { fontSize: 6.5, cellPadding: 2, lineColor: [0,0,0], lineWidth: 0.3 },
      headStyles: { fillColor: [249,250,251], textColor: [0,0,0], fontStyle: 'bold', halign: 'center', fontSize: 6.5 },
      columnStyles: {
        0: { cellWidth: sideW * 0.48 },
        1: { cellWidth: sideW * 0.17, halign: 'center' },
        2: { cellWidth: sideW * 0.17, halign: 'center' },
        3: { cellWidth: sideW * 0.17, halign: 'center' },
      },
    });

    const afterProgressY = (doc as any).lastAutoTable.finalY + 14;

    // ── Signature lines ──
    doc.setFontSize(7); doc.setFont('helvetica', 'bold');
    doc.text('PREPARED BY:', sideX, afterProgressY);
    doc.setFont('helvetica', 'normal');
    doc.line(sideX, afterProgressY + 16, sideX + sideW, afterProgressY + 16);
    doc.setFont('helvetica', 'bold');
    doc.text(adviser, sideX + sideW / 2, afterProgressY + 14, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text('Class Adviser (Name and Signature)', sideX + sideW / 2, afterProgressY + 24, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.text('CERTIFIED CORRECT & SUBMITTED BY:', sideX, afterProgressY + 38);
    doc.setFont('helvetica', 'normal');
    doc.line(sideX, afterProgressY + 54, sideX + sideW, afterProgressY + 54);
    doc.text('School Head & SCC Chair (Name and Signature)', sideX + sideW / 2, afterProgressY + 64, { align: 'center' });

    doc.save(`SF5_${gradeLevel}_${sectionName}_${currentSchoolYear}.pdf`.replace(/\s+/g, '_'));
    setIsExportModalOpen(false);
  };
  // ─────────────────────────────────────────────────────────────────────────

  const handleDragStart = (e: React.DragEvent, studentId: string) => {
    e.dataTransfer.setData('studentId', studentId);
  };

  const handleDrop = async (e: React.DragEvent, targetGender: 'Male' | 'Female') => {
    e.preventDefault();
    const studentId = e.dataTransfer.getData('studentId');
    if (studentId) {
      await updateStudentField(studentId, 'gender', targetGender);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400">Loading SF5 data...</div>;
  }

  if (sections.length === 0) {
    return <div className="p-8 text-center text-gray-400">No sections found. Create one first.</div>;
  }

  if (!activeSection && sections.length > 0) {
    setSelectedSectionId(sections[0].id);
    return <div className="p-8 text-center text-gray-400">Loading section data...</div>;
  }

  const StudentRow: React.FC<{ student: Student, idx: number }> = ({ student, idx }) => (
    <tr 
      draggable={true}
      onDragStart={(e) => handleDragStart(e, student.id)}
      onDragOver={handleDragOver}
      onDrop={(e) => handleDrop(e, student.gender)}
      className={`print:break-inside-avoid transition-colors cursor-move group ${selectedStudentIds.includes(student.id) ? 'bg-indigo-50 hover:bg-indigo-100' : unsavedIds.includes(student.id) ? 'bg-yellow-50 hover:bg-yellow-100' : 'hover:bg-gray-50'}`}
    >
      <td className="px-2 py-1 border border-black text-center no-print">
        <input 
          type="checkbox" 
          checked={selectedStudentIds.includes(student.id)} 
          onChange={() => toggleStudentSelection(student.id)}
          className="cursor-pointer"
        />
      </td>
      <td className="px-2 py-1 border border-black text-center text-[10px] font-mono relative">
        {student.lrn}
        <div className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity no-print">
          {student.enrollmentStatus !== 'DRAFT' || student.sectionId !== null ? (
            <button 
              onClick={() => handleTransferToDrafts(student.id)}
              className="p-1 bg-rose-100 text-rose-600 rounded hover:bg-rose-200 transition-colors"
              title="Unenroll / Return to SF5 Drafts Library"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
            </button>
          ) : (
            <button 
              onClick={() => handleAutoSectioning([student])}
              className="p-1 bg-emerald-100 text-emerald-600 rounded hover:bg-emerald-200 transition-colors"
              title="Auto-Assign to Section"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
            </button>
          )}
          <button 
            onClick={() => {
              setPromoteSY(getNextSY(currentSchoolYear));
              setIsTransferOnly(true);
              setIsPromoteModalOpen(true);
              setManualStudent(student); // Use manualStudent as a container for the single student being transferred
            }}
            className="p-1 bg-orange-100 text-orange-600 rounded hover:bg-orange-200 transition-colors"
            title="Transfer to Next Year (Draft)"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 5l7 7-7 7M5 5l7 7-7 7" /></svg>
          </button>
          <button 
            onClick={() => {
              setManualStudent(student);
              setIsModalOpen(true);
            }}
            className="p-1 bg-blue-100 text-blue-600 rounded hover:bg-blue-200 transition-colors"
            title="Edit Details / Change Section"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
          </button>
          <button 
            onClick={() => handleDeleteStudent(student.id)}
            disabled={savingId === student.id}
            className="p-1 bg-red-100 text-red-600 rounded hover:bg-red-200 transition-colors"
            title="Delete Record"
          >
            {savingId === student.id ? (
              <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            ) : (
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            )}
          </button>
        </div>
      </td>
      <td className="px-2 py-1 border border-black text-xs">
        <div className="font-bold uppercase">{student.lastName}, {student.firstName}</div>
        {student.previousSection && (
          <div className="text-[9px] text-gray-500 italic">Prev: {student.previousSection}</div>
        )}
      </td>
      {isKinder ? (
        <>
          <td className="px-2 py-1 border border-black text-center">
            <input
              type="number"
              className="w-full text-center outline-none bg-transparent font-bold"
              value={student.kinderStandardScore || ''}
              onChange={(e) => updateStudentField(student.id, 'kinderStandardScore', e.target.value ? parseInt(e.target.value) : null)}
            />
          </td>
          <td className="px-2 py-1 border border-black">
            <input
              type="text"
              className="w-full text-[10px] outline-none bg-transparent text-center font-bold uppercase"
              value={student.kinderInterpretation || ''}
              placeholder="AD, SBH, etc."
              onChange={(e) => updateStudentField(student.id, 'kinderInterpretation', e.target.value.toUpperCase())}
            />
          </td>
          <td className="px-2 py-1 border border-black">
            <select
              className="w-full text-[10px] uppercase outline-none bg-transparent appearance-none text-center font-bold"
              value={student.kinderAppraisal || ''}
              onChange={(e) => updateStudentField(student.id, 'kinderAppraisal', e.target.value)}
            >
              <option value=""></option>
              <option value="GRADE ONE READY">GRADE ONE READY</option>
              <option value="Needs Further Intervention">NEEDS FURTHER INTERVENTION</option>
            </select>
          </td>
        </>
      ) : (
        <>
          <td className="px-2 py-1 border border-black text-center">
            <input
              type="number"
              step="0.01"
              className="w-full text-center outline-none bg-transparent font-bold"
              value={student.generalAverage || ''}
              onChange={(e) => updateStudentField(student.id, 'generalAverage', e.target.value ? parseFloat(e.target.value) : null)}
            />
          </td>
          <td className="px-2 py-1 border border-black">
            <select
              className="w-full text-[10px] uppercase outline-none bg-transparent appearance-none text-center font-bold"
              value={student.actionTaken || ''}
              onChange={(e) => updateStudentField(student.id, 'actionTaken', e.target.value)}
            >
              <option value=""></option>
              <option value="PROMOTED">PROMOTED</option>
              <option value="PROMOTED WITH HONORS">PROMOTED WITH HONORS</option>
              <option value="CONDITIONALLY PROMOTED">CONDITIONAL</option>
              <option value="RETAINED">RETAINED</option>
            </select>
          </td>
          <td className="px-2 py-1 border border-black">
            <input
              type="text"
              className="w-full text-[10px] outline-none bg-transparent"
              value={student.didNotMeetExpectations || ''}
              placeholder="Learning Area/s..."
              onChange={(e) => updateStudentField(student.id, 'didNotMeetExpectations', e.target.value)}
            />
          </td>
        </>
      )}
    </tr>
  );

  const getNextSY = (sy: string) => {
    const parts = sy.split('-');
    if (parts.length === 2) {
      return `${parseInt(parts[0])+1}-${parseInt(parts[1])+1}`;
    }
    return sy;
  };

  const openPromoteModal = (transferOnly: boolean = false) => {
    const targets = selectedStudentIds.length > 0 
      ? sectionStudents.filter(s => selectedStudentIds.includes(s.id))
      : sectionStudents;

    if (targets.length === 0) {
      alert("No students to process. Please select students or ensure the section is not empty.");
      return;
    }
    setPromoteSY(getNextSY(currentSchoolYear));
    setIsTransferOnly(transferOnly);
    setManualStudent({}); // Clear single student selection for batch
    setIsPromoteModalOpen(true);
  };

  const handlePromoteAllToDrafts = async () => {
    if (!promoteSY || promoteSY === currentSchoolYear) {
      alert("Please select a valid future school year.");
      return;
    }

    const studentsToProcess = manualStudent.id 
      ? [manualStudent as Student] 
      : (selectedStudentIds.length > 0 
          ? sectionStudents.filter(s => selectedStudentIds.includes(s.id)) 
          : sectionStudents);
    const actionLabel = isTransferOnly ? "Transfer" : "Promote";

    if (!confirm(`${actionLabel} ${studentsToProcess.length} student(s) to ${promoteSY} as DRAFTS?\n\nThis will transfer them to the SF5 Drafts Library of the selected school year.`)) return;

    setIsSavingAll(true);
    try {
      const newStudents = studentsToProcess.map(s => {
        let finalGradeLevel = s.gradeLevel;
        
        if (!isTransferOnly) {
          const isPromoted = s.kinderAppraisal === 'GRADE ONE READY' || 
                             (s.actionTaken && (
                               s.actionTaken.toUpperCase().includes('PROMOTED') || 
                               s.actionTaken.toUpperCase().includes('CONDITIONAL')
                             ));
          
          finalGradeLevel = isPromoted ? getNextGradeLevel(s.gradeLevel) : s.gradeLevel;
        }

        return {
          ...s,
          id: `temp-draft-${Date.now()}-${s.lrn}`,
          schoolYear: promoteSY,
          gradeLevel: finalGradeLevel as GradeLevel,
          sectionId: null,
          enrollmentStatus: 'DRAFT' as const,
          previousSection: activeSection && activeSection.id !== 'manual' && activeSection.id !== 'GLOBAL_DRAFTS' ? `${activeSection.gradeLevel} - ${activeSection.name}` : s.previousSection
        };
      });

      await db.saveStudents(newStudents);
      alert(`Successfully ${isTransferOnly ? 'transferred' : 'promoted'} ${newStudents.length} students to ${promoteSY} Drafts Library!\nThey are now available for enrollment in the next school year.`);
      setIsPromoteModalOpen(false);
      setManualStudent({});
      setSelectedStudentIds([]); // Clear selection after successful action
    } catch (error) {
      console.error(`Failed to ${isTransferOnly ? 'transfer' : 'promote'} to drafts:`, error);
      alert(`Failed to ${isTransferOnly ? 'transfer' : 'promote'} students.`);
    } finally {
      setIsSavingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Panel */}
      <div className="no-print space-y-4">
        {/* Action Groups */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Data Input Group */}
          <div className="bg-white p-4 rounded-[2rem] border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center gap-2 px-2">
              <div className="w-2 h-2 rounded-full bg-purple-500"></div>
              <span className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">Data Management</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[140px]">
                <button
                  onClick={() => setIsImportDropdownOpen(!isImportDropdownOpen)}
                  className="w-full bg-purple-600 text-white px-4 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-purple-700 transition-all shadow-lg shadow-purple-500/20 active:scale-95"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                  <span>Import SF5</span>
                  <svg className={`w-3 h-3 transition-transform ${isImportDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
                </button>
                
                {isImportDropdownOpen && (
                  <div className="absolute top-full left-0 mt-2 w-full bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden z-[60] animate-in slide-in-from-top-2 duration-200">
                    <button onClick={() => { setImportType('KINDER'); setIsImportModalOpen(true); setIsImportDropdownOpen(false); }} className="w-full text-left px-4 py-4 text-[10px] font-black uppercase tracking-widest text-gray-600 hover:bg-purple-50 hover:text-purple-600 transition-colors flex items-center gap-3">
                      <div className="w-1.5 h-1.5 rounded-full bg-purple-400"></div> SF5-K (Kinder)
                    </button>
                    <div className="h-px bg-gray-50 mx-4"></div>
                    <button onClick={() => { setImportType('STANDARD'); setIsImportModalOpen(true); setIsImportDropdownOpen(false); }} className="w-full text-left px-4 py-4 text-[10px] font-black uppercase tracking-widest text-gray-600 hover:bg-blue-50 hover:text-blue-600 transition-colors flex items-center gap-3">
                      <div className="w-1.5 h-1.5 rounded-full bg-blue-400"></div> SF5 (Grade 1)
                    </button>
                  </div>
                )}
              </div>
              <button
                onClick={() => setIsModalOpen(true)}
                className="flex-1 min-w-[140px] bg-blue-600 text-white px-4 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
                <span>Manual Entry</span>
              </button>
              
              {lastImportIds.length > 0 && (
                <button
                  onClick={handleUndoImport}
                  className="w-full bg-amber-50 text-amber-700 border border-amber-200 px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-amber-600 hover:text-white transition-all active:scale-95"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                  <span>Undo Last Import ({lastImportIds.length})</span>
                </button>
              )}

              {selectedSectionId === 'GLOBAL_DRAFTS' && (
                <button
                  onClick={handleBulkDeleteDrafts}
                  disabled={isSavingAll}
                  className="w-full bg-rose-50 text-rose-600 border border-rose-100 px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-[0.15em] flex items-center justify-center space-x-2 hover:bg-rose-600 hover:text-white transition-all active:scale-95 disabled:opacity-60"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  <span>{isSavingAll ? '...' : 'Clear Pending Entries'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Processing Group */}
          <div className="bg-white p-4 rounded-[2rem] border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center gap-2 px-2">
              <div className="w-2 h-2 rounded-full bg-indigo-500"></div>
              <span className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">Promotion & Placement</span>
              {selectedStudentIds.length > 0 && (
                <span className="ml-auto bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full text-[9px] font-black animate-pulse">
                  {selectedStudentIds.length} SELECTED
                </span>
              )}
            </div>

            {/* Export / Print Controls */}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => window.print()}
                className="flex-1 min-w-[120px] bg-gray-900 text-white px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-black transition-all shadow-lg shadow-gray-200 active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v10H6z" /></svg>
                <span>Print</span>
              </button>

              <button
                onClick={() => setIsExportModalOpen(true)}
                className="flex-1 min-w-[120px] bg-blue-600 text-white px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-blue-700 transition-all shadow-lg shadow-blue-200 active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 5v14m7-7H5" /></svg>
                <span>Export</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => openPromoteModal(true)}
                className="flex-1 min-w-[120px] bg-indigo-600 text-white px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-500/20 active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>
                <span>Transfer</span>
              </button>
              <button
                onClick={() => openPromoteModal(false)}
                className="flex-1 min-w-[120px] bg-orange-600 text-white px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-orange-700 transition-all shadow-lg shadow-orange-500/20 active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                <span>Promote</span>
              </button>
              
              {selectedSectionId === 'GLOBAL_DRAFTS' ? (
                <button
                  onClick={() => handleAutoSectioning()}
                  disabled={isSavingAll}
                  className="w-full bg-blue-50 text-blue-600 border border-blue-100 px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-blue-600 hover:text-white transition-all shadow-sm active:scale-95 disabled:opacity-60"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                  <span>{isSavingAll ? 'Processing...' : 'Auto-sectioning'}</span>
                </button>
              ) : selectedSectionId !== 'manual' && (
                <button
                  onClick={handleBatchUnenroll}
                  disabled={isSavingAll}
                  className="w-full bg-rose-50 text-rose-600 border border-rose-100 px-4 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-rose-600 hover:text-white transition-all active:scale-95 disabled:opacity-60"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                  <span>{isSavingAll ? '...' : 'Undo All Assignments'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Finalization Group */}
          <div className="bg-white p-4 rounded-[2rem] border border-gray-100 shadow-sm space-y-4">
            <div className="flex items-center gap-2 px-2">
              <div className="w-2 h-2 rounded-full bg-purple-600"></div>
              <span className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">Finalization</span>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={selectedSectionId === 'GLOBAL_DRAFTS' || selectedSectionId === 'manual' ? handleDirectSave : openSaveModal}
                disabled={isSavingAll}
                className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-6 py-4 rounded-2xl font-black text-sm uppercase tracking-[0.2em] flex items-center justify-center space-x-3 hover:shadow-xl hover:shadow-purple-200 transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-wait"
              >
                {isSavingAll ? (
                  <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                )}
                <span>{isSavingAll ? 'Saving...' : (selectedSectionId === 'GLOBAL_DRAFTS' || selectedSectionId === 'manual' ? 'Save Pending Entries' : 'Save SF5 Report')}</span>
              </button>
              <div className="flex gap-2">
                <div className="flex-1 p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between">
                  <span className="text-[9px] font-black text-gray-400 uppercase">Unsaved Changes</span>
                  <span className={`text-xs font-black ${unsavedIds.length > 0 ? 'text-orange-500 animate-pulse' : 'text-emerald-500'}`}>
                    {unsavedIds.length}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section Search & Filter Bar */}
      <div className="no-print bg-white/90 backdrop-blur-md p-4 rounded-3xl border border-gray-100 flex flex-col xl:flex-row items-center justify-between gap-4 shadow-sm ring-1 ring-black/5 transition-all hover:shadow-md">
        <div className="flex flex-col md:flex-row items-center gap-4 w-full xl:w-auto">
          <div className="flex items-center gap-2 text-purple-600 px-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <span className="text-[10px] font-black uppercase tracking-widest whitespace-nowrap">Filter View:</span>
          </div>
          <div className="relative flex-1 md:w-80 group">
            <select
              value={selectedSectionId}
              onChange={e => {
                if (unsavedIds.length > 0 && !confirm("You have unsaved changes. Switching sections will hide them. Proceed?")) return;
                setSelectedSectionId(e.target.value);
                setSelectedStudentIds([]); // Clear selection when switching views
              }}
              className="w-full border border-gray-100 rounded-2xl px-6 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500 text-[11px] font-black text-gray-700 shadow-inner appearance-none cursor-pointer group-hover:bg-white transition-all uppercase tracking-wider"
            >
              <optgroup label="Global Views" className="font-black text-purple-600 bg-white">
                <option value="GLOBAL_DRAFTS">📂 VIEW UNASSIGNED (STAGING)</option>
                <option value="ALL_SECTIONS">📦 VIEW ALL ENROLLED (BULK)</option>
              </optgroup>
              
              <optgroup label="Grade Level Bundles" className="font-black text-blue-600 bg-white">
                {Object.values(GradeLevel).map(gl => (
                  <option key={gl} value={`GRADE_${gl}`}>🎓 ALL {gl} RECORDS</option>
                ))}
              </optgroup>

              <optgroup label="Specific Sections" className="font-black text-gray-600 bg-white">
                {sections.map(s => (
                  <option key={s.id} value={s.id}>📖 {s.gradeLevel} - {s.name}</option>
                ))}
              </optgroup>
              
              <optgroup label="Other" className="font-black text-gray-400 bg-white">
                <option value="manual">📝 VIEW MANUAL ENTRIES</option>
              </optgroup>
            </select>
            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
            </div>
          </div>

          <div className="flex bg-gray-100 p-1 rounded-2xl border border-gray-200">
             <button 
              onClick={() => setTemplateOverride('AUTO')}
              className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${templateOverride === 'AUTO' ? 'bg-white text-purple-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
             >
              Auto
             </button>
             <button 
              onClick={() => setTemplateOverride('KINDER')}
              className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${templateOverride === 'KINDER' ? 'bg-white text-pink-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
             >
              Kinder
             </button>
             <button 
              onClick={() => setTemplateOverride('STANDARD')}
              className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${templateOverride === 'STANDARD' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
             >
              Standard
             </button>
          </div>
        </div>

        <div className="flex bg-gray-100/50 p-1.5 rounded-2xl border border-gray-100">
          <button 
            onClick={() => setTemplateOverride('AUTO')}
            className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${templateOverride === 'AUTO' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400'}`}
          >
            Auto Detect
          </button>
          <button 
            onClick={() => setTemplateOverride('KINDER')}
            className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${templateOverride === 'KINDER' ? 'bg-purple-100 text-purple-600 shadow-sm' : 'text-gray-400 hover:text-purple-400'}`}
          >
            Kinder
          </button>
          <button 
            onClick={() => setTemplateOverride('STANDARD')}
            className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${templateOverride === 'STANDARD' ? 'bg-blue-100 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-blue-400'}`}
          >
            G1-12
          </button>
        </div>
      </div>

      {unsavedIds.length > 0 && (
        <div className="bg-orange-50 border-l-4 border-orange-400 p-4 rounded-2xl flex items-center justify-between no-print animate-in slide-in-from-top-2 duration-300">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-orange-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <p className="text-xs font-black text-orange-700 uppercase tracking-wider">You have {unsavedIds.length} unsaved changes in this view.</p>
          </div>
          <button 
            onClick={selectedSectionId === 'GLOBAL_DRAFTS' || selectedSectionId === 'manual' ? handleDirectSave : openSaveModal}
            className="bg-yellow-600 text-white px-4 py-2 rounded-lg font-black text-[10px] uppercase tracking-widest hover:bg-yellow-700 transition-all shadow-lg shadow-yellow-200"
          >
            Save All Now
          </button>
        </div>
      )}

          <div className="bg-white border-2 border-gray-100 p-8 shadow-2xl rounded-[2.5rem] print:shadow-none print:border-none print:p-0 print:rounded-none overflow-x-auto w-full sf5-print-scale">
        <div className="min-w-[1000px]">
          {/* Header */}
          <div className="flex items-center justify-between mb-6 border-b-2 border-black pb-4 relative">
            <div className="w-20 h-20 flex items-center justify-center">
              <img 
                src="/uploads/logos/500px-Seal_of_the_Department_of_Education_of_the_Philippines.png" 
                alt="DepEd Seal" 
                className="w-full h-full object-contain"
              />
            </div>
            
            <div className="text-center flex-1 px-4">
              <div className="mb-2">
                <p className="text-[10px] font-bold uppercase tracking-widest leading-none">Republic of the Philippines</p>
                <p className="text-[11px] font-black uppercase tracking-widest leading-tight">Department of Education</p>
                <div className="flex justify-center gap-4 text-[9px] font-bold uppercase mt-1">
                  <span>{region || 'REGION IV-A CALABARZON'}</span>
                  <span>{division || 'DIVISION OF CITY SCHOOLS'}</span>
                  <span>{district || 'DISTRICT OF BINAN'}</span>
                </div>
              </div>

              {isKinder ? (
                <>
                  <h2 className="text-lg font-black uppercase tracking-tight leading-tight border-t border-black pt-2 mt-1">
                    School Form 5 Report on Promotion and Level of Proficiency For Kinder (SF5-K)
                  </h2>
                  <p className="text-xs font-bold uppercase mt-1">
                    End of School Year Kindergarten Appraisal Report
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-sm font-black uppercase tracking-wide border-t border-black pt-2 mt-1">
                    School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement
                  </h2>
                  <p className="text-[10px] italic">(This replaces Forms 18-E1, 18-E2, 18A and List of Graduates)</p>
                </>
              )}
            </div>

            <div className="w-28 h-auto flex items-center justify-center">
              <img 
                src="/uploads/logos/Department-of-Education-DepEd-Logo-1024x521-removebg-preview.png" 
                alt="DepEd Logo" 
                className="w-full h-full object-contain"
              />
            </div>
          </div>

          {isKinder ? (
            <div className="grid grid-cols-12 border border-black text-[9px] uppercase mb-6 no-print-inputs">
              {/* Row 1 */}
              <div className="col-span-2 border-r border-b border-black p-1.5 bg-gray-50 flex items-center justify-center font-bold text-center">School Name</div>
              <div className="col-span-3 border-r border-b border-black p-1.5">
                <input 
                  className="w-full text-center outline-none bg-transparent font-bold" 
                  value={schoolName} 
                  onChange={e => { setSchoolName(e.target.value); updateSetting('header_school_name', e.target.value); }}
                />
              </div>
              <div className="col-span-1 border-r border-b border-black p-1.5 bg-gray-50 flex items-center justify-center font-bold">District</div>
              <div className="col-span-2 border-r border-b border-black p-1.5">
                <input 
                  className="w-full text-center outline-none bg-transparent font-bold" 
                  value={district} 
                  onChange={e => { setDistrict(e.target.value); updateSetting('header_district', e.target.value); }}
                />
              </div>
              <div className="col-span-1 border-r border-b border-black p-1.5 bg-gray-50 flex items-center justify-center font-bold">Division</div>
              <div className="col-span-2 border-r border-b border-black p-1.5">
                <input 
                  className="w-full text-center outline-none bg-transparent font-bold" 
                  value={division} 
                  onChange={e => { setDivision(e.target.value); updateSetting('header_division', e.target.value); }}
                />
              </div>
              <div className="col-span-1 border-b border-black p-1.5">
                <div className="flex flex-col">
                  <span className="bg-gray-50 font-bold px-1 mb-1 text-center border-b border-black">Region</span>
                  <input 
                    className="w-full text-center outline-none bg-transparent font-bold" 
                    value={region} 
                    onChange={e => { setRegion(e.target.value); updateSetting('header_region', e.target.value); }}
                  />
                </div>
              </div>

              {/* Row 2 */}
              <div className="col-span-2 border-r border-black p-1.5 bg-gray-50 flex items-center justify-center font-bold">School ID</div>
              <div className="col-span-3 border-r border-black p-1.5">
                <input 
                  className="w-full text-center outline-none bg-transparent font-bold" 
                  value={schoolId} 
                  onChange={e => { setSchoolId(e.target.value); updateSetting('header_school_id', e.target.value); }}
                />
              </div>
              <div className="col-span-1 border-r border-black p-1.5 bg-gray-50 flex items-center justify-center font-bold">Section</div>
              <div className="col-span-2 border-r border-black p-1.5">
                <input 
                  className="w-full text-center outline-none bg-transparent font-bold" 
                  value={getSummaryValue('header_section', activeSection?.name || '')} 
                  onChange={e => updateSummaryOverride('header_section', e.target.value)}
                />
              </div>
              <div className="col-span-1 border-r border-black p-1.5 bg-gray-50 flex items-center justify-center font-bold text-center leading-tight">School Year</div>
              <div className="col-span-3 p-1.5 flex items-center justify-center">
                <input 
                  className="w-full text-center outline-none bg-transparent font-bold" 
                  value={schoolYear} 
                  onChange={e => { setSchoolYear(e.target.value); updateSetting(`header_school_year_${activeSection?.id}`, e.target.value); }}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-10 gap-x-2 gap-y-2 text-xs mb-6 no-print-inputs">
              <div className="col-span-2 flex items-center justify-end font-bold pr-2">Region</div>
              <input 
                className="col-span-1 border-b border-black text-center outline-none bg-transparent" 
                value={region} 
                onChange={e => { setRegion(e.target.value); updateSetting('header_region', e.target.value); }}
              />
              <div className="col-span-1 flex items-center justify-end font-bold pr-2">Division</div>
              <input 
                className="col-span-2 border-b border-black text-center outline-none bg-transparent" 
                value={division} 
                onChange={e => { setDivision(e.target.value); updateSetting('header_division', e.target.value); }}
              />
              <div className="col-span-1 flex items-center justify-end font-bold pr-2">District</div>
              <input 
                className="col-span-2 border-b border-black text-center outline-none bg-transparent" 
                value={district} 
                onChange={e => { setDistrict(e.target.value); updateSetting('header_district', e.target.value); }}
              />
              <div className="col-span-1"></div>

              <div className="col-span-2 flex items-center justify-end font-bold pr-2">School ID</div>
              <input 
                className="col-span-1 border-b border-black text-center outline-none bg-transparent" 
                value={schoolId} 
                onChange={e => { setSchoolId(e.target.value); updateSetting('header_school_id', e.target.value); }}
              />
              <div className="col-span-1 flex items-center justify-end font-bold pr-2">School Year</div>
              <input 
                className="col-span-2 border-b border-black text-center outline-none bg-transparent font-bold" 
                value={schoolYear} 
                onChange={e => { setSchoolYear(e.target.value); updateSetting(`header_school_year_${activeSection?.id}`, e.target.value); }}
              />
              <div className="col-span-1 flex items-center justify-end font-bold pr-2">Curriculum</div>
              <input 
                className="col-span-2 border-b border-black text-center outline-none bg-transparent" 
                value={curriculum} 
                onChange={e => { setCurriculum(e.target.value); updateSetting('header_curriculum', e.target.value); }}
              />
              <div className="col-span-1"></div>

              <div className="col-span-2 flex items-center justify-end font-bold pr-2">School Name</div>
              <input 
                className="col-span-3 border-b border-black text-center outline-none bg-transparent uppercase font-bold" 
                value={schoolName} 
                onChange={e => { setSchoolName(e.target.value); updateSetting('header_school_name', e.target.value); }}
              />
              <div className="col-span-1 flex items-center justify-end font-bold pr-2">Grade Level</div>
              <input 
                className="col-span-1 border-b border-black text-center outline-none bg-transparent uppercase font-bold" 
                value={getSummaryValue('header_grade', activeSection?.gradeLevel || '')} 
                onChange={e => updateSummaryOverride('header_grade', e.target.value)}
              />
              <div className="col-span-1 flex items-center justify-end font-bold pr-2">Section</div>
              <input 
                className="col-span-2 border-b border-black text-center outline-none bg-transparent uppercase font-bold" 
                value={getSummaryValue('header_section', activeSection?.name || '')} 
                onChange={e => updateSummaryOverride('header_section', e.target.value)}
              />
            </div>
          )}

          <div className="flex gap-4">
            {/* Left side: Main Table */}
            <div className="flex-1">
              <table className="w-full border-collapse border-2 border-black text-sm">
                <thead>
                  <tr className="text-center font-bold text-xs bg-gray-50">
                    <th className="border border-black p-2 w-10 no-print">
                      <input 
                        type="checkbox" 
                        onChange={(e) => selectAllInView(e.target.checked)}
                        checked={sectionStudents.length > 0 && sectionStudents.every(s => selectedStudentIds.includes(s.id))}
                        className="cursor-pointer"
                      />
                    </th>
                    <th className="border border-black p-2 w-32">LRN</th>
                    <th className="border border-black p-2">LEARNER'S NAME<br /><span className="text-[10px] font-normal">(Last Name, First Name, Middle Name)</span></th>
                    <th className="border border-black p-2 w-20">{isKinder ? 'Summative Assessment Standard Score' : 'GENERAL AVERAGE'}</th>
                    <th className="border border-black p-2 w-36">{isKinder ? 'Interpretation' : 'ACTION TAKEN: PROMOTED, CONDITIONAL or RETAINED'}</th>
                    <th className="border border-black p-2 w-48 text-[10px]">{isKinder ? 'Appraised (Grade One Ready or needs Further Intervention)' : 'Did Not Meet Expectations of the ff. Learning Area/s as of end of current School Year'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const groups: Record<string, Student[]> = {};
                    if (selectedSectionId === 'ALL_SECTIONS' || selectedSectionId.startsWith('GRADE_')) {
                      sectionStudents.forEach(s => {
                        const section = sections.find(sec => sec.id === s.sectionId);
                        const groupKey = section ? `${section.gradeLevel} - ${section.name}` : 'UNASSIGNED / MANUAL';
                        if (!groups[groupKey]) groups[groupKey] = [];
                        groups[groupKey].push(s);
                      });
                    } else if (selectedSectionId !== 'GLOBAL_DRAFTS') {
                      groups['Current Section'] = sectionStudents;
                    } else {
                      sectionStudents.forEach(s => {
                        const batch = s.importBatch || 'LEGACY / MANUAL';
                        if (!groups[batch]) groups[batch] = [];
                        groups[batch].push(s);
                      });
                    }

                    return Object.entries(groups).map(([batchName, batchStudents]) => {
                      const batchMale = batchStudents.filter(s => s.gender === 'Male');
                      const batchFemale = batchStudents.filter(s => s.gender === 'Female');

                      return (
                        <React.Fragment key={batchName}>
                          {selectedSectionId === 'GLOBAL_DRAFTS' && (
                            <tr className="bg-purple-900 text-white no-print">
                              <td colSpan={6} className="px-4 py-3 font-black uppercase italic tracking-widest text-sm border border-black">
                                <div className="flex items-center space-x-2">
                                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                                  <span>SOURCE FILE: {batchName}</span>
                                </div>
                              </td>
                            </tr>
                          )}
                          
                          {/* Male Header */}
                          <tr 
                            className="bg-gray-100 no-print"
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, 'Male')}
                          >
                            <td colSpan={6} className="border border-black px-2 py-2 font-bold text-xs bg-blue-50 border-dashed border-2 uppercase">MALE {selectedSectionId === 'GLOBAL_DRAFTS' ? ` - ${batchName}` : ''}</td>
                          </tr>
                          <tr className="bg-gray-100 print:table-row hidden">
                            <td colSpan={5} className="border border-black px-2 py-1 font-bold text-xs">MALE</td>
                          </tr>
                          {batchMale.map((s, i) => <StudentRow key={s.id} student={s} idx={i} />)}
                          <tr className="bg-blue-100">
                            <td colSpan={3} className="border border-black px-2 py-1 font-bold text-xs text-right uppercase">{batchMale.length} &lt;=== TOTAL MALE ({batchName})</td>
                            <td className="border border-black bg-blue-200"></td>
                            <td className="border border-black bg-blue-200"></td>
                            <td className="border border-black bg-blue-200"></td>
                          </tr>

                          {/* Female Header */}
                          <tr 
                            className="bg-gray-100 no-print"
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, 'Female')}
                          >
                            <td colSpan={6} className="border border-black px-2 py-2 font-bold text-xs bg-pink-50 border-dashed border-2 uppercase">FEMALE {selectedSectionId === 'GLOBAL_DRAFTS' ? ` - ${batchName}` : ''}</td>
                          </tr>
                          <tr className="bg-gray-100 print:table-row hidden">
                            <td colSpan={5} className="border border-black px-2 py-1 font-bold text-xs">FEMALE</td>
                          </tr>
                          {batchFemale.map((s, i) => <StudentRow key={s.id} student={s} idx={i} />)}
                          <tr className="bg-pink-100">
                            <td colSpan={3} className="border border-black px-2 py-1 font-bold text-xs text-right uppercase">{batchFemale.length} &lt;=== TOTAL FEMALE ({batchName})</td>
                            <td className="border border-black bg-pink-200"></td>
                            <td className="border border-black bg-pink-200"></td>
                            <td className="border border-black bg-pink-200"></td>
                          </tr>
                        </React.Fragment>
                      );
                    });
                  })()}
                  
                  <tr className="bg-purple-100 border-t-4 border-black">
                    <td colSpan={3} className="border border-black px-2 py-2 font-black text-sm text-right uppercase">{sectionStudents.length} &lt;=== GRAND TOTAL (ALL SOURCES)</td>
                    <td className="border border-black bg-purple-200"></td>
                    <td className="border border-black bg-purple-200"></td>
                    <td className="border border-black bg-purple-200"></td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Right side: Summaries */}
            <div className="w-[300px] flex flex-col gap-4">
              <table className="w-full border-collapse border-2 border-black text-xs text-center">
                <thead>
                  <tr>
                    <th colSpan={4} className="border border-black p-1 bg-gray-50 font-bold">SUMMARY TABLE</th>
                  </tr>
                  <tr className="font-bold">
                    <th className="border border-black p-1 w-1/2">STATUS</th>
                    <th className="border border-black p-1">MALE</th>
                    <th className="border border-black p-1">FEMALE</th>
                    <th className="border border-black p-1">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black p-1 font-bold text-left pl-2">{isKinder ? 'GRADE ONE READY' : 'PROMOTED'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('p_m', isKinder ? getStatusCount('Male', 'GRADE ONE READY') : getStatusCount('Male', 'PROMOTED') + getStatusCount('Male', 'PROMOTED WITH HONORS'))}
                        onChange={e => updateSummaryOverride('p_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('p_f', isKinder ? getStatusCount('Female', 'GRADE ONE READY') : getStatusCount('Female', 'PROMOTED') + getStatusCount('Female', 'PROMOTED WITH HONORS'))}
                        onChange={e => updateSummaryOverride('p_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('p_t', isKinder ? getStatusCount('Total', 'GRADE ONE READY') : getStatusCount('Total', 'PROMOTED') + getStatusCount('Total', 'PROMOTED WITH HONORS'))}
                        onChange={e => updateSummaryOverride('p_t', e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1 font-bold text-[10px] text-left pl-2 leading-tight">{isKinder ? 'Needs Further Intervention' : 'CONDITIONALLY PROMOTED'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('c_m', isKinder ? getStatusCount('Male', 'Needs Further Intervention') : getStatusCount('Male', 'CONDITIONALLY PROMOTED') || getStatusCount('Male', 'CONDITIONAL'))}
                        onChange={e => updateSummaryOverride('c_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('c_f', isKinder ? getStatusCount('Female', 'Needs Further Intervention') : getStatusCount('Female', 'CONDITIONALLY PROMOTED') || getStatusCount('Female', 'CONDITIONAL'))}
                        onChange={e => updateSummaryOverride('c_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('c_t', isKinder ? getStatusCount('Total', 'Needs Further Intervention') : getStatusCount('Total', 'CONDITIONALLY PROMOTED') || getStatusCount('Total', 'CONDITIONAL'))}
                        onChange={e => updateSummaryOverride('c_t', e.target.value)}
                      />
                    </td>
                  </tr>
                  {!isKinder && (
                    <tr>
                      <td className="border border-black p-1 font-bold text-left pl-2">RETAINED</td>
                      <td className="border border-black p-1">
                        <input 
                          className="w-full text-center outline-none bg-transparent" 
                          value={getSummaryValue('r_m', getStatusCount('Male', 'RETAINED'))}
                          onChange={e => updateSummaryOverride('r_m', e.target.value)}
                        />
                      </td>
                      <td className="border border-black p-1">
                        <input 
                          className="w-full text-center outline-none bg-transparent" 
                          value={getSummaryValue('r_f', getStatusCount('Female', 'RETAINED'))}
                          onChange={e => updateSummaryOverride('r_f', e.target.value)}
                        />
                      </td>
                      <td className="border border-black p-1 font-bold">
                        <input 
                          className="w-full text-center outline-none bg-transparent" 
                          value={getSummaryValue('r_t', getStatusCount('Total', 'RETAINED'))}
                          onChange={e => updateSummaryOverride('r_t', e.target.value)}
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              <table className="w-full border-collapse border-2 border-black text-xs text-center">
                <thead>
                  <tr>
                    <th colSpan={4} className="border border-black p-1 bg-gray-50 font-bold">{isKinder ? 'LEVEL OF PROFICIENCY' : 'LEVEL OF PROGRESS AND ACHIEVEMENT'}</th>
                  </tr>
                  <tr className="font-bold text-[10px]">
                    <th className="border border-black p-1 w-1/2">Descriptor &<br/>Grading</th>
                    <th className="border border-black p-1">MALE</th>
                    <th className="border border-black p-1">FEMALE</th>
                    <th className="border border-black p-1">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black p-1 text-[10px] text-left pl-2 leading-tight">{isKinder ? 'Highly Advanced Development : BHS (130 and above)' : 'Did Not Meet Expectations (74 and below)'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_dnme_m', isKinder ? getProgressCount('Male', 130, 200) : getProgressCount('Male', 0, 74.99))}
                        onChange={e => updateSummaryOverride('l_dnme_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_dnme_f', isKinder ? getProgressCount('Female', 130, 200) : getProgressCount('Female', 0, 74.99))}
                        onChange={e => updateSummaryOverride('l_dnme_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_dnme_t', isKinder ? getProgressCount('Total', 130, 200) : getProgressCount('Total', 0, 74.99))}
                        onChange={e => updateSummaryOverride('l_dnme_t', e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1 text-[10px] text-left pl-2 leading-tight">{isKinder ? 'Slightly Advanced Development : SBH (120-129)' : 'Fairly Satisfactory (75-79)'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_fs_m', isKinder ? getProgressCount('Male', 120, 129.99) : getProgressCount('Male', 75, 79.99))}
                        onChange={e => updateSummaryOverride('l_fs_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_fs_f', isKinder ? getProgressCount('Female', 120, 129.99) : getProgressCount('Female', 75, 79.99))}
                        onChange={e => updateSummaryOverride('l_fs_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_fs_t', isKinder ? getProgressCount('Total', 120, 129.99) : getProgressCount('Total', 75, 79.99))}
                        onChange={e => updateSummaryOverride('l_fs_t', e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1 text-[10px] text-left pl-2 leading-tight">{isKinder ? 'Average Development : AD (80-119)' : 'Satisfactory (80-84)'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_s_m', isKinder ? getProgressCount('Male', 80, 119.99) : getProgressCount('Male', 80, 84.99))}
                        onChange={e => updateSummaryOverride('l_s_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_s_f', isKinder ? getProgressCount('Female', 80, 119.99) : getProgressCount('Female', 80, 84.99))}
                        onChange={e => updateSummaryOverride('l_s_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_s_t', isKinder ? getProgressCount('Total', 80, 119.99) : getProgressCount('Total', 80, 84.99))}
                        onChange={e => updateSummaryOverride('l_s_t', e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1 text-[10px] text-left pl-2 leading-tight">{isKinder ? 'Slight Delay in Overall Development : LD (70-79)' : 'Very Satisfactory (85-89)'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_vs_m', isKinder ? getProgressCount('Male', 70, 79.99) : getProgressCount('Male', 85, 89.99))}
                        onChange={e => updateSummaryOverride('l_vs_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_vs_f', isKinder ? getProgressCount('Female', 70, 79.99) : getProgressCount('Female', 85, 89.99))}
                        onChange={e => updateSummaryOverride('l_vs_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_vs_t', isKinder ? getProgressCount('Total', 70, 79.99) : getProgressCount('Total', 85, 89.99))}
                        onChange={e => updateSummaryOverride('l_vs_t', e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1 text-[10px] text-left pl-2 leading-tight">{isKinder ? 'Significant Delay in Overall Development : VLD (69 and below)' : 'Outstanding (90-100)'}</td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_o_m', isKinder ? getProgressCount('Male', 0, 69.99) : getProgressCount('Male', 90, 100))}
                        onChange={e => updateSummaryOverride('l_o_m', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_o_f', isKinder ? getProgressCount('Female', 0, 69.99) : getProgressCount('Female', 90, 100))}
                        onChange={e => updateSummaryOverride('l_o_f', e.target.value)}
                      />
                    </td>
                    <td className="border border-black p-1 font-bold">
                      <input 
                        className="w-full text-center outline-none bg-transparent" 
                        value={getSummaryValue('l_o_t', isKinder ? getProgressCount('Total', 0, 69.99) : getProgressCount('Total', 90, 100))}
                        onChange={e => updateSummaryOverride('l_o_t', e.target.value)}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="border border-black p-2 text-[8px] mt-2 leading-tight">
                <p className="font-bold mb-1 text-[10px]">Instructions:</p>
                <ol className="list-decimal pl-3 space-y-0.5">
                  <li>The SCC shall conduct checking in their own school, no swapping of SCC from one school to another is permitted.</li>
                  <li>The name of SCC members shall be printed and put their signature on top (additional space may be added)</li>
                  <li>The school head is accountable and liable for any wrongful entry on the forms (Deped Order 4, 2014 par 5) therefore, the DCC is not required to put their names and signatures in SF 5</li>
                  <li>Only LIS generated SF5 shall be recognized (DO 11, 2018, page 7)</li>
                  <li>This form shall be submitted to the DCC together with the accomplished SFCR1 - SCC- (Deped Order 11, 2018, page 11)</li>
                </ol>
              </div>

              <div className="mt-4 space-y-6 text-xs text-center">
                <div>
                  <p className="text-left font-bold mb-4">PREPARED BY:</p>
                  <div className="border-b border-black mx-4 mb-1 h-6 flex items-end justify-center font-bold uppercase">{activeAdviser?.name}</div>
                  <p className="text-[10px]">Class Adviser<br/><span className="italic font-normal">(Name and Signature)</span></p>
                </div>
                <div>
                  <p className="text-left font-bold mb-4">CERTIFIED CORRECT & SUBMITTED BY:</p>
                  <div className="border-b border-black mx-4 mb-1 h-6 flex items-end justify-center font-bold uppercase"></div>
                  <p className="text-[10px]">School Head & SCC Chair<br/><span className="italic font-normal">(Name and Signature)</span></p>
                </div>
                <div>
                  <p className="text-left font-bold mb-4">REVIEWED BY: SCC Members</p>
                  <div className="border-b border-black mx-4 mb-1 mt-6"></div>
                  <p className="text-[8px] italic">(Signature Over Printed Name)</p>
                  <div className="border-b border-black mx-4 mb-1 mt-6"></div>
                  <p className="text-[8px] italic">(Signature Over Printed Name)</p>
                  <div className="border-b border-black mx-4 mb-1 mt-6"></div>
                  <p className="text-[8px] italic">(Signature Over Printed Name)</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { 
            size: landscape; 
            margin: 0.12in; 
          }

          /* Force browser to fit everything onto 1 page */
          html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          body { margin: 0 !important; padding: 0 !important; }

          /* Hide inputs/select dropdown affordances but keep values */
          input, select { border: none !important; background: transparent !important; -webkit-appearance: none !important; appearance: none !important; padding: 0 !important; }

          /* Prevent page expansion */
          #root, #root > div { overflow: hidden !important; }
          .no-print { display: none !important; }

          /* Reduce scale slightly so the whole SF5 fits */
          .sf5-print-scale { transform: scale(0.86) !important; transform-origin: top left !important; width: 116% !important; }

          table { border-collapse: collapse !important; }
          td, th { border-color: black !important; color: black !important; }

          .bg-gray-50 { background-color: #f9fafb !important; }
          .bg-gray-100 { background-color: #f3f4f6 !important; }
          .bg-blue-100 { background-color: #dbeafe !important; }
          .bg-blue-200 { background-color: #bfdbfe !important; }
          .bg-purple-100 { background-color: #f3e8ff !important; }
          .bg-purple-200 { background-color: #e9d5ff !important; }

          /* Avoid breaking table rows */
          tr { break-inside: avoid !important; page-break-inside: avoid !important; }
        }
      `}} />

      {importPreviewData && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-[100] no-print">
          <div className="bg-white rounded-[3rem] max-w-2xl w-full p-10 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex flex-col items-center text-center space-y-6">
              <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-500">
                <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </div>
              
              <div className="space-y-2">
                <h3 className="text-3xl font-black text-gray-900 uppercase italic tracking-tight">Import Summary</h3>
                <p className="text-gray-400 font-bold text-xs uppercase tracking-widest">{importPreviewData.batchName}</p>
              </div>

              <div className="grid grid-cols-2 gap-4 w-full">
                <div className="bg-emerald-50 p-6 rounded-3xl border border-emerald-100">
                  <div className="text-3xl font-black text-emerald-600 mb-1">{importPreviewData.newCount}</div>
                  <div className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">New Records</div>
                </div>
                <div className="bg-blue-50 p-6 rounded-3xl border border-blue-100">
                  <div className="text-3xl font-black text-blue-600 mb-1">{importPreviewData.updateCount}</div>
                  <div className="text-[10px] font-black text-blue-700 uppercase tracking-widest">Updates Found</div>
                </div>
              </div>

              {importPreviewData.detectedSection ? (
                <div className="w-full bg-purple-50 p-4 rounded-2xl border border-purple-100 flex items-center justify-between">
                  <span className="text-[10px] font-black text-purple-700 uppercase tracking-widest">Auto-Detected Section:</span>
                  <span className="text-xs font-black text-purple-900 uppercase">{importPreviewData.detectedSection}</span>
                </div>
              ) : (
                <div className="w-full bg-amber-50 p-4 rounded-2xl border border-amber-100 flex items-center justify-between">
                  <span className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Section Detection:</span>
                  <span className="text-xs font-black text-amber-900 uppercase">Not Found (Staging)</span>
                </div>
              )}

              {importPreviewData.summaries && Object.keys(importPreviewData.summaries).length > 0 && (
                <div className="w-full bg-gray-50 p-4 rounded-2xl border border-gray-100 space-y-2">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest text-left">Preserved Summary Table Data Found:</p>
                  <div className="grid grid-cols-3 gap-2 text-[9px] font-bold uppercase text-gray-600">
                    <div className="bg-white p-2 rounded-lg border border-gray-100">Promoted: {importPreviewData.summaries.p_t || '0'}</div>
                    <div className="bg-white p-2 rounded-lg border border-gray-100">Conditional: {importPreviewData.summaries.c_t || '0'}</div>
                    <div className="bg-white p-2 rounded-lg border border-gray-100">Retained: {importPreviewData.summaries.r_t || '0'}</div>
                  </div>
                  <p className="text-[8px] text-gray-400 italic">This data will be saved as report overrides.</p>
                </div>
              )}

              {importPreviewData.parseStats && (
                <div className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                  <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">Validation Log</p>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-[9px] font-bold uppercase text-slate-700">
                    <div className="bg-white p-2 rounded-lg border border-slate-100">Rows: {importPreviewData.parseStats.totalRows}</div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">Processed: {importPreviewData.parseStats.processedRows}</div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">Skip No ID: {importPreviewData.parseStats.skippedNoIdentity}</div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">Skip Aggregate: {importPreviewData.parseStats.skippedAggregateRows}</div>
                    <div className="bg-white p-2 rounded-lg border border-slate-100">Skip Bad Name: {importPreviewData.parseStats.skippedInvalidName}</div>
                  </div>
                </div>
              )}

              <div className="flex gap-4 w-full pt-4">
                <button 
                  onClick={() => setImportPreviewData(null)}
                  className="flex-1 px-8 py-4 rounded-2xl border-2 border-gray-100 font-black text-xs uppercase tracking-widest text-gray-400 hover:bg-gray-50 transition-all active:scale-95"
                >
                  Cancel
                </button>
                <button 
                  onClick={confirmImport}
                  className="flex-[2] bg-emerald-600 text-white px-8 py-4 rounded-2xl font-black text-xs uppercase tracking-[0.2em] shadow-xl shadow-emerald-500/20 hover:bg-emerald-700 transition-all active:scale-95"
                >
                  Confirm & Import
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-white rounded-[2.5rem] max-w-2xl w-full p-8 shadow-2xl animate-in zoom-in-95 duration-300 overflow-y-auto max-h-[90vh]">
            <div className="flex justify-between items-center mb-8">
              <h3 className="text-2xl font-black text-gray-900 uppercase italic">Manual Student Entry (SF5)</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">LRN</label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.lrn || ''}
                  onChange={e => setManualStudent({...manualStudent, lrn: e.target.value})}
                  placeholder="12-digit LRN"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">School Year</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.schoolYear || ''}
                  onChange={e => setManualStudent({...manualStudent, schoolYear: e.target.value})}
                >
                  <option value="2024-2025">2024-2025</option>
                  <option value="2025-2026">2025-2026</option>
                  <option value="2026-2027">2026-2027</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">First Name</label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.firstName || ''}
                  onChange={e => setManualStudent({...manualStudent, firstName: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Last Name</label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.lastName || ''}
                  onChange={e => setManualStudent({...manualStudent, lastName: e.target.value})}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Gender</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.gender || 'Male'}
                  onChange={e => setManualStudent({...manualStudent, gender: e.target.value as any})}
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Section</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.sectionId || ''}
                  onChange={e => {
                    const sec = modalSections.find(s => s.id === e.target.value);
                    setManualStudent({
                      ...manualStudent, 
                      sectionId: e.target.value,
                      gradeLevel: sec?.gradeLevel || manualStudent.gradeLevel
                    });
                  }}
                >
                  <option value="">Select Section</option>
                  {modalSections.map(s => (
                    <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Prev Section</label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={manualStudent.previousSection || ''}
                  onChange={e => setManualStudent({...manualStudent, previousSection: e.target.value})}
                  placeholder="Optional"
                />
              </div>
            </div>

            {isKinder ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Summative Assessment Standard Score</label>
                    <input
                      type="number"
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                      value={manualStudent.kinderStandardScore || ''}
                      onChange={e => setManualStudent({...manualStudent, kinderStandardScore: e.target.value ? parseInt(e.target.value) : null})}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Interpretation</label>
                    <input
                      type="text"
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold uppercase"
                      value={manualStudent.kinderInterpretation || ''}
                      onChange={e => setManualStudent({...manualStudent, kinderInterpretation: e.target.value.toUpperCase()})}
                      placeholder="e.g. AD"
                    />
                  </div>
                </div>
                <div className="space-y-1 mt-4">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Appraisal</label>
                  <select
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                    value={manualStudent.kinderAppraisal || ''}
                    onChange={e => setManualStudent({...manualStudent, kinderAppraisal: e.target.value})}
                  >
                    <option value="">Select Appraisal</option>
                    <option value="GRADE ONE READY">GRADE ONE READY</option>
                    <option value="Needs Further Intervention">Needs Further Intervention</option>
                  </select>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">General Average</label>
                    <input
                      type="number"
                      step="0.01"
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                      value={manualStudent.generalAverage || ''}
                      onChange={e => setManualStudent({...manualStudent, generalAverage: e.target.value ? parseFloat(e.target.value) : null})}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Action Taken</label>
                    <select
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                      value={manualStudent.actionTaken || ''}
                      onChange={e => setManualStudent({...manualStudent, actionTaken: e.target.value})}
                    >
                      <option value="PROMOTED">PROMOTED</option>
                      <option value="PROMOTED WITH HONORS">PROMOTED WITH HONORS</option>
                      <option value="CONDITIONALLY PROMOTED">CONDITIONAL</option>
                      <option value="RETAINED">RETAINED</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1 mt-4">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Did Not Meet Expectations</label>
                  <input
                    type="text"
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                    value={manualStudent.didNotMeetExpectations || ''}
                    onChange={e => setManualStudent({...manualStudent, didNotMeetExpectations: e.target.value})}
                    placeholder="List learning areas..."
                  />
                </div>
              </>
            )}

            <div className="pt-8 flex gap-4">
              <button
                onClick={handleManualSave}
                className="flex-1 bg-gray-900 text-white rounded-2xl py-4 font-black text-sm uppercase tracking-widest hover:bg-black transition-all shadow-xl shadow-gray-200 active:scale-95"
              >
                Save Record
              </button>
              <button
                onClick={() => setIsModalOpen(false)}
                className="flex-1 bg-gray-100 text-gray-600 rounded-2xl py-4 font-black text-sm uppercase tracking-widest hover:bg-gray-200 transition-all active:scale-95"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {isImportModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 no-print overflow-y-auto">
          <div className="bg-white rounded-[2rem] sm:rounded-[2.5rem] max-w-lg w-full p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-300 max-h-[92vh] my-3 sm:my-0 flex flex-col relative overflow-hidden">
            <div className="flex justify-between items-center mb-6 shrink-0">
              <h3 className="text-2xl font-black text-gray-900 uppercase italic">Import SF5 Files</h3>
              <button onClick={() => setIsImportModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1 sm:pr-2 custom-scrollbar space-y-6">
              <div className="flex bg-gray-100 p-1 rounded-2xl shrink-0">
                <button
                  onClick={() => setImportType('STANDARD')}
                  className={`flex-1 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${importType === 'STANDARD' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                >
                  Grade 1-12 (Standard)
                </button>
                <button
                  onClick={() => setImportType('KINDER')}
                  className={`flex-1 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${importType === 'KINDER' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                >
                  Kindergarten (SF5-K)
                </button>
              </div>

              <p className="text-sm text-gray-500 font-bold uppercase tracking-wider">
                Upload CSV or Excel files. The system will scan for section names and automatically assign students to matching sections selected below.
              </p>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Target Sections for Auto-Assignment</label>
                  <div className="flex items-center gap-3">
                    <span className="text-[9px] font-black text-gray-500 uppercase">{selectedImportSections.length} selected</span>
                    <button
                      onClick={() => setSelectedImportSections(
                        selectedImportSections.length === sections.length ? [] : sections.map(s => s.id)
                      )}
                      className="text-[9px] font-black text-blue-600 uppercase hover:underline"
                    >
                      {selectedImportSections.length === sections.length ? 'Deselect All' : 'Select All Sections'}
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={targetSectionQuery}
                  onChange={(e) => setTargetSectionQuery(e.target.value)}
                  placeholder="Search section (grade or name)"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 bg-white text-[10px] font-bold uppercase"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-4 bg-gray-50 rounded-2xl border border-gray-100">
                  {filteredImportSections.map(s => (
                    <label key={s.id} className="flex items-center gap-2 cursor-pointer group">
                      <input 
                        type="checkbox"
                        checked={selectedImportSections.includes(s.id)}
                        onChange={e => {
                          if (e.target.checked) setSelectedImportSections([...selectedImportSections, s.id]);
                          else setSelectedImportSections(selectedImportSections.filter(id => id !== s.id));
                        }}
                        className="w-4 h-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-[10px] font-bold text-gray-600 uppercase group-hover:text-purple-600 transition-colors">
                        {s.gradeLevel} - {s.name}
                      </span>
                    </label>
                  ))}
                  {filteredImportSections.length === 0 && (
                    <div className="col-span-full text-[10px] font-black text-gray-400 uppercase tracking-widest text-center py-2">
                      No sections match search
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Previous School Year Mapping (Grade + Section)</label>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={applySelectedPreviousSections}
                      type="button"
                      className="text-[9px] font-black text-blue-600 uppercase hover:underline"
                    >
                      Apply Selected
                    </button>
                    <button
                      onClick={useAllPreviousSections}
                      type="button"
                      className="text-[9px] font-black text-emerald-600 uppercase hover:underline"
                    >
                      Use All Previous Sections
                    </button>
                    <button
                      onClick={addPreviousMapping}
                      type="button"
                      className="text-[9px] font-black text-indigo-600 uppercase hover:underline"
                    >
                      Add Mapping
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between bg-blue-50 border border-blue-100 rounded-xl px-3 py-2">
                  <span className="text-[10px] font-black text-blue-700 uppercase tracking-widest">
                    Previous SY: {getPreviousSchoolYear(currentSchoolYear)}
                  </span>
                  <span className="text-[10px] font-black text-blue-900 uppercase tracking-widest">
                    {previousSectionsLoading ? 'Loading Sections...' : `${previousSYSections.length} Sections Found`}
                  </span>
                </div>
                <div className="space-y-2 p-3 bg-white border border-blue-100 rounded-2xl">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Select Multiple Previous Sections</span>
                    <button
                      type="button"
                      onClick={() => setSelectedPreviousSectionIds(
                        selectedPreviousSectionIds.length === previousSYSections.length
                          ? []
                          : previousSYSections.map(s => s.id)
                      )}
                      className="text-[9px] font-black text-blue-600 uppercase hover:underline"
                    >
                      {selectedPreviousSectionIds.length === previousSYSections.length ? 'Deselect All' : 'Select All'}
                    </button>
                  </div>
                  <div className="max-h-28 overflow-y-auto grid grid-cols-1 gap-1 pr-1">
                    {previousSYSections.map(sec => (
                      <label key={`prev-ck-${sec.id}`} className="flex items-center gap-2 text-[10px] font-bold text-gray-600 uppercase cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          checked={selectedPreviousSectionIds.includes(sec.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPreviousSectionIds(prev => [...prev, sec.id]);
                            } else {
                              setSelectedPreviousSectionIds(prev => prev.filter(id => id !== sec.id));
                            }
                          }}
                        />
                        <span>{sec.gradeLevel} - {sec.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto p-3 bg-indigo-50/40 rounded-2xl border border-indigo-100">
                  {previousSYMappings.map((map, idx) => (
                    <div key={map.id} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-5">
                        <select
                          value={
                            previousSYSections.find(sec =>
                              normalizeStr(String(sec.gradeLevel)) === normalizeStr(map.previousGradeLevel) &&
                              normalizeStr(sec.name) === normalizeStr(map.previousSection)
                            )?.id || ''
                          }
                          onChange={e => setMappingFromPreviousSection(map.id, e.target.value)}
                          className="w-full border border-gray-200 rounded-xl px-2 py-2 bg-white text-[10px] font-bold uppercase"
                        >
                          <option value="">Select Previous SY Section</option>
                          {previousSYSections.map(sec => (
                            <option key={`${map.id}-prev-${sec.id}`} value={sec.id}>
                              {sec.gradeLevel} - {sec.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          value={map.previousSection}
                          onChange={e => updatePreviousMapping(map.id, 'previousSection', e.target.value.toUpperCase())}
                          className="w-full border border-gray-200 rounded-xl px-2 py-2 bg-gray-100 text-[10px] font-bold uppercase"
                          placeholder="Prev Section"
                          readOnly
                        />
                      </div>
                      <div className="col-span-3">
                        <select
                          value={map.targetSectionId}
                          onChange={e => updatePreviousMapping(map.id, 'targetSectionId', e.target.value)}
                          className="w-full border border-gray-200 rounded-xl px-2 py-2 bg-white text-[10px] font-bold uppercase"
                        >
                          <option value="">Auto Match</option>
                          {sections.map(s => (
                            <option key={`${map.id}-${s.id}`} value={s.id}>{s.gradeLevel} - {s.name}</option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => removePreviousMapping(map.id)}
                        className="col-span-1 text-red-500 hover:text-red-700 text-xs font-black"
                        title={`Remove mapping ${idx + 1}`}
                      >
                        X
                      </button>
                    </div>
                  ))}
                </div>
                <p className="text-[9px] font-bold text-gray-500 uppercase tracking-wider">
                  Loaded from database: all sections under previous school year. Map these to current sections for accurate SF5 repository archiving.
                </p>
              </div>
              
              <div className="relative group">
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  multiple
                  onChange={handleSF5FileImport}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  disabled={importing}
                />
                <div className={`border-4 border-dashed rounded-[2rem] p-10 text-center transition-all ${importing ? 'border-purple-400 bg-purple-50/30 animate-pulse' : 'border-gray-100 bg-gray-50/50 group-hover:border-purple-200'}`}>
                  {importing ? (
                    <div className="space-y-4">
                      <div className="w-16 h-16 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                      <div>
                        <p className="text-sm font-black text-purple-600 uppercase tracking-widest animate-bounce">Importing Data...</p>
                        <div className="mt-4 w-full bg-gray-200 rounded-full h-2.5 max-w-xs mx-auto">
                          <div className="bg-purple-600 h-2.5 rounded-full transition-all duration-300 shadow-lg shadow-purple-200" style={{ width: `${importProgress}%` }}></div>
                        </div>
                        <p className="mt-2 text-[10px] font-black text-purple-400 uppercase">{importProgress}% Complete</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="w-16 h-16 bg-purple-100 rounded-2xl flex items-center justify-center mx-auto mb-4 text-purple-600 group-hover:scale-110 transition-transform">
                        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                      </div>
                      <p className="text-sm font-black text-gray-400 uppercase tracking-widest">
                        Drop SF5 Files or Click to Upload
                      </p>
                    </>
                  )}
                </div>
              </div>

              {importLogs.length > 0 && (
                <div className="bg-gray-900 rounded-3xl p-6 font-mono text-[10px] space-y-1 max-h-48 overflow-y-auto shadow-inner border border-gray-800">
                  {importLogs.map((log, i) => (
                    <div key={i} className={log.type === 'error' ? 'text-red-400' : log.type === 'success' ? 'text-green-400' : 'text-blue-400'}>
                      <span className="opacity-50">[{new Date().toLocaleTimeString([], { hour12: false })}]</span> {log.msg}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-8 flex gap-3 shrink-0">
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="flex-1 px-4 py-4 bg-gray-100 text-gray-500 rounded-2xl font-black uppercase tracking-widest hover:bg-gray-200 active:scale-95 transition-all"
              >
                Done
              </button>
              {unsavedIds.length > 0 && (
                <button
                  onClick={handleDirectSave}
                  disabled={isSavingAll}
                  className="flex-[2] px-4 py-4 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-purple-200 hover:shadow-2xl transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  {isSavingAll ? (
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                  )}
                  <span>{isSavingAll ? 'Saving...' : 'Save Imported Data'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {isSaveModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-white rounded-[2.5rem] max-w-md w-full p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-black text-gray-900 uppercase italic">Save SF5 Records</h3>
              <button onClick={() => setIsSaveModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="space-y-4">
              <p className="text-sm text-gray-500 font-bold uppercase tracking-wider">
                Select the target Section and School Year to save {sectionStudents.length} records.
              </p>
              
              <div className="flex items-center gap-2 py-2">
                <input 
                  type="checkbox" 
                  id="useManualSec"
                  checked={useManualSection}
                  onChange={e => setUseManualSection(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                />
                <label htmlFor="useManualSec" className="text-xs font-black text-gray-700 uppercase cursor-pointer">
                  Use Manual Section Name
                </label>
              </div>

              {!useManualSection ? (
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Target Section</label>
                  <select
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                    value={targetSectionId}
                    onChange={e => setTargetSectionId(e.target.value)}
                  >
                    <option value="">Select Section</option>
                    {targetSections.map(s => (
                      <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Manual Section Name</label>
                    <input
                      type="text"
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                      value={manualSectionName}
                      onChange={e => setManualSectionName(e.target.value.toUpperCase())}
                      placeholder="e.g. ROSE"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Grade Level</label>
                    <select
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                      value={manualGradeLevel}
                      onChange={e => setManualGradeLevel(e.target.value as GradeLevel)}
                    >
                      {Object.values(GradeLevel).map(gl => (
                        <option key={gl} value={gl}>{gl}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Target School Year</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={targetSY}
                  onChange={e => setTargetSY(e.target.value)}
                >
                  <option value="2024-2025">2024-2025</option>
                  <option value="2025-2026">2025-2026</option>
                  <option value="2026-2027">2026-2027</option>
                </select>
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  onClick={handleCommitSave}
                  disabled={isSavingAll}
                  className="flex-1 bg-purple-600 text-white rounded-2xl py-4 font-black text-xs uppercase tracking-widest hover:bg-purple-700 transition-all shadow-xl shadow-purple-200 active:scale-95 disabled:opacity-50"
                >
                  {isSavingAll ? 'Saving...' : 'Confirm Save'}
                </button>
                <button
                  onClick={() => setIsSaveModalOpen(false)}
                  className="flex-1 bg-gray-100 text-gray-600 rounded-2xl py-4 font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isPromoteModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-white rounded-[2.5rem] max-w-md w-full p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-black text-gray-900 uppercase italic">
                {isTransferOnly ? (manualStudent.id ? 'Transfer Student' : 'Batch Transfer to Drafts') : 'Batch Promote to Drafts'}
              </h3>
              <button onClick={() => { setIsPromoteModalOpen(false); setManualStudent({}); }} className="text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="space-y-4">
              <p className="text-sm text-gray-500 font-bold uppercase tracking-wider">
                {isTransferOnly 
                  ? `This will transfer ${manualStudent.id ? `${manualStudent.lastName}, ${manualStudent.firstName}` : `${sectionStudents.length} students`} to the next school year's Drafts Library without changing their current grade level (${manualStudent.id ? manualStudent.gradeLevel : activeSection?.gradeLevel}).`
                  : `This will transfer ${sectionStudents.length} students to the next school year's Drafts Library. Promoted students will automatically have their grade level incremented.`
                }
              </p>

              <div className="space-y-1 mt-4">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Target School Year</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                  value={promoteSY}
                  onChange={e => setPromoteSY(e.target.value)}
                >
                  <option value="2024-2025">2024-2025</option>
                  <option value="2025-2026">2025-2026</option>
                  <option value="2026-2027">2026-2027</option>
                  <option value="2027-2028">2027-2028</option>
                  <option value="2028-2029">2028-2029</option>
                </select>
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  onClick={handlePromoteAllToDrafts}
                  disabled={isSavingAll}
                  className={`flex-1 ${isTransferOnly ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200' : 'bg-orange-600 hover:bg-orange-700 shadow-orange-200'} text-white rounded-2xl py-4 font-black text-xs uppercase tracking-widest transition-all shadow-xl active:scale-95 disabled:opacity-50`}
                >
                  {isSavingAll ? 'Processing...' : (isTransferOnly ? 'Transfer Now' : 'Promote Now')}
                </button>
                <button
                  onClick={() => setIsPromoteModalOpen(false)}
                  className="flex-1 bg-gray-100 text-gray-600 rounded-2xl py-4 font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: landscape; margin: 0.25in; }
          .no-print { display: none !important; }
          .no-print-inputs input, .no-print-inputs select {
            border: none !important;
            padding: 0 !important;
          }
        }
      `}} />

      {isExportModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-white rounded-[2.5rem] max-w-md w-full p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-xl font-black text-gray-900 uppercase italic">Export SF5 Records</h3>
                <p className="text-xs text-gray-400 font-bold mt-1 uppercase tracking-widest">
                  {activeSection?.gradeLevel} — {activeSection?.name} | {sectionStudents.length} students
                </p>
              </div>
              <button onClick={() => setIsExportModalOpen(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              Piliin ang format ng file. Pwedeng i-import ang exported file pabalik sa enrollment system sa susunod na school year.
            </p>

            <div className="space-y-3">
              <button
                onClick={handleExportCSV}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border-2 border-gray-100 hover:border-emerald-300 hover:bg-emerald-50 transition-all group"
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 group-hover:scale-110 transition-transform flex-shrink-0">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <div className="text-left">
                  <div className="font-black text-gray-800 uppercase text-sm">Export as CSV</div>
                  <div className="text-[11px] text-gray-400 font-bold mt-0.5">Compatible sa lahat ng spreadsheet apps</div>
                </div>
                <svg className="w-5 h-5 text-gray-300 group-hover:text-emerald-500 ml-auto transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              </button>

              <button
                onClick={handleExportXLSX}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border-2 border-gray-100 hover:border-green-300 hover:bg-green-50 transition-all group"
              >
                <div className="w-12 h-12 rounded-xl bg-green-100 flex items-center justify-center text-green-700 group-hover:scale-110 transition-transform flex-shrink-0">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M3 14h18M10 3v18M14 3v18" /></svg>
                </div>
                <div className="text-left">
                  <div className="font-black text-gray-800 uppercase text-sm">Export as Excel (.xlsx)</div>
                  <div className="text-[11px] text-gray-400 font-bold mt-0.5">May school header metadata — para sa Microsoft Excel</div>
                </div>
                <svg className="w-5 h-5 text-gray-300 group-hover:text-green-500 ml-auto transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              </button>

              <button
                onClick={handleExportPDF}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border-2 border-gray-100 hover:border-red-300 hover:bg-red-50 transition-all group"
              >
                <div className="w-12 h-12 rounded-xl bg-red-100 flex items-center justify-center text-red-600 group-hover:scale-110 transition-transform flex-shrink-0">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                </div>
                <div className="text-left">
                  <div className="font-black text-gray-800 uppercase text-sm">Export as PDF</div>
                  <div className="text-[11px] text-gray-400 font-bold mt-0.5">A4 landscape — formatted SF5 table na may header</div>
                </div>
                <svg className="w-5 h-5 text-gray-300 group-hover:text-red-500 ml-auto transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>

            <button
              onClick={() => setIsExportModalOpen(false)}
              className="w-full mt-6 py-4 bg-gray-100 text-gray-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

export default SF5Report;
