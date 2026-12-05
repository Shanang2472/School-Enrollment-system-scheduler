import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { LibraryBook, LibraryTransaction } from '../types';

const LibraryPage: React.FC = () => {
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [transactions, setTransactions] = useState<LibraryTransaction[]>([]);
  const [activeTab, setActiveTab] = useState<'books' | 'transactions' | 'issue'>('books');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showBookForm, setShowBookForm] = useState(false);
  const [editBook, setEditBook] = useState<Partial<LibraryBook> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Issue form state
  const [issueForm, setIssueForm] = useState({ bookId: '', studentId: '', borrowerName: '', dueDate: '' });
  const [returnForm, setReturnForm] = useState({ transactionId: '', status: 'RETURNED', remarks: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    const [bks, txs] = await Promise.all([
      db.getLibraryBooks(search),
      db.getLibraryTransactions(),
    ]);
    setBooks(bks);
    setTransactions(txs);
    setLoading(false);
  }, [search]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSaveBook = async () => {
    if (!editBook?.title) { setError('Title is required'); return; }
    setSaving(true);
    setError('');
    try {
      await db.saveLibraryBook(editBook as Record<string, unknown>);
      setShowBookForm(false);
      setEditBook(null);
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleIssue = async () => {
    if (!issueForm.bookId || !issueForm.dueDate) { setError('Book and due date are required'); return; }
    setSaving(true); setError('');
    try {
      await db.issueBook(issueForm as Record<string, unknown>);
      setIssueForm({ bookId: '', studentId: '', borrowerName: '', dueDate: '' });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleReturn = async () => {
    if (!returnForm.transactionId) { setError('Select a transaction'); return; }
    setSaving(true); setError('');
    try {
      await db.returnBook(returnForm as Record<string, unknown>);
      setReturnForm({ transactionId: '', status: 'RETURNED', remarks: '' });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const borrowed = transactions.filter(t => t.status === 'BORROWED');

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total Books', value: books.reduce((s, b) => s + b.totalCopies, 0), color: 'text-slate-800' },
          { label: 'Available', value: books.reduce((s, b) => s + b.availableCopies, 0), color: 'text-emerald-600' },
          { label: 'Borrowed', value: borrowed.length, color: 'text-amber-600' },
        ].map(stat => (
          <div key={stat.label} className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-xs text-slate-500">{stat.label}</p>
            <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        {(['books', 'transactions', 'issue'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            {tab === 'issue' ? 'Issue / Return' : tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {/* Books Tab */}
      {activeTab === 'books' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by title, author, or ISBN…"
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            <button onClick={() => { setEditBook({}); setShowBookForm(true); }}
              className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
              Add Book
            </button>
          </div>

          {showBookForm && (
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3">{editBook?.id ? 'Edit Book' : 'Add New Book'}</h3>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Title *', key: 'title', type: 'text' },
                  { label: 'Author', key: 'author', type: 'text' },
                  { label: 'ISBN', key: 'isbn', type: 'text' },
                  { label: 'Publisher', key: 'publisher', type: 'text' },
                  { label: 'Category', key: 'category', type: 'text' },
                  { label: 'Call Number', key: 'callNumber', type: 'text' },
                  { label: 'Total Copies', key: 'totalCopies', type: 'number' },
                  { label: 'Published Year', key: 'publishedYear', type: 'number' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">{f.label}</label>
                    <input type={f.type} value={(editBook as any)?.[f.key] ?? ''} onChange={e => setEditBook(prev => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <button onClick={handleSaveBook} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                  {saving ? 'Saving…' : 'Save Book'}
                </button>
                <button onClick={() => { setShowBookForm(false); setEditBook(null); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">
                  Cancel
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Title</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Author</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Category</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Total</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Available</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {books.map(book => (
                    <tr key={book.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{book.title}</td>
                      <td className="px-4 py-2.5 text-slate-600">{book.author || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-500">{book.category || '—'}</td>
                      <td className="px-4 py-2.5 text-center text-slate-700">{book.totalCopies}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`font-semibold ${book.availableCopies > 0 ? 'text-emerald-600' : 'text-red-500'}`}>{book.availableCopies}</span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <button onClick={() => { setEditBook(book); setShowBookForm(true); }} className="text-xs text-blue-600 hover:underline">Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {books.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No books found.</div>}
            </div>
          )}
        </div>
      )}

      {/* Transactions Tab */}
      {activeTab === 'transactions' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Book</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Borrower</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Borrowed</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Due</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Returned</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map(tx => (
                <tr key={tx.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{tx.bookTitle}</td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {tx.firstName ? `${tx.firstName} ${tx.lastName}` : tx.borrowerName || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{tx.borrowedAt}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{tx.dueDate}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{tx.returnedAt || '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      tx.status === 'BORROWED' ? 'bg-amber-100 text-amber-700' :
                      tx.status === 'RETURNED' ? 'bg-emerald-100 text-emerald-700' :
                      'bg-red-100 text-red-700'
                    }`}>{tx.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {transactions.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No transactions found.</div>}
        </div>
      )}

      {/* Issue / Return Tab */}
      {activeTab === 'issue' && (
        <div className="grid grid-cols-2 gap-4">
          {/* Issue Book */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Issue Book</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Book *</label>
                <select value={issueForm.bookId} onChange={e => setIssueForm(p => ({ ...p, bookId: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  <option value="">Select book…</option>
                  {books.filter(b => b.availableCopies > 0).map(b => (
                    <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} available)</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Borrower Name</label>
                <input value={issueForm.borrowerName} onChange={e => setIssueForm(p => ({ ...p, borrowerName: e.target.value }))}
                  placeholder="Enter borrower name…"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Due Date *</label>
                <input type="date" value={issueForm.dueDate} onChange={e => setIssueForm(p => ({ ...p, dueDate: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </div>
              <button onClick={handleIssue} disabled={saving} className="w-full px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Processing…' : 'Issue Book'}
              </button>
            </div>
          </div>

          {/* Return Book */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Return Book</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Transaction *</label>
                <select value={returnForm.transactionId} onChange={e => setReturnForm(p => ({ ...p, transactionId: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  <option value="">Select borrowed book…</option>
                  {borrowed.map(tx => (
                    <option key={tx.id} value={tx.id}>
                      {tx.bookTitle} — {tx.firstName ? `${tx.firstName} ${tx.lastName}` : tx.borrowerName} (due {tx.dueDate})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Return Status</label>
                <select value={returnForm.status} onChange={e => setReturnForm(p => ({ ...p, status: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  <option value="RETURNED">Returned — Good condition</option>
                  <option value="DAMAGED">Returned — Damaged</option>
                  <option value="LOST">Lost</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Remarks</label>
                <input value={returnForm.remarks} onChange={e => setReturnForm(p => ({ ...p, remarks: e.target.value }))}
                  placeholder="Optional remarks…"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </div>
              <button onClick={handleReturn} disabled={saving} className="w-full px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50">
                {saving ? 'Processing…' : 'Record Return'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LibraryPage;
