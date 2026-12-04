
import React, { useState, useEffect } from 'react';
import { UserRole } from './types';
import { db } from './db';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import TeachersPage from './pages/TeachersPage';
import SectionsPage from './pages/SectionsPage';
import StudentsPage from './pages/StudentsPage';
import SF7Report from './pages/SF7Report';
import SF5Report from './pages/SF5Report';
import SF5Repository from './pages/SF5Repository';
import SchedulePage from './pages/SchedulePage';
import ImportPage from './pages/ImportPage';
import MasterClassListPage from './pages/MasterClassListPage';
import TeachingLoadPage from './pages/TeachingLoadPage';
import SystemSettingsPage from './pages/SystemSettingsPage';
import CertificateOfEnrollmentPage from './pages/CertificateOfEnrollmentPage';
import LoginPage from './components/LoginPage';

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  dashboard:      { title: 'Portal Overview',            subtitle: 'School enrollment at a glance' },
  'master-list':  { title: 'Master Class List',          subtitle: 'Official class rosters' },
  teachers:       { title: 'Teachers Registry',          subtitle: 'Personnel master file (SF7)' },
  'teaching-load':{ title: 'Teaching Load Data',         subtitle: 'Faculty assignment records' },
  schedules:      { title: 'Class Schedules',            subtitle: 'Section timetables & periods' },
  sections:       { title: 'Sections Management',        subtitle: 'Advisories, rooms & occupancy' },
  students:       { title: 'Enrollment Master List',     subtitle: 'Student enrollment records' },
  certificate:    { title: 'Certificate of Enrollment',  subtitle: 'Official enrollment certificates' },
  'sf5-repo':     { title: 'SF5 Repository',             subtitle: 'Archived school form 5 records' },
  sf5:            { title: 'Report on Promotion (SF5)',  subtitle: 'Grade promotion & retention data' },
  sf7:            { title: 'Digital Advisory (SF7)',     subtitle: 'Teacher advisory report' },
  import:         { title: 'Data Import',                subtitle: 'Bulk SF5 & enrollment import' },
  settings:       { title: 'System Settings',            subtitle: 'Application configuration' },
};

const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [currentTab, setCurrentTab] = useState('dashboard');
  const [userRole, setUserRole] = useState<UserRole>(UserRole.ADMIN);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [systemName, setSystemName] = useState<string>('SchoolSync');
  const [systemShortName, setSystemShortName] = useState<string>('SchoolSync');
  const [schoolYear, setSchoolYear] = useState<string>('2024-2025');
  const [systemLogo, setSystemLogo] = useState<string>('');
  const [systemTagline, setSystemTagline] = useState<string>('Enterprise Management Suite');
  const [systemVersion, setSystemVersion] = useState<string>('v2.0.4-stable');
  const [availableYears, setAvailableYears] = useState<string[]>(['2024-2025', '2025-2026', '2026-2027', '2027-2028']);

  useEffect(() => {
    const initializeApp = async () => {
      const session = localStorage.getItem('school_sync_session');
      if (session) setIsAuthenticated(true);

      try {
        const settings = await db.getSettings();
        const get = (key: string) => settings.find((s: any) => s.setting_key === key)?.setting_value;

        const name = get('system_name');
        const short = get('system_short_name');
        const year = get('current_school_year');
        const logo = get('system_logo');
        const tagline = get('system_tagline');
        const version = get('system_version');
        const years = get('system_available_years');

        if (name) setSystemName(name);
        if (short) setSystemShortName(short);
        if (year) setSchoolYear(year);
        if (logo) setSystemLogo(logo);
        if (tagline) setSystemTagline(tagline);
        if (version) setSystemVersion(version);
        if (years) {
          const parsed = years.split(',').map((y: string) => y.trim()).filter(Boolean);
          if (parsed.length > 0) setAvailableYears(parsed);
        }
      } catch (error) {
        console.error('Failed to load settings:', error);
      }

      setIsLoading(false);
    };

    initializeApp();
  }, []);

  const handleLogin = (username: string) => {
    setIsAuthenticated(true);
    localStorage.setItem('school_sync_session', JSON.stringify({ username, loginTime: new Date().toISOString() }));
  };

  const handleLogout = () => {
    setIsLoggingOut(true);
    setTimeout(() => {
      localStorage.removeItem('school_sync_session');
      setIsAuthenticated(false);
      setIsLoggingOut(false);
      setCurrentTab('dashboard');
    }, 800);
  };

  const handleYearChange = async (newYear: string) => {
    setSchoolYear(newYear);
    try {
      await db.saveSettings([{ setting_key: 'current_school_year', setting_value: newYear }]);
    } catch (error) {
      console.error('Failed to save year setting:', error);
    }
  };

  /* ── Loading / logout screen ─────────────────────────────────────────── */
  if (isLoading || isLoggingOut) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-gray-50 gap-4">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-gray-400 font-bold text-[10px] tracking-widest uppercase animate-pulse">
          {isLoggingOut ? 'Ending Session…' : `Loading ${systemShortName}…`}
        </p>
      </div>
    );
  }

  /* ── Login screen ─────────────────────────────────────────────────────── */
  if (!isAuthenticated) {
    return (
      <LoginPage
        onLogin={handleLogin}
        systemName={systemName}
        systemTagline={systemTagline}
        systemLogo={systemLogo}
      />
    );
  }

  /* ── Page content ─────────────────────────────────────────────────────── */
  const renderContent = () => {
    switch (currentTab) {
      case 'dashboard':      return <Dashboard setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
      case 'teachers':       return <TeachersPage />;
      case 'master-list':    return <MasterClassListPage schoolYear={schoolYear} />;
      case 'teaching-load':  return <TeachingLoadPage />;
      case 'schedules':      return <SchedulePage setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
      case 'sections':       return <SectionsPage schoolYear={schoolYear} />;
      case 'students':       return <StudentsPage schoolYear={schoolYear} />;
      case 'sf5':            return <SF5Report schoolYear={schoolYear} />;
      case 'sf5-repo':       return <SF5Repository schoolYear={schoolYear} />;
      case 'sf7':            return <SF7Report schoolYear={schoolYear} />;
      case 'import':         return <ImportPage schoolYear={schoolYear} />;
      case 'settings':       return <SystemSettingsPage />;
      case 'certificate':    return <CertificateOfEnrollmentPage schoolYear={schoolYear} />;
      default:               return <Dashboard setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
    }
  };

  const page = PAGE_TITLES[currentTab] ?? {
    title: currentTab.charAt(0).toUpperCase() + currentTab.slice(1),
    subtitle: 'Management console',
  };

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      {/* Sidebar */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        userRole={userRole}
        onLogout={handleLogout}
        systemName={systemShortName}
        systemLogo={systemLogo}
        systemTagline={systemTagline}
        systemVersion={systemVersion}
        schoolYear={schoolYear}
        onYearChange={handleYearChange}
        availableYears={availableYears}
      />

      {/* Main area */}
      <main className="flex-1 overflow-y-auto flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="no-print sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-gray-100 px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4 pt-16 lg:pt-4">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight leading-tight truncate animate-in slide-in-from-top duration-300">
              {page.title}
            </h1>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mt-0.5 hidden sm:block">
              {page.subtitle}
            </p>
          </div>

          {/* Right side: SY badge + user */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <span className="hidden sm:inline-flex items-center text-[10px] font-black text-blue-600 bg-blue-50 border border-blue-100 px-3 py-1.5 rounded-lg tracking-tight uppercase">
              SY {schoolYear}
            </span>
            <div className="flex items-center gap-2 bg-white border border-gray-100 rounded-2xl px-3 py-2 shadow-sm">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-sm shadow-md shadow-blue-200">
                A
              </div>
              <div className="hidden md:block leading-tight">
                <p className="text-xs font-black text-gray-800">Admin User</p>
                <p className="text-[9px] text-gray-400 font-medium">System Registrar</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page content */}
        <div className="flex-1 p-4 sm:p-6 lg:p-8 animate-in fade-in zoom-in-98 duration-300">
          {renderContent()}
        </div>
      </main>
    </div>
  );
};

export default App;
