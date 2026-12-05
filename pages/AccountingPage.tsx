import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { FeeType, Payment } from '../types';

interface AccountingPageProps {
  schoolYear: string;
}

const AccountingPage: React.FC<AccountingPageProps> = ({ schoolYear }) => {
  const [summary, setSummary] = useState<any>(null);
  const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'fees' | 'payments' | 'student'>('dashboard');
  const [loading, setLoading] = useState(true);
  const [showFeeForm, setShowFeeForm] = useState(false);
  const [feeForm, setFeeForm] = useState<Record<string, any>>({ schoolYear, isRequired: true });
  const [paymentForm, setPaymentForm] = useState<Record<string, any>>({ paymentMethod: 'CASH', paymentDate: new Date().toISOString().split('T')[0] });
  const [studentSearch, setStudentSearch] = useState('');
  const [studentAccount, setStudentAccount] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [sum, fees, pays] = await Promise.all([
      db.getAccountingSummary(schoolYear),
      db.getFeeTypes(schoolYear),
      db.getPayments(schoolYear),
    ]);
    setSummary(sum);
    setFeeTypes(fees);
    setPayments(pays);
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSaveFee = async () => {
    if (!feeForm.name) { setError('Fee name required'); return; }
    setSaving(true); setError('');
    try {
      await db.saveFeeType({ ...feeForm, schoolYear });
      setShowFeeForm(false);
      setFeeForm({ schoolYear, isRequired: true });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handlePostPayment = async () => {
    setSaving(true); setError('');
    try {
      await db.postPayment({ ...paymentForm, schoolYear });
      setPaymentForm({ paymentMethod: 'CASH', paymentDate: new Date().toISOString().split('T')[0] });
      await loadData();
      if (studentAccount) {
        const updated = await db.getStudentAccount(paymentForm.studentId, schoolYear);
        setStudentAccount(updated);
      }
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleSearchStudent = async () => {
    if (!studentSearch) return;
    try {
      const acc = await db.getStudentAccount(studentSearch, schoolYear);
      setStudentAccount(acc);
    } catch (e: any) { setError(e.message); }
  };

  const fmtPeso = (n: number) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        {(['dashboard', 'fees', 'payments', 'student'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            {tab === 'student' ? 'Student Account' : tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {/* Dashboard */}
      {activeTab === 'dashboard' && (
        loading ? <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div> :
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">Total Collection</p>
              <p className="text-2xl font-bold text-emerald-600">{fmtPeso(summary?.totalCollection || 0)}</p>
              <p className="text-xs text-slate-400 mt-1">SY {schoolYear}</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">Students with Balance</p>
              <p className="text-2xl font-bold text-amber-600">{summary?.outstanding?.students || 0}</p>
              <p className="text-xs text-slate-400 mt-1">{fmtPeso(summary?.outstanding?.balance || 0)} outstanding</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">Payment Methods</p>
              <div className="space-y-1 mt-1">
                {(summary?.byMethod || []).slice(0, 3).map((m: any) => (
                  <div key={m.paymentMethod} className="flex justify-between text-xs">
                    <span className="text-slate-600">{m.paymentMethod}</span>
                    <span className="font-semibold text-slate-800">{fmtPeso(m.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fee Types */}
      {activeTab === 'fees' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => setShowFeeForm(true)} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
              + Add Fee Type
            </button>
          </div>
          {showFeeForm && (
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3">New Fee Type</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Fee Name *</label>
                  <input value={feeForm.name || ''} onChange={e => setFeeForm(p => ({ ...p, name: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Amount (₱)</label>
                  <input type="number" step="0.01" value={feeForm.amount || ''} onChange={e => setFeeForm(p => ({ ...p, amount: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Grade Level (blank = all)</label>
                  <input value={feeForm.gradeLevel || ''} onChange={e => setFeeForm(p => ({ ...p, gradeLevel: e.target.value }))}
                    placeholder="e.g. Grade 7"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={!!feeForm.isRequired} onChange={e => setFeeForm(p => ({ ...p, isRequired: e.target.checked }))} className="w-4 h-4" />
                    Required fee
                  </label>
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <button onClick={handleSaveFee} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                  {saving ? 'Saving…' : 'Save'}
                </button>
                <button onClick={() => setShowFeeForm(false)} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
              </div>
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Fee Name</th>
                  <th className="text-right px-4 py-2.5 font-medium text-slate-600">Amount</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade Level</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Required</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {feeTypes.map(f => (
                  <tr key={f.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{f.name}</td>
                    <td className="px-4 py-2.5 text-right text-slate-700 font-semibold tabular-nums">{fmtPeso(f.amount)}</td>
                    <td className="px-4 py-2.5 text-slate-500">{f.gradeLevel || 'All grades'}</td>
                    <td className="px-4 py-2.5 text-center">
                      {f.isRequired ? <span className="text-emerald-600 text-xs font-semibold">Yes</span> : <span className="text-slate-400 text-xs">Optional</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {feeTypes.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No fee types configured.</div>}
          </div>
        </div>
      )}

      {/* Payments */}
      {activeTab === 'payments' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-600">Amount</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Method</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Receipt #</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Fee</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map(p => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{p.firstName} {p.lastName}</td>
                  <td className="px-4 py-2.5 text-slate-600 tabular-nums">{p.paymentDate}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-slate-800 tabular-nums">{fmtPeso(p.amount)}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.paymentMethod}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.receiptNo || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.feeName || '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${p.status === 'POSTED' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                      {p.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {payments.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No payments recorded.</div>}
        </div>
      )}

      {/* Student Account */}
      {activeTab === 'student' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <input value={studentSearch} onChange={e => setStudentSearch(e.target.value)} placeholder="Enter student ID…"
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            <button onClick={handleSearchStudent} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
              Lookup
            </button>
          </div>

          {studentAccount && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
                  <p className="text-xs text-slate-500">Total Assessed</p>
                  <p className="text-xl font-bold text-slate-800">{fmtPeso(studentAccount.totalAssessed)}</p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
                  <p className="text-xs text-slate-500">Total Paid</p>
                  <p className="text-xl font-bold text-emerald-600">{fmtPeso(studentAccount.totalPaid)}</p>
                </div>
                <div className={`rounded-xl border p-4 text-center ${studentAccount.balance > 0 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                  <p className="text-xs text-slate-500">Balance</p>
                  <p className={`text-xl font-bold ${studentAccount.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {fmtPeso(Math.abs(studentAccount.balance))}
                  </p>
                </div>
              </div>

              {/* Post Payment Form */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h3 className="font-semibold text-slate-800 mb-3">Post Payment</h3>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">Amount (₱)</label>
                    <input type="number" step="0.01" value={paymentForm.amount || ''} onChange={e => setPaymentForm(p => ({ ...p, amount: e.target.value, studentId: studentSearch }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">Date</label>
                    <input type="date" value={paymentForm.paymentDate} onChange={e => setPaymentForm(p => ({ ...p, paymentDate: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">Method</label>
                    <select value={paymentForm.paymentMethod} onChange={e => setPaymentForm(p => ({ ...p, paymentMethod: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                      {['CASH','BANK','GCASH','MAYA','CHECK','OTHER'].map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">Receipt #</label>
                    <input value={paymentForm.receiptNo || ''} onChange={e => setPaymentForm(p => ({ ...p, receiptNo: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>
                </div>
                <button onClick={handlePostPayment} disabled={saving} className="mt-3 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                  {saving ? 'Posting…' : 'Post Payment'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AccountingPage;
