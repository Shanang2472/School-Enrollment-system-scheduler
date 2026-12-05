import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { PromotionRecord } from '../types';

interface PromotionPageProps {
  schoolYear: string;
}

const GRADE_LEVELS = ['Kindergarten','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9','Grade 10'];

const PromotionPage: React.FC<PromotionPageProps> = ({ schoolYear }) => {
  const [sections, setSections] = useState<any[]>([]);
  const [selectedSection, setSelectedSection] = useState<string>('');
  const [students, setStudents] = useState<any[]>([]);
  const [records, setRecords] = useState<PromotionRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'section' | 'summary'>('section');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [localActions, setLocalActions] = useState<Record<string, { action: string; generalAverage: string; remarks: string }>>({});

  useEffect(() => {
    db.getSections(schoolYear).then(setSections);
    db.getPromotionRecords(schoolYear).then(setRecords);
  }, [schoolYear]);

  const loadSectionStudents = useCallback(async (sectionId: string) => {
    if (!sectionId) return;
    setLoading(true);
    const rows = await db.getPromotionSummary(schoolYear, sectionId);
    setStudents(rows);
    // Pre-fill from existing records
    const initial: Record<string, any> = {};
    for (const s of rows) {
      initial[s.id] = {
        action: s.promotionRecord?.action || (s.generalAverage && parseFloat(s.generalAverage) >= 75 ? 'PROMOTED' : 'RETAINED'),
        generalAverage: s.generalAverage ?? '',
        remarks: '',
      };
    }
    setLocalActions(initial);
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => {
    if (selectedSection) loadSectionStudents(selectedSection);
  }, [selectedSection, loadSectionStudents]);

  const handleSave = async () => {
    setSaving(true); setError('');
    try {
      const rows = students.map(s => ({
        studentId: s.id,
        gradeLevel: s.gradeLevel,
        action: localActions[s.id]?.action || 'PROMOTED',
        generalAverage: localActions[s.id]?.generalAverage || null,
        remarks: localActions[s.id]?.remarks || null,
      }));
      await db.savePromotion({ schoolYear, sectionId: selectedSection, records: rows });
      await db.getPromotionRecords(schoolYear).then(setRecords);
      await loadSectionStudents(selectedSection);
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const actionColors: Record<string, string> = {
    PROMOTED: 'bg-emerald-100 text-emerald-700',
    RETAINED: 'bg-orange-100 text-orange-700',
    GRADUATED: 'bg-blue-100 text-blue-700',
    TRANSFERRED: 'bg-purple-100 text-purple-700',
    DROPPED: 'bg-red-100 text-red-700',
    COMPLETED: 'bg-teal-100 text-teal-700',
  };

  const summaryByGrade = GRADE_LEVELS.map(gl => {
    const gradeRecs = records.filter(r => r.gradeLevel === gl);
    return {
      grade: gl,
      total: gradeRecs.length,
      promoted: gradeRecs.filter(r => r.action === 'PROMOTED').length,
      retained: gradeRecs.filter(r => r.action === 'RETAINED').length,
      graduated: gradeRecs.filter(r => r.action === 'GRADUATED').length,
      dropped: gradeRecs.filter(r => r.action === 'DROPPED').length,
    };
  }).filter(g => g.total > 0);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-5 gap-3">
        {[
          { label: 'Total Processed', value: records.length },
          { label: 'Promoted', value: records.filter(r => r.action === 'PROMOTED').length, color: 'text-emerald-600' },
          { label: 'Retained', value: records.filter(r => r.action === 'RETAINED').length, color: 'text-orange-600' },
          { label: 'Graduated', value: records.filter(r => r.action === 'GRADUATED').length, color: 'text-blue-600' },
          { label: 'Dropped', value: records.filter(r => r.action === 'DROPPED').length, color: 'text-red-600' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className={`text-2xl font-bold ${s.color || 'text-slate-800'}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        {(['section', 'summary'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            {tab === 'section' ? 'Process Section' : 'Summary Report'}
          </button>
        ))}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {activeTab === 'section' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <select value={selectedSection} onChange={e => setSelectedSection(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
              <option value="">Select section…</option>
              {sections.map((s: any) => <option key={s.id} value={s.id}>{s.gradeLevel} — {s.name}</option>)}
            </select>
            {selectedSection && students.length > 0 && (
              <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Saving…' : 'Save Promotion Records'}
              </button>
            )}
          </div>

          {loading ? (
            <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
          ) : selectedSection && students.length > 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">#</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">LRN</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">General Average</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Action Taken</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((s: any, i: number) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5 text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{s.lastName}, {s.firstName}</td>
                      <td className="px-4 py-2.5 text-slate-500 text-xs font-mono">{s.lrn}</td>
                      <td className="px-4 py-2.5 text-center">
                        <input
                          type="number" step="0.01" min="0" max="100"
                          value={localActions[s.id]?.generalAverage ?? s.generalAverage ?? ''}
                          onChange={e => setLocalActions(p => ({ ...p, [s.id]: { ...p[s.id], generalAverage: e.target.value } }))}
                          className="w-20 border border-slate-200 rounded px-2 py-1 text-sm text-center outline-none focus:border-blue-500 tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <select
                          value={localActions[s.id]?.action || 'PROMOTED'}
                          onChange={e => setLocalActions(p => ({ ...p, [s.id]: { ...p[s.id], action: e.target.value } }))}
                          className="border border-slate-200 rounded px-2 py-1 text-sm outline-none focus:border-blue-500"
                        >
                          {['PROMOTED','RETAINED','GRADUATED','TRANSFERRED','DROPPED','COMPLETED'].map(a => <option key={a} value={a}>{a}</option>)}
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          value={localActions[s.id]?.remarks ?? ''}
                          onChange={e => setLocalActions(p => ({ ...p, [s.id]: { ...p[s.id], remarks: e.target.value } }))}
                          placeholder="Optional…"
                          className="w-full border border-slate-200 rounded px-2 py-1 text-sm outline-none focus:border-blue-500"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : selectedSection ? (
            <div className="text-center py-10 text-slate-400 text-sm">No students in this section.</div>
          ) : null}
        </div>
      )}

      {activeTab === 'summary' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade Level</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Total</th>
                <th className="text-center px-4 py-2.5 font-medium text-emerald-700">Promoted</th>
                <th className="text-center px-4 py-2.5 font-medium text-orange-700">Retained</th>
                <th className="text-center px-4 py-2.5 font-medium text-blue-700">Graduated</th>
                <th className="text-center px-4 py-2.5 font-medium text-red-700">Dropped</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Promotion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryByGrade.map(g => (
                <tr key={g.grade}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{g.grade}</td>
                  <td className="px-4 py-2.5 text-center text-slate-700 font-semibold">{g.total}</td>
                  <td className="px-4 py-2.5 text-center text-emerald-600 font-semibold">{g.promoted}</td>
                  <td className="px-4 py-2.5 text-center text-orange-600 font-semibold">{g.retained}</td>
                  <td className="px-4 py-2.5 text-center text-blue-600 font-semibold">{g.graduated}</td>
                  <td className="px-4 py-2.5 text-center text-red-600 font-semibold">{g.dropped}</td>
                  <td className="px-4 py-2.5 text-center">
                    <span className="font-semibold text-slate-700">
                      {g.total > 0 ? Math.round(((g.promoted + g.graduated) / g.total) * 100) : 0}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {summaryByGrade.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No promotion records for {schoolYear}.</div>}
        </div>
      )}
    </div>
  );
};

export default PromotionPage;
