import React, { useState, useEffect, useCallback, useRef } from 'react';
import { db } from '../db';

interface StudentExamPageProps {
  exam: {
    id: string;
    title: string;
    subjectName?: string;
    quarter: number;
    examType: string;
    duration?: number | null;
    totalItems: number;
    totalPoints: number;
    instructions?: string | null;
    openAt?: string | null;
    closeAt?: string | null;
  };
  onBack: () => void;
}

const StudentExamPage: React.FC<StudentExamPageProps> = ({ exam, onBack }) => {
  const [session, setSession]       = useState<any>(null);
  const [answers, setAnswers]       = useState<Record<string, string>>({});
  const [current, setCurrent]       = useState(0);
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted]   = useState(false);
  const [results, setResults]       = useState<any>(null);
  const [refreshingReview, setRefreshingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [error, setError]           = useState('');
  const [timeLeft, setTimeLeft]     = useState<number | null>(null);
  const [showReview, setShowReview] = useState(false);
  const autoSaveTimer               = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimer              = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitHandlerRef            = useRef<(forced?: boolean) => Promise<void>>(async () => {});

  // ── Load session ────────────────────────────────────────────────────────────
  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const data = await db.getStudentExamSession(exam.id);
      setSession(data);
      // Merge saved answers
      if (data.answers) {
        setAnswers(data.answers);
      }
      // If already submitted, fetch results
      if (['SUBMITTED', 'GRADED'].includes(data.submission?.status)) {
        setSubmitted(true);
        const res = await db.getStudentExamResults(exam.id);
        setResults(res);
      }
      // The API calculates remaining time to avoid browser/server timezone mismatches.
      if (data.remainingSeconds !== null && data.remainingSeconds !== undefined) {
        const remaining = Number(data.remainingSeconds);
        if (!Number.isFinite(remaining) || remaining < 0) {
          throw new Error('The exam timer returned an invalid remaining time.');
        }
        setTimeLeft(Math.floor(remaining));
      } else {
        setTimeLeft(null);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load exam.');
    }
    setLoading(false);
  }, [exam.id]);

  useEffect(() => { loadSession(); }, [loadSession]);

  // ── Countdown timer ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (timeLeft === null || submitted) return;
    if (timeLeft <= 0) {
      void submitHandlerRef.current(true);
      return;
    }
    countdownTimer.current = setTimeout(() => {
      setTimeLeft(t => t === null ? null : Math.max(0, t - 1));
    }, 1000);
    return () => { if (countdownTimer.current) clearTimeout(countdownTimer.current); };
  }, [timeLeft, submitted]);

  // ── Auto-save every 30 seconds ──────────────────────────────────────────────
  useEffect(() => {
    if (submitted) return;
    autoSaveTimer.current = setInterval(async () => {
      if (Object.keys(answers).length > 0) {
        try {
          await db.submitExamAnswers(exam.id, answers, false);
        } catch {}
      }
    }, 30000);
    return () => { if (autoSaveTimer.current) clearInterval(autoSaveTimer.current); };
  }, [answers, exam.id, submitted]);

  const handleAnswer = (questionId: string, value: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: value }));
  };

  const handleSubmit = async (forced = false) => {
    if (submitting) return;
    if (!forced && !confirm('Submit your exam? You cannot change your answers after submitting.')) return;
    if (countdownTimer.current) clearTimeout(countdownTimer.current);
    if (autoSaveTimer.current)  clearInterval(autoSaveTimer.current);
    setSubmitting(true);
    try {
      await db.submitExamAnswers(exam.id, answers, true);
      setSubmitted(true);
      const res = await db.getStudentExamResults(exam.id);
      setResults(res);
    } catch (e: any) {
      setError(e.message || 'Failed to submit exam.');
      setSubmitting(false);
    }
  };
  submitHandlerRef.current = handleSubmit;

  const refreshReview = async () => {
    setRefreshingReview(true);
    setReviewError('');
    try {
      const res = await db.getStudentExamResults(exam.id);
      setResults(res);
    } catch (e: any) {
      setReviewError(e.message || 'Could not refresh the answer review.');
    } finally {
      setRefreshingReview(false);
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-slate-500">Loading exam…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-lg mx-auto mt-8">
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-red-700 text-sm">{error}</div>
        <button onClick={onBack} className="mt-3 text-sm text-slate-500 hover:text-slate-700">← Back to exams</button>
      </div>
    );
  }

  const questions: any[] = session?.questions || [];
  const q = questions[current];

  // ── Submitted / Results view ────────────────────────────────────────────────
  if (submitted && results) {
    const sub  = results.submission;
    const qs   = results.questions || [];
    const reviewReleased = results.reviewReleased === true;
    const percentage = sub?.percentage == null ? null : Number(sub.percentage);
    const pct = percentage !== null && Number.isFinite(percentage) ? percentage : null;
    const passed = pct != null && pct >= 75;
    const scoreValue = sub?.totalScore == null ? null : Number(sub.totalScore);
    const score = scoreValue !== null && Number.isFinite(scoreValue) ? scoreValue : null;
    const pointsValue = sub?.totalPoints == null ? Number(exam.totalPoints) : Number(sub.totalPoints);
    const points = Number.isFinite(pointsValue) ? pointsValue : null;

    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Result Card */}
        <div className={`rounded-2xl p-6 text-white ${passed ? 'bg-gradient-to-r from-emerald-600 to-teal-600' : 'bg-gradient-to-r from-rose-600 to-red-700'}`}>
          <p className="text-xs font-bold uppercase opacity-70 mb-1">{exam.title}</p>
          <p className="text-4xl font-bold">{pct != null ? `${pct.toFixed(1)}%` : '—'}</p>
          <p className="text-lg font-semibold mt-1 opacity-90">
            {score != null ? score.toFixed(1) : '—'} / {points != null ? points.toFixed(1) : '—'} pts
          </p>
          <p className="mt-2 text-sm opacity-80 font-medium">{passed ? '✓ Passed' : '✗ Did not pass'}</p>
        </div>

        {/* Per-question review */}
        <div className="space-y-3">
          <h3 className="font-semibold text-slate-800 text-sm">Question Review</h3>
          {!reviewReleased && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Correct answers and explanations will be available after all enrolled students assigned to this exam have submitted.
              <button onClick={refreshReview} disabled={refreshingReview}
                className="ml-2 font-semibold underline disabled:opacity-50">
                {refreshingReview ? 'Checking…' : 'Check again'}
              </button>
              {reviewError && <p className="mt-2 text-xs text-red-700">{reviewError}</p>}
            </div>
          )}
          {qs.map((item: any, idx: number) => {
            const choices = Array.isArray(item.choices) ? item.choices : [];
            const myAns   = item.answerText;
            const correct = reviewReleased && (item.isCorrect === 1 || item.isCorrect === '1');
            const needsGrading = reviewReleased && item.isCorrect == null;

            return (
              <div key={idx} className={`bg-white border rounded-xl p-4 ${
                !reviewReleased ? 'border-slate-200' :
                needsGrading ? 'border-amber-200' :
                correct      ? 'border-emerald-200' : 'border-red-200'
              }`}>
                <div className="flex items-start gap-3">
                  <span className={`flex-shrink-0 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                    !reviewReleased ? 'bg-slate-100 text-slate-500' :
                    needsGrading ? 'bg-amber-100 text-amber-700' :
                    correct      ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'
                  }`}>
                    {!reviewReleased ? '•' : needsGrading ? '?' : correct ? '✓' : '✗'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 mb-2">
                      {idx + 1}. {item.questionText}
                    </p>

                    {/* MCQ / T-F */}
                    {choices.length > 0 && (
                      <div className="space-y-1 mb-2">
                        {choices.map((c: any) => {
                          const isSelected = myAns === c.id || myAns === c.text;
                          const isAnswer   = reviewReleased && c.isCorrect;
                          return (
                            <div key={c.id} className={`text-xs px-3 py-1.5 rounded-lg border ${
                              isAnswer   ? 'border-emerald-400 bg-emerald-50 text-emerald-700 font-semibold' :
                              isSelected && reviewReleased ? 'border-red-300 bg-red-50 text-red-700 line-through' :
                              isSelected ? 'border-blue-300 bg-blue-50 text-blue-700' :
                                           'border-slate-100 text-slate-500'
                            }`}>
                              {c.text}
                              {reviewReleased && isAnswer && ' ✓'}
                              {isSelected && (!reviewReleased || !isAnswer) && ' (your answer)'}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Text answer */}
                    {choices.length === 0 && myAns && (
                      <p className="text-xs text-slate-600 italic mb-1">
                        Your answer: <span className="font-medium not-italic">{myAns}</span>
                      </p>
                    )}
                    {reviewReleased && item.correctAnswer && choices.length === 0 && (
                      <p className="text-xs text-emerald-700">Correct: {item.correctAnswer}</p>
                    )}
                    {needsGrading && (
                      <p className="text-xs text-amber-600 font-medium">Pending teacher review</p>
                    )}

                    {/* Points */}
                    <p className="text-[11px] text-slate-400 mt-1">
                      {item.pointsEarned != null ? `${item.pointsEarned} / ${item.points} pts` : `0 / ${item.points} pts`}
                    </p>

                    {/* Explanation */}
                    {reviewReleased && item.explanation && (
                      <div className="mt-2 bg-blue-50 border border-blue-100 text-blue-700 text-xs px-3 py-2 rounded-lg">
                        <span className="font-semibold">Explanation: </span>{item.explanation}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-700">← Back to exams</button>
      </div>
    );
  }

  // ── Submitted (waiting for results) ────────────────────────────────────────
  if (submitted) {
    return (
      <div className="max-w-lg mx-auto text-center py-16 space-y-4">
        <div className="text-5xl">✅</div>
        <h2 className="text-xl font-bold text-slate-800">Exam Submitted!</h2>
        <p className="text-sm text-slate-500">Your answers have been recorded. Results will be available once grading is complete.</p>
        <button onClick={onBack} className="mt-4 px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700">
          Back to Exams
        </button>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="max-w-lg mx-auto text-center py-16 space-y-3">
        <p className="text-slate-400 text-sm">This exam has no questions yet.</p>
        <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-700">← Back</button>
      </div>
    );
  }

  const answered  = questions.filter(q => answers[q.id] !== undefined && answers[q.id] !== '').length;
  const remaining = questions.length - answered;

  // ── Question view ───────────────────────────────────────────────────────────
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Top bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-sm text-slate-800 truncate">{exam.title}</p>
          <p className="text-xs text-slate-400">{exam.subjectName} · Quarter {exam.quarter}</p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          {timeLeft !== null && (
            <div className={`text-sm font-bold tabular-nums px-3 py-1 rounded-lg ${
              timeLeft < 300 ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-slate-100 text-slate-700'
            }`}>
              ⏱ {formatTime(timeLeft)}
            </div>
          )}
          <span className="text-xs text-slate-500 hidden sm:block">{answered}/{questions.length} answered</span>
        </div>
      </div>

      {/* Instructions */}
      {exam.instructions && current === 0 && (
        <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 text-sm text-blue-700">
          <span className="font-semibold">Instructions: </span>{exam.instructions}
        </div>
      )}

      {/* Question navigator */}
      <div className="flex flex-wrap gap-1.5">
        {questions.map((q, idx) => {
          const ans = answers[q.id];
          const filled = ans !== undefined && ans !== '';
          return (
            <button key={q.id} onClick={() => setCurrent(idx)}
              className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                idx === current
                  ? 'bg-blue-600 text-white'
                  : filled
                  ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                  : 'bg-white text-slate-500 border border-slate-200 hover:border-blue-300'
              }`}>
              {idx + 1}
            </button>
          );
        })}
      </div>

      {/* Current question */}
      {q && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          {/* Question header */}
          <div className="flex items-start gap-3 mb-4">
            <span className="flex-shrink-0 w-7 h-7 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">
              {current + 1}
            </span>
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-800 leading-snug">{q.questionText}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{q.points} pt{q.points !== 1 ? 's' : ''}</p>
            </div>
          </div>

          {/* Image */}
          {q.imageUrl && (
            <img src={q.imageUrl} alt="Question illustration" className="rounded-lg max-h-48 object-contain mb-4 mx-auto block" />
          )}

          {/* MCQ / T-F */}
          {(q.questionType === 'MULTIPLE_CHOICE' || q.questionType === 'TRUE_FALSE') && (
            <div className="space-y-2">
              {(q.choices || []).map((choice: any) => {
                const selected = answers[q.id] === choice.id;
                return (
                  <button key={choice.id} onClick={() => handleAnswer(q.id, choice.id)}
                    className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-all ${
                      selected
                        ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                        : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50 text-slate-700'
                    }`}>
                    <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full border mr-2 flex-shrink-0 text-xs ${
                      selected ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-300'
                    }`}>
                      {selected ? '✓' : ''}
                    </span>
                    {choice.text}
                  </button>
                );
              })}
            </div>
          )}

          {/* Short Answer / Identification */}
          {(q.questionType === 'SHORT_ANSWER' || q.questionType === 'IDENTIFICATION') && (
            <input
              type="text"
              value={answers[q.id] || ''}
              onChange={e => handleAnswer(q.id, e.target.value)}
              placeholder="Type your answer here…"
              className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-blue-500"
            />
          )}

          {/* Essay */}
          {q.questionType === 'ESSAY' && (
            <textarea
              value={answers[q.id] || ''}
              onChange={e => handleAnswer(q.id, e.target.value)}
              rows={5}
              placeholder="Write your answer here…"
              className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-blue-500 resize-none"
            />
          )}
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center justify-between">
        <button onClick={() => setCurrent(c => Math.max(0, c - 1))} disabled={current === 0}
          className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-xl hover:bg-slate-50 disabled:opacity-40">
          ← Previous
        </button>

        <span className="text-xs text-slate-500 hidden sm:block">
          {remaining > 0 ? `${remaining} unanswered` : 'All answered ✓'}
        </span>

        {current < questions.length - 1 ? (
          <button onClick={() => setCurrent(c => Math.min(questions.length - 1, c + 1))}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700">
            Next →
          </button>
        ) : (
          <button onClick={() => handleSubmit(false)} disabled={submitting}
            className="px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5">
            {submitting && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {submitting ? 'Submitting…' : 'Submit Exam'}
          </button>
        )}
      </div>

      {/* Final submit button always visible at bottom */}
      {current < questions.length - 1 && (
        <div className="text-center pt-2">
          <button onClick={() => handleSubmit(false)} disabled={submitting}
            className="text-xs text-slate-500 underline hover:text-slate-700">
            Finished? Submit now
          </button>
        </div>
      )}
    </div>
  );
};

export default StudentExamPage;
