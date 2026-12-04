import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { StatusBadge } from '../components/EnterpriseUI';

interface Setting {
  id: string;
  setting_key: string;
  setting_value: string;
  description: string;
}

const SystemSettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'general' | 'header' | 'reports' | 'certificate'>('general');

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const data = await db.getSettings();
      setSettings(data);
    } catch (err) {
      setError('Failed to load settings');
      console.error('Error fetching settings:', err);
    } finally {
      setLoading(false);
    }
  };

  const updateSetting = async (setting: Setting) => {
    try {
      setSavingId(setting.id);
      setError(null);
      setSuccess(null);
      await db.saveSettings([setting]);
      setSuccess(`Updated "${setting.setting_key}" successfully.`);
      fetchSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update setting');
      console.error('Error updating setting:', err);
    } finally {
      setSavingId(null);
    }
  };

  const handleSettingChange = (id: string, field: keyof Setting, value: string) => {
    setSettings(prev =>
      prev.map(setting => (setting.id === id ? { ...setting, [field]: value } : setting))
    );
  };

  const handleLogoUpload = async (setting: Setting, file: File) => {
    try {
      setSavingId(setting.id);
      setError(null);
      setSuccess(null);

      const formData = new FormData();
      formData.append('logo', file);
      formData.append('setting_key', setting.setting_key);
      formData.append('id', setting.id);
      formData.append('description', setting.description);

      const response = await fetch('api/settings.php', {
        method: 'POST',
        body: formData,
      });
      const result = await response.json();
      if (result.success) {
        setSuccess(`Uploaded logo for "${setting.setting_key}".`);
        fetchSettings();
      } else {
        setError(result.error || 'Failed to upload file');
      }
    } catch (err) {
      setError('Failed to upload file');
      console.error('Error uploading file:', err);
    } finally {
      setSavingId(null);
    }
  };

  const tabs = [
    { id: 'general', label: 'General System' },
    { id: 'header', label: 'Headings & Logos' },
    { id: 'reports', label: 'Form 7 (SF7)' },
    { id: 'certificate', label: 'Certificate Template' },
    { id: 'all', label: 'All Keys' },
  ];

  const filteredSettings = useMemo(() => {
    return settings.filter(s => {
      switch (activeTab) {
        case 'general':
          return s.setting_key.startsWith('system_') && !s.setting_key.includes('logo');
        case 'header':
          return (
            s.setting_key.startsWith('header_') ||
            s.setting_key.includes('logo') ||
            s.setting_key.includes('favicon') ||
            s.setting_key.includes('year')
          );
        case 'reports':
          return s.setting_key.startsWith('sf7_');
        case 'certificate':
          return s.setting_key.startsWith('certificate_');
        default:
          return true;
      }
    });
  }, [settings, activeTab]);

  const columns: DataTableColumn<Setting>[] = [
    {
      id: 'key',
      header: 'Setting Key',
      sortValue: s => s.setting_key,
      cell: s => (
        <div>
          <div className="font-semibold text-slate-900">
            {s.setting_key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          </div>
          <div className="font-mono text-[10px] text-slate-400">{s.setting_key}</div>
        </div>
      ),
    },
    {
      id: 'value',
      header: 'Value',
      sortValue: s => s.setting_value,
      cell: s => {
        const isLogo = s.setting_key.includes('logo') || s.setting_key.includes('favicon');
        if (isLogo) {
          return (
            <div className="flex items-center gap-2.5 min-w-[260px]">
              {s.setting_value && (
                <img
                  src={s.setting_value.startsWith('../') ? s.setting_value.replace('../', '') : s.setting_value}
                  alt="Preview"
                  className="h-8 w-8 object-contain rounded border border-slate-200 bg-slate-50 flex-shrink-0"
                  onError={e => { (e.target as HTMLImageElement).src = 'https://placehold.co/64?text=Logo'; }}
                />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) handleLogoUpload(s, file);
                }}
                className="text-[11px] text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border file:border-slate-300 file:text-[11px] file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-50"
              />
            </div>
          );
        }
        return (
          <input
            type="text"
            value={s.setting_value}
            onChange={e => handleSettingChange(s.id, 'setting_value', e.target.value)}
            className="enterprise-input min-w-[240px]"
            placeholder="Enter setting value"
          />
        );
      },
    },
    {
      id: 'description',
      header: 'Description',
      sortValue: s => s.description,
      cell: s => (
        <input
          type="text"
          value={s.description}
          onChange={e => handleSettingChange(s.id, 'description', e.target.value)}
          className="enterprise-input min-w-[220px]"
          placeholder="Description..."
        />
      ),
    },
    {
      id: 'action',
      header: 'Save',
      align: 'right',
      hideable: false,
      sortable: false,
      cell: s => {
        const isLogo = s.setting_key.includes('logo') || s.setting_key.includes('favicon');
        if (isLogo) {
          return savingId === s.id ? <StatusBadge tone="blue">Uploading…</StatusBadge> : <StatusBadge tone="gray">Auto-upload</StatusBadge>;
        }
        return (
          <button
            onClick={() => updateSetting(s)}
            disabled={savingId === s.id}
            className="btn-primary py-1 px-3 text-[11px]"
          >
            {savingId === s.id ? 'Saving…' : 'Update'}
          </button>
        );
      },
    },
  ];

  if (loading) {
    return <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Synchronizing settings…</div>;
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="px-3.5 py-2.5 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-700 font-medium flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-rose-500 font-bold">×</button>
        </div>
      )}

      {success && (
        <div className="px-3.5 py-2.5 rounded-md border border-emerald-200 bg-emerald-50 text-xs text-emerald-700 font-medium flex items-center justify-between">
          <span>{success}</span>
          <button onClick={() => setSuccess(null)} className="text-emerald-600 font-bold">×</button>
        </div>
      )}

      <DataTable
        title="System Configuration"
        subtitle="Manage branding, DepEd report headers, logos, and certificate signatories"
        data={filteredSettings}
        columns={columns}
        getRowId={s => s.id}
        searchPlaceholder="Filter setting key or description..."
        searchFilter={(s, q) =>
          s.setting_key.toLowerCase().includes(q) ||
          s.setting_value.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q)
        }
        toolbarLeft={
          <div className="inline-flex flex-wrap rounded-md border border-slate-300 bg-slate-100 p-0.5">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  activeTab === tab.id ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
        enableColumnVisibility={false}
        enableCsvExport={false}
        defaultPageSize={-1}
        pageSizeOptions={[25, -1]}
        defaultSort={{ id: 'key', dir: 'asc' }}
      />
    </div>
  );
};

export default SystemSettingsPage;
