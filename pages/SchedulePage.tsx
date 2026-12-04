import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { AcademicSubject, Curriculum, CurriculumSubject, Teacher, Section, Schedule, Shift, GradeLevel } from '../types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';

const PREDEFINED_SLOT_CODES = [
  'PM-1-CDA', 'PM-1-CSP', 'PM-1-DAF', 'PM-1-RFP', 'PM-2-ACP', 'PM-2-GVC', 'PM-2-LGA', 'PM-2-WGD',
  'PM-3-EMC', 'PM-3-JCL', 'PM-3-JRP', 'PM-3-ZFR', 'PM-K-GCA-1', 'PM-K-GCA-2', 'PM-K-JTT-1', 'PM-K-JTT-2',
  'AM-4-MBH', 'AM-4-HAB', 'AM-5-RCO', 'AM-5-MAA', 'AM-6-MCM', 'AM-6-JLC', 'AM-7-RMC', 'AM-7-VUC',
  'AM-7-VCR', 'AM-7-CUG', 'AM-8-NSE', 'AM-8-PAD', 'AM-8-OER', 'AM-8-JSC', 'AM-9-GRN', 'AM-9-PML',
  'AM-9-LYM', 'AM-10-RMC', 'AM-10-MPD', 'AM-10-SAA',
];

const AM_TIME_SLOTS = [
  '07:00AM-07:45AM', '07:45AM-08:30AM', '08:30AM-09:15AM', '09:15AM-09:30AM (RECESS)',
  '09:30AM-10:15AM', '10:15AM-11:00AM', '11:00AM-12:00PM (BREAK)', '12:00PM-12:45PM',
  '12:45PM-01:30PM', '01:30PM-02:15PM',
];

const PM_TIME_SLOTS = [
  '01:00PM-01:45PM', '01:45PM-02:30PM', '02:30PM-03:15PM', '03:15PM-03:30PM (RECESS)',
  '03:30PM-04:15PM', '04:15PM-05:00PM', '05:00PM-05:15PM (BREAK)', '05:15PM-06:00PM',
  '06:00PM-06:45PM', '06:45PM-07:30PM',
];

interface SchedulePageProps {
  setCurrentTab: (tab: string) => void;
  schoolYear: string;
}

const SchedulePage: React.FC<SchedulePageProps> = ({ setCurrentTab, schoolYear }) => {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [academicSubjects, setAcademicSubjects] = useState<AcademicSubject[]>([]);
  const [curriculumSubjects, setCurriculumSubjects] = useState<CurriculumSubject[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'matrix' | 'manual' | 'teacher'>('matrix');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [selectedShift, setSelectedShift] = useState<Shift>(Shift.AM);
  const [editingCell, setEditingCell] = useState<{ sectionId: string; timeSlot: string } | null>(null);
  const [editValues, setEditValues] = useState({ subject: '', teacherId: '', time: '' });

  const [isAddingSection, setIsAddingSection] = useState(false);
  const [newSectionForm, setNewSectionForm] = useState({
    name: '',
    gradeLevel: GradeLevel.G7,
    shift: Shift.AM,
    room: '',
  });

  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreviewSchedules, setAiPreviewSchedules] = useState<Schedule[]>([]);

  const [manualForm, setManualForm] = useState({
    slotCode: '',
    period: '',
    time: '',
    subject: '',
    teacherId: '',
  });
  const [editingManualId, setEditingManualId] = useState<string | null>(null);
  const [editingManualValues, setEditingManualValues] = useState<any>({});
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchData();
  }, [schoolYear]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [schData, secData, teachData, academicData] = await Promise.all([
        db.getSchedules(schoolYear),
        db.getSections(schoolYear),
        db.getTeachers(),
        db.getAcademicData(schoolYear),
      ]);
      setSchedules(schData);
      setSections(secData);
      setTeachers(teachData);
      setAcademicSubjects(academicData.subjects || []);
      const activeCurriculum = (academicData.curricula || []).find((item: Curriculum) => item.schoolYear === schoolYear && item.status === 'ACTIVE')
        || (academicData.curricula || []).find((item: Curriculum) => item.schoolYear === schoolYear);
      setCurriculumSubjects((academicData.curriculumSubjects || []).filter(
        (item: CurriculumSubject) => item.curriculumId === activeCurriculum?.id,
      ));
    } catch (error) {
      console.error('Failed to fetch scheduling data:', error);
    } finally {
      setLoading(false);
    }
  };

  const checkRowConflict = (sch: Schedule, allSchedules: Schedule[]) => {
    const timeToMins = (tStr: string) => {
      if (!tStr) return 0;
      const parts = tStr.split(':');
      return parseInt(parts[0] || '0') * 60 + parseInt(parts[1] || '0');
    };
    const startMins = timeToMins(sch.startTime);
    const endMins = timeToMins(sch.endTime);
    const section = sections.find(item => item.id === sch.sectionId);
    const conflict = allSchedules.find(other => {
      if (other.id === sch.id) return false;
      if (other.schoolYear !== sch.schoolYear) return false;
      const otherStart = timeToMins(other.startTime);
      const otherEnd = timeToMins(other.endTime);
      if (startMins >= otherEnd || otherStart >= endMins) return false;
      const sharedDays = (sch.days || []).some(day => (other.days || []).includes(day));
      if (!sharedDays) return false;
      const otherSection = sections.find(item => item.id === other.sectionId);
      const sameRoom = section?.room && section.room.toUpperCase() !== 'TBD'
        && otherSection?.room?.toLowerCase() === section.room.toLowerCase();
      return (Boolean(sch.teacherId) && other.teacherId === sch.teacherId) || sameRoom || other.sectionId === sch.sectionId;
    });
    if (conflict) {
      const otherSection = sections.find(s => s.id === conflict.sectionId);
      if (sch.teacherId && conflict.teacherId === sch.teacherId) {
        return `Teacher conflict: Already teaching ${conflict.subject} in ${otherSection?.name || 'another section'}`;
      }
      if (section?.room && section.room.toUpperCase() !== 'TBD' && otherSection?.room?.toLowerCase() === section.room.toLowerCase()) {
        return `Room conflict: ${section.room} is assigned to ${otherSection.name}`;
      }
      return `Section conflict: ${otherSection?.name || 'This section'} already has a class at this time`;
    }

    const teacher = teachers.find(t => t.id === sch.teacherId);
    if (teacher && teacher.availability && teacher.availability.length > 0) {
      let isAvailable = false;
      for (const avail of teacher.availability) {
        if (startMins >= timeToMins(avail.startTime) && endMins <= timeToMins(avail.endTime)) {
          isAvailable = true;
          break;
        }
      }
      if (!isAvailable) {
        return `Availability conflict: Only available: ${teacher.availability
          .map(a => `${a.startTime}-${a.endTime}`)
          .join(', ')}`;
      }
    }
    return null;
  };

  const formatToDisplayTime = (timeStr: string) => {
    if (!timeStr) return '';
    if (timeStr.includes('AM') || timeStr.includes('PM')) return timeStr;
    const [h, m] = timeStr.split(':');
    let hour = parseInt(h);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    hour = hour ? hour : 12;
    return `${hour.toString().padStart(2, '0')}:${m}${ampm}`;
  };

  const parseTimeToDBFormat = (timeStr: string, fallbackShift?: 'AM' | 'PM') => {
    if (!timeStr) return '';
    let t = timeStr.trim().toUpperCase();
    let isPM = t.includes('PM');
    let isAM = t.includes('AM');
    if (!isPM && !isAM && fallbackShift) {
      if (fallbackShift === 'PM') isPM = true;
      else isAM = true;
    }
    t = t.replace(/[A-Z]/g, '').trim();
    const parts = t.split(':');
    let h = parseInt(parts[0] || '0');
    const m = parts[1] || '00';
    if (isNaN(h)) return '';
    if (isPM && h !== 12) h += 12;
    if (isAM && h === 12) h = 0;
    return `${h.toString().padStart(2, '0')}:${m.padStart(2, '0')}:00`;
  };

  const getGradeFromSlotCode = (code: string): string => {
    if (!code) return '';
    const parts = code.toUpperCase().split('-');
    if (code.toUpperCase().includes('-K-') || parts[1] === 'K') return GradeLevel.KINDER;
    const numPart = parts.find(p => !isNaN(parseInt(p)));
    if (numPart) return `Grade ${parseInt(numPart)}` as GradeLevel;
    if (parts[1]) return `Grade ${parts[1]}`;
    return '';
  };

  const updateSlotCodeWithGrade = (code: string, grade: string): string => {
    if (!code || !grade) return code;
    const parts = code.split('-');
    if (parts.length >= 3) {
      let num = grade.replace('Grade ', '');
      if (grade === GradeLevel.KINDER) num = 'K';
      return `${parts[0]}-${num}-${parts.slice(2).join('-')}`;
    }
    return code;
  };

  const handleGenerateAISchedules = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const shiftSections = sections.filter(s => s.shift === selectedShift);
      if (shiftSections.length === 0) {
        throw new Error(`No sections registered for the ${selectedShift} shift. Add sections first.`);
      }

      const academicTimeSlots =
        selectedShift === Shift.AM
          ? ['06:00AM-06:45AM', '06:45AM-07:30AM', '07:30AM-08:15AM', '08:15AM-09:00AM', '09:15AM-10:00AM', '10:00AM-10:45AM', '10:45AM-11:30AM', '11:30AM-12:15PM']
          : ['01:00PM-01:45PM', '01:45PM-02:30PM', '02:30PM-03:15PM', '03:30PM-04:15PM', '04:15PM-05:00PM', '05:15PM-06:00PM', '06:00PM-06:45PM', '06:45PM-07:30PM'];

      const subjectsMap: Record<string, string[]> = {};
      curriculumSubjects.forEach(subject => {
        if (Number(subject.isRequired) !== 1) return;
        if (!subjectsMap[subject.gradeLevel]) subjectsMap[subject.gradeLevel] = [];
        subjectsMap[subject.gradeLevel].push(subject.subjectName);
      });
      if (Object.keys(subjectsMap).length === 0) {
        throw new Error('No curriculum subjects are configured for this school year. Configure the curriculum in Academic Management first.');
      }

      const result = await db.generateAISchedules({
        teachers,
        sections: shiftSections,
        subjectsMap,
        timeSlots: academicTimeSlots,
        shift: selectedShift,
      });

      if (!result || !Array.isArray(result)) {
        throw new Error('Invalid response format received from generator.');
      }

      const processed = result.map((sch: any, idx: number) => ({
        id: `ai-new-${Date.now()}-${idx}`,
        sectionId: sch.sectionId,
        subject: sch.subject.toUpperCase(),
        teacherId: sch.teacherId || '',
        schoolYear,
        startTime: sch.startTime,
        endTime: sch.endTime,
        days: ['M', 'T', 'W', 'Th', 'F'],
      }));

      setAiPreviewSchedules(processed);
    } catch (err: any) {
      console.error('Error generating AI schedule:', err);
      setAiError(err.message || 'An error occurred while generating the schedule.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAISchedules = async () => {
    try {
      setAiLoading(true);
      const shiftSectionIds = sections.filter(s => s.shift === selectedShift).map(s => s.id);
      const schedulesToDelete = schedules.filter(s => shiftSectionIds.includes(s.sectionId));
      for (const s of schedulesToDelete) {
        await db.deleteSchedule(s.id);
      }

      const finalSchedules: Schedule[] = [...aiPreviewSchedules];
      shiftSectionIds.forEach((secId, secIdx) => {
        if (selectedShift === Shift.AM) {
          finalSchedules.push({
            id: `ai-flag-${Date.now()}-${secIdx}`,
            sectionId: secId,
            subject: 'FLAG CEREMONY/CLASSROOM PREPARATION',
            teacherId: '',
            schoolYear,
            startTime: '05:30:00',
            endTime: '06:00:00',
            days: ['M', 'T', 'W', 'Th', 'F'],
          });
          finalSchedules.push({
            id: `ai-recess-${Date.now()}-${secIdx}`,
            sectionId: secId,
            subject: 'RECESS',
            teacherId: '',
            schoolYear,
            startTime: '09:00:00',
            endTime: '09:15:00',
            days: ['M', 'T', 'W', 'Th', 'F'],
          });
        } else {
          finalSchedules.push({
            id: `ai-recess-${Date.now()}-${secIdx}`,
            sectionId: secId,
            subject: 'RECESS',
            teacherId: '',
            schoolYear,
            startTime: '15:15:00',
            endTime: '15:30:00',
            days: ['M', 'T', 'W', 'Th', 'F'],
          });
          finalSchedules.push({
            id: `ai-break-${Date.now()}-${secIdx}`,
            sectionId: secId,
            subject: 'BREAK',
            teacherId: '',
            schoolYear,
            startTime: '17:00:00',
            endTime: '17:15:00',
            days: ['M', 'T', 'W', 'Th', 'F'],
          });
        }
      });

      await db.saveSchedules(finalSchedules);
      await fetchData();
      setIsAIModalOpen(false);
      setAiPreviewSchedules([]);
    } catch (err: any) {
      console.error('Failed to save AI schedules:', err);
      setAiError(err.message || 'Failed to save generated schedules.');
    } finally {
      setAiLoading(false);
    }
  };

  const updatePreviewRow = (idx: number, field: string, value: string) => {
    setAiPreviewSchedules(prev => {
      const updated = [...prev];
      if (field === 'teacherId') updated[idx].teacherId = value;
      else if (field === 'subject') updated[idx].subject = value.toUpperCase();
      else if (field === 'time') {
        const timeParts = value.split('-');
        const fallback = selectedShift === Shift.PM ? 'PM' : 'AM';
        updated[idx].startTime = parseTimeToDBFormat(timeParts[0]?.trim(), fallback);
        updated[idx].endTime = parseTimeToDBFormat(timeParts[1]?.trim(), fallback);
      }
      return updated;
    });
  };

  const gradeOrder = [
    GradeLevel.KINDER, GradeLevel.G1, GradeLevel.G2, GradeLevel.G3, GradeLevel.G4, GradeLevel.G5,
    GradeLevel.G6, GradeLevel.G7, GradeLevel.G8, GradeLevel.G9, GradeLevel.G10, GradeLevel.G11, GradeLevel.G12,
  ];

  const filteredSections = sections
    .filter(s => {
      const matchesShift = s.shift === selectedShift;
      const matchesSearch =
        s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.gradeLevel.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesShift && matchesSearch;
    })
    .sort((a, b) => {
      const diff = gradeOrder.indexOf(a.gradeLevel as GradeLevel) - gradeOrder.indexOf(b.gradeLevel as GradeLevel);
      if (diff === 0) return a.name.localeCompare(b.name);
      return diff;
    });

  const groupedSections: { grade: string; count: number }[] = [];
  let currentGrade = '';
  filteredSections.forEach(sec => {
    let grade = sec.gradeLevel || 'Unknown';
    if (grade === 'Unknown' || !grade) {
      const inferred = getGradeFromSlotCode(sec.name);
      if (inferred) grade = inferred;
    }
    if (grade !== currentGrade || groupedSections.length === 0) {
      currentGrade = grade;
      groupedSections.push({ grade: currentGrade, count: 1 });
    } else {
      groupedSections[groupedSections.length - 1].count++;
    }
  });

  const timeSlots = useMemo(() => {
    const slots = new Set<string>();
    schedules.forEach(sch => {
      const sec = sections.find(s => s.id === sch.sectionId);
      if (sec && sec.shift === selectedShift) {
        slots.add(`${formatToDisplayTime(sch.startTime)}-${formatToDisplayTime(sch.endTime)}`);
      }
    });
    const sorted = Array.from(slots).sort((a, b) => a.localeCompare(b));
    if (sorted.length === 0) {
      return selectedShift === Shift.AM
        ? ['05:30AM-06:00AM', '06:00AM-06:45AM', '06:45AM-07:30AM', '07:30AM-08:15AM', '08:15AM-09:00AM', '09:00AM-09:15AM', '09:15AM-10:00AM', '10:00AM-10:45AM', '10:45AM-11:30AM', '11:30AM-12:15PM']
        : ['12:30PM-01:15PM', '01:15PM-02:00PM', '02:00PM-02:45PM', '02:45PM-03:30PM', '03:30PM-03:45PM', '03:45PM-04:30PM', '04:30PM-05:15PM', '05:15PM-06:00PM'];
    }
    return sorted;
  }, [schedules, sections, selectedShift]);

  const handleExportPDF = () => {
    const doc = new jsPDF('landscape');
    doc.text(`${selectedShift} Matrix Schedule - ${schoolYear}`, 14, 15);
    autoTable(doc, {
      html: '#schedule-matrix-table',
      startY: 20,
      styles: { fontSize: 7, cellPadding: 1, halign: 'center' },
      theme: 'grid',
    });
    doc.save(`Schedule_Matrix_${selectedShift}_${schoolYear}.pdf`);
  };

  const handleExportExcel = () => {
    const table = document.getElementById('schedule-matrix-table');
    if (table) {
      const wb = XLSX.utils.table_to_book(table, { sheet: 'Matrix' });
      XLSX.writeFile(wb, `Schedule_Matrix_${selectedShift}_${schoolYear}.xlsx`);
    }
  };

  const handleQuickAddSection = async () => {
    if (!newSectionForm.name) return;
    const newSection: Section = {
      id: `s${Date.now()}`,
      name: newSectionForm.name.toUpperCase(),
      gradeLevel: newSectionForm.gradeLevel,
      schoolYear,
      shift: newSectionForm.shift,
      adviserId: null,
      room: newSectionForm.room,
      capacity: 40,
      status: 'OK',
    };
    try {
      await db.saveSections([newSection]);
      setSections(prev => [...prev, newSection]);
      setIsAddingSection(false);
      setNewSectionForm({ name: '', gradeLevel: GradeLevel.G7, shift: Shift.AM, room: '' });
      setSelectedShift(newSection.shift);
    } catch (err) {
      console.error('Failed to add section', err);
    }
  };

  const getCellData = (timeSlot: string, sectionId: string) => {
    const [startTime, endTime] = timeSlot.split('-');
    return schedules.find(s => {
      if (s.sectionId !== sectionId) return false;
      return formatToDisplayTime(s.startTime) === startTime && formatToDisplayTime(s.endTime) === endTime;
    });
  };

  const startEditing = (timeSlot: string, sectionId: string) => {
    const data = getCellData(timeSlot, sectionId);
    setEditValues({ subject: data?.subject || '', teacherId: data?.teacherId || '', time: timeSlot });
    setEditingCell({ sectionId, timeSlot });
  };

  const saveCell = async () => {
    if (!editingCell) return;
    const { sectionId, timeSlot: originalTimeSlot } = editingCell;
    const { subject, teacherId, time } = editValues;
    const timeParts = time.split(/[-–—]/);
    const existing = getCellData(originalTimeSlot, sectionId);

    let fallback: 'AM' | 'PM' | undefined;
    if (time.toUpperCase().includes('PM')) fallback = 'PM';
    else if (time.toUpperCase().includes('AM')) fallback = 'AM';

    const startTime = parseTimeToDBFormat(timeParts[0]?.trim(), fallback);
    const endTime = parseTimeToDBFormat(timeParts[1]?.trim(), fallback);

    if (!subject.trim() && !teacherId) {
      if (existing) {
        setSchedules(prev => prev.filter(s => s.id !== existing.id));
        await db.deleteSchedule(existing.id);
      }
      setEditingCell(null);
      return;
    }

    const newSchedule: Schedule = {
      id: existing ? existing.id : `new-${Date.now()}`,
      sectionId,
      subject: subject.toUpperCase(),
      teacherId,
      schoolYear,
      startTime,
      endTime,
      days: ['M', 'T', 'W', 'Th', 'F'],
    };

    setSchedules(prev => {
      const filtered = prev.filter(
        s => s.id !== newSchedule.id && !(s.sectionId === sectionId && s.startTime === startTime && s.endTime === endTime)
      );
      return [...filtered, newSchedule];
    });

    try {
      await db.saveSchedules([newSchedule]);
    } catch (e) {
      console.error('Failed to save schedule', e);
      fetchData();
    }
    setEditingCell(null);
  };

  const handleSaveManualEntry = async (entryToSave?: any) => {
    const data = entryToSave || manualForm;
    if (!data.slotCode || !data.subject) return;

    let targetSection = sections.find(s => s.name === data.slotCode.toUpperCase());
    if (!targetSection) {
      const isPM = data.slotCode.toUpperCase().startsWith('PM');
      let grade = data.period || 'Unknown';
      if (grade === 'Unknown' || !grade) {
        const inferred = getGradeFromSlotCode(data.slotCode);
        if (inferred) grade = inferred;
      }
      const newSec: Section = {
        id: `s${Date.now()}`,
        name: data.slotCode.toUpperCase(),
        gradeLevel: grade as GradeLevel,
        schoolYear,
        shift: isPM ? Shift.PM : Shift.AM,
        adviserId: data.teacherId || null,
        room: '',
        capacity: 40,
        status: 'OK',
      };
      try {
        await db.saveSections([newSec]);
        setSections(prev => [...prev, newSec]);
        targetSection = newSec;
      } catch (e) {
        console.error('Failed to create virtual section', e);
        return;
      }
    } else if (data.period && targetSection.gradeLevel !== data.period) {
      const updatedSec = { ...targetSection, gradeLevel: data.period as GradeLevel };
      try {
        await db.saveSections([updatedSec]);
        setSections(prev => prev.map(s => (s.id === updatedSec.id ? updatedSec : s)));
        targetSection = updatedSec;
      } catch (e) {
        console.error('Failed to update section grade', e);
      }
    }

    let start = '', end = '';
    if (data.time) {
      const timeParts = data.time.split(/[-–—]/);
      let fallback: 'AM' | 'PM' | undefined;
      if (data.time.toUpperCase().includes('PM')) fallback = 'PM';
      else if (data.time.toUpperCase().includes('AM')) fallback = 'AM';
      start = parseTimeToDBFormat(timeParts[0]?.trim(), fallback);
      end = parseTimeToDBFormat(timeParts[1]?.trim(), fallback);
    }

    const newSchedule: Schedule = {
      id: data.id || `new-${Date.now()}`,
      sectionId: targetSection.id,
      subject: data.subject.toUpperCase(),
      teacherId: data.teacherId || '',
      schoolYear,
      startTime: start,
      endTime: end,
      days: ['M', 'T', 'W', 'Th', 'F'],
    };

    try {
      await db.saveSchedules([newSchedule]);
      if (data.id) {
        setSchedules(prev => prev.map(s => (s.id === data.id ? newSchedule : s)));
        setEditingManualId(null);
      } else {
        setSchedules(prev => [...prev, newSchedule]);
        setManualForm({ slotCode: '', period: '', time: '', subject: '', teacherId: '' });
      }
    } catch (e) {
      console.error('Failed to save schedule', e);
      fetchData();
    }
  };

  const handleDeleteManual = async (id: string) => {
    if (!window.confirm('Delete this schedule entry?')) return;
    try {
      await db.deleteSchedule(id);
      setSchedules(prev => prev.filter(s => s.id !== id));
    } catch (e) {
      console.error('Failed to delete', e);
    }
  };

  const manualList = useMemo(() => {
    let filtered = schedules;
    if (manualForm.teacherId) {
      filtered = schedules.filter(s => s.teacherId === manualForm.teacherId);
    }
    return filtered
      .map(sch => {
        const sec = sections.find(s => s.id === sch.sectionId);
        return {
          id: sch.id,
          slotCode: sec?.name || '',
          period: sec?.gradeLevel || '',
          time: `${formatToDisplayTime(sch.startTime)}${sch.endTime ? '-' + formatToDisplayTime(sch.endTime) : ''}`,
          subject: sch.subject,
          teacherId: sch.teacherId || '',
        };
      })
      .sort((a, b) => a.slotCode.localeCompare(b.slotCode) || a.time.localeCompare(b.time));
  }, [schedules, sections, manualForm.teacherId]);

  const getTeacherName = (id: string) => {
    const t = teachers.find(x => x.id === id);
    if (!t) return '';
    return t.lastName?.toUpperCase() || t.name.split(' ').pop()?.toUpperCase() || t.name.toUpperCase();
  };

  const getSubjectColor = (subject: string) => {
    if (!subject) return 'bg-white';
    const sub = subject.toUpperCase();
    if (sub.includes('RECESS') || sub.includes('BREAK') || sub.includes('FLAG')) return 'bg-amber-50/70';
    if (sub.includes('MATH')) return 'bg-blue-50/70';
    if (sub.includes('SCIENCE')) return 'bg-emerald-50/70';
    if (sub.includes('ENGLISH')) return 'bg-indigo-50/70';
    if (sub.includes('FILIPINO')) return 'bg-orange-50/70';
    if (sub.includes('MAPEH')) return 'bg-rose-50/70';
    if (sub.includes('AP')) return 'bg-red-50/70';
    if (sub.includes('TLE')) return 'bg-teal-50/70';
    return 'bg-slate-50/70';
  };

  const kpi = useMemo(() => {
    const activeTeachers = new Set(schedules.filter(s => s.teacherId).map(s => s.teacherId)).size;
    return {
      totalSchedules: schedules.length,
      shiftSections: filteredSections.length,
      activeTeachers,
      unassigned: schedules.filter(s => !s.teacherId && !['RECESS', 'BREAK', 'FLAG'].some(kw => s.subject.toUpperCase().includes(kw))).length,
    };
  }, [schedules, filteredSections]);

  if (loading) {
    return (
      <div className="enterprise-panel p-12 text-center text-xs text-slate-400">
        Loading Master Schedule Matrix…
      </div>
    );
  }

  const manualColumns: DataTableColumn<(typeof manualList)[number]>[] = [
    {
      id: 'slotCode',
      header: 'Slot / Section',
      sortValue: r => r.slotCode,
      cell: r =>
        editingManualId === r.id ? (
          <input
            type="text"
            value={editingManualValues.slotCode}
            onChange={e => {
              const val = e.target.value.toUpperCase();
              const inferredGrade = getGradeFromSlotCode(val);
              setEditingManualValues((p: any) => ({
                ...p,
                slotCode: val,
                period: Object.values(GradeLevel).includes(inferredGrade as any) ? inferredGrade : p.period,
              }));
            }}
            className="enterprise-input py-1 uppercase"
          />
        ) : (
          <span className="font-semibold text-slate-900">{r.slotCode}</span>
        ),
    },
    {
      id: 'period',
      header: 'Grade Level',
      sortValue: r => r.period,
      cell: r =>
        editingManualId === r.id ? (
          <select
            value={editingManualValues.period}
            onChange={e => {
              const val = e.target.value;
              setEditingManualValues((p: any) => ({
                ...p,
                period: val,
                slotCode: updateSlotCodeWithGrade(p.slotCode, val),
              }));
            }}
            className="enterprise-input py-1"
          >
            <option value="">Auto</option>
            {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
          </select>
        ) : (
          <span className="text-slate-600">{r.period}</span>
        ),
    },
    {
      id: 'time',
      header: 'Time Range',
      sortValue: r => r.time,
      cell: r =>
        editingManualId === r.id ? (
          <input
            type="text"
            list="time-slots-suggestions"
            value={editingManualValues.time}
            onChange={e => setEditingManualValues((p: any) => ({ ...p, time: e.target.value }))}
            className="enterprise-input py-1 uppercase"
          />
        ) : (
          <span className="font-mono text-[11px] text-slate-700 tabular-nums">{r.time}</span>
        ),
    },
    {
      id: 'subject',
      header: 'Subject',
      sortValue: r => r.subject,
      cell: r =>
        editingManualId === r.id ? (
          <input
            type="text"
            value={editingManualValues.subject}
            onChange={e => setEditingManualValues((p: any) => ({ ...p, subject: e.target.value }))}
            className="enterprise-input py-1 uppercase"
          />
        ) : (
          <StatusBadge tone="indigo">{r.subject}</StatusBadge>
        ),
    },
    {
      id: 'teacher',
      header: 'Teacher',
      sortValue: r => getTeacherName(r.teacherId),
      cell: r =>
        editingManualId === r.id ? (
          <select
            value={editingManualValues.teacherId}
            onChange={e => setEditingManualValues((p: any) => ({ ...p, teacherId: e.target.value }))}
            className="enterprise-input py-1"
          >
            <option value="">--</option>
            {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        ) : (
          <span className="font-medium text-slate-700">{getTeacherName(r.teacherId) || '—'}</span>
        ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      hideable: false,
      sortable: false,
      cell: r =>
        editingManualId === r.id ? (
          <div className="flex justify-end gap-1">
            <button onClick={() => handleSaveManualEntry(editingManualValues)} className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold">
              Save
            </button>
            <button onClick={() => setEditingManualId(null)} className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[11px] font-semibold">
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex justify-end gap-1">
            <button
              onClick={() => {
                setEditingManualId(r.id);
                setEditingManualValues({ ...r });
              }}
              className="px-2 py-1 rounded text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
            >
              Edit
            </button>
            <button
              onClick={() => handleDeleteManual(r.id)}
              className="px-2 py-1 rounded text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Total Schedule Units', value: kpi.totalSchedules, sub: `SY ${schoolYear}`, tone: 'blue' },
          { label: `${selectedShift} Shift Sections`, value: kpi.shiftSections, sub: 'In matrix', tone: 'indigo' },
          { label: 'Scheduled Faculty', value: kpi.activeTeachers, sub: 'With assigned periods', tone: 'emerald' },
          { label: 'Unassigned Periods', value: kpi.unassigned, sub: 'Missing teacher', tone: kpi.unassigned > 0 ? 'amber' : 'emerald' },
        ]}
      />

      {/* Unified Enterprise Command Bar */}
      <div className="page-toolbar">
        <div className="filter-group">
          <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5">
            {[
              { id: 'matrix', label: 'Matrix View' },
              { id: 'manual', label: 'Manual Entry' },
              { id: 'teacher', label: "Teacher's Load" },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setViewMode(tab.id as any)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  viewMode === tab.id ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {viewMode === 'matrix' && (
            <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5">
              <button
                onClick={() => setSelectedShift(Shift.AM)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  selectedShift === Shift.AM ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                AM Shift
              </button>
              <button
                onClick={() => setSelectedShift(Shift.PM)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  selectedShift === Shift.PM ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                PM Shift
              </button>
            </div>
          )}

          {viewMode === 'teacher' && (
            <select
              className="enterprise-select min-w-[200px]"
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
            >
              <option value="">All Scheduled Teachers</option>
              {teachers
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map(t => (
                  <option key={t.id} value={t.id}>{t.name.toUpperCase()}</option>
                ))}
            </select>
          )}

          {viewMode === 'matrix' && (
            <input
              type="text"
              placeholder="Filter section or grade..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="enterprise-input w-48"
            />
          )}
        </div>

        <div className="action-group">
          <button onClick={() => setIsAddingSection(true)} className="btn-success">+ Section</button>
          <button onClick={() => setCurrentTab('import')} className="btn-ghost">Import</button>
          <button
            onClick={() => {
              setIsAIModalOpen(true);
              setAiPreviewSchedules([]);
              setAiError(null);
            }}
            className="btn bg-indigo-600 text-white hover:bg-indigo-700"
          >
            AI Generator
          </button>
          <button onClick={() => window.print()} className="btn-dark">Print</button>
          <button onClick={handleExportPDF} className="btn-danger">PDF</button>
          <button onClick={handleExportExcel} className="btn-ghost">Excel</button>
        </div>
      </div>

      {/* Datalist for time suggestions */}
      <datalist id="time-slots-suggestions">
        {(selectedShift === Shift.AM ? AM_TIME_SLOTS : PM_TIME_SLOTS).map(slot => (
          <option key={slot} value={slot.split(' (')[0]} label={slot} />
        ))}
      </datalist>

      {/* VIEW: TEACHER'S LOAD */}
      {viewMode === 'teacher' ? (
        <div className="enterprise-panel overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between no-print">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Individual Teaching Load</h3>
              <p className="text-[11px] text-slate-500">Personalized class timetable per faculty member</p>
            </div>
            <button onClick={() => window.print()} className="btn-primary">Print Current Load</button>
          </div>

          <div className="p-4 space-y-6">
            {teachers
              .filter(t => !selectedTeacherId || t.id === selectedTeacherId)
              .filter(t => schedules.some(s => s.teacherId === t.id))
              .map(teacher => (
                <div key={teacher.id} className="border border-slate-200 rounded-lg overflow-hidden print:break-after-page print:border-black">
                  <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between print:bg-gray-100 print:text-black print:border-b print:border-black">
                    <div>
                      <h4 className="text-sm font-bold uppercase">{teacher.name}</h4>
                      <p className="text-[10px] text-slate-300 uppercase print:text-gray-600">{teacher.learningAreas || 'FACULTY'}</p>
                    </div>
                    <div className="text-right text-[11px] tabular-nums">
                      <span className="font-semibold">SY {schoolYear}</span>
                      <span className="ml-2 text-slate-300 print:text-gray-600">
                        ({schedules.filter(s => s.teacherId === teacher.id).length} units)
                      </span>
                    </div>
                  </div>

                  <table className="w-full border-collapse text-xs text-center uppercase">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 print:border-black text-[11px] font-semibold text-slate-600 print:text-black">
                        <th className="p-2 border-r border-slate-200 print:border-black w-1/4">TIME RANGE</th>
                        <th className="p-2 border-r border-slate-200 print:border-black w-1/5">SECTION</th>
                        <th className="p-2 border-r border-slate-200 print:border-black w-1/4">SUBJECT</th>
                        <th className="p-2 border-r border-slate-200 print:border-black">ROOM</th>
                        <th className="p-2 w-24 no-print">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 print:divide-black">
                      {schedules
                        .filter(s => s.teacherId === teacher.id)
                        .sort((a, b) => a.startTime.localeCompare(b.startTime))
                        .map(sch => {
                          const sec = sections.find(s => s.id === sch.sectionId);
                          const isEditing = editingManualId === sch.id;
                          const row = {
                            id: sch.id,
                            slotCode: sec?.name || '',
                            period: sec?.gradeLevel || '',
                            time: `${formatToDisplayTime(sch.startTime)}${sch.endTime ? '-' + formatToDisplayTime(sch.endTime) : ''}`,
                            subject: sch.subject,
                            teacherId: sch.teacherId || '',
                          };

                          return (
                            <tr key={sch.id} className="hover:bg-slate-50">
                              {isEditing ? (
                                <>
                                  <td className="p-1.5 border-r border-slate-200">
                                    <input type="text" list="time-slots-suggestions" value={editingManualValues.time} onChange={e => setEditingManualValues((p: any) => ({ ...p, time: e.target.value }))} className="enterprise-input text-center uppercase" />
                                  </td>
                                  <td className="p-1.5 border-r border-slate-200">
                                    <input type="text" value={editingManualValues.slotCode} onChange={e => setEditingManualValues((p: any) => ({ ...p, slotCode: e.target.value.toUpperCase() }))} className="enterprise-input text-center uppercase" />
                                  </td>
                                  <td className="p-1.5 border-r border-slate-200">
                                    <input type="text" value={editingManualValues.subject} onChange={e => setEditingManualValues((p: any) => ({ ...p, subject: e.target.value }))} className="enterprise-input text-center uppercase" />
                                  </td>
                                  <td className="p-1.5 border-r border-slate-200 text-slate-500">{sec?.room || '—'}</td>
                                  <td className="p-1.5 no-print">
                                    <div className="flex justify-center gap-1">
                                      <button onClick={() => handleSaveManualEntry(editingManualValues)} className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold">SAVE</button>
                                      <button onClick={() => setEditingManualId(null)} className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">CANCEL</button>
                                    </div>
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="p-2 border-r border-slate-200 print:border-black font-mono tabular-nums font-semibold text-slate-900">
                                    {formatToDisplayTime(sch.startTime)} - {formatToDisplayTime(sch.endTime)}
                                  </td>
                                  <td className="p-2 border-r border-slate-200 print:border-black font-medium text-slate-700">{sec?.name || '—'}</td>
                                  <td className="p-2 border-r border-slate-200 print:border-black font-semibold text-indigo-700 bg-indigo-50/30">{sch.subject}</td>
                                  <td className="p-2 border-r border-slate-200 print:border-black text-slate-600">{sec?.room || '—'}</td>
                                  <td className="p-2 no-print">
                                    <div className="flex justify-center gap-1">
                                      <button onClick={() => { setEditingManualId(row.id); setEditingManualValues({ ...row }); }} className="px-2 py-0.5 rounded text-[11px] font-semibold text-blue-700 hover:bg-blue-50">Edit</button>
                                      <button onClick={() => handleDeleteManual(row.id)} className="px-2 py-0.5 rounded text-[11px] font-semibold text-rose-600 hover:bg-rose-50">Del</button>
                                    </div>
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>

                  <div className="mt-6 p-4 hidden print:grid grid-cols-2 gap-12">
                    <div className="border-t border-black pt-2 text-center"><p className="text-[10px] font-bold uppercase">Teacher&apos;s Signature</p></div>
                    <div className="border-t border-black pt-2 text-center"><p className="text-[10px] font-bold uppercase">School Head / Principal</p></div>
                  </div>
                </div>
              ))}

            {!selectedTeacherId && schedules.filter(s => s.teacherId).length === 0 && (
              <div className="py-12 text-center text-xs text-slate-400">No teaching loads assigned yet.</div>
            )}
          </div>
        </div>
      ) : viewMode === 'manual' ? (
        <div className="space-y-3">
          {/* Compact Inline Entry Form */}
          <div className="enterprise-panel p-3.5 no-print">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Add Schedule Entry</h3>
              {manualForm.teacherId && (
                <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                  Selected Teacher Load: {schedules.filter(s => s.teacherId === manualForm.teacherId).length} units
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              <div>
                <label className="enterprise-label">Slot / Section</label>
                <input
                  type="text"
                  list="predefined-slots"
                  placeholder="PM-1-CDA"
                  className="enterprise-input uppercase"
                  value={manualForm.slotCode}
                  onChange={e => {
                    const val = e.target.value.toUpperCase();
                    const inferredGrade = getGradeFromSlotCode(val);
                    setManualForm(prev => ({
                      ...prev,
                      slotCode: val,
                      period: Object.values(GradeLevel).includes(inferredGrade as any) ? inferredGrade : prev.period,
                    }));
                  }}
                />
                <datalist id="predefined-slots">
                  {PREDEFINED_SLOT_CODES.map(code => <option key={code} value={code} />)}
                </datalist>
              </div>
              <div>
                <label className="enterprise-label">Grade Level</label>
                <select
                  className="enterprise-input"
                  value={manualForm.period}
                  onChange={e => {
                    const val = e.target.value;
                    setManualForm(prev => ({
                      ...prev,
                      period: val,
                      slotCode: updateSlotCodeWithGrade(prev.slotCode, val),
                    }));
                  }}
                >
                  <option value="">Auto-detect</option>
                  {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
                </select>
              </div>
              <div>
                <label className="enterprise-label">Time Range</label>
                <input
                  type="text"
                  list="time-slots-suggestions"
                  placeholder="1:00PM-2:00PM"
                  className="enterprise-input uppercase"
                  value={manualForm.time}
                  onChange={e => setManualForm(prev => ({ ...prev, time: e.target.value }))}
                />
              </div>
              <div>
                <label className="enterprise-label">Subject</label>
                <input
                  type="text"
                  list="academic-subject-suggestions"
                  placeholder="MATHEMATICS"
                  className="enterprise-input uppercase"
                  value={manualForm.subject}
                  onChange={e => setManualForm(prev => ({ ...prev, subject: e.target.value }))}
                />
                <datalist id="academic-subject-suggestions">
                  {academicSubjects.map(subject => <option key={subject.id} value={subject.name} />)}
                </datalist>
              </div>
              <div>
                <label className="enterprise-label">Teacher</label>
                <select
                  className="enterprise-input"
                  value={manualForm.teacherId}
                  onChange={e => setManualForm(prev => ({ ...prev, teacherId: e.target.value }))}
                >
                  <option value="">-- No Teacher --</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <button
                  onClick={() => handleSaveManualEntry()}
                  disabled={!manualForm.slotCode || !manualForm.subject}
                  className="btn-primary w-full py-1.5"
                >
                  + Add Entry
                </button>
              </div>
            </div>

            {manualForm.teacherId && (
              <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                  Current Load for {teachers.find(t => t.id === manualForm.teacherId)?.name}
                </p>
                <div className="border border-slate-200 rounded overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-2.5 py-1">Time</th>
                        <th className="px-2.5 py-1">Subject</th>
                        <th className="px-2.5 py-1">Section</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schedules
                        .filter(s => s.teacherId === manualForm.teacherId)
                        .sort((a, b) => a.startTime.localeCompare(b.startTime))
                        .map(sch => {
                          const sec = sections.find(s => s.id === sch.sectionId);
                          return (
                            <tr key={sch.id}>
                              <td className="px-2.5 py-1 font-mono">{formatToDisplayTime(sch.startTime)} - {formatToDisplayTime(sch.endTime)}</td>
                              <td className="px-2.5 py-1 font-semibold">{sch.subject}</td>
                              <td className="px-2.5 py-1 text-slate-600">{sec?.name || 'Unknown'}</td>
                            </tr>
                          );
                        })}
                      {schedules.filter(s => s.teacherId === manualForm.teacherId).length === 0 && (
                        <tr><td colSpan={3} className="px-2.5 py-2 text-slate-400">No schedules assigned yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <DataTable
            title="Manual Schedule Entries"
            data={manualList}
            columns={manualColumns}
            getRowId={r => r.id}
            searchPlaceholder="Search slot, grade, subject..."
            searchFilter={(r, q) =>
              r.slotCode.toLowerCase().includes(q) ||
              r.period.toLowerCase().includes(q) ||
              r.subject.toLowerCase().includes(q) ||
              getTeacherName(r.teacherId).toLowerCase().includes(q)
            }
            csvFilename={`Schedule_Manual_${schoolYear}.csv`}
            defaultPageSize={25}
          />
        </div>
      ) : (
        /* VIEW: MATRIX VIEW */
        <div className="enterprise-panel overflow-hidden print:shadow-none print:border-none">
          <div className="overflow-auto print:overflow-visible" style={{ maxHeight: 'min(72vh, 760px)' }}>
            <table id="schedule-matrix-table" className="w-max min-w-full border-collapse text-[11px] text-center uppercase bg-white">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-900 text-white print:bg-gray-200 print:text-black">
                  <th colSpan={filteredSections.length + 1} className="border border-slate-700 print:border-black p-2.5 font-bold text-xs tracking-widest">
                    {selectedShift} OPERATIONAL MATRIX — SY {schoolYear}
                  </th>
                </tr>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 print:border-black p-2 w-32 min-w-[120px] font-bold text-blue-700 sticky left-0 z-30 bg-slate-100">
                    LEVEL
                  </th>
                  {groupedSections.map((group, i) => (
                    <th key={`${group.grade}-${i}`} colSpan={group.count} className="border border-slate-300 print:border-black p-2 font-bold text-slate-800 whitespace-nowrap bg-slate-100">
                      {group.grade}
                    </th>
                  ))}
                </tr>
                <tr className="bg-white">
                  <th className="border border-slate-300 print:border-black p-2 font-bold min-w-[120px] sticky left-0 bg-white z-30">
                    TIMELINE
                  </th>
                  {filteredSections.map(sec => (
                    <th key={sec.id} className="border border-slate-300 print:border-black p-2 font-bold text-slate-800 min-w-[150px] bg-white">
                      <div className="text-[9px] text-blue-600 font-semibold">{sec.room || 'NO ROOM'}</div>
                      <div className="text-xs">{sec.name}</div>
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-50">
                  <th className="border border-slate-300 print:border-black p-2 font-bold text-slate-500 min-w-[120px] sticky left-0 z-30 bg-slate-50">
                    ADVISER
                  </th>
                  {filteredSections.map(sec => (
                    <th key={`adv-${sec.id}`} className="border border-slate-300 print:border-black p-0 font-semibold text-[10px] text-indigo-700 bg-slate-50">
                      <select
                        value={sec.adviserId || ''}
                        onChange={async (e) => {
                          const newAdviserId = e.target.value || null;
                          const updatedSection = { ...sec, adviserId: newAdviserId };
                          setSections(prev => prev.map(s => (s.id === sec.id ? updatedSection : s)));
                          try {
                            await db.saveSections([updatedSection as Section]);
                          } catch (err) {
                            console.error('Failed to sync adviser', err);
                            fetchData();
                          }
                        }}
                        className="w-full h-full p-1.5 bg-transparent border-none text-center focus:ring-0 cursor-pointer text-[10px] font-semibold uppercase"
                      >
                        <option value="">-- NO ADVISER --</option>
                        {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {timeSlots.map(slot => (
                  <tr key={slot}>
                    <td className="border border-slate-300 print:border-black p-2 font-mono font-semibold whitespace-nowrap bg-slate-50 sticky left-0 z-10 tabular-nums text-[10px]">
                      {slot}
                    </td>
                    {filteredSections.map(sec => {
                      const data = getCellData(slot, sec.id);
                      const isEditing = editingCell?.sectionId === sec.id && editingCell?.timeSlot === slot;
                      const cellColor = data?.subject ? getSubjectColor(data.subject) : 'bg-white';

                      return (
                        <td
                          key={sec.id}
                          className={`border border-slate-200 print:border-black p-0 relative ${cellColor} ${!isEditing ? 'hover:bg-blue-50/70 cursor-pointer' : ''}`}
                          onClick={() => !isEditing && startEditing(slot, sec.id)}
                        >
                          {isEditing ? (
                            <div className="p-3 flex flex-col gap-2 absolute top-0 left-1/2 -translate-x-1/2 z-[100] bg-white shadow-xl border border-slate-300 rounded-lg min-w-[230px]">
                              <div className="flex justify-between items-center text-[10px] font-semibold text-slate-500">
                                <span>Edit Cell</span>
                                <span className="text-blue-700">{slot}</span>
                              </div>
                              <input
                                type="text"
                                list="time-slots-suggestions"
                                className="enterprise-input text-center uppercase"
                                value={editValues.time}
                                onChange={e => setEditValues(prev => ({ ...prev, time: e.target.value }))}
                              />
                              <input
                                type="text"
                                placeholder="SUBJECT NAME"
                                className="enterprise-input text-center uppercase"
                                value={editValues.subject}
                                onChange={e => setEditValues(prev => ({ ...prev, subject: e.target.value }))}
                                autoFocus
                              />
                              <select
                                className="enterprise-input"
                                value={editValues.teacherId}
                                onChange={e => {
                                  const tid = e.target.value;
                                  const teacher = teachers.find(t => t.id === tid);
                                  setEditValues(prev => ({
                                    ...prev,
                                    teacherId: tid,
                                    subject: prev.subject === '' && teacher?.learningAreas ? teacher.learningAreas.toUpperCase() : prev.subject,
                                  }));
                                }}
                              >
                                <option value="">-- No Teacher --</option>
                                {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                              </select>
                              <div className="flex gap-1.5 pt-1">
                                <button className="btn-primary flex-1 py-1 text-[11px]" onClick={e => { e.stopPropagation(); saveCell(); }}>
                                  Save
                                </button>
                                <button className="btn-ghost flex-1 py-1 text-[11px]" onClick={e => { e.stopPropagation(); setEditingCell(null); }}>
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="w-full h-full px-2 py-1.5 min-h-[40px] flex flex-col items-center justify-center leading-tight">
                              {data?.subject && (
                                <>
                                  <span className="font-semibold text-slate-900">{data.subject}</span>
                                  {data.teacherId && !['RECESS', 'FLAG', 'PREPARATION'].some(kw => data.subject.toUpperCase().includes(kw)) && (
                                    <span className="text-[10px] font-medium text-indigo-700 mt-0.5">
                                      {getTeacherName(data.teacherId)}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredSections.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-400">
                No sections registered for {selectedShift} shift. Click &ldquo;+ Section&rdquo; to begin.
              </div>
            )}
          </div>

          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 no-print">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-200" /> Academic</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-200" /> Recess / Break</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-200" /> Science / TLE</span>
            </div>
            <span>Click any cell to edit subject, teacher, or time slot</span>
          </div>
        </div>
      )}

      {/* Quick Add Section Modal */}
      <EnterpriseModal
        open={isAddingSection}
        onClose={() => setIsAddingSection(false)}
        title="Quick Add Section"
        subtitle={`Assign directly to ${selectedShift} matrix`}
        size="md"
        footer={
          <>
            <button onClick={() => setIsAddingSection(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleQuickAddSection} className="btn-success">Register Section</button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="enterprise-label">Section Name *</label>
            <input
              type="text"
              placeholder="e.g., PATIENCE"
              className="enterprise-input uppercase"
              value={newSectionForm.name}
              onChange={e => setNewSectionForm(prev => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="enterprise-label">Grade Level</label>
              <select
                className="enterprise-input"
                value={newSectionForm.gradeLevel}
                onChange={e => setNewSectionForm(prev => ({ ...prev, gradeLevel: e.target.value as GradeLevel }))}
              >
                {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
              </select>
            </div>
            <div>
              <label className="enterprise-label">Shift</label>
              <select
                className="enterprise-input"
                value={newSectionForm.shift}
                onChange={e => setNewSectionForm(prev => ({ ...prev, shift: e.target.value as Shift }))}
              >
                <option value={Shift.AM}>AM Shift</option>
                <option value={Shift.PM}>PM Shift</option>
              </select>
            </div>
          </div>
          <div>
            <label className="enterprise-label">Room</label>
            <input
              type="text"
              placeholder="Room 101"
              className="enterprise-input"
              value={newSectionForm.room}
              onChange={e => setNewSectionForm(prev => ({ ...prev, room: e.target.value }))}
            />
          </div>
        </div>
      </EnterpriseModal>

      {/* AI Generator Modal */}
      <EnterpriseModal
        open={isAIModalOpen}
        onClose={() => !aiLoading && setIsAIModalOpen(false)}
        title="AI-Powered Schedule Builder"
        subtitle={`Target: ${selectedShift} Shift • SY ${schoolYear}`}
        size="xl"
        footer={
          aiPreviewSchedules.length === 0 ? (
            <>
              <button onClick={() => setIsAIModalOpen(false)} disabled={aiLoading} className="btn-ghost">Cancel</button>
              <button onClick={handleGenerateAISchedules} disabled={aiLoading} className="btn-primary">
                {aiLoading ? 'Generating…' : 'Begin AI Schedule Generation'}
              </button>
            </>
          ) : (
            <>
              <button onClick={() => { setAiPreviewSchedules([]); setIsAIModalOpen(false); }} className="btn-ghost">Close</button>
              <button onClick={handleGenerateAISchedules} className="btn-ghost">Re-generate</button>
              <button onClick={handleSaveAISchedules} className="btn-success">Apply Generated Schedule</button>
            </>
          )
        }
      >
        {aiLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold text-slate-700">Analyzing teacher specializations &amp; resolving conflicts…</p>
          </div>
        ) : aiPreviewSchedules.length === 0 ? (
          <div className="space-y-4">
            {aiError && (
              <div className="p-3 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-700 font-medium">
                {aiError}
              </div>
            )}
            <div className="p-4 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-600 space-y-2">
              <p className="font-semibold text-slate-900">Conflict-Free Matrix Generation</p>
              <p>
                Automatically schedules required DepEd subjects across all sections in the {selectedShift} shift,
                matching faculty specializations and avoiding double-booked time slots.
              </p>
            </div>
          </div>
        ) : (
          <div className="border border-slate-200 rounded-md overflow-auto max-h-[55vh]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="p-2.5">Section</th>
                  <th className="p-2.5">Subject</th>
                  <th className="p-2.5">Assigned Teacher</th>
                  <th className="p-2.5">Time Slot</th>
                  <th className="p-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {aiPreviewSchedules.map((sch, idx) => {
                  const section = sections.find(s => s.id === sch.sectionId);
                  const conflict = checkRowConflict(sch, aiPreviewSchedules);
                  const teacherSubjs = section ? academicSubjects.filter(s => s.gradeLevel === section.gradeLevel).map(s => s.name) : [];
                  const shiftSlots =
                    selectedShift === Shift.AM
                      ? ['06:00AM-06:45AM', '06:45AM-07:30AM', '07:30AM-08:15AM', '08:15AM-09:00AM', '09:15AM-10:00AM', '10:00AM-10:45AM', '10:45AM-11:30AM', '11:30AM-12:15PM']
                      : ['01:00PM-01:45PM', '01:45PM-02:30PM', '02:30PM-03:15PM', '03:30PM-04:15PM', '04:15PM-05:00PM', '05:15PM-06:00PM', '06:00PM-06:45PM', '06:45PM-07:30PM'];

                  return (
                    <tr key={sch.id} className="hover:bg-slate-50">
                      <td className="p-2 font-semibold text-slate-900">{section?.name || 'Unknown'}</td>
                      <td className="p-2">
                        <select value={sch.subject} onChange={e => updatePreviewRow(idx, 'subject', e.target.value)} className="enterprise-input py-1">
                          {teacherSubjs.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        <select value={sch.teacherId} onChange={e => updatePreviewRow(idx, 'teacherId', e.target.value)} className="enterprise-input py-1">
                          <option value="">-- No Teacher --</option>
                          {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={`${formatToDisplayTime(sch.startTime)}-${formatToDisplayTime(sch.endTime)}`}
                          onChange={e => updatePreviewRow(idx, 'time', e.target.value)}
                          className="enterprise-input py-1"
                        >
                          {shiftSlots.map(slot => <option key={slot} value={slot}>{slot}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        {conflict ? (
                          <span title={conflict}><StatusBadge tone="red">Conflict</StatusBadge></span>
                        ) : (
                          <StatusBadge tone="green">OK</StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </EnterpriseModal>
    </div>
  );
};

export default SchedulePage;
