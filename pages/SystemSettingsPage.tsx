import React, { useState, useEffect } from 'react';
import { db } from '../db';

interface Setting {
  id: string;
  setting_key: string;
  setting_value: string;
  description: string;
}

interface CertificateSettings {
  schoolName: string;
  schoolAddress: string;
  schoolEmail: string;
  schoolPhone: string;
  schoolLogo: string;
  municipalityLogo: string;
  schoolYear: string;
  principalName: string;
  registrarName: string;
}

const SystemSettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'general' | 'header' | 'reports' | 'certificate'>('general');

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
      setSaving(true);
      setError(null);
      setSuccess(null);

      await db.saveSettings([setting]);

      setSuccess('Setting updated successfully');
      fetchSettings(); // Refresh the list
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update setting');
      console.error('Error updating setting:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleSettingChange = (id: string, field: keyof Setting, value: string) => {
    setSettings(prev => prev.map(setting =>
      setting.id === id ? { ...setting, [field]: value } : setting
    ));
  };

  const renderSettingItem = (setting: Setting) => {
    const isLogo = setting.setting_key.includes('logo') || setting.setting_key.includes('favicon');

    return (
      <div key={setting.id} className="p-6 transition-all hover:bg-gray-50/50">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="block text-sm font-black text-gray-700">
              {setting.setting_key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
            </label>
            {isLogo ? (
              <div className="space-y-3">
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      try {
                        setSaving(true);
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
                          setSuccess('File uploaded successfully');
                          fetchSettings();
                        } else {
                          setError(result.error || 'Failed to upload file');
                        }
                      } catch (err) {
                        setError('Failed to upload file');
                        console.error('Error uploading file:', err);
                      } finally {
                        setSaving(false);
                      }
                    }
                  }}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm"
                />
                {setting.setting_value && (
                  <div className="flex items-center space-x-4 p-3 bg-white border border-gray-100 rounded-2xl shadow-sm">
                    <img
                      src={setting.setting_value.startsWith('../') ? setting.setting_value.replace('../', '') : setting.setting_value}
                      alt="Preview"
                      className="h-12 w-12 object-contain rounded bg-gray-50"
                      onError={(e) => { (e.target as HTMLImageElement).src = 'https://placehold.co/100?text=Logo'; }}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] text-gray-400 font-bold uppercase truncate">Current Path</p>
                      <p className="text-xs text-gray-600 truncate">{setting.setting_value.split('/').pop()}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <input
                type="text"
                value={setting.setting_value}
                onChange={(e) => handleSettingChange(setting.id, 'setting_value', e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all placeholder:text-gray-300"
                placeholder="Enter setting value"
              />
            )}
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-black text-gray-700">Detailed Description</label>
            <textarea
              rows={isLogo ? 3 : 1}
              value={setting.description}
              onChange={(e) => handleSettingChange(setting.id, 'description', e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all placeholder:text-gray-300 text-sm"
              placeholder="What is this setting for?"
            />
          </div>
        </div>
        {!isLogo && (
          <div className="mt-4 flex justify-end">
            <button
              onClick={() => updateSetting(setting)}
              disabled={saving}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Saving...' : 'Update Setting'}
            </button>
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="p-12 flex flex-col items-center justify-center text-gray-400">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="font-bold uppercase tracking-widest text-xs">Synchronizing Settings...</p>
      </div>
    );
  }

  const tabs = [
    { id: 'general', label: 'General System', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg> },
    { id: 'header', label: 'Headings & Logos', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg> },
    { id: 'reports', label: 'Form 7 (SF7)', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg> },
    { id: 'certificate', label: 'Certificate Template', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg> },
  ];

  const filteredSettings = settings.filter(s => {
    switch (activeTab) {
      case 'general':
        return s.setting_key.startsWith('system_') && !s.setting_key.includes('logo');
      case 'header':
        return s.setting_key.startsWith('header_') || s.setting_key.includes('logo') || s.setting_key.includes('favicon') || s.setting_key.includes('year');
      case 'reports':
        return s.setting_key.startsWith('sf7_');
      case 'certificate':
        return s.setting_key.startsWith('certificate_');
      default:
        return true;
    }
  });

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-3xl font-black text-gray-900 tracking-tight leading-none">Administrative Settings</h2>
          <p className="text-gray-400 text-sm font-medium">Customize your system branding and content across all modules.</p>
        </div>
        <div className="flex space-x-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-5 py-2.5 rounded-2xl text-[10px] uppercase font-black tracking-widest transition-all ${activeTab === tab.id
                ? 'bg-blue-600 text-white shadow-xl shadow-blue-500/20'
                : 'bg-white text-gray-500 border border-gray-100 hover:bg-gray-50'
                }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-100 rounded-[2rem] p-5 animate-in slide-in-from-top-2">
          <div className="flex items-center space-x-3 text-red-700">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <p className="font-bold text-sm tracking-tight">{error}</p>
          </div>
        </div>
      )}

      {success && (
        <div className="bg-green-50 border border-green-100 rounded-[2rem] p-5 animate-in slide-in-from-top-2">
          <div className="flex items-center space-x-3 text-green-700">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <p className="font-bold text-sm tracking-tight">{success}</p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-[2.5rem] border border-gray-100 shadow-2xl shadow-gray-200/50 overflow-hidden min-h-[500px]">
        <div className="px-8 py-6 border-b border-gray-50 flex items-center justify-between bg-gray-50/30">
          <div>
            <h3 className="text-xl font-black text-gray-900 tracking-tight italic uppercase">
              {tabs.find(t => t.id === activeTab)?.label}
            </h3>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-1">
              Configuration Module • System Control
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white border border-gray-100 shadow-sm flex items-center justify-center text-blue-600">
            {tabs.find(t => t.id === activeTab)?.icon}
          </div>
        </div>

        <div className="divide-y divide-gray-50">
          {filteredSettings.map(renderSettingItem)}
          {filteredSettings.length === 0 && (
            <div className="p-24 text-center">
              <div className="w-20 h-20 bg-gray-50 rounded-[2rem] flex items-center justify-center mx-auto mb-6">
                <svg className="w-8 h-8 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" /></svg>
              </div>
              <p className="font-black text-gray-400 uppercase tracking-widest text-xs italic">No settings found in this category</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SystemSettingsPage;
