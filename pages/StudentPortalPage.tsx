import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { db } from '../db';
import StudentExamPage from '../components/StudentExamPage';

interface Props {
  schoolYear: string;
}

const StudentPortalPage: React.FC<Props> = ({ schoolYear }) => {
  const [data, setData]           = useState<any>(null);
  const [tab, setTab]             = useState<'overview' | 'schedule' | 'grades' | 'attendance' | 'exams'>('overview');
  const [error, setError]         = useState('');
  const [exams, setExams]         = useState<any[]>([]);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState('');
  const [openExam, setOpenExam]   = useState<any | null>(null);

  useEffect(() => {
    db.getPortalData(schoolYear).then(setData).catch(e => setError(e instanceof Error ? e.message : 'Failed to load portal'));
  }, [schoolYear]);

  const loadExams = useCallback(async () => {
    setExamsLoading(true);
    setExamsError('');
    try {
      setExams(await db.getStudentExams(schoolYear));
    } catch (e) {
      setExams([]);
      setExamsError(e instanceof Error ? e.message : 'Failed to load exams.');
    } finally {
      setExamsLoading(false);
    }
  }, [schoolYear]);

  useEffect(() => {
    if (tab !== 'exams') return;
    void loadExams();
  }, [tab, loadExams]);

  useEffect(() => {
    if (tab !== 'exams') return;
    const refreshOnFocus = () => { void loadExams(); };
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [tab, loadExams]);

  const attendanceSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    (data?.attendance || []).forEach((row: any) => {
      Object.values(row.dailyCodes || {}).forEach((code: any) => {
        if (code === 'A') absent++;
        else if (code === 'TL' || code === 'TC') late++;
        else if (code === '' || code == null) present++;
      });
    });
    return { present, absent, late };
  }, [data]);

  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>;
  if (!data) return <div className="py-12 text-center text-slate-400">Loading student portal...</div>;

  // If student opened an exam, render the exam page fullscreen
  if (openExam) {
    return <StudentExamPage exam={openExam} onBack={() => { setOpenExam(null); setTab('exams'); void loadExams(); }} />;
  }

  const student = data.student;
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-blue-700 to-indigo-700 p-5 text-white">
        <p className="text-xs font-bold uppercase opacity-70">Student Portal</p>
        <h2 className="mt-1 text-2xl font-bold">{student.firstName} {student.middleName || ''} {student.lastName}</h2>
        <p className="mt-2 text-sm opacity-90">{student.gradeLevel} · {student.sectionName || 'No section'} · LRN {student.lrn}</p>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {(['overview', 'schedule', 'grades', 'attendance', 'exams'] as const).map(item => (
          <button key={item} onClick={() => setTab(item)} className={`px-4 py-2 rounded-lg text-sm font-bold capitalize whitespace-nowrap ${tab === item ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>
            {item === 'exams' ? '📝 Exams' : item}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">General Average</p><p className="mt-1 text-2xl font-bold">{student.generalAverage ?? '-'}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Attendance</p><p className="mt-1 text-lg font-bold"><span className="text-rose-600">{attendanceSummary.absent} absent</span> · {attendanceSummary.late} late</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Enrollment Status</p><p className="mt-1 text-lg font-bold">{student.enrollmentStatus || 'ENROLLED'}</p></div>
        </div>
      )}

      {tab === 'schedule' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Time</th><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-left">Teacher</th><th className="px-3 py-3 text-left">Days</th></tr></thead>
          <tbody>{data.schedules.map((row: any) => <tr key={row.id} className="border-t"><td className="px-3 py-3">{row.startTime}–{row.endTime}</td><td className="px-3 py-3 font-semibold">{row.subject}</td><td className="px-3 py-3">{row.teacherName || '-'}</td><td className="px-3 py-3">{Array.isArray(row.days) ? row.days.join(', ') : row.days}</td></tr>)}</tbody></table>
        </div>
      )}

      {tab === 'grades' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-center">Quarter</th><th className="px-3 py-3 text-center">Grade</th><th className="px-3 py-3 text-left">Remarks</th></tr></thead>
          <tbody>{data.grades.map((row: any) => <tr key={row.id} className="border-t"><td className="px-3 py-3 font-semibold">{row.subjectName}</td><td className="px-3 py-3 text-center">{row.quarter}</td><td className="px-3 py-3 text-center font-bold">{row.quarterGrade ?? '-'}</td><td className="px-3 py-3">{row.remarks || '-'}</td></tr>)}</tbody></table>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Month</th><th className="px-3 py-3 text-center">Absences</th><th className="px-3 py-3 text-center">Tardies</th><th className="px-3 py-3 text-left">Remarks</th></tr></thead>
          <tbody>{data.attendance.map((row: any, index: number) => {
            const values = Object.values(row.dailyCodes || {});
            return <tr key={`${row.monthKey}-${index}`} className="border-t"><td className="px-3 py-3 font-semibold">{row.monthKey}</td><td className="px-3 py-3 text-center">{values.filter(code => code === 'A').length}</td><td className="px-3 py-3 text-center">{values.filter(code => code === 'TL' || code === 'TC').length}</td><td className="px-3 py-3">{row.remarks || '-'}</td></tr>;
          })}</tbody></table>
        </div>
      )}

      {tab === 'exams' && (
        <StudentExamsTab
          exams={exams}
          loading={examsLoading}
          error={examsError}
          onRefresh={loadExams}
          onTakeExam={setOpenExam}
        />
      )}
    </div>
  );
};

// ─── Student Exams Tab ────────────────────────────────────────────────────────
interface StudentExamsTabProps {
  exams: any[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onTakeExam: (exam: any) => void;
}

const StudentExamsTab: React.FC<StudentExamsTabProps> = ({ exams, loading, error, onRefresh, onTakeExam }) => {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (exams.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-3xl mb-2">📋</p>
        <p className={`text-sm ${error ? 'text-rose-600' : 'text-slate-500'}`}>
          {error || 'No published exams are available for you right now.'}
        </p>
        <button onClick={onRefresh} className="mt-3 text-xs font-semibold text-blue-600 hover:underline">
          Refresh exams
        </button>
      </div>
    );
  }

  const hasSubmitted = (exam: any) => ['SUBMITTED', 'GRADED'].includes(exam.submissionStatus);
  const open   = exams.filter(e => e.isOpen && !hasSubmitted(e));
  const upcoming = exams.filter(e => e.isUpcoming && !e.isPast && !hasSubmitted(e));
  const done   = exams.filter(hasSubmitted);
  const closed = exams.filter(e => e.isPast && !hasSubmitted(e));

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button onClick={onRefresh} className="px-3 py-1.5 text-xs font-semibold text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50">
          Refresh exams
        </button>
      </div>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

      {/* Open / Available */}
      {open.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Available Now</h3>
          <div className="space-y-2">
            {open.map(exam => (
              <ExamCard key={exam.id} exam={exam} onTake={onTakeExam} />
            ))}
          </div>
        </div>
      )}

      {upcoming.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Upcoming</h3>
          <div className="space-y-2">
            {upcoming.map(exam => (
              <ExamCard key={exam.id} exam={exam} onTake={onTakeExam} />
            ))}
          </div>
        </div>
      )}

      {/* Submitted / Done */}
      {done.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Completed</h3>
          <div className="space-y-2">
            {done.map(exam => (
              <ExamCard key={exam.id} exam={exam} onTake={onTakeExam} />
            ))}
          </div>
        </div>
      )}

      {/* Closed without submission */}
      {closed.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Missed / Closed</h3>
          <div className="space-y-2">
            {closed.map(exam => (
              <ExamCard key={exam.id} exam={exam} onTake={onTakeExam} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Exam Card ─────────────────────────────────────────────────────────────────
const ExamCard: React.FC<{ exam: any; onTake: (exam: any) => void }> = ({ exam, onTake }) => {
  const submitted = ['SUBMITTED', 'GRADED'].includes(exam.submissionStatus);
  const isPast    = exam.isPast && !submitted;
  const isOpen    = exam.isOpen && !submitted;
  const isUpcoming = exam.isUpcoming && !submitted;

  const percentage = exam.percentage == null ? null : Number(exam.percentage);
  const pct = percentage !== null && Number.isFinite(percentage) ? percentage : null;
  const scoreValue = exam.totalScore == null ? null : Number(exam.totalScore);
  const score = scoreValue !== null && Number.isFinite(scoreValue) ? scoreValue : null;
  const passed = pct != null && pct >= 75;

  return (
    <div className={`rounded-xl border p-4 bg-white flex items-center gap-4 ${
      submitted ? 'border-emerald-200 bg-emerald-50/30' :
      isPast    ? 'border-slate-200 opacity-60' :
      isOpen    ? 'border-blue-200 shadow-sm' :
                  'border-slate-200'
    }`}>
      {/* Icon */}
      <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-xl ${
        submitted ? 'bg-emerald-100' : isOpen ? 'bg-blue-100' : 'bg-slate-100'
      }`}>
        {submitted ? '✅' : isOpen ? '📝' : '🔒'}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-slate-800 text-sm truncate">{exam.title}</p>
        <p className="text-xs text-slate-500 mt-0.5">
          {exam.subjectName} · Quarter {exam.quarter} · {exam.questionCount ?? exam.totalItems} items · {exam.totalPoints} pts
        </p>
        {exam.examDate && <p className="text-xs text-slate-400">Date: {exam.examDate}</p>}
        {exam.duration && <p className="text-xs text-slate-400">Duration: {exam.duration} min</p>}
        {exam.openAt && !submitted && (
          <p className="text-xs text-blue-600">Opens: {new Date(exam.openAt).toLocaleString()}</p>
        )}
        {exam.closeAt && !submitted && (
          <p className="text-xs text-slate-400">Closes: {new Date(exam.closeAt).toLocaleString()}</p>
        )}
      </div>

      {/* Score / Action */}
      <div className="flex-shrink-0 text-right">
        {submitted && pct != null ? (
          <div>
            <p className={`text-lg font-bold ${passed ? 'text-emerald-600' : 'text-red-600'}`}>{pct.toFixed(1)}%</p>
            <p className="text-xs text-slate-500">{score != null ? score.toFixed(1) : '—'} / {exam.totalPoints} pts</p>
            <button onClick={() => onTake(exam)}
              className="mt-1 text-xs text-blue-600 hover:underline">View Results</button>
          </div>
        ) : submitted ? (
          <div>
            <p className="text-xs text-emerald-600 font-semibold">Submitted</p>
            <button onClick={() => onTake(exam)}
              className="mt-1 text-xs text-blue-600 hover:underline">View Results</button>
          </div>
        ) : isPast ? (
          <span className="text-xs text-slate-400 font-medium">Closed</span>
        ) : isUpcoming ? (
          <span className="text-xs text-blue-600 font-medium">Scheduled</span>
        ) : isOpen && (exam.questionCount > 0 || exam.totalItems > 0) ? (
          <button onClick={() => onTake(exam)}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-bold rounded-xl hover:bg-blue-700 transition-colors">
            Take Exam →
          </button>
        ) : (
          <span className="text-xs text-amber-600 font-medium">No questions</span>
        )}
      </div>
    </div>
  );
};

export default StudentPortalPage;
