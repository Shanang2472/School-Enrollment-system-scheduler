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
// New SIMS pages
import ParentPortalPage from './pages/ParentPortalPage';
import LibraryPage from './pages/LibraryPage';
import GuidancePage from './pages/GuidancePage';
import HealthPage from './pages/HealthPage';
import AccountingPage from './pages/AccountingPage';
import FacilitiesPage from './pages/FacilitiesPage';
import ExaminationsPage from './pages/ExaminationsPage';
import PromotionPage from './pages/PromotionPage';
import DocumentRequestsPage from './pages/DocumentRequestsPage';
import AnnouncementsPage from './pages/AnnouncementsPage';
import CalendarPage from './pages/CalendarPage';
import AnalyticsPage from './pages/AnalyticsPage';
import HRPage from './pages/HRPage';
import LandingPage from './components/LandingPage';
import SecurityCompliancePage from './pages/SecurityCompliancePage';

const PAGE_TITLES: Record<string, { title: string; subtitle: string; section: string }> = {
  dashboard:            { section: 'Overview',              title: 'Operational Dashboard',       subtitle: 'Real-time enrollment, capacity & staffing telemetry' },
  analytics:            { section: 'Overview',              title: 'Analytics & Reports',          subtitle: 'Institutional metrics, grade performance, and trend data' },
  announcements:        { section: 'Overview',              title: 'Announcements',                subtitle: 'School-wide notices and department announcements' },
  calendar:             { section: 'Overview',              title: 'School Calendar',              subtitle: 'Academic calendar, holidays, and scheduled events' },
  'master-list':        { section: 'Enrollment',            title: 'Master Class List',            subtitle: 'Official section rosters & gender counts' },
  teachers:             { section: 'Registry',              title: 'Teachers Registry (SF7)',      subtitle: 'Personnel master file & teaching qualifications' },
  'teaching-load':      { section: 'Registry',              title: 'Teaching Load Matrix',         subtitle: 'Editable faculty assignment & specialization grid' },
  academics:            { section: 'Registry',              title: 'Academic Management',          subtitle: 'Curriculum, subject catalog and teacher assignments' },
  grades:               { section: 'Academics',             title: 'Gradebook',                    subtitle: 'Assessment components, quarter grades and approval workflow' },
  examinations:         { section: 'Academic Operations',   title: 'Examinations',                 subtitle: 'Exam creation, scheduling, and results recording' },
  promotion:            { section: 'Academic Operations',   title: 'Promotion / EOSY',             subtitle: 'End-of-year promotion, retention, and completion records' },
  'document-requests':  { section: 'Academic Operations',   title: 'Document Requests',            subtitle: 'Student document request workflow and status tracking' },
  'student-portal':     { section: 'Portal',                title: 'Student Portal',               subtitle: 'Student schedule, attendance, grades and enrollment records' },
  'teacher-portal':     { section: 'Portal',                title: 'Teacher Portal',               subtitle: 'Teaching schedule, assignments and advisory sections' },
  'parent-portal':      { section: 'Portal',                title: 'Parent / Guardian Portal',     subtitle: 'Monitor children\'s grades, attendance, and schedule' },
  'library-portal':     { section: 'Portal',                title: 'Library Management',           subtitle: 'Book catalog, issuance, returns, and borrowing records' },
  'guidance-portal':    { section: 'Portal',                title: 'Guidance & Counseling',        subtitle: 'Session records, referrals, and intervention tracking' },
  'health-portal':      { section: 'Portal',                title: 'Health & Clinic',              subtitle: 'Student health profiles, clinic visits, and SF8 records' },
  'accounting-portal':  { section: 'Portal',                title: 'Accounting & Finance',         subtitle: 'Billing, payments, collections, and financial reports' },
  'hr-portal':          { section: 'Portal',                title: 'HR / Personnel',               subtitle: 'Personnel profiles, leave records, and staffing data' },
  'maintenance-portal': { section: 'Portal',                title: 'Facilities & Assets',          subtitle: 'Classrooms, inventory, and maintenance requests' },
  accounts:             { section: 'Administration',        title: 'Portal Accounts',              subtitle: 'Create and manage student and teacher accounts' },
  schedules:            { section: 'Registry',              title: 'Class Schedules',              subtitle: 'AM/PM shift matrix, manual entries & teacher loads' },
  sections:             { section: 'Registry',              title: 'Sections & Advisories',        subtitle: 'Section registry, room allocation & SF5 draft assignment' },
  students:             { section: 'Enrollment',            title: 'Students Master Registry',     subtitle: 'Enrolled learners, drafts, retention & profiles' },
  certificate:          { section: 'Enrollment',            title: 'Certificate of Enrollment',    subtitle: 'Generate & print official student certificates' },
  'sf5-repo':           { section: 'Forms & Data',          title: 'SF5 Digital Repository',       subtitle: 'Archived school form 5 records & cross-year migration' },
  sf1:                  { section: 'Forms & Data',          title: 'School Register (SF1)',        subtitle: 'Official learner profile, address, parents & remarks register' },
  sf2:                  { section: 'Forms & Data',          title: 'Daily Attendance (SF2)',       subtitle: 'Monthly learner attendance, tardiness, dropout causes & ADA summary' },
  sf5:                  { section: 'Forms & Data',          title: 'Report on Promotion (SF5)',    subtitle: 'Grade promotion, retention & SF5-K appraisal console' },
  sf7:                  { section: 'Forms & Data',          title: 'Digital Advisory (SF7)',       subtitle: 'Section advisory & personnel assignment form' },
  import:               { section: 'Forms & Data',          title: 'Data Import Engine',           subtitle: 'Bulk Excel/CSV ingestion & header auto-discovery' },
  settings:             { section: 'Administration',        title: 'System Settings',              subtitle: 'Application branding, headers & form templates' },
  library:              { section: 'Support Services',      title: 'Library',                      subtitle: 'Book catalog, borrowing, and returns management' },
  guidance:             { section: 'Support Services',      title: 'Guidance & Counseling',        subtitle: 'Counseling session records and referral management' },
  health:               { section: 'Support Services',      title: 'Health & Clinic',              subtitle: 'Student health records, screenings, and SF8 data' },
  accounting:           { section: 'Support Services',      title: 'Accounting',                   subtitle: 'Fee types, billing, payment posting, and collection reports' },
  hr:                   { section: 'Support Services',      title: 'HR / Personnel',               subtitle: 'Personnel management, leave records, and profiles' },
  'security':           { section: 'Administration',        title: 'Security & Compliance',       subtitle: 'Audit logs, session monitor, incidents, MFA, and privacy governance' },
  facilities:           { section: 'Support Services',      title: 'Facilities & Assets',          subtitle: 'Classrooms, assets inventory, and maintenance requests' },
};

const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [showLogin, setShowLogin] = useState(false);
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
          if (session.user.role === 'PARENT')  setCurrentTab('parent-portal');
          if (session.user.role === 'LIBRARIAN')   setCurrentTab('library-portal');
          if (session.user.role === 'GUIDANCE')    setCurrentTab('guidance-portal');
          if (session.user.role === 'NURSE')       setCurrentTab('health-portal');
          if (session.user.role === 'ACCOUNTING')  setCurrentTab('accounting-portal');
          if (session.user.role === 'HR')          setCurrentTab('hr-portal');
          if (session.user.role === 'MAINTENANCE') setCurrentTab('maintenance-portal');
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
    else if (user.role === 'TEACHER') setCurrentTab('teacher-portal');
    else if (user.role === 'PARENT')  setCurrentTab('parent-portal');
    else if (user.role === 'LIBRARIAN')   setCurrentTab('library-portal');
    else if (user.role === 'GUIDANCE')    setCurrentTab('guidance-portal');
    else if (user.role === 'NURSE')       setCurrentTab('health-portal');
    else if (user.role === 'ACCOUNTING')  setCurrentTab('accounting-portal');
    else if (user.role === 'HR')          setCurrentTab('hr-portal');
    else if (user.role === 'MAINTENANCE') setCurrentTab('maintenance-portal');
    else setCurrentTab('dashboard');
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
    if (!showLogin) {
      return (
        <LandingPage
          systemName={systemName}
          systemTagline={systemTagline}
          systemLogo={systemLogo}
          onAccessPortal={() => setShowLogin(true)}
        />
      );
    }

    return (
      <LoginPage
        onLogin={handleLogin}
        onBack={() => setShowLogin(false)}
        systemName={systemName}
        systemTagline={systemTagline}
        systemLogo={systemLogo}
      />
    );
  }

  const renderContent = () => {
    switch (currentTab) {
      case 'dashboard':          return <Dashboard setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
      case 'teachers':           return <TeachersPage />;
      case 'master-list':        return <MasterClassListPage schoolYear={schoolYear} />;
      case 'teaching-load':      return <TeachingLoadPage schoolYear={schoolYear} />;
      case 'academics':          return <AcademicManagementPage schoolYear={schoolYear} />;
      case 'grades':             return <GradebookPage schoolYear={schoolYear} />;
      case 'student-portal':     return <StudentPortalPage schoolYear={schoolYear} />;
      case 'teacher-portal':     return <TeacherPortalPage schoolYear={schoolYear} userId={currentUser?.id || ''} />;
      case 'parent-portal':      return <ParentPortalPage schoolYear={schoolYear} />;
      case 'library-portal':     return <LibraryPage />;
      case 'guidance-portal':    return <GuidancePage />;
      case 'health-portal':      return <HealthPage schoolYear={schoolYear} />;
      case 'accounting-portal':  return <AccountingPage schoolYear={schoolYear} />;
      case 'hr-portal':          return <HRPage />;
      case 'maintenance-portal': return <FacilitiesPage />;
      case 'accounts':           return <AccountManagementPage />;
      case 'schedules':          return <SchedulePage setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
      case 'sections':           return <SectionsPage schoolYear={schoolYear} />;
      case 'students':           return <StudentsPage schoolYear={schoolYear} />;
      case 'sf1':                return <SF1Report schoolYear={schoolYear} />;
      case 'sf2':                return <SF2Report schoolYear={schoolYear} />;
      case 'sf5':                return <SF5Report schoolYear={schoolYear} />;
      case 'sf5-repo':           return <SF5Repository schoolYear={schoolYear} />;
      case 'sf7':                return <SF7Report schoolYear={schoolYear} />;
      case 'import':             return <ImportPage schoolYear={schoolYear} />;
      case 'settings':           return <SystemSettingsPage />;
      case 'certificate':        return <CertificateOfEnrollmentPage schoolYear={schoolYear} />;
      // New SIMS modules
      case 'examinations':       return <ExaminationsPage schoolYear={schoolYear} />;
      case 'promotion':          return <PromotionPage schoolYear={schoolYear} />;
      case 'document-requests':  return <DocumentRequestsPage />;
      case 'announcements':      return <AnnouncementsPage schoolYear={schoolYear} userRole={userRole} />;
      case 'calendar':           return <CalendarPage schoolYear={schoolYear} userRole={userRole} />;
      case 'analytics':          return <AnalyticsPage schoolYear={schoolYear} />;
      case 'library':            return <LibraryPage />;
      case 'guidance':           return <GuidancePage />;
      case 'health':             return <HealthPage schoolYear={schoolYear} />;
      case 'accounting':         return <AccountingPage schoolYear={schoolYear} />;
      case 'hr':                 return <HRPage />;
      case 'facilities':         return <FacilitiesPage />;
      case 'security':           return <SecurityCompliancePage />;
      default:                   return <Dashboard setCurrentTab={setCurrentTab} schoolYear={schoolYear} />;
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
