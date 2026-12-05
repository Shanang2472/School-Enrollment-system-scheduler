import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';

interface AnalyticsPageProps {
  schoolYear: string;
}

type Report = 'overview' | 'attendance' | 'grades' | 'promotion' | 'health' | 'library';

const AnalyticsPage: React.FC<AnalyticsPageProps> = ({ schoolYear }) => {
  const [activeReport, setActiveReport] = useState<Report>('overview');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = useCallback(async (report: Report) => {
    setLoading(true);
    setData(null);
    try {
      const result = await db.getAnalytics(report, schoolYear);
      setData(result);
    } catch {}
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { loadReport(activeReport); }, [activeReport, loadReport]);

  const reports: { id: Report; label: string }[] = [
    { id: 'overview', label: 'Enrollment Overview' },
    { id: 'attendance', label: 'Attendance' },
    { id: 'grades', label: 'Academic Performance' },
    { id: 'promotion', label: 'Promotion / EOSY' },
    { id: 'health', label: 'Health & Nutrition' },
    { id: 'library', label: 'Library' },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* Report Selector */}
      <div className="flex flex-wrap gap-2">
        {reports.map(r => (
          <button key={r.id} onClick={() => setActiveReport(r.id)}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
              activeReport === r.id ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}>
            {r.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="text-center py-16">
          <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-500 mt-2">Loading analytics…</p>
        </div>
      )}

      {!loading && data && activeReport === 'overview' && (
        <div className="space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Total Enrolled', value: data.enrollment?.total, color: 'text-blue-600' },
              { label: 'Male', value: data.enrollment?.male, color: 'text-blue-600' },
              { label: 'Female', value: data.enrollment?.female, color: 'text-pink-600' },
              { label: 'Teachers', value: data.teacherCount, color: 'text-slate-800' },
            ].map(s => (
              <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-5 text-center">
                <p className="text-xs text-slate-500">{s.label}</p>
                <p className={`text-3xl font-bold ${s.color}`}>{s.value ?? '—'}</p>
              </div>
            ))}
          </div>

          {/* By Grade Level */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h3 className="font-semibold text-slate-700 text-sm">Enrollment by Grade Level</h3>
            </div>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade Level</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Total</th>
                  <th className="text-center px-4 py-2.5 font-medium text-blue-600">Male</th>
                  <th className="text-center px-4 py-2.5 font-medium text-pink-600">Female</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.byGrade || []).map((g: any) => (
                  <tr key={g.gradeLevel}>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{g.gradeLevel}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-slate-800 tabular-nums">{g.total}</td>
                    <td className="px-4 py-2.5 text-center text-blue-600 tabular-nums">{g.male}</td>
                    <td className="px-4 py-2.5 text-center text-pink-600 tabular-nums">{g.female}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* By Section */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h3 className="font-semibold text-slate-700 text-sm">Sections</h3>
            </div>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Section</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Adviser</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Enrolled</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Capacity</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Fill %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.bySection || []).map((s: any) => {
                  const pct = s.capacity > 0 ? Math.round((s.enrolled / s.capacity) * 100) : 0;
                  return (
                    <tr key={s.section + s.gradeLevel}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{s.section}</td>
                      <td className="px-4 py-2.5 text-slate-500">{s.gradeLevel}</td>
                      <td className="px-4 py-2.5 text-slate-500">{s.adviserName || '—'}</td>
                      <td className="px-4 py-2.5 text-center font-semibold tabular-nums text-slate-800">{s.enrolled}</td>
                      <td className="px-4 py-2.5 text-center text-slate-500 tabular-nums">{s.capacity}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`font-semibold tabular-nums ${pct >= 90 ? 'text-orange-600' : pct >= 70 ? 'text-amber-600' : 'text-emerald-600'}`}>
                          {pct}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && data && activeReport === 'grades' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Subject</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade Level</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Students</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Average</th>
                <th className="text-center px-4 py-2.5 font-medium text-emerald-700">Passing</th>
                <th className="text-center px-4 py-2.5 font-medium text-red-700">Failing</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Min</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Max</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(Array.isArray(data) ? data : []).map((s: any) => (
                <tr key={s.subjectName + s.gradeLevel}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{s.subjectName}</td>
                  <td className="px-4 py-2.5 text-slate-500">{s.gradeLevel}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{s.studentCount}</td>
                  <td className="px-4 py-2.5 text-center font-semibold tabular-nums">
                    <span className={parseFloat(s.avgGrade) >= 75 ? 'text-emerald-600' : 'text-red-600'}>
                      {s.avgGrade}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-center text-emerald-600 font-semibold tabular-nums">{s.passing}</td>
                  <td className="px-4 py-2.5 text-center text-red-600 font-semibold tabular-nums">{s.failing}</td>
                  <td className="px-4 py-2.5 text-center text-slate-500 tabular-nums">{s.minGrade}</td>
                  <td className="px-4 py-2.5 text-center text-slate-500 tabular-nums">{s.maxGrade}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!Array.isArray(data) || data.length === 0) && <div className="text-center py-10 text-slate-400 text-sm">No grade data available.</div>}
        </div>
      )}

      {!loading && data && activeReport === 'promotion' && (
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
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Avg Grade</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Promo Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(Array.isArray(data) ? data : []).map((g: any) => (
                <tr key={g.gradeLevel}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{g.gradeLevel}</td>
                  <td className="px-4 py-2.5 text-center font-semibold tabular-nums">{g.total}</td>
                  <td className="px-4 py-2.5 text-center text-emerald-600 font-semibold tabular-nums">{g.promoted}</td>
                  <td className="px-4 py-2.5 text-center text-orange-600 font-semibold tabular-nums">{g.retained}</td>
                  <td className="px-4 py-2.5 text-center text-blue-600 font-semibold tabular-nums">{g.graduated}</td>
                  <td className="px-4 py-2.5 text-center text-red-600 font-semibold tabular-nums">{g.dropped}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{g.avgGrade ?? '—'}</td>
                  <td className="px-4 py-2.5 text-center font-semibold tabular-nums">
                    {g.total > 0 ? Math.round(((g.promoted + g.graduated) / g.total) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!Array.isArray(data) || data.length === 0) && <div className="text-center py-10 text-slate-400 text-sm">No promotion data available.</div>}
        </div>
      )}

      {!loading && data && activeReport === 'library' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Total Books', value: data.stats?.totalBooks },
              { label: 'Available', value: data.stats?.available },
              { label: 'Currently Borrowed', value: data.stats?.borrowed },
            ].map(s => (
              <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-5 text-center">
                <p className="text-xs text-slate-500">{s.label}</p>
                <p className="text-3xl font-bold text-slate-800">{s.value ?? '—'}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && data && activeReport === 'health' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade Level</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Total</th>
                <th className="text-center px-4 py-2.5 font-medium text-emerald-700">Normal</th>
                <th className="text-center px-4 py-2.5 font-medium text-orange-700">Overweight</th>
                <th className="text-center px-4 py-2.5 font-medium text-red-700">Obese</th>
                <th className="text-center px-4 py-2.5 font-medium text-blue-700">Underweight</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Avg Height</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Avg Weight</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(Array.isArray(data) ? data : []).map((g: any) => (
                <tr key={g.gradeLevel}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{g.gradeLevel}</td>
                  <td className="px-4 py-2.5 text-center font-semibold tabular-nums">{g.total}</td>
                  <td className="px-4 py-2.5 text-center text-emerald-600 font-semibold tabular-nums">{g.normal}</td>
                  <td className="px-4 py-2.5 text-center text-orange-600 font-semibold tabular-nums">{g.overweight}</td>
                  <td className="px-4 py-2.5 text-center text-red-600 font-semibold tabular-nums">{g.obese}</td>
                  <td className="px-4 py-2.5 text-center text-blue-600 font-semibold tabular-nums">{g.underweight}</td>
                  <td className="px-4 py-2.5 text-center text-slate-600 tabular-nums">{g.avgHeight} cm</td>
                  <td className="px-4 py-2.5 text-center text-slate-600 tabular-nums">{g.avgWeight} kg</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!Array.isArray(data) || data.length === 0) && <div className="text-center py-10 text-slate-400 text-sm">No SF8 data available.</div>}
        </div>
      )}

      {!loading && data && activeReport === 'attendance' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Month</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Section ID</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Students</th>
                <th className="text-center px-4 py-2.5 font-medium text-red-700">Absences</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(Array.isArray(data) ? data : []).map((r: any, i: number) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 font-medium text-slate-800 tabular-nums">{r.monthKey}</td>
                  <td className="px-4 py-2.5 text-slate-500 font-mono text-xs">{r.sectionId}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{r.students}</td>
                  <td className="px-4 py-2.5 text-center text-red-600 font-semibold tabular-nums">{r.totalAbsences}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!Array.isArray(data) || data.length === 0) && <div className="text-center py-10 text-slate-400 text-sm">No attendance data available.</div>}
        </div>
      )}
    </div>
  );
};

export default AnalyticsPage;
