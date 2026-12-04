import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';

const SF5Repository: React.FC<{ schoolYear: string }> = ({ schoolYear }) => {
  const [imports, setImports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImport, setSelectedImport] = useState<any>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterSection, setFilterSection] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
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
      console.error('Failed to fetch SF5 imports:', error);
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
      console.error('Failed to fetch SF5 import detail:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this SF5 record from the repository? This will not affect enrolled students.')) return;
    try {
      await db.deleteSF5Import(id);
      setImports(prev => prev.filter(i => i.id !== id));
      if (selectedImport?.id === id) setIsDetailModalOpen(false);
    } catch (error) {
      console.error('Failed to delete SF5 import:', error);
    }
  };

  const getNextSY = (sy: string) => {
    const parts = sy.split('-');
    if (parts.length === 2) {
      return `${parseInt(parts[0]) + 1}-${parseInt(parts[1]) + 1}`;
    }
    return sy;
  };

  const handleMigrate = async (imp: any) => {
    const nextSY = getNextSY(schoolYear);
    if (!confirm(`Migrate this original SF5 archive (${imp.filename}) to School Year ${nextSY} repository?`)) return;
    try {
      const newImport = {
        ...imp,
        id: undefined,
        schoolYear: nextSY,
        importDate: new Date().toISOString(),
      };
      await db.saveSF5Imports([newImport]);
      alert(`Archive successfully migrated to SY ${nextSY}!`);
    } catch (error) {
      console.error('Failed to migrate SF5 import:', error);
      alert('Failed to migrate archive.');
    }
  };

  const filteredImports = useMemo(() => {
    return imports.filter(imp => {
      const gradeMatch = filterGrade === 'ALL' || imp.gradeLevel === filterGrade;
      const sectionMatch = filterSection === 'ALL' || imp.section === filterSection;
      return gradeMatch && sectionMatch;
    });
  }, [imports, filterGrade, filterSection]);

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
        previousSection: rest.join(' - ').trim() || 'N/A',
      };
    }
    return {
      previousGradeLevel: fallbackGrade || 'N/A',
      previousSection: raw,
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
    if (grade.includes('G1') || grade.includes('GRADE 1') || grade === '1' || grade.includes('GRADE ONE')) {
      return false;
    }
    if (grade.includes('KINDER')) return true;
    const filename = String(importRecord?.filename || '').toUpperCase();
    if (filename.includes('SF5K') || filename.includes('SF5-K') || filename.includes('KINDER')) return true;

    const text = rows.slice(0, 10).flat().map(c => String(c || '').toUpperCase()).join(' ');
    if (text.includes('GENERAL AVERAGE') || text.includes('ACTION TAKEN') || text.includes('DID NOT MEET EXPECTATIONS')) {
      return false;
    }
    return (
      text.includes('SUMMATIVE ASSESSMENT STANDARD SCORE') ||
      (text.includes('INTERPRETATION') && text.includes('APPRAISAL')) ||
      (text.includes('STANDARD SCORE') && text.includes('APPRAISAL')) ||
      text.includes('SF5-K') ||
      text.includes('KINDER')
    );
  };

  const getTemplateHeaders = (isKinderTemplate: boolean) => {
    return isKinderTemplate
      ? ['LRN', 'LEARNER NAME', 'SEX', 'SUMMATIVE ASSESSMENT STANDARD SCORE', 'INTERPRETATION', 'APPRAISAL']
      : ['LRN', 'LEARNER NAME', 'SEX', 'GENERAL AVERAGE', 'ACTION TAKEN', 'DID NOT MEET EXPECTATIONS'];
  };

  const stripEmbeddedHeaderRow = (rows: any[][]) => {
    if (rows.length === 0) return rows;
    const first = rows[0].map(c => String(c || '').toUpperCase());
    if (first.some(c => c.includes('LRN')) && first.some(c => c.includes('NAME') || c.includes('LEARNER'))) {
      return rows.slice(1);
    }
    return rows;
  };

  const detailRows = selectedImport ? stripEmbeddedHeaderRow(parseImportRows(selectedImport.data)) : [];
  const effectiveRows = isEditing ? editableRows : detailRows;

  const autoIsKinderTemplate = selectedImport
    ? detectKinderTemplate(effectiveRows, { ...selectedImport, gradeLevel: editableGradeLevel, filename: editableFilename })
    : false;

  const isKinderTemplate = isEditing
    ? editableTemplateMode === 'AUTO'
      ? autoIsKinderTemplate
      : editableTemplateMode === 'KINDER'
    : autoIsKinderTemplate;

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

    const autoKind = detectKinderTemplate(rows, {
      ...selectedImport,
      gradeLevel: String(selectedImport.gradeLevel || ''),
      filename: String(selectedImport.filename || ''),
    });
    setEditableTemplateMode(autoKind ? 'KINDER' : 'STANDARD');
    setIsEditing(false);
  }, [selectedImport, isDetailModalOpen]);

  const updateRowCell = (rowIndex: number, colIndex: number, value: string) => {
    setEditableRows(prev =>
      prev.map((row, ri) => {
        if (ri !== rowIndex) return row;
        const next = [...row];
        while (next.length <= colIndex) next.push('');
        next[colIndex] = value;
        return next;
      })
    );
  };

  const addEditableRow = () => setEditableRows(prev => [...prev, ['', '', 'Male', '', '', '']]);
  const removeEditableRow = (rowIndex: number) => setEditableRows(prev => prev.filter((_, ri) => ri !== rowIndex));

  const handleSaveEdit = async () => {
    if (!selectedImport) return;
    try {
      const g = String(editableGradeLevel || selectedImport.gradeLevel || '').toUpperCase();
      const isG1 = g.includes('G1') || g.includes('GRADE 1') || g === '1' || g.includes('GRADE ONE');
      const effectiveTemplateMode = isG1 ? 'STANDARD' : editableTemplateMode;
      const effectiveIsKinder = effectiveTemplateMode === 'KINDER';

      const payload = {
        ...selectedImport,
        filename: editableFilename || selectedImport.filename,
        gradeLevel: editableGradeLevel || selectedImport.gradeLevel,
        section: editableSection || selectedImport.section,
        schoolYear,
        data: JSON.stringify([getTemplateHeaders(effectiveIsKinder), ...editableRows]),
      };

      await db.updateSF5Import(payload);
      setSelectedImport(payload);
      setImports(prev =>
        prev.map(imp =>
          imp.id === payload.id
            ? { ...imp, filename: payload.filename, gradeLevel: payload.gradeLevel, section: payload.section }
            : imp
        )
      );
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
    .map(row => row.map(c => String(c ?? '').trim()))
    .filter(cells => {
      const rowText = cells.join(' ').toUpperCase();
      if (rowText.includes('TOTAL') || rowText.includes('SUMMARY TABLE') || rowText.includes('LEVEL OF')) return false;
      return (cells[0] && /\d{10,12}/.test(cells[0])) || (cells[1] && cells[1].length > 2);
    })
    .map(cells => {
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
          actionTaken: appraisal,
        };
      }
      const looksLikeGradeCell = (cells[3] || '').toUpperCase().includes('GRADE');
      return {
        lrn,
        learnerName,
        gender,
        score: '',
        interpretation: '',
        appraisal: looksLikeGradeCell ? '' : cells[5] || '',
        generalAverage: toNum(looksLikeGradeCell ? cells[5] : cells[3]),
        actionTaken: (looksLikeGradeCell ? cells[6] : cells[4]) || '',
      };
    });

  const maleStudents = detailStudents.filter(s => s.gender === 'Male');
  const femaleStudents = detailStudents.filter(s => s.gender === 'Female');
  const allStudents = detailStudents;

  const countByStatus = (list: typeof detailStudents, status: 'PROMOTED' | 'CONDITIONAL' | 'RETAINED' | 'G1_READY' | 'NEEDS_INTERVENTION') => {
    if (status === 'G1_READY') return list.filter(s => String(s.actionTaken).toUpperCase().includes('GRADE ONE READY')).length;
    if (status === 'NEEDS_INTERVENTION') return list.filter(s => String(s.actionTaken).toUpperCase().includes('INTERVENTION')).length;
    if (status === 'PROMOTED') return list.filter(s => { const v = String(s.actionTaken).toUpperCase(); return v.includes('PROMOTED') && !v.includes('CONDITIONAL'); }).length;
    if (status === 'CONDITIONAL') return list.filter(s => String(s.actionTaken).toUpperCase().includes('CONDITIONAL')).length;
    return list.filter(s => String(s.actionTaken).toUpperCase().includes('RETAINED')).length;
  };

  const countRange = (list: typeof detailStudents, min: number, max: number) =>
    list.filter(s => s.generalAverage !== null && s.generalAverage >= min && s.generalAverage <= max).length;

  const countKinderRange = (list: typeof detailStudents, min: number, max: number) =>
    list.filter(s => {
      const score = toNum(s.score);
      return score !== null && score >= min && score <= max;
    }).length;

  const columns: DataTableColumn<any>[] = [
    {
      id: 'filename',
      header: 'Archive Filename',
      sortValue: imp => imp.filename,
      cell: imp => (
        <div className="font-semibold text-slate-900 truncate max-w-[320px]" title={imp.filename}>
          {imp.filename}
        </div>
      ),
    },
    {
      id: 'previousGrade',
      header: 'Prev. Grade',
      sortValue: imp => parsePreviousSection(imp.section, imp.gradeLevel).previousGradeLevel,
      cell: imp => {
        const prev = parsePreviousSection(imp.section, imp.gradeLevel);
        return <StatusBadge tone="blue">{prev.previousGradeLevel}</StatusBadge>;
      },
    },
    {
      id: 'previousSection',
      header: 'Prev. Section',
      sortValue: imp => parsePreviousSection(imp.section, imp.gradeLevel).previousSection,
      cell: imp => {
        const prev = parsePreviousSection(imp.section, imp.gradeLevel);
        return <span className="font-medium text-slate-800">{prev.previousSection}</span>;
      },
    },
    {
      id: 'schoolYear',
      header: 'Repository SY',
      align: 'center',
      sortValue: imp => imp.schoolYear || schoolYear,
      cell: imp => <span className="font-mono text-[11px] tabular-nums text-slate-600">{imp.schoolYear || schoolYear}</span>,
    },
    {
      id: 'importDate',
      header: 'Imported On',
      sortValue: imp => imp.importDate,
      cell: imp => (
        <span className="tabular-nums text-slate-600">
          {imp.importDate ? new Date(imp.importDate).toLocaleDateString() : '—'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      hideable: false,
      sortable: false,
      cell: imp => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <button onClick={() => handleViewDetails(imp.id)} className="btn-primary py-1 px-2.5 text-[11px]">
            Inspect
          </button>
          <button
            onClick={() => handleMigrate(imp)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
            title="Migrate original archive to next school year repository"
          >
            Migrate
          </button>
          <button
            onClick={() => handleDelete(imp.id)}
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
          { label: 'Archived SF5 Files', value: imports.length, sub: `SY ${schoolYear}`, tone: 'blue' },
          { label: 'Grade Levels', value: uniqueGrades.length, sub: 'Distinct grades', tone: 'indigo' },
          { label: 'Sections Archived', value: uniqueSections.length, sub: 'Originating sections', tone: 'emerald' },
          { label: 'Filtered View', value: filteredImports.length, sub: 'Matching archives', tone: 'neutral' },
        ]}
      />

      {loading && imports.length === 0 ? (
        <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Accessing SF5 archive…</div>
      ) : (
        <DataTable
          title="SF5 Digital Repository"
          subtitle="Immutable document archives for previous school year SF5 promotion sheets"
          data={filteredImports}
          columns={columns}
          getRowId={imp => String(imp.id)}
          searchPlaceholder="Search archive filename, grade, or section..."
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchFilter={(imp, q) =>
            String(imp.filename || '').toLowerCase().includes(q) ||
            String(imp.gradeLevel || '').toLowerCase().includes(q) ||
            String(imp.section || '').toLowerCase().includes(q)
          }
          toolbarLeft={
            <>
              <select value={filterGrade} onChange={e => setFilterGrade(e.target.value)} className="enterprise-select">
                <option value="ALL">All Previous Grades</option>
                {uniqueGrades.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
              <select value={filterSection} onChange={e => setFilterSection(e.target.value)} className="enterprise-select">
                <option value="ALL">All Previous Sections</option>
                {uniqueSections.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </>
          }
          onResetFilters={() => {
            setFilterGrade('ALL');
            setFilterSection('ALL');
            setSearchQuery('');
          }}
          csvFilename={`SF5_Repository_${schoolYear}.csv`}
          emptyTitle="No Archived SF5 Records Found"
          emptyDescription="Import previous school year SF5 files via SF5 Promotion to populate this repository archive."
        />
      )}

      {/* Detail Viewer & Editor Modal */}
      <EnterpriseModal
        open={isDetailModalOpen && !!selectedImport}
        onClose={() => {
          setIsDetailModalOpen(false);
          setIsEditing(false);
          setEditableTemplateMode('AUTO');
        }}
        title={isEditing ? editableFilename : selectedImport?.filename || 'SF5 Archive'}
        subtitle="Digital Archive Copy • Previous SY SF5 Source"
        size="full"
        headerActions={
          selectedImport && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (isEditing) {
                    setIsEditing(false);
                    setEditableTemplateMode('AUTO');
                  } else {
                    const g = String(editableGradeLevel || selectedImport.gradeLevel || '').toUpperCase();
                    const isG1 = g.includes('G1') || g.includes('GRADE 1') || g === '1' || g.includes('GRADE ONE');
                    setEditableTemplateMode(isG1 ? 'STANDARD' : editableTemplateMode);
                    setIsEditing(true);
                  }
                }}
                className={isEditing ? 'btn bg-amber-100 text-amber-800 hover:bg-amber-200' : 'btn-ghost'}
              >
                {isEditing ? 'Cancel Edit' : 'Edit Record'}
              </button>

              {isEditing && (
                <select
                  value={editableTemplateMode}
                  onChange={e => {
                    const next = e.target.value as 'AUTO' | 'KINDER' | 'STANDARD';
                    const g = String(editableGradeLevel || selectedImport.gradeLevel || '').toUpperCase();
                    const isG1 = g.includes('G1') || g.includes('GRADE 1') || g === '1' || g.includes('GRADE ONE');
                    setEditableTemplateMode(isG1 && next === 'KINDER' ? 'STANDARD' : next);
                  }}
                  className="enterprise-select"
                >
                  <option value="AUTO">Auto Template</option>
                  <option value="KINDER">SF5-K (Kinder)</option>
                  <option value="STANDARD">SF5 (Grade 1+)</option>
                </select>
              )}
            </div>
          )
        }
        footer={
          <>
            {isEditing && (
              <>
                <button onClick={addEditableRow} className="btn-ghost">+ Add Row</button>
                <button onClick={handleSaveEdit} className="btn-success">Save Changes</button>
              </>
            )}
            <button onClick={() => setIsDetailModalOpen(false)} className="btn-dark">Close Viewer</button>
          </>
        }
      >
        {selectedImport && (
          <div className="mx-auto max-w-5xl bg-white border-2 border-black p-8 text-black font-serif">
            <div className="flex items-center justify-between border-b border-black pb-2">
              <div className="w-20 h-20 flex items-center justify-center">
                <img src="/uploads/logos/500px-Seal_of_the_Department_of_Education_of_the_Philippines.png" alt="DepEd Seal" className="w-full h-full object-contain" />
              </div>
              <div className="text-center flex-1 px-3">
                <p className="text-[10px] font-bold uppercase tracking-widest leading-none">Republic of the Philippines</p>
                <p className="text-[11px] font-black uppercase tracking-widest leading-tight">Department of Education</p>
                <p className="text-[9px] font-bold uppercase mt-1">Region IV-A CALABARZON &nbsp;&nbsp; Division of City Schools &nbsp;&nbsp; Binan</p>
                <h2 className="text-sm font-black uppercase tracking-wide border-t border-black pt-2 mt-2">
                  {isKinderTemplate
                    ? 'School Form 5 Report on Promotion and Level of Proficiency For Kinder (SF5-K)'
                    : 'School Form 5 (SF 5) Report on Promotion and Learning Progress & Achievement'}
                </h2>
                <p className="text-[10px] italic">
                  {isKinderTemplate ? 'End of School Year Kindergarten Appraisal Report' : '(This replaces Forms 18-E1, 18-E2, 18A and List of Graduates)'}
                </p>
              </div>
              <div className="w-24 h-16 flex items-center justify-center">
                <img src="/uploads/logos/Department-of-Education-DepEd-Logo-1024x521-removebg-preview.png" alt="DepEd Logo" className="w-full h-full object-contain" />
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
                    <input value={editableSection} onChange={e => setEditableSection(e.target.value.toUpperCase())} className="w-full text-center bg-transparent outline-none" />
                  ) : (
                    selectedPrevInfo.previousSection || 'ALL KINDERGARTEN STUDENTS'
                  )}
                </div>
                <div className="col-span-1 border-r border-black p-1.5 bg-gray-50 text-center font-bold">School Year</div>
                <div className="col-span-3 p-1.5 text-center font-bold">{schoolYear}</div>
              </div>
            ) : (
              <div className="grid grid-cols-10 gap-x-2 gap-y-2 text-xs my-4">
                <div className="col-span-2 text-right font-bold pr-2">Region</div><div className="col-span-1 border-b border-black text-center">Region IV-A</div>
                <div className="col-span-1 text-right font-bold pr-2">Division</div><div className="col-span-2 border-b border-black text-center">Division of City Schools</div>
                <div className="col-span-1 text-right font-bold pr-2">District</div><div className="col-span-2 border-b border-black text-center">Binan</div><div className="col-span-1" />
                <div className="col-span-2 text-right font-bold pr-2">School ID</div><div className="col-span-1 border-b border-black text-center">502553</div>
                <div className="col-span-1 text-right font-bold pr-2">School Year</div><div className="col-span-2 border-b border-black text-center font-bold">{schoolYear}</div>
                <div className="col-span-1 text-right font-bold pr-2">Curriculum</div><div className="col-span-2 border-b border-black text-center" /><div className="col-span-1" />
                <div className="col-span-2 text-right font-bold pr-2">School Name</div><div className="col-span-3 border-b border-black text-center font-bold uppercase">St. Anthony Integrated School</div>
                <div className="col-span-1 text-right font-bold pr-2">Grade Level</div>
                <div className="col-span-1 border-b border-black text-center font-bold uppercase">
                  {isEditing ? <input value={editableGradeLevel} onChange={e => setEditableGradeLevel(e.target.value)} className="w-full text-center bg-transparent outline-none" /> : selectedPrevInfo.previousGradeLevel || selectedImport.gradeLevel}
                </div>
                <div className="col-span-1 text-right font-bold pr-2">Section</div>
                <div className="col-span-2 border-b border-black text-center font-bold uppercase">
                  {isEditing ? <input value={editableSection} onChange={e => setEditableSection(e.target.value.toUpperCase())} className="w-full text-center bg-transparent outline-none" /> : selectedPrevInfo.previousSection || 'ALL STUDENTS'}
                </div>
              </div>
            )}

            <div className="flex gap-4 mt-2">
              <div className="flex-1">
                <table className="w-full border-collapse border-2 border-black text-[11px]">
                  <thead>
                    <tr className="text-center font-bold text-[10px] bg-gray-50">
                      <th className="border border-black p-2 w-10">&#9633;</th>
                      <th className="border border-black p-2 w-28">LRN</th>
                      <th className="border border-black p-2">LEARNER&apos;S NAME</th>
                      <th className="border border-black p-2 w-24">{isKinderTemplate ? 'Standard Score' : 'GENERAL AVERAGE'}</th>
                      <th className="border border-black p-2 w-32">{isKinderTemplate ? 'Interpretation' : 'ACTION TAKEN'}</th>
                      <th className="border border-black p-2 w-44 text-[9px]">{isKinderTemplate ? 'Appraisal' : 'Did Not Meet Expectations'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailStudents.map((s, idx) => (
                      <tr key={`${s.lrn}-${idx}`}>
                        <td className="border border-black px-2 py-1 text-center">
                          {isEditing ? (
                            <div className="flex flex-col items-center gap-1">
                              <select value={editableRows[idx]?.[2] || 'Male'} onChange={e => updateRowCell(idx, 2, e.target.value)} className="w-full bg-transparent outline-none text-[10px]">
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                              </select>
                              <button type="button" onClick={() => removeEditableRow(idx)} className="text-red-600 font-black text-[10px]">X</button>
                            </div>
                          ) : null}
                        </td>
                        <td className="border border-black px-2 py-1">{isEditing ? <input value={editableRows[idx]?.[0] || ''} onChange={e => updateRowCell(idx, 0, e.target.value)} className="w-full bg-transparent outline-none" /> : s.lrn}</td>
                        <td className="border border-black px-2 py-1">{isEditing ? <input value={editableRows[idx]?.[1] || ''} onChange={e => updateRowCell(idx, 1, e.target.value.toUpperCase())} className="w-full bg-transparent outline-none" /> : s.learnerName}</td>
                        <td className="border border-black px-2 py-1 text-center">{isEditing ? <input value={editableRows[idx]?.[3] || ''} onChange={e => updateRowCell(idx, 3, e.target.value)} className="w-full bg-transparent outline-none text-center" /> : isKinderTemplate ? s.score : s.generalAverage ?? ''}</td>
                        <td className="border border-black px-2 py-1">{isEditing ? <input value={editableRows[idx]?.[4] || ''} onChange={e => updateRowCell(idx, 4, e.target.value)} className="w-full bg-transparent outline-none" /> : isKinderTemplate ? s.interpretation : s.actionTaken}</td>
                        <td className="border border-black px-2 py-1">{isEditing ? <input value={editableRows[idx]?.[5] || ''} onChange={e => updateRowCell(idx, 5, e.target.value)} className="w-full bg-transparent outline-none" /> : s.appraisal}</td>
                      </tr>
                    ))}
                    <tr className="bg-purple-100 border-t-2 border-black">
                      <td colSpan={3} className="border border-black px-2 py-1 font-black text-right uppercase">{detailStudents.length} &lt;=== GRAND TOTAL</td>
                      <td className="border border-black" />
                      <td className="border border-black" />
                      <td className="border border-black" />
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="w-[270px] flex flex-col gap-4">
                <table className="w-full border-collapse border-2 border-black text-[10px] text-center">
                  <thead>
                    <tr><th colSpan={4} className="border border-black p-1 bg-gray-50 font-bold">SUMMARY TABLE</th></tr>
                    <tr className="font-bold"><th className="border border-black p-1">STATUS</th><th className="border border-black p-1">M</th><th className="border border-black p-1">F</th><th className="border border-black p-1">TOTAL</th></tr>
                  </thead>
                  <tbody>
                    <tr><td className="border border-black p-1 text-left pl-2 font-bold">{isKinderTemplate ? 'GRADE ONE READY' : 'PROMOTED'}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(maleStudents, 'G1_READY') : countByStatus(maleStudents, 'PROMOTED')}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(femaleStudents, 'G1_READY') : countByStatus(femaleStudents, 'PROMOTED')}</td><td className="border border-black p-1 font-bold">{isKinderTemplate ? countByStatus(allStudents, 'G1_READY') : countByStatus(allStudents, 'PROMOTED')}</td></tr>
                    <tr><td className="border border-black p-1 text-left pl-2 font-bold">{isKinderTemplate ? 'Needs Further Intervention' : 'CONDITIONALLY PROMOTED'}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(maleStudents, 'NEEDS_INTERVENTION') : countByStatus(maleStudents, 'CONDITIONAL')}</td><td className="border border-black p-1">{isKinderTemplate ? countByStatus(femaleStudents, 'NEEDS_INTERVENTION') : countByStatus(femaleStudents, 'CONDITIONAL')}</td><td className="border border-black p-1 font-bold">{isKinderTemplate ? countByStatus(allStudents, 'NEEDS_INTERVENTION') : countByStatus(allStudents, 'CONDITIONAL')}</td></tr>
                    {!isKinderTemplate && (<tr><td className="border border-black p-1 text-left pl-2 font-bold">RETAINED</td><td className="border border-black p-1">{countByStatus(maleStudents, 'RETAINED')}</td><td className="border border-black p-1">{countByStatus(femaleStudents, 'RETAINED')}</td><td className="border border-black p-1 font-bold">{countByStatus(allStudents, 'RETAINED')}</td></tr>)}
                  </tbody>
                </table>

                <table className="w-full border-collapse border-2 border-black text-[10px] text-center">
                  <thead>
                    <tr><th colSpan={4} className="border border-black p-1 bg-gray-50 font-bold">{isKinderTemplate ? 'LEVEL OF PROFICIENCY' : 'LEVEL OF PROGRESS'}</th></tr>
                    <tr className="font-bold"><th className="border border-black p-1">Descriptor</th><th className="border border-black p-1">M</th><th className="border border-black p-1">F</th><th className="border border-black p-1">TOTAL</th></tr>
                  </thead>
                  <tbody>
                    {isKinderTemplate ? (
                      <>
                        <tr><td className="border border-black p-1 text-left">Highly Advanced : BHS (130+)</td><td className="border border-black p-1">{countKinderRange(maleStudents, 130, 200)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents, 130, 200)}</td><td className="border border-black p-1">{countKinderRange(allStudents, 130, 200)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Slightly Advanced : SBH (120-129)</td><td className="border border-black p-1">{countKinderRange(maleStudents, 120, 129.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents, 120, 129.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents, 120, 129.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Average : AD (80-119)</td><td className="border border-black p-1">{countKinderRange(maleStudents, 80, 119.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents, 80, 119.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents, 80, 119.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Slight Delay : LD (70-79)</td><td className="border border-black p-1">{countKinderRange(maleStudents, 70, 79.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents, 70, 79.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents, 70, 79.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Significant Delay : VLD (&le;69)</td><td className="border border-black p-1">{countKinderRange(maleStudents, 0, 69.99)}</td><td className="border border-black p-1">{countKinderRange(femaleStudents, 0, 69.99)}</td><td className="border border-black p-1">{countKinderRange(allStudents, 0, 69.99)}</td></tr>
                      </>
                    ) : (
                      <>
                        <tr><td className="border border-black p-1 text-left">Did Not Meet (&le;74)</td><td className="border border-black p-1">{countRange(maleStudents, 0, 74.99)}</td><td className="border border-black p-1">{countRange(femaleStudents, 0, 74.99)}</td><td className="border border-black p-1">{countRange(allStudents, 0, 74.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Fairly Satisfactory (75-79)</td><td className="border border-black p-1">{countRange(maleStudents, 75, 79.99)}</td><td className="border border-black p-1">{countRange(femaleStudents, 75, 79.99)}</td><td className="border border-black p-1">{countRange(allStudents, 75, 79.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Satisfactory (80-84)</td><td className="border border-black p-1">{countRange(maleStudents, 80, 84.99)}</td><td className="border border-black p-1">{countRange(femaleStudents, 80, 84.99)}</td><td className="border border-black p-1">{countRange(allStudents, 80, 84.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Very Satisfactory (85-89)</td><td className="border border-black p-1">{countRange(maleStudents, 85, 89.99)}</td><td className="border border-black p-1">{countRange(femaleStudents, 85, 89.99)}</td><td className="border border-black p-1">{countRange(allStudents, 85, 89.99)}</td></tr>
                        <tr><td className="border border-black p-1 text-left">Outstanding (90-100)</td><td className="border border-black p-1">{countRange(maleStudents, 90, 100)}</td><td className="border border-black p-1">{countRange(femaleStudents, 90, 100)}</td><td className="border border-black p-1">{countRange(allStudents, 90, 100)}</td></tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>
    </div>
  );
};

export default SF5Repository;
