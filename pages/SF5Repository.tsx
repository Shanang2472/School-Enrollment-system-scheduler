import React, { useState, useEffect } from 'react';
import { db } from '../db';
import { GradeLevel, Section, Student } from '../types';

const SF5Repository: React.FC<{ schoolYear: string }> = ({ schoolYear }) => {
  const [imports, setImports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImport, setSelectedImport] = useState<any>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterSection, setFilterSection] = useState<string>('ALL');
  const [isEditing, setIsEditing] = useState(false);
  const [editableRows, setEditableRows] = useState<string[][]>([]);
  const [editableFilename, setEditableFilename] = useState('');
  const [editableGradeLevel, setEditableGradeLevel] = useState('');
  const [editableSection, setEditableSection] = useState('');
  const [editableTemplateMode, setEditableTemplateMode] = useState<'AUTO' | 'KINDER' | 'STANDARD'>('AUTO');


  useEffect(() => {
    fetchImports();
  }, [schoolYear]);

  const fetchImports = async () => {
    setLoading(true);
    try {
      const data = await db.getSF5Imports(schoolYear);
      setImports(data);
    } catch (error) {
      console.error("Failed to fetch SF5 imports:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleViewDetails = async (id: number) => {
    setLoading(true);
    try {
      const detail = await db.getSF5Import(id);
      setSelectedImport(detail);
      setIsDetailModalOpen(true);
    } catch (error) {
      console.error("Failed to fetch SF5 import detail:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this SF5 record from the repository? This will not affect enrolled students.")) return;
    try {
      await db.deleteSF5Import(id);
      setImports(prev => prev.filter(i => i.id !== id));
      if (selectedImport?.id === id) setIsDetailModalOpen(false);
    } catch (error) {
      console.error("Failed to delete SF5 import:", error);
    }
  };

  const handleMigrate = async (imp: any) => {
    const nextSY = getNextSY(schoolYear);
    if (!confirm(`Migrate this original SF5 archive (${imp.filename}) to School Year ${nextSY} repository?`)) return;
    
    try {
      const newImport = {
        ...imp,
        id: undefined,
        schoolYear: nextSY,
        importDate: new Date().toISOString()
      };
      await db.saveSF5Imports([newImport]);
      alert(`Archive successfully migrated to SY ${nextSY}! You can view it by switching the school year filter.`);
    } catch (error) {
      console.error("Failed to migrate SF5 import:", error);
      alert("Failed to migrate archive.");
    }
  };

  const getNextSY = (sy: string) => {
    const parts = sy.split('-');
    if (parts.length === 2) {
      return `${parseInt(parts[0])+1}-${parseInt(parts[1])+1}`;
    }
    return sy;
  };

  const filteredImports = imports.filter(imp => {
    const gradeMatch = filterGrade === 'ALL' || imp.gradeLevel === filterGrade;
    const sectionMatch = filterSection === 'ALL' || imp.section === filterSection;
    return gradeMatch && sectionMatch;
  });

  const uniqueGrades = Array.from(new Set(imports.map(i => i.gradeLevel)));
  const uniqueSections = Array.from(new Set(imports.map(i => i.section)));

  const parsePreviousSection = (sectionValue: string, gradeValue: string) => {
    const raw = String(sectionValue || '').trim();
    const fallbackGrade = String(gradeValue || '').trim();
    if (!raw || raw === 'PREVIOUS SECTION NOT PROVIDED') {
      return { previousGradeLevel: fallbackGrade || 'N/A', previousSection: 'N/A' };
    }
    if (raw.includes(' - ')) {
      const [parsedGrade, ...rest] = raw.split(' - ');
      return {
        previousGradeLevel: parsedGrade?.trim() || fallbackGrade || 'N/A',
        previousSection: rest.join(' - ').trim() || 'N/A'
      };
    }
    return {
      previousGradeLevel: fallbackGrade || 'N/A',
      previousSection: raw
    };
  };

  const parseImportRows = (rawData: string): any[][] => {
    try {
      const parsed = JSON.parse(rawData || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const detectKinderTemplate = (rows: any[][], importRecord: any): boolean => {
    const grade = String(importRecord?.gradeLevel || '').toUpperCase();

    // Hard rule: Grade 1 must NEVER use Kinder template
    // (fixes your issue where SF5 Grade 1 archives are shown using Kinder layout)
    if (
      grade.includes('G1') ||
      grade.includes('GRADE 1') ||
      grade === '1' ||
      grade.includes('GRADE ONE')
    ) {
      return false;
    }

    // Kinder detection by grade level first (most reliable)
    if (grade.includes('KINDER')) return true;

    const filename = String(importRecord?.filename || '').toUpperCase();
    if (filename.includes('SF5K') || filename.includes('SF5-K') || filename.includes('KINDER')) return true;

    // Fallback: keyword heuristics
    const text = rows
      .slice(0, 10)
      .flat()
      .map(c => String(c || '').toUpperCase())
      .join(' ');

    const hasStandardHeaderKeywords = (
      text.includes('GENERAL AVERAGE') ||
      text.includes('ACTION TAKEN') ||
      text.includes('DID NOT MEET EXPECTATIONS')
    );
    if (hasStandardHeaderKeywords) return false;

    const hasKinderHeaderKeywords = (
      text.includes('SUMMATIVE ASSESSMENT STANDARD SCORE') ||
      (text.includes('INTERPRETATION') && text.includes('APPRAISAL')) ||
      text.includes('STANDARD SCORE') && text.includes('APPRAISAL')
    );

    // Note: do NOT use 'GRADE ONE READY' here because Standard SF5 also mentions it.
    return hasKinderHeaderKeywords || text.includes('SF5-K') || text.includes('KINDER');
  };

  const getTemplateHeaders = (isKinderTemplate: boolean) => {
    return isKinderTemplate
      ? ['LRN', 'LEARNER NAME', 'SEX', 'SUMMATIVE ASSESSMENT STANDARD SCORE', 'INTERPRETATION', 'APPRAISAL']
      : ['LRN', 'LEARNER NAME', 'SEX', 'GENERAL AVERAGE', 'ACTION TAKEN', 'DID NOT MEET EXPECTATIONS'];
  };

  const stripEmbeddedHeaderRow = (rows: any[][]) => {
    if (rows.length === 0) return rows;
    const first = rows[0].map(c => String(c || '').toUpperCase());
    const hasLrn = first.some(c => c.includes('LRN'));
    const hasName = first.some(c => c.includes('NAME') || c.includes('LEARNER'));
    if (hasLrn && hasName) return rows.slice(1);
    return rows;
  };

  const detailRows = selectedImport ? stripEmbeddedHeaderRow(parseImportRows(selectedImport.data)) : [];
  const effectiveRows = isEditing ? editableRows : detailRows;

  // Template override (only intended for editing)
  const autoIsKinderTemplate = selectedImport
    ? detectKinderTemplate(effectiveRows, { ...selectedImport, gradeLevel: editableGradeLevel, filename: editableFilename })
    : false;

  const isKinderTemplate = isEditing
    ? editableTemplateMode === 'AUTO'
      ? autoIsKinderTemplate
      : editableTemplateMode === 'KINDER'
    : autoIsKinderTemplate;


  const detailHeaders = getTemplateHeaders(isKinderTemplate);
  const selectedPrevInfo = selectedImport
    ? parsePreviousSection(isEditing ? editableSection : selectedImport.section, isEditing ? editableGradeLevel : selectedImport.gradeLevel)
    : { previousGradeLevel: '', previousSection: '' };


  useEffect(() => {
    if (!selectedImport || !isDetailModalOpen) return;
    const rows = stripEmbeddedHeaderRow(parseImportRows(selectedImport.data)).map(r => r.map(c => String(c ?? '')));

    setEditableRows(rows);
    setEditableFilename(String(selectedImport.filename || ''));
    setEditableGradeLevel(String(selectedImport.gradeLevel || ''));
    setEditableSection(String(selectedImport.section || ''));

    // Initialize template override based on auto-detection
    const autoKind = detectKinderTemplate(rows, {
      ...selectedImport,
      gradeLevel: String(selectedImport.gradeLevel || ''),
      filename: String(selectedImport.filename || '')
    });
    setEditableTemplateMode(autoKind ? 'KINDER' : 'STANDARD');

    setIsEditing(false);

  }, [selectedImport, isDetailModalOpen]);

  const updateRowCell = (rowIndex: number, colIndex: number, value: string) => {
    setEditableRows(prev => prev.map((row, ri) => {
      if (ri !== rowIndex) return row;
      const next = [...row];
      while (next.length <= colIndex) next.push('');
      next[colIndex] = value;
      return next;
    }));
  };

  const addEditableRow = () => {
    setEditableRows(prev => [...prev, ['', '', 'Male', '', '', '']]);
  };

  const removeEditableRow = (rowIndex: number) => {
    setEditableRows(prev => prev.filter((_, ri) => ri !== rowIndex));
  };

  const handleSaveEdit = async () => {
    if (!selectedImport) return;
    try {
      // Enforce Kinder/Standard based on edit template selection
      // and ensure Grade 1 always saves as STANDARD.
      const g = String(editableGradeLevel || selectedImport.gradeLevel || '').toUpperCase();
      const isG1 = g.includes('G1') || g.includes('GRADE 1') || g === '1' || g.includes('GRADE ONE');
      const effectiveTemplateMode: 'AUTO' | 'KINDER' | 'STANDARD' =
        isG1 ? 'STANDARD' : editableTemplateMode;

      const effectiveIsKinder = effectiveTemplateMode === 'KINDER' ? true : false;
      const payload = {
        ...selectedImport,
        filename: editableFilename || selectedImport.filename,
        gradeLevel: editableGradeLevel || selectedImport.gradeLevel,
        section: editableSection || selectedImport.section,
        schoolYear,
        // Save correct header set by effective template
        data: JSON.stringify([
          getTemplateHeaders(effectiveIsKinder),
          ...editableRows
        ])
      };

      await db.updateSF5Import(payload);
      setSelectedImport(payload);
      setImports(prev => prev.map(imp => imp.id === payload.id ? { ...imp, filename: payload.filename, gradeLevel: payload.gradeLevel, section: payload.section } : imp));
      setIsEditing(false);
      alert('SF5 repository record updated successfully.');
    } catch (error) {
      console.error('Failed to update SF5 import:', error);
      alert('Failed to update SF5 record.');
    }
  };

  const toNum = (v: any) => {
    const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
    return Number.isNaN(n) ? null : n;
  };

  const detailStudents = effectiveRows
    .map((row) => row.map(c => String(c ?? '').trim()))
    .filter((cells) => {
      const rowText = cells.join(' ').toUpperCase();
      if (rowText.includes('TOTAL') || rowText.includes('SUMMARY TABLE') || rowText.includes('LEVEL OF')) return false;
      return (cells[0] && /\d{10,12}/.test(cells[0])) || (cells[1] && cells[1].length > 2);
    })
    .map((cells) => {
      const lrn = cells[0] || '';
      const learnerName = cells[1] || '';
      const gender = (cells[2] || '').toUpperCase().startsWith('F') ? 'Female' : 'Male';

      if (isKinderTemplate) {
        const appraisal = cells[5] || cells[6] || '';
        return {
          lrn,
          learnerName,
          gender,
          score: cells[3] || '',
          interpretation: cells[4] || '',
          appraisal,
          generalAverage: null as number | null,
          actionTaken: appraisal
        };
      }

      const looksLikeGradeCell = (cells[3] || '').toUpperCase().includes('GRADE');
      const generalAverage = toNum(looksLikeGradeCell ? cells[5] : cells[3]);
      const actionTaken = (looksLikeGradeCell ? cells[6] : cells[4]) || '';
      const didNotMeet = looksLikeGradeCell ? '' : (cells[5] || '');

      return {
        lrn,
        learnerName,
        gender,
        score: '',
        interpretation: '',
        appraisal: didNotMeet,
        generalAverage,
        actionTaken
      };
    });

  const maleStudents = detailStudents.filter(s => s.gender === 'Male');
  const femaleStudents = detailStudents.filter(s => s.gender === 'Female');
  const allStudents = detailStudents;

  const countByStatus = (list: typeof detailStudents, status: 'PROMOTED' | 'CONDITIONAL' | 'RETAINED' | 'G1_READY' | 'NEEDS_INTERVENTION') => {
    if (status === 'G1_READY') return list.filter(s => String(s.actionTaken).toUpperCase().includes('GRADE ONE READY')).length;
    if (status === 'NEEDS_INTERVENTION') return list.filter(s => String(s.actionTaken).toUpperCase().includes('INTERVENTION')).length;
    if (status === 'PROMOTED') return list.filter(s => {
      const val = String(s.actionTaken).toUpperCase();
      return val.includes('PROMOTED') && !val.includes('CONDITIONAL');
    }).length;
    if (status === 'CONDITIONAL') return list.filter(s => {
      const val = String(s.actionTaken).toUpperCase();
      return val.includes('CONDITIONAL');
    }).length;
    return list.filter(s => String(s.actionTaken).toUpperCase().includes('RETAINED')).length;
  };

  const countRange = (list: typeof detailStudents, min: number, max: number) => {
    return list.filter(s => s.generalAverage !== null && s.generalAverage >= min && s.generalAverage <= max).length;
  };

  const countKinderRange = (list: typeof detailStudents, min: number, max: number) => {
    return list.filter(s => {
      const score = toNum(s.score);
      return score !== null && score >= min && score <= max;
    }).length;
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-700">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/50 backdrop-blur-xl p-6 rounded-[2.5rem] border border-white shadow-xl shadow-blue-500/5">
        <div className="flex flex-col">
          <h2 className="text-2xl font-black text-gray-900 tracking-tight">SF5 Digital Repository</h2>
          <p className="text-xs font-bold text-blue-600 uppercase tracking-widest mt-1">Official Document Archive</p>
        </div>
        
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 ml-1">Previous Grade Level</span>
            <select 
              value={filterGrade}
              onChange={(e) => setFilterGrade(e.target.value)}
              className="bg-white border border-gray-100 rounded-2xl px-4 py-2 text-xs font-bold text-gray-700 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm min-w-[140px]"
            >
              <option value="ALL">All Grades</option>
              {uniqueGrades.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          
          <div className="flex flex-col">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 ml-1">Previous Section</span>
            <select 
              value={filterSection}
              onChange={(e) => setFilterSection(e.target.value)}
              className="bg-white border border-gray-100 rounded-2xl px-4 py-2 text-xs font-bold text-gray-700 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm min-w-[140px]"
            >
              <option value="ALL">All Sections</option>
              {uniqueSections.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      </div>

      {loading && imports.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-gray-400 font-bold text-xs tracking-widest uppercase animate-pulse">Accessing Archive...</p>
        </div>
      ) : filteredImports.length === 0 ? (
        <div className="bg-white/50 backdrop-blur-md rounded-[2.5rem] p-20 border border-dashed border-gray-200 text-center">
          <div className="w-20 h-20 bg-gray-100 rounded-3xl flex items-center justify-center mx-auto mb-6 text-gray-300">
             <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" /></svg>
          </div>
          <h3 className="text-xl font-black text-gray-900 mb-2">No Archived Records Found</h3>
          <p className="text-gray-400 text-sm max-w-xs mx-auto">Import previous school year SF5 files via SF5 Promotion to populate this repository archive.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredImports.map((imp) => (
            (() => {
              const prevInfo = parsePreviousSection(imp.section, imp.gradeLevel);
              return (
            <div 
              key={imp.id} 
              className="group bg-white rounded-[2rem] border border-gray-100 p-6 shadow-xl shadow-gray-500/5 hover:shadow-blue-500/10 hover:border-blue-200 transition-all duration-300 relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 p-4 opacity-0 group-hover:opacity-100 transition-opacity">
                <button 
                  onClick={() => handleDelete(imp.id)}
                  className="p-2 bg-red-50 text-red-500 rounded-xl hover:bg-red-500 hover:text-white transition-all shadow-lg shadow-red-200/20"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                </button>
              </div>

              <div className="flex items-start space-x-4 mb-6">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center text-blue-600 shadow-inner group-hover:from-blue-600 group-hover:to-indigo-600 group-hover:text-white transition-all duration-500">
                  <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-black text-gray-900 truncate group-hover:text-blue-600 transition-colors">{imp.filename}</h4>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">Imported {new Date(imp.importDate).toLocaleDateString()}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 mb-6">
                <div className="bg-gray-50 rounded-2xl p-3 border border-gray-100">
                  <span className="text-[9px] font-black text-gray-400 uppercase tracking-tighter block mb-1">Previous Grade</span>
                  <span className="text-xs font-bold text-gray-700">{prevInfo.previousGradeLevel}</span>
                </div>
                <div className="bg-gray-50 rounded-2xl p-3 border border-gray-100">
                  <span className="text-[9px] font-black text-gray-400 uppercase tracking-tighter block mb-1">Previous Section</span>
                  <span className="text-xs font-bold text-gray-700">{prevInfo.previousSection}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button 
                  onClick={() => handleViewDetails(imp.id)}
                  className="py-3 bg-gray-900 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-600 hover:shadow-lg active:scale-95 transition-all"
                >
                  Inspect
                </button>
                <button 
                  onClick={() => handleMigrate(imp)}
                  className="py-3 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-indigo-600 hover:text-white active:scale-95 transition-all"
                  title="Migrate original archive to next school year repository"
                >
                  Migrate
                </button>

                {/* Print / Export controls will be added inside the Detail Modal (record view) */}
                

                
              </div>
            </div>
              );
            })()
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {isDetailModalOpen && selectedImport && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white rounded-[3rem] shadow-2xl border border-white/20 w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-500">
            <div className="p-8 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/30">
                   <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900 tracking-tight">{isEditing ? editableFilename : selectedImport.filename}</h3>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Digital Archive Copy • Previous SY SF5 Source</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (isEditing) {
                      setIsEditing(false);
                      setEditableTemplateMode('AUTO');
                    } else {
                      // Ensure grade 1 always uses STANDARD
                      const g = String(editableGradeLevel || selectedImport.gradeLevel || '').toUpperCase();
                      const isG1 = g.includes('G1') || g.includes('GRADE 1') || g === '1' || g.includes('GRADE ONE');
                      setEditableTemplateMode(isG1 ? 'STANDARD' : editableTemplateMode);
                      setIsEditing(true);
                    }
                  }}
                  className={`px-4 py-2 rounded-xl font-black text-[10px] uppercase tracking-widest ${isEditing ? 'bg-amber-100 text-amber-700' : 'bg-blue-50 text-blue-600'}`}
                >
                  {isEditing ? 'Cancel Edit' : 'Edit Record'}
                </button>

                {isEditing && (
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Edit Template</span>
                    <select
                      value={editableTemplateMode}
                      onChange={(e) => {
                        const next = e.target.value as 'AUTO' | 'KINDER' | 'STANDARD';
                        const g = String(editableGradeLevel || selectedImport.gradeLevel || '').toUpperCase();
                        const isG1 = g.includes('G1') || g.includes('GRADE 1') || g === '1' || g.includes('GRADE ONE');

                        if (isG1 && next === 'KINDER') {
                          setEditableTemplateMode('STANDARD');
                        } else {
                          setEditableTemplateMode(next);
                        }
                      }}
                      className="bg-white border border-gray-100 rounded-xl px-3 py-2 text-xs font-bold text-gray-700 outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
                    >
                      <option value="AUTO">Auto</option>
                      <option value="KINDER">SF5-K (Kinder)</option>
                      <option value="STANDARD">SF5 (Grade 1+)</option>
                    </select>
                  </div>
                )}
                <button 
                  onClick={() => {
                    setIsDetailModalOpen(false);
                    setIsEditing(false);
                    setEditableTemplateMode('AUTO');
                  }}
                  className="p-3 hover:bg-gray-100 rounded-2xl transition-colors text-gray-400 hover:text-gray-900"
                >


                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>
            
            <div className="flex-1 overflow-auto p-8 bg-gray-100/50">
              <div className="mx-auto max-w-5xl bg-white shadow-2xl border-2 border-black p-10 min-h-[11in] text-black font-serif relative">
                <div className="flex items-center justify-between border-b border-black pb-2">
                  <div className="w-20 h-20 flex items-center justify-center">
                    <img
                      src="/uploads/logos/500px-Seal_of_the_Department_of_Education_of_the_Philippines.png"
                      alt="DepEd Seal"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="text-center flex-1 px-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest leading-none">Republic of the Philippines</p>
                    <p className="text-[11px] font-black uppercase tracking-widest leading-tight">Department of Education</p>
                    <p className="text-[9px] font-bold uppercase mt-1">Region IV-A CALABARZON &nbsp;&nbsp; Division of City Schools &nbsp;&nbsp; Binan</p>
                    <h2 className="text-sm font-black uppercase tracking-wide border-t border-black pt-2 mt-2">
                      {isKinderTemplate ? 'School Form 5 Report on Promotion and Level of Proficiency For Kinder (SF5-K)' : 'School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement'}
                    </h2>
                    <p className="text-[10px] italic">{isKinderTemplate ? 'End of School Year Kindergarten Appraisal Report' : '(This replaces Forms 18-E1, 18-E2, 18A and List of Graduates)'}</p>
                  </div>
                  <div className="w-24 h-16 flex items-center justify-center">
                    <img
                      src="/uploads/logos/Department-of-Education-DepEd-Logo-1024x521-removebg-preview.png"
                      alt="DepEd Logo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>

                {isKinderTemplate ? (
                  <div className="grid grid-cols-12 border border-black text-[9px] uppercase my-4">
                    <div className="col-span-2 border-r border-b border-black p-1.5 bg-gray-50 text-center font-bold">School Name</div>
                    <div className="col-span-3 border-r border-b border-black p-1.5 text-center font-bold">St. Anthony Integrated School</div>
                    <div className="col-span-1 border-r border-b border-black p-1.5 bg-gray-50 text-center font-bold">District</div>
                    <div className="col-span-2 border-r border-b border-black p-1.5 text-center font-bold">Binan</div>
                    <div className="col-span-1 border-r border-b border-black p-1.5 bg-gray-50 text-center font-bold">Division</div>
                    <div className="col-span-2 border-r border-b border-black p-1.5 text-center font-bold">Division of City Schools</div>
                    <div className="col-span-1 border-b border-black p-1.5 text-center font-bold">Region IV-A</div>

                    <div className="col-span-2 border-r border-black p-1.5 bg-gray-50 text-center font-bold">School ID</div>
                    <div className="col-span-3 border-r border-black p-1.5 text-center font-bold">502553</div>
                    <div className="col-span-1 border-r border-black p-1.5 bg-gray-50 text-center font-bold">Section</div>
                    <div className="col-span-2 border-r border-black p-1.5 text-center font-bold">
                      {isEditing ? (
                        <input
                          value={editableSection}
                          onChange={(e) => setEditableSection(e.target.value.toUpperCase())}
                          className="w-full text-center bg-transparent outline-none"
                        />
                      ) : (selectedPrevInfo.previousSection || 'ALL KINDERGARTEN STUDENTS')}
                    </div>
                    <div className="col-span-1 border-r border-black p-1.5 bg-gray-50 text-center font-bold">School Year</div>
                    <div className="col-span-3 p-1.5 text-center font-bold">{schoolYear}</div>
                  </div>
                ) : (
                  <div className="grid grid-cols-10 gap-x-2 gap-y-2 text-xs my-4">
                    <div className="col-span-2 text-right font-bold pr-2">Region</div><div className="col-span-1 border-b border-black text-center">Region IV-A CALA</div>
                    <div className="col-span-1 text-right font-bold pr-2">Division</div><div className="col-span-2 border-b border-black text-center">Division of City Schools</div>
                    <div className="col-span-1 text-right font-bold pr-2">District</div><div className="col-span-2 border-b border-black text-center">Binan</div><div className="col-span-1"></div>
                    <div className="col-span-2 text-right font-bold pr-2">School ID</div><div className="col-span-1 border-b border-black text-center">502553</div>
                    <div className="col-span-1 text-right font-bold pr-2">School Year</div><div className="col-span-2 border-b border-black text-center font-bold">{schoolYear}</div>
                    <div className="col-span-1 text-right font-bold pr-2">Curriculum</div><div className="col-span-2 border-b border-black text-center"></div><div className="col-span-1"></div>
                    <div className="col-span-2 text-right font-bold pr-2">School Name</div><div className="col-span-3 border-b border-black text-center font-bold uppercase">St. Anthony Integrated School</div>
                    <div className="col-span-1 text-right font-bold pr-2">Grade Level</div><div className="col-span-1 border-b border-black text-center font-bold uppercase">{isEditing ? <input value={editableGradeLevel} onChange={(e) => setEditableGradeLevel(e.target.value)} className="w-full text-center bg-transparent outline-none" /> : (selectedPrevInfo.previousGradeLevel || selectedImport.gradeLevel)}</div>
                    <div className="col-span-1 text-right font-bold pr-2">Section</div><div className="col-span-2 border-b border-black text-center font-bold uppercase">{isEditing ? <input value={editableSection} onChange={(e) => setEditableSection(e.target.value.toUpperCase())} className="w-full text-center bg-transparent outline-none" /> : (selectedPrevInfo.previousSection || 'ALL STUDENTS')}</div>
                  </div>
                )}

                <div className="flex gap-4 mt-2">
                  <div className="flex-1">
                    <table className="w-full border-collapse border-2 border-black text-[11px]">
                      <thead>
                        <tr className="text-center font-bold text-[10px] bg-gray-50">
                          <th className="border border-black p-2 w-10">&#9633;</th>
                          <th className="border border-black p-2 w-28">LRN</th>
                          <th className="border border-black p-2">LEARNER&apos;S NAME<br/><span className="text-[9px] font-normal">(Last Name, First Name, Middle Name)</span></th>
                          <th className="border border-black p-2 w-24">{isKinderTemplate ? 'Summative Assessment Standard Score' : 'GENERAL AVERAGE'}</th>
                          <th className="border border-black p-2 w-32">{isKinderTemplate ? 'Interpretation' : 'ACTION TAKEN: PROMOTED, CONDITIONAL or RETAINED'}</th>
                          <th className="border border-black p-2 w-44 text-[9px]">{isKinderTemplate ? 'Appraised (Grade One Ready or needs Further Intervention)' : 'Did Not Meet Expectations of the ff. Learning Area/s as of end of current School Year'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailStudents.map((s, idx) => (
                          <tr key={`${s.lrn}-${idx}`}>
                            <td className="border border-black px-2 py-1 text-center">
                              {isEditing ? (
                                <div className="flex flex-col items-center gap-1">
                                  <select value={editableRows[idx]?.[2] || 'Male'} onChange={(e) => updateRowCell(idx, 2, e.target.value)} className="w-full bg-transparent outline-none text-[10px]">
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => removeEditableRow(idx)}
                                    className="text-red-600 font-black text-[10px]"
                                    title="Remove row"
                                  >
                                    X
                                  </button>
                                </div>
                              ) : null}
                            </td>
                            <td className="border border-black px-2 py-1">
                              {isEditing ? <input value={editableRows[idx]?.[0] || ''} onChange={(e) => updateRowCell(idx, 0, e.target.value)} className="w-full bg-transparent outline-none" /> : s.lrn}
                            </td>
                            <td className="border border-black px-2 py-1">
                              {isEditing ? <input value={editableRows[idx]?.[1] || ''} onChange={(e) => updateRowCell(idx, 1, e.target.value.toUpperCase())} className="w-full bg-transparent outline-none" /> : s.learnerName}
                            </td>
                            <td className="border border-black px-2 py-1 text-center">
                              {isEditing ? <input value={editableRows[idx]?.[3] || ''} onChange={(e) => updateRowCell(idx, 3, e.target.value)} className="w-full bg-transparent outline-none text-center" /> : (isKinderTemplate ? s.score : (s.generalAverage ?? ''))}
                            </td>
                            <td className="border border-black px-2 py-1">
                              {isEditing ? <input value={editableRows[idx]?.[4] || ''} onChange={(e) => updateRowCell(idx, 4, e.target.value)} className="w-full bg-transparent outline-none" /> : (isKinderTemplate ? s.interpretation : s.actionTaken)}
                            </td>
                            <td className="border border-black px-2 py-1">
                              {isEditing ? <input value={editableRows[idx]?.[5] || ''} onChange={(e) => updateRowCell(idx, 5, e.target.value)} className="w-full bg-transparent outline-none" /> : s.appraisal}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-purple-100 border-t-2 border-black">
                          <td colSpan={3} className="border border-black px-2 py-1 font-black text-right uppercase">{detailStudents.length} &lt;=== GRAND TOTAL (ALL SOURCES)</td>
                          <td className="border border-black"></td>
                          <td className="border border-black"></td>
                          <td className="border border-black"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="w-[270px] flex flex-col gap-4">
                    <table className="w-full border-collapse border-2 border-black text-[10px] text-center">
                      <thead>
                        <tr><th colSpan={4} className="border border-black p-1 bg-gray-50 font-bold">SUMMARY TABLE</th></tr>
                        <tr className="font-bold"><th className="border border-black p-1">STATUS</th><th className="border border-black p-1">MALE</th><th className="border border-black p-1">FEMALE</th><th className="border border-black p-1">TOTAL</th></tr>
                      </thead>
                      <tbody>
                        <tr><td className="border border-black p-1 text-left pl-2 font-bold">{isKinderTemplate ? 'GRADE ONE READY' : 'PROMOTED'}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(maleStudents, 'G1_READY') : countByStatus(maleStudents, 'PROMOTED')}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(femaleStudents, 'G1_READY') : countByStatus(femaleStudents, 'PROMOTED')}</td><td className="border border-black p-1 font-bold">{isKinderTemplate ? countByStatus(allStudents, 'G1_READY') : countByStatus(allStudents, 'PROMOTED')}</td></tr>
                        <tr><td className="border border-black p-1 text-left pl-2 font-bold">{isKinderTemplate ? 'Needs Further Intervention' : 'CONDITIONALLY PROMOTED'}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(maleStudents, 'NEEDS_INTERVENTION') : countByStatus(maleStudents, 'CONDITIONAL')}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(femaleStudents, 'NEEDS_INTERVENTION') : countByStatus(femaleStudents, 'CONDITIONAL')}</td><td className="border border-black p-1 font-bold">{isKinderTemplate ? countByStatus(allStudents, 'NEEDS_INTERVENTION') : countByStatus(allStudents, 'CONDITIONAL')}</td></tr>
                        {!isKinderTemplate && (<tr><td className="border border-black p-1 text-left pl-2 font-bold">RETAINED</td><td className="border border-black p-1">{countByStatus(maleStudents, 'RETAINED')}</td><td className="border border-black p-1">{countByStatus(femaleStudents, 'RETAINED')}</td><td className="border border-black p-1 font-bold">{countByStatus(allStudents, 'RETAINED')}</td></tr>)}
                      </tbody>
                    </table>

                    <table className="w-full border-collapse border-2 border-black text-[10px] text-center">
                      <thead>
                        <tr><th colSpan={4} className="border border-black p-1 bg-gray-50 font-bold">{isKinderTemplate ? 'LEVEL OF PROFICIENCY' : 'LEVEL OF PROGRESS AND ACHIEVEMENT'}</th></tr>
                        <tr className="font-bold"><th className="border border-black p-1">Descriptor & Grading</th><th className="border border-black p-1">MALE</th><th className="border border-black p-1">FEMALE</th><th className="border border-black p-1">TOTAL</th></tr>
                      </thead>
                      <tbody>
                        {isKinderTemplate ? (
                          <>
                            <tr><td className="border border-black p-1 text-left">Highly Advanced Development : BHS (130 and Above)</td><td className="border border-black p-1">{countKinderRange(maleStudents,130,200)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents,130,200)}</td><td className="border border-black p-1">{countKinderRange(allStudents,130,200)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Slightly Advanced Development : SBH (120-129)</td><td className="border border-black p-1">{countKinderRange(maleStudents,120,129.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents,120,129.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents,120,129.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Average Development : AD (80-119)</td><td className="border border-black p-1">{countKinderRange(maleStudents,80,119.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents,80,119.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents,80,119.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Slight Delay in Overall Development : LD (70-79)</td><td className="border border-black p-1">{countKinderRange(maleStudents,70,79.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents,70,79.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents,70,79.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Significant Delay in Overall Development : VLD (69 and Below)</td><td className="border border-black p-1">{countKinderRange(maleStudents,0,69.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents,0,69.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents,0,69.99)}</td></tr>
                          </>
                        ) : (
                          <>
                            <tr><td className="border border-black p-1 text-left">Did Not Meet Expectations (74 and below)</td><td className="border border-black p-1">{countRange(maleStudents,0,74.99)}</td><td className="border border-black p-1">{countRange(femaleStudents,0,74.99)}</td><td className="border border-black p-1">{countRange(allStudents,0,74.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Fairly Satisfactory (75-79)</td><td className="border border-black p-1">{countRange(maleStudents,75,79.99)}</td><td className="border border-black p-1">{countRange(femaleStudents,75,79.99)}</td><td className="border border-black p-1">{countRange(allStudents,75,79.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Satisfactory (80-84)</td><td className="border border-black p-1">{countRange(maleStudents,80,84.99)}</td><td className="border border-black p-1">{countRange(femaleStudents,80,84.99)}</td><td className="border border-black p-1">{countRange(allStudents,80,84.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Very Satisfactory (85-89)</td><td className="border border-black p-1">{countRange(maleStudents,85,89.99)}</td><td className="border border-black p-1">{countRange(femaleStudents,85,89.99)}</td><td className="border border-black p-1">{countRange(allStudents,85,89.99)}</td></tr>
                            <tr><td className="border border-black p-1 text-left">Outstanding (90-100)</td><td className="border border-black p-1">{countRange(maleStudents,90,100)}</td><td className="border border-black p-1">{countRange(femaleStudents,90,100)}</td><td className="border border-black p-1">{countRange(allStudents,90,100)}</td></tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-8 border-t border-gray-100 flex items-center justify-between bg-gray-50/50">
               <div className="flex items-center space-x-2 text-gray-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 00-2 2z" /></svg>
                  <span className="text-[10px] font-bold uppercase tracking-widest">Protected Immutable Record</span>
               </div>
               <div className="flex items-center gap-2">
                 {isEditing && (
                  <>
                    <button
                      onClick={addEditableRow}
                      className="px-4 py-3 bg-indigo-50 text-indigo-700 rounded-2xl font-black text-xs uppercase tracking-widest"
                    >
                      Add Row
                    </button>
                    <button
                      onClick={handleSaveEdit}
                      className="px-6 py-3 bg-emerald-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-emerald-500/20"
                    >
                      Save Changes
                    </button>
                  </>
                 )}
                 <button 
                  onClick={() => setIsDetailModalOpen(false)}
                  className="px-8 py-3 bg-gray-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-gray-900/10 active:scale-95 transition-all"
                 >
                  Close Viewer
                 </button>
               </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SF5Repository;
