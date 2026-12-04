import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { Teacher, Section, Schedule, Shift, GradeLevel, getSubjectsByGradeLevel } from '../types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

const PREDEFINED_SLOT_CODES = [
  'PM-1-CDA', 'PM-1-CSP', 'PM-1-DAF', 'PM-1-RFP', 'PM-2-ACP', 'PM-2-GVC', 'PM-2-LGA', 'PM-2-WGD', 
  'PM-3-EMC', 'PM-3-JCL', 'PM-3-JRP', 'PM-3-ZFR', 'PM-K-GCA-1', 'PM-K-GCA-2', 'PM-K-JTT-1', 'PM-K-JTT-2',
  'AM-4-MBH', 'AM-4-HAB', 'AM-5-RCO', 'AM-5-MAA', 'AM-6-MCM', 'AM-6-JLC', 'AM-7-RMC', 'AM-7-VUC', 
  'AM-7-VCR', 'AM-7-CUG', 'AM-8-NSE', 'AM-8-PAD', 'AM-8-OER', 'AM-8-JSC', 'AM-9-GRN', 'AM-9-PML', 
  'AM-9-LYM', 'AM-10-RMC', 'AM-10-MPD', 'AM-10-SAA'
];

const AM_TIME_SLOTS = [
  '07:00AM-07:45AM', '07:45AM-08:30AM', '08:30AM-09:15AM', '09:15AM-09:30AM (RECESS)',
  '09:30AM-10:15AM', '10:15AM-11:00AM', '11:00AM-12:00PM (BREAK)', '12:00PM-12:45PM',
  '12:45PM-01:30PM', '01:30PM-02:15PM'
];

const PM_TIME_SLOTS = [
  '01:00PM-01:45PM', '01:45PM-02:30PM', '02:30PM-03:15PM', '03:15PM-03:30PM (RECESS)',
  '03:30PM-04:15PM', '04:15PM-05:00PM', '05:00PM-05:15PM (BREAK)', '05:15PM-06:00PM',
  '06:00PM-06:45PM', '06:45PM-07:30PM'
];

interface SchedulePageProps {
  setCurrentTab: (tab: string) => void;
  schoolYear: string;
}

const SchedulePage: React.FC<SchedulePageProps> = ({ setCurrentTab, schoolYear }) => {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [viewMode, setViewMode] = useState<'matrix' | 'manual' | 'teacher'>('matrix');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [selectedShift, setSelectedShift] = useState<Shift>(Shift.AM);
  const [editingCell, setEditingCell] = useState<{ sectionId: string, timeSlot: string } | null>(null);
  const [editValues, setEditValues] = useState({ subject: '', teacherId: '', time: '' });
  
  // Quick Add Section State
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [newSectionForm, setNewSectionForm] = useState({
    name: '',
    gradeLevel: GradeLevel.G7,
    shift: Shift.AM,
    room: ''
  });

  // AI Scheduler States
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreviewSchedules, setAiPreviewSchedules] = useState<Schedule[]>([]);

  // Manual Entry States
  const [manualForm, setManualForm] = useState({
    slotCode: '',
    period: '',
    time: '',
    subject: '',
    teacherId: ''
  });
  const [editingManualId, setEditingManualId] = useState<string | null>(null);
  const [editingManualValues, setEditingManualValues] = useState<any>({});
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchData();
  }, [schoolYear]);

  const fetchData = async () => {
    try {
      const [schData, secData, teachData] = await Promise.all([
        db.getSchedules(schoolYear),
        db.getSections(schoolYear),
        db.getTeachers()
      ]);
      setSchedules(schData);
      setSections(secData);
      setTeachers(teachData);
    } catch (error) {
      console.error('Failed to fetch scheduling data:', error);
    } finally {
      setLoading(false);
    }
  };

  const checkRowConflict = (sch: Schedule, allSchedules: Schedule[]) => {
    if (!sch.teacherId) return null;
    
    // Check overlap
    const conflict = allSchedules.find(other => 
      other.id !== sch.id &&
      other.teacherId === sch.teacherId &&
      other.startTime === sch.startTime &&
      other.endTime === sch.endTime
    );

    if (conflict) {
      const sectionName = sections.find(s => s.id === conflict.sectionId)?.name || 'another section';
      return `Teacher conflict: Already teaching ${conflict.subject} in ${sectionName}`;
    }

    // Check teacher availability
    const teacher = teachers.find(t => t.id === sch.teacherId);
    if (teacher && teacher.availability && teacher.availability.length > 0) {
      const timeToMins = (tStr: string) => {
        if (!tStr) return 0;
        const parts = tStr.split(':');
        return parseInt(parts[0] || '0') * 60 + parseInt(parts[1] || '0');
      };
      
      const startMins = timeToMins(sch.startTime);
      const endMins = timeToMins(sch.endTime);

      let isAvailable = false;
      for (const avail of teacher.availability) {
        const availStart = timeToMins(avail.startTime);
        const availEnd = timeToMins(avail.endTime);
        if (startMins >= availStart && endMins <= availEnd) {
          isAvailable = true;
          break;
        }
      }

      if (!isAvailable) {
        return `Availability conflict: Only available: ` + 
          teacher.availability.map(a => `${a.startTime}-${a.endTime}`).join(', ');
      }
    }

    return null;
  };

  const handleGenerateAISchedules = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const shiftSections = sections.filter(s => s.shift === selectedShift);
      if (shiftSections.length === 0) {
        throw new Error(`No sections registered for the ${selectedShift} shift. Add sections first.`);
      }

      const academicTimeSlots = selectedShift === Shift.AM
        ? ['06:00AM-06:45AM', '06:45AM-07:30AM', '07:30AM-08:15AM', '08:15AM-09:00AM', '09:15AM-10:00AM', '10:00AM-10:45AM', '10:45AM-11:30AM', '11:30AM-12:15PM']
        : ['01:00PM-01:45PM', '01:45PM-02:30PM', '02:30PM-03:15PM', '03:30PM-04:15PM', '04:15PM-05:00PM', '05:15PM-06:00PM', '06:00PM-06:45PM', '06:45PM-07:30PM'];

      const subjectsMap: Record<string, string[]> = {};
      Object.values(GradeLevel).forEach(gl => {
        subjectsMap[gl] = getSubjectsByGradeLevel(gl as GradeLevel).map(sub => sub.name);
      });

      const result = await db.generateAISchedules({
        teachers,
        sections: shiftSections,
        subjectsMap,
        timeSlots: academicTimeSlots,
        shift: selectedShift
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
        days: ['M', 'T', 'W', 'Th', 'F']
      }));

      setAiPreviewSchedules(processed);
    } catch (err: any) {
      console.error('Error generating AI schedule:', err);
      setAiError(err.message || 'An error occurred while generating the schedule. Verify your API configuration.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAISchedules = async () => {
    try {
      setAiLoading(true);
      const shiftSectionIds = sections.filter(s => s.shift === selectedShift).map(s => s.id);
      
      // Delete old schedules for these sections
      const schedulesToDelete = schedules.filter(s => shiftSectionIds.includes(s.sectionId));
      for (const s of schedulesToDelete) {
        await db.deleteSchedule(s.id);
      }

      const finalSchedules: Schedule[] = [...aiPreviewSchedules];

      // Inject standard recess and flag/breaks for each section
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
            days: ['M', 'T', 'W', 'Th', 'F']
          });
          finalSchedules.push({
            id: `ai-recess-${Date.now()}-${secIdx}`,
            sectionId: secId,
            subject: 'RECESS',
            teacherId: '',
            schoolYear,
            startTime: '09:00:00',
            endTime: '09:15:00',
            days: ['M', 'T', 'W', 'Th', 'F']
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
            days: ['M', 'T', 'W', 'Th', 'F']
          });
          finalSchedules.push({
            id: `ai-break-${Date.now()}-${secIdx}`,
            sectionId: secId,
            subject: 'BREAK',
            teacherId: '',
            schoolYear,
            startTime: '17:00:00',
            endTime: '17:15:00',
            days: ['M', 'T', 'W', 'Th', 'F']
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
      if (field === 'teacherId') {
        updated[idx].teacherId = value;
      } else if (field === 'subject') {
        updated[idx].subject = value.toUpperCase();
      } else if (field === 'time') {
        const timeParts = value.split('-');
        const fallback = selectedShift === Shift.PM ? 'PM' : 'AM';
        updated[idx].startTime = parseTimeToDBFormat(timeParts[0]?.trim(), fallback);
        updated[idx].endTime = parseTimeToDBFormat(timeParts[1]?.trim(), fallback);
      }
      return updated;
    });
  };
  const getGradeFromSlotCode = (code: string): string => {
    if (!code) return '';
    const parts = code.toUpperCase().split('-');
    if (code.toUpperCase().includes('-K-') || parts[1] === 'K') return GradeLevel.KINDER;
    // Try to find a numeric part
    const numPart = parts.find(p => !isNaN(parseInt(p)));
    if (numPart) return `Grade ${parseInt(numPart)}` as GradeLevel;
    if (parts[1]) return `Grade ${parts[1]}`;
    return '';
  };


  const gradeOrder = [GradeLevel.KINDER, GradeLevel.G1, GradeLevel.G2, GradeLevel.G3, GradeLevel.G4, GradeLevel.G5, GradeLevel.G6, GradeLevel.G7, GradeLevel.G8, GradeLevel.G9, GradeLevel.G10, GradeLevel.G11, GradeLevel.G12];
  
  const filteredSections = sections
    .filter(s => {
      const matchesShift = s.shift === selectedShift;
      const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                           s.gradeLevel.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesShift && matchesSearch;
    })
    .sort((a, b) => {
      const diff = gradeOrder.indexOf(a.gradeLevel) - gradeOrder.indexOf(b.gradeLevel);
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

  const formatToDisplayTime = (timeStr: string) => {
    if (!timeStr) return "";
    // If already in AM/PM format, return as is
    if (timeStr.includes('AM') || timeStr.includes('PM')) return timeStr;
    
    const [h, m] = timeStr.split(':');
    let hour = parseInt(h);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    hour = hour ? hour : 12;
    return `${hour.toString().padStart(2, '0')}:${m}${ampm}`;
  };

  // Derive unique time slots
  const timeSlots = useMemo(() => {
    const slots = new Set<string>();
    schedules.forEach(sch => {
      const sec = sections.find(s => s.id === sch.sectionId);
      if (sec && sec.shift === selectedShift) {
        const start = formatToDisplayTime(sch.startTime);
        const end = formatToDisplayTime(sch.endTime);
        slots.add(`${start}-${end}`);
      }
    });

    let sorted = Array.from(slots).sort((a, b) => a.localeCompare(b));
    
    if (sorted.length === 0) {
      return selectedShift === Shift.AM 
        ? ['05:30AM-06:00AM', '06:00AM-06:45AM', '06:45AM-07:30AM', '07:30AM-08:15AM', '08:15AM-09:00AM', '09:00AM-09:15AM', '09:15AM-10:00AM', '10:00AM-10:45AM', '10:45AM-11:30AM', '11:30AM-12:15PM']
        : ['12:30PM-01:15PM', '01:15PM-02:00PM', '02:00PM-02:45PM', '02:45PM-03:30PM', '03:30PM-03:45PM', '03:45PM-04:30PM', '04:30PM-05:15PM', '05:15PM-06:00PM'];
    }
    return sorted;
  }, [schedules, sections, selectedShift]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportPDF = () => {
    const doc = new jsPDF('landscape');
    doc.text(`${selectedShift} Matrix Schedule - ${schoolYear}`, 14, 15);
    autoTable(doc, { 
      html: '#schedule-matrix-table',
      startY: 20,
      styles: { fontSize: 7, cellPadding: 1, halign: 'center' },
      theme: 'grid'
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
      schoolYear: schoolYear,
      shift: newSectionForm.shift,
      adviserId: null,
      room: newSectionForm.room,
      capacity: 40,
      status: 'OK'
    };

    try {
      await db.saveSections([newSection]);
      setSections(prev => [...prev, newSection]);
      setIsAddingSection(false);
      setNewSectionForm({ name: '', gradeLevel: GradeLevel.G7, shift: Shift.AM, room: '' });
      setSelectedShift(newSection.shift); // Switch to the shift where the section was added
    } catch (err) {
      console.error("Failed to add section", err);
    }
  };

  const getCellData = (timeSlot: string, sectionId: string) => {
    const [startTime, endTime] = timeSlot.split('-');
    return schedules.find(s => {
      if (s.sectionId !== sectionId) return false;
      const sStart = formatToDisplayTime(s.startTime);
      const sEnd = formatToDisplayTime(s.endTime);
      return sStart === startTime && sEnd === endTime;
    });
  };

  const startEditing = (timeSlot: string, sectionId: string) => {
    const data = getCellData(timeSlot, sectionId);
    setEditValues({
      subject: data?.subject || '',
      teacherId: data?.teacherId || '',
      time: timeSlot
    });
    setEditingCell({ sectionId, timeSlot });
  };

  const parseTimeToDBFormat = (timeStr: string, fallbackShift?: 'AM' | 'PM') => {
    if (!timeStr) return '';
    let t = timeStr.trim().toUpperCase();
    
    // Check if AM/PM is present
    let isPM = t.includes('PM');
    let isAM = t.includes('AM');
    
    // If no AM/PM, use fallback if provided
    if (!isPM && !isAM && fallbackShift) {
      if (fallbackShift === 'PM') isPM = true;
      else isAM = true;
    }
    
    t = t.replace(/[A-Z]/g, '').trim();
    const parts = t.split(':');
    let h = parseInt(parts[0] || '0');
    let m = parts[1] || '00';
    if (isNaN(h)) return '';
    
    if (isPM && h !== 12) h += 12;
    if (isAM && h === 12) h = 0;
    
    return `${h.toString().padStart(2, '0')}:${m.padStart(2, '0')}:00`;
  };

  const saveCell = async () => {
    if (!editingCell) return;
    const { sectionId, timeSlot: originalTimeSlot } = editingCell;
    const { subject, teacherId, time } = editValues;
    
    // Handle different types of dashes (hyphen, en-dash, em-dash)
    const timeParts = time.split(/[-–—]/);
    const startTimeRaw = timeParts[0]?.trim();
    const endTimeRaw = timeParts[1]?.trim();
    
    const existing = getCellData(originalTimeSlot, sectionId);
    
    // Determine shift if only one part has it
    let fallback: 'AM' | 'PM' | undefined = undefined;
    if (time.toUpperCase().includes('PM')) fallback = 'PM';
    else if (time.toUpperCase().includes('AM')) fallback = 'AM';

    const startTime = parseTimeToDBFormat(startTimeRaw, fallback);
    const endTime = parseTimeToDBFormat(endTimeRaw, fallback);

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
      days: ['M', 'T', 'W', 'Th', 'F']
    };

    setSchedules(prev => {
      const filtered = prev.filter(s => s.id !== newSchedule.id && !(s.sectionId === sectionId && s.startTime === startTime && s.endTime === endTime));
      return [...filtered, newSchedule];
    });

    try {
      await db.saveSchedules([newSchedule]);
    } catch (e) {
      console.error("Failed to save schedule", e);
      fetchData();
    }
    setEditingCell(null);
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

  const handleSaveManualEntry = async (entryToSave?: any) => {
    const data = entryToSave || manualForm;
    if (!data.slotCode || !data.subject) return;

    let targetSection = sections.find(s => s.name === data.slotCode.toUpperCase());
    
    // Auto-create section if it doesn't exist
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
        schoolYear: schoolYear,
        shift: isPM ? Shift.PM : Shift.AM,
        adviserId: data.teacherId || null,
        room: '',
        capacity: 40,
        status: 'OK'
      };
      try {
        await db.saveSections([newSec]);
        setSections(prev => [...prev, newSec]);
        targetSection = newSec;
      } catch (e) {
        console.error("Failed to create virtual section", e);
        return;
      }
    } else if (data.period && targetSection.gradeLevel !== data.period) {
      // Update existing section's grade level if explicitly changed
      const updatedSec = { ...targetSection, gradeLevel: data.period as GradeLevel };
      try {
        await db.saveSections([updatedSec]);
        setSections(prev => prev.map(s => s.id === updatedSec.id ? updatedSec : s));
        targetSection = updatedSec;
      } catch (e) {
        console.error("Failed to update section grade", e);
      }
    }

    let start = '', end = '';
    if (data.time) {
      // Handle different types of dashes
      const timeParts = data.time.split(/[-–—]/);
      const startRaw = timeParts[0]?.trim();
      const endRaw = timeParts[1]?.trim();
      
      // Determine shift if only one part has it
      let fallback: 'AM' | 'PM' | undefined = undefined;
      if (data.time.toUpperCase().includes('PM')) fallback = 'PM';
      else if (data.time.toUpperCase().includes('AM')) fallback = 'AM';

      start = parseTimeToDBFormat(startRaw, fallback);
      end = parseTimeToDBFormat(endRaw, fallback);
    }

    const newSchedule: Schedule = {
      id: data.id || `new-${Date.now()}`,
      sectionId: targetSection.id,
      subject: data.subject.toUpperCase(),
      teacherId: data.teacherId || '',
      schoolYear: schoolYear,
      startTime: start,
      endTime: end,
      days: ['M', 'T', 'W', 'Th', 'F']
    };

    try {
      await db.saveSchedules([newSchedule]);
      if (data.id) {
        setSchedules(prev => prev.map(s => s.id === data.id ? newSchedule : s));
        setEditingManualId(null);
      } else {
        setSchedules(prev => [...prev, newSchedule]);
        setManualForm({ slotCode: '', period: '', time: '', subject: '', teacherId: '' });
      }
    } catch (e) {
      console.error("Failed to save schedule", e);
      fetchData();
    }
  };

  const handleDeleteManual = async (id: string) => {
    if(!window.confirm("Are you sure you want to delete this schedule entry?")) return;
    try {
      await db.deleteSchedule(id);
      setSchedules(prev => prev.filter(s => s.id !== id));
    } catch(e) {
      console.error("Failed to delete", e);
    }
  };

  const manualList = useMemo(() => {
    let filtered = schedules;
    if (manualForm.teacherId) {
      filtered = schedules.filter(s => s.teacherId === manualForm.teacherId);
    }

    return filtered.map(sch => {
      const sec = sections.find(s => s.id === sch.sectionId);
      return {
        id: sch.id,
        slotCode: sec?.name || '',
        period: sec?.gradeLevel || '',
        time: `${formatToDisplayTime(sch.startTime)}${sch.endTime ? '-' + formatToDisplayTime(sch.endTime) : ''}`,
        subject: sch.subject,
        teacherId: sch.teacherId || '',
      };
    }).sort((a, b) => a.slotCode.localeCompare(b.slotCode) || a.time.localeCompare(b.time));
  }, [schedules, sections, manualForm.teacherId]);

  const getTeacherName = (id: string) => {
    const t = teachers.find(t => t.id === id);
    if (!t) return '';
    return t.lastName?.toUpperCase() || t.name.split(' ').pop()?.toUpperCase() || t.name.toUpperCase();
  };

  const getSubjectColor = (subject: string) => {
    if (!subject) return 'bg-transparent';
    const sub = subject.toUpperCase();
    if (sub.includes('RECESS')) return 'bg-yellow-50';
    if (sub.includes('MATH')) return 'bg-blue-50';
    if (sub.includes('SCIENCE')) return 'bg-green-50';
    if (sub.includes('ENGLISH')) return 'bg-indigo-50';
    if (sub.includes('FILIPINO')) return 'bg-orange-50';
    if (sub.includes('MAPEH')) return 'bg-pink-50';
    if (sub.includes('AP')) return 'bg-red-50';
    if (sub.includes('TLE')) return 'bg-emerald-50';
    return 'bg-gray-50';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 no-print bg-white p-8 rounded-[2rem] border border-gray-100 shadow-xl shadow-gray-200/50">
        <div className="flex items-center space-x-5">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-200">
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
          </div>
          <div>
            <h2 className="text-2xl font-black text-gray-900 tracking-tight italic">Master Schedule Matrix</h2>
            <p className="text-xs font-bold text-gray-400 uppercase tracking-[0.2em] mt-1 flex items-center">
              <span className="w-2 h-2 bg-emerald-500 rounded-full mr-2 animate-pulse"></span>
              Live Shift Configuration
            </p>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex bg-gray-100 p-1.5 rounded-2xl border border-gray-200">
            <button 
              onClick={() => setViewMode('matrix')}
              className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${viewMode === 'matrix' ? 'bg-white text-indigo-600 shadow-md' : 'text-gray-400 hover:text-gray-600'}`}
            >Matrix View</button>
            <button 
              onClick={() => setViewMode('manual')}
              className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${viewMode === 'manual' ? 'bg-white text-indigo-600 shadow-md' : 'text-gray-400 hover:text-gray-600'}`}
            >Manual Entry</button>
            <button 
              onClick={() => setViewMode('teacher')}
              className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${viewMode === 'teacher' ? 'bg-white text-indigo-600 shadow-md' : 'text-gray-400 hover:text-gray-600'}`}
            >Teacher's Load</button>
          </div>

          <div className="h-10 w-px bg-gray-200 mx-2 hidden lg:block"></div>

          {viewMode === 'matrix' && (
            <div className="flex bg-gray-100 p-1.5 rounded-2xl border border-gray-200">
              <button 
                onClick={() => setSelectedShift(Shift.AM)}
                className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${selectedShift === Shift.AM ? 'bg-white text-indigo-600 shadow-md' : 'text-gray-400 hover:text-gray-600'}`}
              >AM Shift</button>
              <button 
                onClick={() => setSelectedShift(Shift.PM)}
                className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${selectedShift === Shift.PM ? 'bg-white text-indigo-600 shadow-md' : 'text-gray-400 hover:text-gray-600'}`}
              >PM Shift</button>
            </div>
          )}

          {viewMode === 'teacher' && (
            <div className="flex items-center gap-3 bg-gray-100 p-1.5 rounded-2xl border border-gray-200">
              <span className="text-[10px] font-black uppercase text-gray-400 ml-3">Select Teacher:</span>
              <select 
                className="bg-white border-2 border-gray-100 rounded-xl px-4 py-2 text-xs font-black outline-none focus:border-indigo-500 min-w-[200px]"
                value={selectedTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
              >
                <option value="">-- ALL TEACHERS --</option>
                {teachers.sort((a,b) => a.name.localeCompare(b.name)).map(t => (
                  <option key={t.id} value={t.id}>{t.name.toUpperCase()}</option>
                ))}
              </select>
            </div>
          )}

          <div className="h-10 w-px bg-gray-200 mx-2 hidden lg:block"></div>

          <div className="relative">
            <input
              type="text"
              placeholder="Search section or grade..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-3 bg-gray-50 border-2 border-gray-100 rounded-2xl text-xs font-bold focus:border-indigo-500 outline-none transition-all w-64"
            />
            <svg className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          <div className="h-10 w-px bg-gray-200 mx-2 hidden lg:block"></div>

          <button
            onClick={() => setIsAddingSection(true)}
            className="bg-emerald-500 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center space-x-3 hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-200 active:scale-95 group"
          >
            <svg className="w-5 h-5 group-hover:rotate-90 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" /></svg>
            <span>Add Section</span>
          </button>

          <button
            onClick={() => setCurrentTab('import')}
            className="bg-white text-gray-700 border border-gray-200 px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center space-x-3 hover:bg-gray-50 transition-all shadow-sm active:scale-95 group"
          >
            <svg className="w-5 h-5 text-blue-600 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
            <span>Import</span>
          </button>

          <button
            onClick={() => {
              setIsAIModalOpen(true);
              setAiPreviewSchedules([]);
              setAiError(null);
            }}
            className="bg-gradient-to-br from-indigo-500 to-purple-600 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center space-x-3 hover:from-indigo-600 hover:to-purple-700 transition-all shadow-lg shadow-indigo-200 active:scale-95 group"
          >
            <svg className="w-5 h-5 text-yellow-300 animate-pulse" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" /></svg>
            <span>AI Generator</span>
          </button>

          <div className="flex gap-2">
            <button
              onClick={handlePrint}
              title="Print"
              className="bg-gray-900 text-white px-4 py-3 rounded-2xl font-black text-xs hover:bg-black transition-all shadow-xl active:scale-95 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
              <span className="hidden xl:inline">Print</span>
            </button>
            <button
              onClick={handleExportPDF}
              title="Save as PDF"
              className="bg-red-500 text-white px-4 py-3 rounded-2xl font-black text-xs hover:bg-red-600 transition-all shadow-xl active:scale-95 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>
              <span className="hidden xl:inline">PDF</span>
            </button>
            <button
              onClick={handleExportExcel}
              title="Save as Excel"
              className="bg-emerald-600 text-white px-4 py-3 rounded-2xl font-black text-xs hover:bg-emerald-700 transition-all shadow-xl active:scale-95 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <span className="hidden xl:inline">Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* QUICK ADD SECTION MODAL */}
      {isAddingSection && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-300 border border-gray-100">
            <div className="p-8 bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
              <h3 className="text-xl font-black italic tracking-tight">Create New Section</h3>
              <p className="text-[10px] font-bold uppercase tracking-widest opacity-80 mt-1">Directly assign to {selectedShift} Matrix</p>
            </div>
            <div className="p-8 space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Section Name</label>
                <input 
                  type="text" 
                  placeholder="e.g., PATIENCE"
                  className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-4 text-sm font-bold focus:border-emerald-500 focus:bg-white outline-none transition-all"
                  value={newSectionForm.name}
                  onChange={(e) => setNewSectionForm(prev => ({ ...prev, name: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Grade Level</label>
                  <select 
                    className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-4 text-sm font-bold focus:border-emerald-500 focus:bg-white outline-none transition-all appearance-none"
                    value={newSectionForm.gradeLevel}
                    onChange={(e) => setNewSectionForm(prev => ({ ...prev, gradeLevel: e.target.value as GradeLevel }))}
                  >
                    {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Shift</label>
                  <select 
                    className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl p-4 text-sm font-bold focus:border-emerald-500 focus:bg-white outline-none transition-all appearance-none"
                    value={newSectionForm.shift}
                    onChange={(e) => setNewSectionForm(prev => ({ ...prev, shift: e.target.value as Shift }))}
                  >
                    <option value={Shift.AM}>AM Shift</option>
                    <option value={Shift.PM}>PM Shift</option>
                  </select>
                </div>
              </div>
              <div className="pt-4 flex gap-3">
                <button 
                  onClick={handleQuickAddSection}
                  className="flex-1 bg-emerald-500 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-emerald-100 hover:bg-emerald-600 transition-all active:scale-95"
                >Register Section</button>
                <button 
                  onClick={() => setIsAddingSection(false)}
                  className="px-6 bg-gray-100 text-gray-500 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all active:scale-95"
                >Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI GENERATOR MODAL */}
      {isAIModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm animate-in fade-in duration-300 no-print">
          <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden animate-in zoom-in-95 duration-300 border border-gray-100 flex flex-col">
            <div className="p-8 bg-gradient-to-br from-indigo-500 via-purple-500 to-indigo-600 text-white flex justify-between items-center flex-shrink-0">
              <div>
                <h3 className="text-xl font-black italic tracking-tight flex items-center gap-2">
                  <svg className="w-6 h-6 text-yellow-300" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" /></svg>
                  AI-Powered Schedule Builder
                </h3>
                <p className="text-[10px] font-bold uppercase tracking-widest opacity-80 mt-1">Automatically resolve conflicts and match specializations</p>
              </div>
              <button 
                onClick={() => setIsAIModalOpen(false)} 
                disabled={aiLoading}
                className="text-white hover:text-gray-200 transition-colors disabled:opacity-50"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-8 flex-1 overflow-y-auto space-y-6">
              {aiLoading ? (
                <div className="flex flex-col items-center justify-center py-16 space-y-4">
                  <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-indigo-600"></div>
                  <div className="text-center">
                    <p className="font-black text-gray-700 italic">Gemini AI is designing your schedule...</p>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">Analyzing specializations & matching time slots</p>
                  </div>
                </div>
              ) : aiPreviewSchedules.length === 0 ? (
                <div className="space-y-6 py-6">
                  {aiError && (
                    <div className="bg-red-50 border-2 border-red-100 rounded-2xl p-5 text-red-700 space-y-1">
                      <p className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                        Generation Failed
                      </p>
                      <p className="text-xs font-bold">{aiError}</p>
                    </div>
                  )}

                  <div className="bg-indigo-50/50 border border-indigo-100 rounded-[2rem] p-8 text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-indigo-100 flex items-center justify-center text-indigo-600 mx-auto">
                      <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                    </div>
                    <div className="max-w-md mx-auto">
                      <h4 className="text-md font-black text-gray-800 uppercase tracking-wide">Generate conflict-free matrix</h4>
                      <p className="text-xs text-gray-500 mt-2 font-medium">
                        This tool will automatically create a schedule for the selected shift using the Gemini AI model. It will schedule required academic subjects, match teachers to their fields of expertise, and assign advisers to their advisory sections.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-6 bg-gray-50 p-6 rounded-2xl border border-gray-100">
                    <div>
                      <span className="text-[10px] font-black uppercase text-gray-400">Target Shift</span>
                      <p className="text-sm font-black text-gray-800 mt-1 uppercase italic">{selectedShift} Shift Matrix</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase text-gray-400">School Year</span>
                      <p className="text-sm font-black text-gray-800 mt-1 uppercase italic">S.Y. {schoolYear}</p>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <button
                      onClick={handleGenerateAISchedules}
                      className="flex-1 bg-indigo-600 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition-all active:scale-95 shadow-lg shadow-indigo-100"
                    >
                      Begin AI Schedule Generation
                    </button>
                    <button
                      onClick={() => setIsAIModalOpen(false)}
                      className="px-8 bg-gray-100 text-gray-500 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all active:scale-95"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 flex flex-col h-[50vh]">
                  <div className="bg-emerald-50 border-2 border-emerald-100 rounded-2xl p-5 text-emerald-800 space-y-1 flex-shrink-0">
                    <p className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                      <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-ping"></span>
                      Proposal Ready for Review
                    </p>
                    <p className="text-[11px] font-bold">AI successfully designed the schedule. You can edit any field below to fine-tune assignments.</p>
                  </div>

                  <div className="border border-gray-100 rounded-2xl overflow-y-auto flex-1 shadow-sm">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100 text-gray-400 font-black uppercase text-[10px] tracking-wider sticky top-0 z-10">
                          <th className="p-4">Section</th>
                          <th className="p-4">Subject</th>
                          <th className="p-4">Assigned Teacher</th>
                          <th className="p-4">Time Slot</th>
                          <th className="p-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {aiPreviewSchedules.map((sch, idx) => {
                          const section = sections.find(s => s.id === sch.sectionId);
                          const conflict = checkRowConflict(sch, aiPreviewSchedules);
                          const teacherSubjs = section ? getSubjectsByGradeLevel(section.gradeLevel as GradeLevel).map(s => s.name) : [];
                          
                          const shiftSlots = selectedShift === Shift.AM
                            ? ['06:00AM-06:45AM', '06:45AM-07:30AM', '07:30AM-08:15AM', '08:15AM-09:00AM', '09:15AM-10:00AM', '10:00AM-10:45AM', '10:45AM-11:30AM', '11:30AM-12:15PM']
                            : ['01:00PM-01:45PM', '01:45PM-02:30PM', '02:30PM-03:15PM', '03:30PM-04:15PM', '04:15PM-05:00PM', '05:15PM-06:00PM', '06:00PM-06:45PM', '06:45PM-07:30PM'];

                          return (
                            <tr key={sch.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="p-4 font-bold text-gray-900 uppercase">{section?.name || 'Unknown'}</td>
                              <td className="p-4">
                                <select
                                  value={sch.subject}
                                  onChange={(e) => updatePreviewRow(idx, 'subject', e.target.value)}
                                  className="bg-transparent border-0 hover:bg-gray-100 p-1.5 rounded-lg outline-none font-bold text-gray-800"
                                >
                                  {teacherSubjs.map(sub => (
                                    <option key={sub} value={sub}>{sub}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-4">
                                <select
                                  value={sch.teacherId}
                                  onChange={(e) => updatePreviewRow(idx, 'teacherId', e.target.value)}
                                  className="bg-transparent border-0 hover:bg-gray-100 p-1.5 rounded-lg outline-none font-bold text-gray-800"
                                >
                                  <option value="">-- No Teacher --</option>
                                  {teachers.map(t => (
                                    <option key={t.id} value={t.id}>{t.name}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-4">
                                <select
                                  value={`${formatToDisplayTime(sch.startTime)}-${formatToDisplayTime(sch.endTime)}`}
                                  onChange={(e) => updatePreviewRow(idx, 'time', e.target.value)}
                                  className="bg-transparent border-0 hover:bg-gray-100 p-1.5 rounded-lg outline-none font-bold text-gray-800"
                                >
                                  {shiftSlots.map(slot => (
                                    <option key={slot} value={slot}>{slot}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-4">
                                {conflict ? (
                                  <span className="text-[10px] font-black text-red-500 bg-red-50 px-2.5 py-1.5 rounded-full inline-block cursor-help" title={conflict}>
                                    CONFLICT
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 px-2.5 py-1.5 rounded-full inline-block">
                                    OK
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex gap-4 flex-shrink-0 pt-4 border-t border-gray-100">
                    <button
                      onClick={handleSaveAISchedules}
                      className="flex-1 bg-emerald-500 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-emerald-600 transition-all active:scale-95 shadow-lg shadow-emerald-100"
                    >
                      Apply Generated Schedule
                    </button>
                    <button
                      onClick={handleGenerateAISchedules}
                      className="px-8 bg-indigo-50 text-indigo-600 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-100 transition-all active:scale-95"
                    >
                      Re-generate
                    </button>
                    <button
                      onClick={() => {
                        setAiPreviewSchedules([]);
                        setIsAIModalOpen(false);
                      }}
                      className="px-8 bg-gray-100 text-gray-500 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-200 transition-all active:scale-95"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {viewMode === 'teacher' ? (
        <div className="bg-white border border-gray-100 rounded-[2.5rem] shadow-2xl shadow-gray-200/50 overflow-hidden">
          <div className="p-8 border-b-2 border-gray-50 bg-gray-50/50 no-print flex justify-between items-center">
            <div>
              <h3 className="text-lg font-black text-gray-900 tracking-tight">Individual Teaching Load</h3>
              <p className="text-xs text-gray-500 font-bold mt-1">Review and print personalized schedules for faculty members.</p>
            </div>
            <button 
              onClick={() => window.print()}
              className="bg-indigo-600 text-white px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all active:scale-95"
            >Print Current Load</button>
          </div>

          <div className="p-8">
            {teachers
              .filter(t => !selectedTeacherId || t.id === selectedTeacherId)
              .filter(t => schedules.some(s => s.teacherId === t.id))
              .map(teacher => (
                <div key={teacher.id} className="mb-12 last:mb-0 print:break-after-page">
                  <div className="flex items-center justify-between mb-6 border-b-4 border-indigo-600 pb-4">
                    <div>
                      <h4 className="text-2xl font-black text-gray-900 uppercase italic">{teacher.name}</h4>
                      <p className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.3em] mt-1">{teacher.learningAreas || 'FACULTY'}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">S.Y. {schoolYear}</p>
                      <p className="text-lg font-black text-gray-900 italic uppercase">Official Teaching Load</p>
                    </div>
                  </div>

                  <table className="w-full border-collapse border-2 border-gray-900 text-xs text-center uppercase">
                    <thead>
                      <tr className="bg-gray-100">
                        <th className="p-4 border-2 border-gray-900 font-black tracking-widest w-1/4">TIME RANGE</th>
                        <th className="p-4 border-2 border-gray-900 font-black tracking-widest w-1/5">SECTION</th>
                        <th className="p-4 border-2 border-gray-900 font-black tracking-widest w-1/4">SUBJECT</th>
                        <th className="p-4 border-2 border-gray-900 font-black tracking-widest w-1/10">ROOM</th>
                        <th className="p-4 border-2 border-gray-900 font-black tracking-widest w-20 no-print">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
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
                            <tr key={sch.id} className="hover:bg-gray-50 transition-colors">
                              {isEditing ? (
                                <>
                                  <td className="p-2 border-2 border-gray-900">
                                    <input 
                                      type="text" 
                                      list="time-slots-suggestions"
                                      value={editingManualValues.time} 
                                      onChange={e => setEditingManualValues(p => ({...p, time: e.target.value}))} 
                                      className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center" 
                                    />
                                  </td>
                                  <td className="p-2 border-2 border-gray-900">
                                    <input 
                                      type="text" 
                                      value={editingManualValues.slotCode} 
                                      onChange={e => {
                                        const val = e.target.value.toUpperCase();
                                        const inferredGrade = getGradeFromSlotCode(val);
                                        setEditingManualValues(p => ({
                                          ...p, 
                                          slotCode: val,
                                          period: Object.values(GradeLevel).includes(inferredGrade as any) ? inferredGrade : p.period
                                        }));
                                      }} 
                                      className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center" 
                                    />
                                  </td>
                                  <td className="p-2 border-2 border-gray-900">
                                    <input 
                                      type="text" 
                                      value={editingManualValues.subject} 
                                      onChange={e => setEditingManualValues(p => ({...p, subject: e.target.value}))} 
                                      className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center" 
                                    />
                                  </td>
                                  <td className="p-2 border-2 border-gray-900 font-bold text-gray-500 text-[10px]">
                                    {sec?.room || '---'}
                                  </td>
                                  <td className="p-2 border-2 border-gray-900 no-print">
                                    <div className="flex items-center justify-center gap-2">
                                      <button onClick={() => handleSaveManualEntry(editingManualValues)} className="text-emerald-600 hover:text-emerald-700 font-black text-[10px] p-2 bg-emerald-50 rounded-lg">SAVE</button>
                                      <button onClick={() => setEditingManualId(null)} className="text-gray-500 hover:text-gray-700 font-black text-[10px] p-2 bg-gray-100 rounded-lg">CANCEL</button>
                                    </div>
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="p-4 border-2 border-gray-900 font-black text-gray-900">
                                    {formatToDisplayTime(sch.startTime)} - {formatToDisplayTime(sch.endTime)}
                                  </td>
                                  <td className="p-4 border-2 border-gray-900 font-bold text-gray-700">
                                    {sec?.name || '---'}
                                  </td>
                                  <td className="p-4 border-2 border-gray-900 font-black text-indigo-600 bg-indigo-50/30">
                                    {sch.subject}
                                  </td>
                                  <td className="p-4 border-2 border-gray-900 font-bold text-gray-600">
                                    {sec?.room || '---'}
                                  </td>
                                  <td className="p-4 border-2 border-gray-900 no-print">
                                    <div className="flex items-center justify-center gap-2">
                                      <button 
                                        onClick={() => {
                                          setEditingManualId(row.id);
                                          setEditingManualValues({...row});
                                        }} 
                                        className="text-blue-500 hover:text-blue-700 p-2 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                                      >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                                      </button>
                                      <button 
                                        onClick={() => handleDeleteManual(row.id)}
                                        className="text-red-500 hover:text-red-700 p-2 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                                      >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                      </button>
                                    </div>
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  
                  <div className="mt-8 grid grid-cols-2 gap-12 no-screen print:grid">
                    <div className="border-t-2 border-gray-900 pt-4 text-center">
                      <p className="text-[10px] font-black uppercase">Teacher's Signature</p>
                    </div>
                    <div className="border-t-2 border-gray-900 pt-4 text-center">
                      <p className="text-[10px] font-black uppercase">School Head / Principal</p>
                    </div>
                  </div>
                </div>
              ))}
              
              {(!selectedTeacherId && schedules.filter(s => s.teacherId).length === 0) && (
                <div className="p-20 text-center text-gray-400 font-black italic uppercase tracking-[0.5em]">
                  NO TEACHING LOADS ASSIGNED YET
                </div>
              )}
          </div>
        </div>
      ) : viewMode === 'manual' ? (
        <div className="bg-white border border-gray-100 rounded-[2.5rem] shadow-2xl shadow-gray-200/50 overflow-hidden">
          <div className="p-8 border-b-2 border-gray-50 bg-gray-50/50">
            <h3 className="text-lg font-black text-gray-900 tracking-tight mb-6">Add New Schedule Entry</h3>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Slot Code (Section)</label>
                <input 
                  type="text" 
                  list="predefined-slots"
                  placeholder="e.g. PM-1-CDA"
                  className="w-full bg-white border-2 border-gray-200 rounded-2xl p-3 text-sm font-bold focus:border-indigo-500 outline-none transition-all uppercase mt-1"
                  value={manualForm.slotCode}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    const inferredGrade = getGradeFromSlotCode(val);
                    setManualForm(prev => ({ 
                      ...prev, 
                      slotCode: val,
                      period: Object.values(GradeLevel).includes(inferredGrade as any) ? inferredGrade : prev.period 
                    }));
                  }}
                />
                <datalist id="predefined-slots">
                  {PREDEFINED_SLOT_CODES.map(code => <option key={code} value={code} />)}
                </datalist>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Period (Grade)</label>
                <select 
                  className="w-full bg-white border-2 border-gray-200 rounded-2xl p-3 text-sm font-bold focus:border-indigo-500 outline-none transition-all mt-1 appearance-none"
                  value={manualForm.period}
                  onChange={(e) => {
                    const val = e.target.value;
                    setManualForm(prev => ({
                      ...prev,
                      period: val,
                      slotCode: updateSlotCodeWithGrade(prev.slotCode, val)
                    }));
                  }}
                >
                  <option value="">Auto-detect</option>
                  {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Time Range</label>
                <input 
                  type="text" 
                  list="time-slots-suggestions"
                  placeholder="1:00PM-2:00PM"
                  className="w-full bg-white border-2 border-gray-200 rounded-2xl p-3 text-sm font-bold focus:border-indigo-500 outline-none transition-all uppercase mt-1"
                  value={manualForm.time}
                  onChange={(e) => setManualForm(prev => ({ ...prev, time: e.target.value }))}
                />
                <datalist id="time-slots-suggestions">
                  {(selectedShift === Shift.AM ? AM_TIME_SLOTS : PM_TIME_SLOTS).map(slot => (
                    <option key={slot} value={slot.split(' (')[0]} label={slot} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Subject</label>
                <input 
                  type="text" 
                  placeholder="MATHEMATICS"
                  className="w-full bg-white border-2 border-gray-200 rounded-2xl p-3 text-sm font-bold focus:border-indigo-500 outline-none transition-all uppercase mt-1"
                  value={manualForm.subject}
                  onChange={(e) => setManualForm(prev => ({ ...prev, subject: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Teacher</label>
                <select 
                  className="w-full bg-white border-2 border-gray-200 rounded-2xl p-3 text-sm font-bold focus:border-indigo-500 outline-none transition-all mt-1"
                  value={manualForm.teacherId}
                  onChange={(e) => setManualForm(prev => ({ ...prev, teacherId: e.target.value }))}
                >
                  <option value="">-- NO TEACHER --</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="md:col-span-5 flex justify-end mt-2">
                <button 
                  onClick={() => handleSaveManualEntry()}
                  disabled={!manualForm.slotCode || !manualForm.subject}
                  className="bg-indigo-600 text-white px-8 py-3 rounded-xl font-black text-xs uppercase tracking-widest shadow-lg shadow-indigo-200 hover:bg-indigo-700 active:scale-95 disabled:opacity-50 transition-all"
                >Add Manual Entry</button>
              </div>
            </div>

            {/* Teacher Schedule Preview */}
            {manualForm.teacherId && (
              <div className="mt-8 pt-8 border-t border-gray-100">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-xs font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                    <span className="w-2 h-2 bg-indigo-600 rounded-full animate-pulse"></span>
                    Current Load for {teachers.find(t => t.id === manualForm.teacherId)?.name}
                  </h4>
                  <span className="text-[10px] font-black text-gray-400 bg-gray-100 px-3 py-1 rounded-full uppercase">
                    {schedules.filter(s => s.teacherId === manualForm.teacherId).length} Units Assigned
                  </span>
                </div>
                <div className="flex flex-wrap gap-3">
                  {schedules
                    .filter(s => s.teacherId === manualForm.teacherId)
                    .sort((a,b) => a.startTime.localeCompare(b.startTime))
                    .map(sch => {
                      const sec = sections.find(s => s.id === sch.sectionId);
                      return (
                        <div key={sch.id} className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-4 min-w-[200px] flex flex-col gap-1 shadow-sm">
                          <span className="text-[10px] font-black text-indigo-600">{formatToDisplayTime(sch.startTime)} - {formatToDisplayTime(sch.endTime)}</span>
                          <span className="text-xs font-black text-gray-900 uppercase">{sch.subject}</span>
                          <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">{sec?.name || 'Unknown Section'}</span>
                        </div>
                      );
                    })}
                  {schedules.filter(s => s.teacherId === manualForm.teacherId).length === 0 && (
                    <div className="text-xs font-bold text-gray-400 italic py-4">No schedules assigned to this teacher yet.</div>
                  )}
                </div>
              </div>
            )}
          </div>
          
          <div className="overflow-x-auto custom-scrollbar p-6">
            <table className="w-full border-collapse border-2 border-gray-900 text-xs text-center uppercase">
              <thead>
                <tr className="bg-gray-900 text-white">
                  <th className="p-3 font-black tracking-widest border border-gray-900">Slot Code</th>
                  <th className="p-3 font-black tracking-widest border border-gray-900">Period</th>
                  <th className="p-3 font-black tracking-widest border border-gray-900">Time</th>
                  <th className="p-3 font-black tracking-widest border border-gray-900">Subject</th>
                  <th className="p-3 font-black tracking-widest border border-gray-900">Teacher</th>
                  <th className="p-3 font-black tracking-widest border border-gray-900 w-24">Actions</th>
                </tr>
              </thead>
              <tbody>
                {manualList.map((row) => (
                  <tr key={row.id} className="hover:bg-indigo-50/30 transition-colors">
                    {editingManualId === row.id ? (
                      <>
                        <td className="p-2 border border-gray-900">
                          <input type="text" value={editingManualValues.slotCode} onChange={e => {
                            const val = e.target.value.toUpperCase();
                            const inferredGrade = getGradeFromSlotCode(val);
                            setEditingManualValues(p => ({
                              ...p, 
                              slotCode: val,
                              period: Object.values(GradeLevel).includes(inferredGrade as any) ? inferredGrade : p.period
                            }));
                          }} className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center" />
                        </td>
                        <td className="p-2 border border-gray-900">
                          <select value={editingManualValues.period} onChange={e => {
                            const val = e.target.value;
                            setEditingManualValues(p => ({
                              ...p,
                              period: val,
                              slotCode: updateSlotCodeWithGrade(p.slotCode, val)
                            }));
                          }} className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center">
                            <option value="">Auto</option>
                            {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
                          </select>
                        </td>
                        <td className="p-2 border border-gray-900">
                          <input 
                            type="text" 
                            list="time-slots-suggestions"
                            value={editingManualValues.time} 
                            onChange={e => setEditingManualValues(p => ({...p, time: e.target.value}))} 
                            className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center" 
                          />
                        </td>
                        <td className="p-2 border border-gray-900">
                          <input type="text" value={editingManualValues.subject} onChange={e => setEditingManualValues(p => ({...p, subject: e.target.value}))} className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center" />
                        </td>
                        <td className="p-2 border border-gray-900">
                          <select value={editingManualValues.teacherId} onChange={e => setEditingManualValues(p => ({...p, teacherId: e.target.value}))} className="w-full p-2 border-2 border-gray-200 rounded-lg text-xs font-bold uppercase text-center">
                            <option value="">--</option>
                            {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </td>
                        <td className="p-2 border border-gray-900">
                          <div className="flex items-center justify-center gap-2">
                            <button onClick={() => handleSaveManualEntry(editingManualValues)} className="text-emerald-600 hover:text-emerald-700 font-black text-[10px] p-2 bg-emerald-50 rounded-lg">SAVE</button>
                            <button onClick={() => setEditingManualId(null)} className="text-gray-500 hover:text-gray-700 font-black text-[10px] p-2 bg-gray-100 rounded-lg">CANCEL</button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="p-3 border border-gray-900 font-black text-gray-900">{row.slotCode}</td>
                        <td className="p-3 border border-gray-900 font-bold text-gray-600">{row.period}</td>
                        <td className="p-3 border border-gray-900 font-bold text-gray-600">{row.time}</td>
                        <td className="p-3 border border-gray-900 font-black text-indigo-600">{row.subject}</td>
                        <td className="p-3 border border-gray-900 font-bold text-gray-600">{getTeacherName(row.teacherId)}</td>
                        <td className="p-3 border border-gray-900">
                          <div className="flex items-center justify-center gap-2">
                            <button 
                              onClick={() => {
                                setEditingManualId(row.id);
                                setEditingManualValues({...row});
                              }} 
                              className="text-blue-500 hover:text-blue-700 p-1 bg-blue-50 hover:bg-blue-100 rounded transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            </button>
                            <button 
                              onClick={() => handleDeleteManual(row.id)}
                              className="text-red-500 hover:text-red-700 p-1 bg-red-50 hover:bg-red-100 rounded transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                {manualList.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-10 text-gray-400 font-black italic tracking-widest">NO MANUAL ENTRIES FOUND</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-gray-100 rounded-[2.5rem] shadow-2xl shadow-gray-200/50 overflow-hidden print:shadow-none print:border-none print:rounded-none">
        <div className="overflow-x-auto custom-scrollbar p-6 lg:p-10 print:p-0">
          <table id="schedule-matrix-table" className="w-max min-w-full border-collapse border-2 border-gray-900 text-[10px] sm:text-xs text-center uppercase tracking-wider bg-white">
            <thead>
              {/* SHIFT TITLE ROW */}
              <tr className="bg-gray-900 text-white">
                <th colSpan={filteredSections.length + 1} className="border border-gray-900 p-4 font-black text-lg tracking-[0.3em] italic">
                  {selectedShift} OPERATIONAL MATRIX
                </th>
              </tr>
              
              {/* GRADE LEVEL HEADER ROW */}
              <tr>
                <th className="border-2 border-gray-900 p-3 bg-gray-50 w-32 min-w-[120px] font-black text-indigo-600 sticky left-0 z-20">LEVEL</th>
                {groupedSections.map((group, i) => (
                  <th key={`${group.grade}-${i}`} colSpan={group.count} className="border-2 border-gray-900 p-3 bg-gray-50 font-black text-gray-800 whitespace-nowrap">
                    {group.grade}
                  </th>
                ))}
              </tr>
              
              {/* SECTION HEADER ROW */}
              <tr>
                <th className="border-2 border-gray-900 p-3 font-black min-w-[120px] sticky left-0 bg-white z-20 shadow-[4px_0_10px_-4px_rgba(0,0,0,0.1)]">TIMELINE</th>
                {filteredSections.map(sec => (
                  <th key={sec.id} className="border-2 border-gray-900 p-3 font-black text-gray-700 min-w-[160px] bg-white">
                    <div className="flex flex-col">
                      <span className="text-indigo-600 text-[8px] mb-1">{sec.room || 'NO ROOM'}</span>
                      <span className="text-sm italic">{sec.name}</span>
                    </div>
                  </th>
                ))}
              </tr>

              {/* ADVISER HEADER ROW */}
              <tr className="bg-indigo-50/30">
                <th className="border-2 border-gray-900 p-3 font-black text-gray-500 min-w-[120px] sticky left-0 z-20 shadow-[4px_0_10px_-4px_rgba(0,0,0,0.1)]">ADVISER</th>
                {filteredSections.map(sec => (
                  <th key={`adv-${sec.id}`} className="border-2 border-gray-900 p-0 font-bold text-[9px] text-indigo-700 bg-white">
                    <select
                      value={sec.adviserId || ""}
                      onChange={async (e) => {
                        const newAdviserId = e.target.value || null;
                        const updatedSection = { ...sec, adviserId: newAdviserId };
                        setSections(prev => prev.map(s => s.id === sec.id ? updatedSection : s));
                        try {
                          await db.saveSections([updatedSection as Section]);
                        } catch (err) {
                          console.error("Failed to sync adviser", err);
                          fetchData();
                        }
                      }}
                      className="w-full h-full p-2 bg-transparent border-none text-center focus:ring-0 cursor-pointer text-[10px] font-black uppercase"
                    >
                      <option value="">-- NO ADVISER --</option>
                      {teachers.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </th>
                ))}
              </tr>
            </thead>
            
            <tbody>
              {timeSlots.map((slot) => (
                <tr key={slot} className="group/row">
                  <td className="border-2 border-gray-900 p-3 font-black whitespace-nowrap bg-gray-50 sticky left-0 z-10 shadow-[4px_0_10px_-4px_rgba(0,0,0,0.1)] group-hover/row:bg-indigo-50 transition-colors">
                    {slot}
                  </td>
                  {filteredSections.map(sec => {
                    const data = getCellData(slot, sec.id);
                    const isEditing = editingCell?.sectionId === sec.id && editingCell?.timeSlot === slot;
                    const cellColor = data?.subject ? getSubjectColor(data.subject) : 'bg-white';

                    return (
                      <td 
                        key={sec.id} 
                        className={`border-2 border-gray-900 p-0 relative transition-all ${cellColor} ${!isEditing ? 'hover:bg-indigo-50/50 cursor-pointer group/cell' : ''}`}
                        onClick={() => !isEditing && startEditing(slot, sec.id)}
                      >
                        {isEditing ? (
                          <div className="p-4 flex flex-col gap-3 absolute top-0 left-1/2 -translate-x-1/2 z-[100] bg-white shadow-[0_20px_50px_rgba(0,0,0,0.2)] border-2 border-gray-900 rounded-2xl min-w-[240px] animate-in zoom-in-95 duration-200">
                             <div className="flex justify-between items-center mb-1">
                               <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Edit Slot</span>
                               <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">{slot}</span>
                             </div>
                             
                             <div className="space-y-1">
                               <label className="text-[9px] font-black text-gray-400 ml-1 uppercase">Time Range</label>
                               <input 
                                 type="text" 
                                 list="time-slots-suggestions"
                                 placeholder="01:00PM-01:45PM"
                                 className="w-full text-center outline-none border-2 border-gray-100 focus:border-indigo-500 rounded-xl p-2.5 text-xs font-black transition-all uppercase"
                                 value={editValues.time}
                                 onChange={(e) => setEditValues(prev => ({ ...prev, time: e.target.value }))}
                               />
                             </div>

                             <div className="space-y-1">
                               <label className="text-[9px] font-black text-gray-400 ml-1 uppercase">Subject</label>
                               <input 
                                 type="text" 
                                 placeholder="SUBJECT NAME"
                                 className="w-full text-center outline-none border-2 border-gray-100 focus:border-indigo-500 rounded-xl p-2.5 text-xs font-black transition-all uppercase"
                                 value={editValues.subject}
                                 onChange={(e) => setEditValues(prev => ({ ...prev, subject: e.target.value }))}
                                 autoFocus
                               />
                             </div>

                             <div className="space-y-1">
                               <label className="text-[9px] font-black text-gray-400 ml-1 uppercase">Teacher</label>
                               <select 
                                 className="w-full text-center outline-none border-2 border-gray-100 focus:border-indigo-500 rounded-xl p-2.5 text-xs font-black transition-all bg-white"
                                 value={editValues.teacherId}
                                 onChange={(e) => {
                                   const tid = e.target.value;
                                   const teacher = teachers.find(t => t.id === tid);
                                   setEditValues(prev => ({ 
                                     ...prev, 
                                     teacherId: tid,
                                     subject: (prev.subject === '' && teacher?.learningAreas) ? teacher.learningAreas.toUpperCase() : prev.subject
                                   }));
                                 }}
                               >
                                 <option value="">-- No Teacher --</option>
                                 {teachers.map(t => (
                                   <option key={t.id} value={t.id}>{t.name}</option>
                                 ))}
                               </select>
                             </div>
                             <div className="flex gap-2 pt-2">
                              <button 
                                className="flex-1 bg-indigo-600 text-white text-[10px] py-3 rounded-xl font-black shadow-lg shadow-indigo-100 hover:bg-indigo-700 active:scale-95 transition-all"
                                onClick={(e) => { e.stopPropagation(); saveCell(); }}
                              >SAVE DATA</button>
                              <button 
                                className="flex-1 bg-gray-100 text-gray-500 text-[10px] py-3 rounded-xl font-black hover:bg-gray-200 active:scale-95 transition-all"
                                onClick={(e) => { e.stopPropagation(); setEditingCell(null); }}
                              >CANCEL</button>
                            </div>
                          </div>
                        ) : (
                          <div className="w-full h-full p-2 min-h-[50px] flex flex-col items-center justify-center text-center leading-tight">
                            {data?.subject && (
                              <>
                                <span className="font-black text-gray-900 tracking-tight">{data.subject}</span>
                                {data.teacherId && !['RECESS', 'FLAG', 'PREPARATION'].some(kw => data.subject.toUpperCase().includes(kw)) && (
                                  <span className="text-[9px] font-bold text-indigo-600 mt-1 bg-indigo-50/50 px-2 py-0.5 rounded-full">
                                    {getTeacherName(data.teacherId)}
                                  </span>
                                )}
                              </>
                            )}
                            <div className="absolute top-1 right-1 opacity-0 group-hover/cell:opacity-100 transition-opacity">
                              <svg className="w-3 h-3 text-gray-300" fill="currentColor" viewBox="0 0 20 20"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" /></svg>
                            </div>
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
            <div className="text-center py-24 bg-gray-50 rounded-3xl border-2 border-dashed border-gray-200 mt-6 mx-6">
              <div className="w-16 h-16 bg-white rounded-2xl shadow-sm flex items-center justify-center text-gray-300 mx-auto mb-4">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </div>
              <h3 className="text-lg font-black text-gray-400 italic">No Registry Data Found</h3>
              <p className="text-xs font-bold text-gray-300 uppercase tracking-widest mt-2">Create sections for {selectedShift} shift to begin matrix configuration</p>
            </div>
          )}
        </div>

        <div className="p-8 bg-gray-50 border-t-2 border-gray-900 flex flex-col sm:flex-row items-center justify-between gap-4 no-print">
          <div className="flex items-center space-x-6">
            <div className="flex items-center space-x-2">
              <div className="w-3 h-3 rounded-full bg-blue-100 border border-blue-200"></div>
              <span className="text-[10px] font-black text-gray-500 uppercase tracking-tighter">Academic Subjects</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-3 h-3 rounded-full bg-yellow-100 border border-yellow-200"></div>
              <span className="text-[10px] font-black text-gray-500 uppercase tracking-tighter">Breaks / Recess</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-3 h-3 rounded-full bg-green-100 border border-green-200"></div>
              <span className="text-[10px] font-black text-gray-500 uppercase tracking-tighter">Science / Tech</span>
            </div>
          </div>
          <p className="text-[9px] font-black text-gray-400 uppercase tracking-[0.4em] italic">Official Master Matrix Registry • System v2.0</p>
        </div>
      </div>
      )}
    </div>
  );
};

export default SchedulePage;
