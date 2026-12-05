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
import SF1Report from './pages/SF1Report';
import SF2Report from './pages/SF2Report';
import SF5Repository from './pages/SF5Repository';
import SchedulePage from './pages/SchedulePage';
import ImportPage from './pages/ImportPage';
import MasterClassListPage from './pages/MasterClassListPage';
import TeachingLoadPage from './pages/TeachingLoadPage';
import AcademicManagementPage from './pages/AcademicManagementPage';
import GradebookPage from './pages/GradebookPage';
import StudentPortalPage from './pages/StudentPortalPage';
import TeacherPortalPage from './pages/TeacherPortalPage';
import AccountManagementPage from './pages/AccountManagementPage';
import SystemSettingsPage from './pages/SystemSettingsPage';
import CertificateOfEnrollmentPage from './pages/CertificateOfEnrollmentPage';
import LoginPage from './components/LoginPage';

const PAGE_TITLES: Record<string, { title: string; subtitle: string; section: string }> = {
  dashboard:      { section: 'Overview',        title: 'Operational Dashboard',      subtitle: 'Real-time enrollment, capacity & staffing telemetry' },
  'master-list':  { section: 'Enrollment',      title: 'Master Class List',          subtitle: 'Official section rosters & gender counts' },
  teachers:       { section: 'Registry',        title: 'Teachers Registry (SF7)',    subtitle: 'Personnel master file & teaching qualifications' },
  'teaching-load':{ section: 'Registry',        title: 'Teaching Load Matrix',       subtitle: 'Editable faculty assignment & specialization grid' },
  academics:      { section: 'Registry',      title: 'Academic Management',        subtitle: 'Curriculum, subject catalog and teacher assignments' },
  grades:         { section: 'Academics',      title: 'Gradebook',                  subtitle: 'Assessment components, quarter grades and approval workflow' },
  'student-portal': { section: 'Portal', title: 'Student Portal', subtitle: 'Student schedule, attendance, grades and enrollment records' },
  'teacher-portal': { section: 'Portal', title: 'Teacher Portal', subtitle: 'Teaching schedule, assignments and advisory sections' },
  accounts:       { section: 'Administration', title: 'Portal Accounts', subtitle: 'Create and manage student and teacher accounts' },
  schedules:      { section: 'Registry',        title: 'Class Schedules',            subtitle: 'AM/PM shift matrix, manual entries & teacher loads' },
  sections:       { section: 'Registry',        title: 'Sections & Advisories',      subtitle: 'Section registry, room allocation & SF5 draft assignment' },
  students:       { section: 'Enrollment',      title: 'Students Master Registry',   subtitle: 'Enrolled learners, drafts, retention & profiles' },
  certificate:    { section: 'Enrollment',      title: 'Certificate of Enrollment',  subtitle: 'Generate & print official student certificates' },
  'sf5-repo':     { section: 'Forms & Data',    title: 'SF5 Digital Repository',     subtitle: 'Archived school form 5 records & cross-year migration' },
  sf1:            { section: 'Forms & Data',    title: 'School Register (SF1)',      subtitle: 'Official learner profile, address, parents & remarks register' },
  sf2:            { section: 'Forms & Data',    title: 'Daily Attendance (SF2)',     subtitle: 'Monthly learner attendance, tardiness, dropout causes & ADA summary' },
  sf5:            { section: 'Forms & Data',    title: 'Report on Promotion (SF5)',  subtitle: 'Grade promotion, retention & SF5-K appraisal console' },
  sf7:            { section: 'Forms & Data',    title: 'Digital Advisory (SF7)',     subtitle: 'Section advisory & personnel assignment form' },
  import:         { section: 'Forms & Data',    title: 'Data Import Engine',         subtitle: 'Bulk Excel/CSV ingestion & header auto-discovery' },
  settings:       { section: 'Forms & Data',    title: 'System Settings',            subtitle: 'Application branding, headers & form templates' },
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
  const [currentUser, setCurrentUser] = useState<{ id: string; username: string; role: string } | null>(null);

  useEffect(() => {
    const initializeApp = async () => {
      try {
        const session = await db.getSession();
        if (session?.user) {
          setIsAuthenticated(true);
          setUserRole(session.user.role as UserRole);
          setCurrentUser(session.user);
          if (session.user.role === 'STUDENT') setCurrentTab('student-portal');
          if (session.user.role === 'TEACHER') setCurrentTab('teacher-portal');
        }
      } catch {
        setIsAuthenticated(false);
      }

      try {
        const settings = await db.getBranding();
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

  const handleLogin = (user: { id: string; username: string; role: string }) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    setUserRole(user.role as UserRole);
    if (user.role === 'STUDENT') setCurrentTab('student-portal');
    if (user.role === 'TEACHER') setCurrentTab('teacher-portal');
  };

  const handleLogout = () => {
    setIsLoggingOut(true);
    setTimeout(async () => {
      try {
        await db.logout();
      } catch (error) {
        console.error('Failed to end server session:', error);
      }
      setCurrentUser(null);
      setIsAuthenticated(false);
      setIsLoggingOut(false);
      setCurrentTab('dashboard');
    }, 500);
  };

  const handleYearChange = async (newYear: string) => {
    setSchoolYear(newYear);
    try {
      await db.saveSettings([{ setting_key: 'current_school_year', setting_value: newYear }]);
    } catch (error) {
      console.error('Failed to save year setting:', error);
    }
  };

  if (isLoading || isLoggingOut) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-slate-500 font-semibold text-xs tracking-wider uppercase">
          {isLoggingOut ? 'Ending Session…' : `Initializing ${systemShortName}…`}
        </p>
      </div>
    );
  }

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

  const renderContent = () => {
    switch (currentTab) {
      case 'dashboard':      return <Dashboard setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
      case 'teachers':       return <TeachersPage />;
      case 'master-list':    return <MasterClassListPage schoolYear={schoolYear} />;
      case 'teaching-load':  return <TeachingLoadPage schoolYear={schoolYear} />;
      case 'academics':      return <AcademicManagementPage schoolYear={schoolYear} />;
      case 'grades':         return <GradebookPage schoolYear={schoolYear} />;
      case 'student-portal': return <StudentPortalPage schoolYear={schoolYear} />;
      case 'teacher-portal': return <TeacherPortalPage schoolYear={schoolYear} />;
      case 'accounts':       return <AccountManagementPage />;
      case 'schedules':      return <SchedulePage setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
      case 'sections':       return <SectionsPage schoolYear={schoolYear} />;
      case 'students':       return <StudentsPage schoolYear={schoolYear} />;
      case 'sf1':            return <SF1Report schoolYear={schoolYear} />;
      case 'sf2':            return <SF2Report schoolYear={schoolYear} />;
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
    section: 'Workspace',
    title: currentTab.charAt(0).toUpperCase() + currentTab.slice(1),
    subtitle: 'Management console',
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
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

      <main className="flex-1 overflow-y-auto flex flex-col min-w-0">
        {/* Compact Enterprise Top Bar */}
        <header className="no-print sticky top-0 z-30 h-12 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-4 mt-12 lg:mt-0 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="hidden sm:inline-block text-[11px] font-medium text-slate-400">
              {page.section}
            </span>
            <span className="hidden sm:inline-block text-slate-300">/</span>
            <h1 className="text-sm font-semibold text-slate-900 truncate">{page.title}</h1>
            <span className="hidden md:inline-block text-xs text-slate-400 truncate border-l border-slate-200 pl-2.5">
              {page.subtitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              SY {schoolYear}
            </span>
            <div className="flex items-center gap-2 border border-slate-200 bg-slate-50 rounded-md px-2 py-1">
              <div className="w-5 h-5 rounded bg-slate-800 flex items-center justify-center text-white font-semibold text-[11px]">
                {(currentUser?.username?.charAt(0) || 'U').toUpperCase()}
              </div>
              <div className="hidden md:flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-800">{currentUser?.username || 'User'}</span>
                <span className="text-[10px] font-medium text-slate-500 uppercase">{userRole}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Dense Content Viewport */}
        <div className="flex-1 p-3 sm:p-4">
          {renderContent()}
        </div>
      </main>
    </div>
  );
};

export default App;
