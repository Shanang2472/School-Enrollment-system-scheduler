import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';

// ─── Types ────────────────────────────────────────────────────────────────────
export type QuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY' | 'IDENTIFICATION';

interface Choice {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface Question {
  id?: string;
  examinationId: string;
  sortOrder: number;
  questionType: QuestionType;
  questionText: string;
  imageUrl?: string;
  points: number;
  choices: Choice[];
  correctAnswer?: string;
  explanation?: string;
}

interface QuestionnaireBuilderProps {
  exam: {
    id: string;
    title: string;
    totalItems: number;
    totalPoints: number;
    isPublished: boolean | number;
    openAt?: string | null;
    closeAt?: string | null;
  };
  onClose: () => void;
  onExamUpdated?: () => void;
}

const QUESTION_TYPES: { value: QuestionType; label: string; icon: string }[] = [
  { value: 'MULTIPLE_CHOICE', label: 'Multiple Choice',  icon: '◉' },
  { value: 'TRUE_FALSE',      label: 'True / False',     icon: '◎' },
  { value: 'SHORT_ANSWER',    label: 'Short Answer',     icon: '—' },
  { value: 'IDENTIFICATION',  label: 'Identification',   icon: '🔍' },
  { value: 'ESSAY',           label: 'Essay',            icon: '✎' },
];

const makeChoice = (): Choice => ({
  id: 'c-' + Math.random().toString(36).slice(2, 8),
  text: '',
  isCorrect: false,
});

const defaultQuestion = (examId: string, sortOrder: number): Question => ({
  examinationId: examId,
  sortOrder,
  questionType: 'MULTIPLE_CHOICE',
  questionText: '',
  points: 1,
  choices: [makeChoice(), makeChoice(), makeChoice(), makeChoice()],
  correctAnswer: '',
  explanation: '',
});

// ─── Main component ───────────────────────────────────────────────────────────
const QuestionnaireBuilder: React.FC<QuestionnaireBuilderProps> = ({ exam, onClose, onExamUpdated }) => {
  const [questions, setQuestions]     = useState<Question[]>([]);
  const [loading, setLoading]         = useState(true);
  const [editing, setEditing]         = useState<Question | null>(null);
  const [saving, setSaving]           = useState(false);
  const [deleting, setDeleting]       = useState<string | null>(null);
  const [error, setError]             = useState('');
  const [success, setSuccess]         = useState('');
  const [showWindow, setShowWindow]   = useState(false);
  const [openAt, setOpenAt]           = useState(exam.openAt ?? '');
  const [closeAt, setCloseAt]         = useState(exam.closeAt ?? '');
  const [savingWindow, setSavingWindow] = useState(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    const qs = await db.getExamQuestions(exam.id);
    setQuestions(qs);
    setLoading(false);
  }, [exam.id]);

  useEffect(() => { loadQuestions(); }, [loadQuestions]);

  const startNew = () => {
    setEditing(defaultQuestion(exam.id, questions.length + 1));
    setError('');
    setSuccess('');
  };

  const startEdit = (q: Question) => {
    // Deep copy so we can mutate locally
    setEditing(JSON.parse(JSON.stringify(q)));
    setError('');
    setSuccess('');
  };

  const handleTypeChange = (type: QuestionType) => {
    if (!editing) return;
    let choices: Choice[] = editing.choices;
    if (type === 'MULTIPLE_CHOICE') {
      choices = choices.length >= 2 ? choices : [makeChoice(), makeChoice(), makeChoice(), makeChoice()];
    } else if (type === 'TRUE_FALSE') {
      choices = [
        { id: 'true',  text: 'True',  isCorrect: false },
        { id: 'false', text: 'False', isCorrect: false },
      ];
    } else {
      choices = [];
    }
    setEditing({ ...editing, questionType: type, choices });
  };

  const handleSave = async () => {
    if (!editing) return;
    setError(''); setSuccess('');
    if (!editing.questionText.trim()) { setError('Question text is required.'); return; }
    if (editing.points <= 0)          { setError('Points must be greater than 0.'); return; }

    // Validate MCQ has at least one correct choice
    if (['MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(editing.questionType)) {
      const hasCorrect = editing.choices.some(c => c.isCorrect);
      if (!hasCorrect) { setError('Mark at least one correct answer.'); return; }
      const emptyChoice = editing.choices.find(c => !c.text.trim());
      if (emptyChoice) { setError('All answer choices must have text.'); return; }
    }

    setSaving(true);
    try {
      const res = await db.saveExamQuestion({
        id:            editing.id,
        examinationId: editing.examinationId,
        sortOrder:     editing.sortOrder,
        questionType:  editing.questionType,
        questionText:  editing.questionText,
        imageUrl:      editing.imageUrl || null,
        points:        editing.points,
        choices:       ['MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(editing.questionType) ? editing.choices : null,
        correctAnswer: ['SHORT_ANSWER', 'IDENTIFICATION'].includes(editing.questionType) ? editing.correctAnswer : null,
        explanation:   editing.explanation || null,
      });
      setSuccess('Question saved successfully.');
      setEditing(null);
      await loadQuestions();
      if (onExamUpdated) onExamUpdated();
    } catch (e: any) {
      setError(e.message || 'Failed to save question.');
    }
    setSaving(false);
  };

  const handleDelete = async (qId: string) => {
    if (!confirm('Delete this question? This cannot be undone.')) return;
    setDeleting(qId);
    try {
      await db.deleteExamQuestion(qId);
      await loadQuestions();
      if (onExamUpdated) onExamUpdated();
    } catch (e: any) {
      setError(e.message || 'Failed to delete question.');
    }
    setDeleting(null);
  };

  const handleSaveWindow = async () => {
    setSavingWindow(true);
    try {
      await db.updateExamWindow(exam.id, openAt || null, closeAt || null);
      setSuccess('Exam availability window saved.');
      setShowWindow(false);
    } catch (e: any) {
      setError(e.message || 'Failed to save window.');
    }
    setSavingWindow(false);
  };

  const totalPoints = questions.reduce((s, q) => s + Number(q.points || 0), 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-stretch justify-end">
      <div className="w-full max-w-3xl bg-white h-full flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="font-bold text-slate-800 text-base leading-tight truncate">{exam.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {questions.length} question{questions.length !== 1 ? 's' : ''} · {totalPoints.toFixed(1)} total pts
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 ml-4">
            <button
              onClick={() => { setShowWindow(v => !v); setError(''); setSuccess(''); }}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600"
            >
              ⏱ Availability
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
        </div>

        {/* Availability window panel */}
        {showWindow && (
          <div className="border-b border-blue-100 bg-blue-50 px-5 py-4 flex-shrink-0">
            <p className="text-xs font-semibold text-blue-700 mb-3">Set Exam Availability Window</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Opens At (optional)</label>
                <input type="datetime-local" value={openAt} onChange={e => setOpenAt(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Closes At (optional)</label>
                <input type="datetime-local" value={closeAt} onChange={e => setCloseAt(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white" />
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={handleSaveWindow} disabled={savingWindow}
                className="px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {savingWindow ? 'Saving…' : 'Save Window'}
              </button>
              <button onClick={() => setShowWindow(false)} className="px-3 py-1.5 border border-slate-200 text-xs font-medium rounded-lg hover:bg-white">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Alerts */}
        {error   && <div className="mx-5 mt-3 bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg flex-shrink-0">{error}</div>}
        {success && <div className="mx-5 mt-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-3 py-2 rounded-lg flex-shrink-0">{success}</div>}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {/* Question Editor */}
              {editing && (
                <QuestionEditor
                  question={editing}
                  onChange={setEditing}
                  onTypeChange={handleTypeChange}
                  onSave={handleSave}
                  onCancel={() => { setEditing(null); setError(''); }}
                  saving={saving}
                />
              )}

              {/* Question List */}
              {!editing && (
                <>
                  <button onClick={startNew}
                    className="w-full py-2.5 border-2 border-dashed border-blue-300 text-blue-600 text-sm font-medium rounded-xl hover:border-blue-400 hover:bg-blue-50 transition-colors">
                    + Add Question
                  </button>

                  {questions.length === 0 && (
                    <div className="text-center py-12 text-slate-400">
                      <p className="text-3xl mb-2">📝</p>
                      <p className="text-sm">No questions yet. Add your first question above.</p>
                    </div>
                  )}

                  <div className="space-y-2">
                    {questions.map((q, idx) => (
                      <QuestionCard
                        key={q.id}
                        question={q}
                        index={idx + 1}
                        onEdit={() => startEdit(q)}
                        onDelete={() => q.id && handleDelete(q.id)}
                        deleting={deleting === q.id}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── Question Card ─────────────────────────────────────────────────────────────
const QuestionCard: React.FC<{
  question: Question;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}> = ({ question, index, onEdit, onDelete, deleting }) => {
  const typeLabel = QUESTION_TYPES.find(t => t.value === question.questionType)?.label ?? question.questionType;
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors">
      <div className="flex items-start gap-3">
        <span className="flex-shrink-0 w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center mt-0.5">
          {index}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-slate-800 font-medium leading-snug line-clamp-2">{question.questionText}</p>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="text-[10px] bg-blue-50 text-blue-600 font-semibold px-2 py-0.5 rounded-full border border-blue-100">{typeLabel}</span>
            <span className="text-[10px] text-slate-500">{question.points} pt{question.points !== 1 ? 's' : ''}</span>
            {['MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(question.questionType) && (
              <span className="text-[10px] text-slate-400">{question.choices.length} choice{question.choices.length !== 1 ? 's' : ''}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={onEdit} className="p-1.5 text-slate-400 hover:text-blue-600 rounded hover:bg-blue-50">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button onClick={onDelete} disabled={deleting} className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 disabled:opacity-50">
            {deleting ? (
              <div className="w-4 h-4 border-2 border-red-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Question Editor ──────────────────────────────────────────────────────────
const QuestionEditor: React.FC<{
  question: Question;
  onChange: (q: Question) => void;
  onTypeChange: (t: QuestionType) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
}> = ({ question, onChange, onTypeChange, onSave, onCancel, saving }) => {
  const isChoiceBased = ['MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(question.questionType);
  const isTextBased   = ['SHORT_ANSWER', 'IDENTIFICATION'].includes(question.questionType);

  const addChoice = () => onChange({ ...question, choices: [...question.choices, makeChoice()] });

  const updateChoice = (idx: number, patch: Partial<Choice>) => {
    const choices = question.choices.map((c, i) => i === idx ? { ...c, ...patch } : c);
    onChange({ ...question, choices });
  };

  const removeChoice = (idx: number) => {
    if (question.choices.length <= 2) return;
    onChange({ ...question, choices: question.choices.filter((_, i) => i !== idx) });
  };

  const toggleCorrect = (idx: number) => {
    // For MCQ allow multiple correct; for T/F allow only one
    if (question.questionType === 'TRUE_FALSE') {
      const choices = question.choices.map((c, i) => ({ ...c, isCorrect: i === idx }));
      onChange({ ...question, choices });
    } else {
      const choices = question.choices.map((c, i) => i === idx ? { ...c, isCorrect: !c.isCorrect } : c);
      onChange({ ...question, choices });
    }
  };

  return (
    <div className="bg-white border-2 border-blue-200 rounded-xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-slate-800 text-sm">
          {question.id ? 'Edit Question' : 'New Question'}
        </h4>
        <div className="flex gap-2">
          <button onClick={onCancel} className="px-3 py-1.5 border border-slate-200 text-xs font-medium rounded-lg hover:bg-slate-50">
            Cancel
          </button>
          <button onClick={onSave} disabled={saving}
            className="px-4 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5">
            {saving && <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {saving ? 'Saving…' : 'Save Question'}
          </button>
        </div>
      </div>

      {/* Type selector */}
      <div>
        <label className="text-xs font-medium text-slate-600 mb-2 block">Question Type</label>
        <div className="flex flex-wrap gap-1.5">
          {QUESTION_TYPES.map(t => (
            <button key={t.value} onClick={() => onTypeChange(t.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                question.questionType === t.value
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600'
              }`}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Question text */}
      <div>
        <label className="text-xs font-medium text-slate-600 mb-1 block">Question *</label>
        <textarea
          value={question.questionText}
          onChange={e => onChange({ ...question, questionText: e.target.value })}
          rows={3}
          placeholder="Type your question here…"
          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none"
        />
      </div>

      {/* Points */}
      <div className="flex gap-3">
        <div className="w-28">
          <label className="text-xs font-medium text-slate-600 mb-1 block">Points</label>
          <input type="number" min="0.5" step="0.5"
            value={question.points}
            onChange={e => onChange({ ...question, points: parseFloat(e.target.value) || 1 })}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex-1">
          <label className="text-xs font-medium text-slate-600 mb-1 block">Image URL (optional)</label>
          <input type="url"
            value={question.imageUrl || ''}
            onChange={e => onChange({ ...question, imageUrl: e.target.value })}
            placeholder="https://…"
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Choices (MCQ / T-F) */}
      {isChoiceBased && (
        <div>
          <label className="text-xs font-medium text-slate-600 mb-2 block">
            Answer Choices <span className="text-slate-400">(check the correct one{question.questionType === 'MULTIPLE_CHOICE' ? 's' : ''})</span>
          </label>
          <div className="space-y-2">
            {question.choices.map((choice, idx) => (
              <div key={choice.id} className="flex items-center gap-2">
                <button onClick={() => toggleCorrect(idx)}
                  className={`flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                    choice.isCorrect ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300 hover:border-emerald-400'
                  }`}>
                  {choice.isCorrect && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7"/></svg>}
                </button>
                <input
                  value={choice.text}
                  onChange={e => updateChoice(idx, { text: e.target.value })}
                  disabled={question.questionType === 'TRUE_FALSE'}
                  placeholder={`Choice ${String.fromCharCode(65 + idx)}`}
                  className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500"
                />
                {question.questionType === 'MULTIPLE_CHOICE' && question.choices.length > 2 && (
                  <button onClick={() => removeChoice(idx)} className="p-1 text-slate-300 hover:text-red-500 rounded">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
                  </button>
                )}
              </div>
            ))}
          </div>
          {question.questionType === 'MULTIPLE_CHOICE' && (
            <button onClick={addChoice} className="mt-2 text-xs text-blue-600 hover:underline">
              + Add another choice
            </button>
          )}
        </div>
      )}

      {/* Correct answer for text types */}
      {isTextBased && (
        <div>
          <label className="text-xs font-medium text-slate-600 mb-1 block">
            Correct Answer(s) <span className="text-slate-400">— separate multiple accepted answers with |</span>
          </label>
          <input
            value={question.correctAnswer || ''}
            onChange={e => onChange({ ...question, correctAnswer: e.target.value })}
            placeholder="e.g. photosynthesis | Photosynthesis"
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>
      )}

      {/* Explanation */}
      <div>
        <label className="text-xs font-medium text-slate-600 mb-1 block">
          Explanation <span className="text-slate-400">(shown to students after submission)</span>
        </label>
        <textarea
          value={question.explanation || ''}
          onChange={e => onChange({ ...question, explanation: e.target.value })}
          rows={2}
          placeholder="Optional: explain the correct answer…"
          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none"
        />
      </div>
    </div>
  );
};

export default QuestionnaireBuilder;
