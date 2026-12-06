import React, { useEffect, useState } from 'react';
import '../landing.css';

interface LandingPageProps {
  systemName: string;
  systemTagline: string;
  systemLogo?: string;
  onAccessPortal: () => void;
}

const modules = [
  ['Student Information Management', 'Central learner profiles and school records.'],
  ['Enrollment and Admission', 'Application review and enrollment workflows.'],
  ['Academic and Curriculum Management', 'Curriculum, subject catalogs, and assignments.'],
  ['Class and Section Management', 'Sections, advisories, and room allocation.'],
  ['Attendance Management', 'Daily attendance records and summaries.'],
  ['Grading and E-Class Record', 'Quarter grades and assessment components.'],
  ['Examination and Assessment', 'Examination planning and results recording.'],
  ['DepEd School Forms and Reports', 'Digital forms, records, and reporting workflows.'],
  ['Library Management', 'Catalog, circulation, and borrowing records.'],
  ['Guidance Management', 'Counseling, referrals, and interventions.'],
  ['Clinic and Health Records', 'Health profiles, visits, and SF8 records.'],
  ['Accounting and Finance', 'Billing, payments, and collection reports.'],
  ['Human Resource Management', 'Personnel profiles, staffing, and leave records.'],
  ['Document Management', 'Student document requests and status tracking.'],
  ['Facilities and Asset Management', 'Room, asset, and maintenance records.'],
  ['Notifications and Communication', 'School announcements and shared updates.'],
  ['Institutional Analytics', 'Authorized reporting and school-level insights.'],
];

const portals = [
  ['Super Administrator', 'ADMIN'],
  ['School Administrator / Principal', 'PRINCIPAL'],
  ['Registrar', 'REGISTRAR'],
  ['Teacher / Faculty', 'TEACHER'],
  ['Class Adviser', 'ADVISER'],
  ['Student', 'STUDENT'],
  ['Parent / Guardian', 'PARENT'],
  ['Accounting / Cashier', 'ACCOUNTING'],
  ['Librarian', 'LIBRARIAN'],
  ['Guidance Counselor', 'GUIDANCE'],
  ['School Nurse', 'NURSE'],
  ['HR / Personnel', 'HR'],
];

const workflow = [
  'Admission',
  'Enrollment',
  'Class assignment',
  'Attendance',
  'Assessment',
  'Grading',
  'Promotion',
  'Graduation',
  'Permanent records',
];

const Icon = ({ name, size = 20 }: { name: string; size?: number }) => {
  const paths: Record<string, React.ReactNode> = {
    arrow: <><path d="M4.5 10h11" /><path d="m11 5.5 4.5 4.5-4.5 4.5" /></>,
    layers: <><path d="m10 3 7 3.5-7 3.5-7-3.5L10 3Z" /><path d="m3 10 7 3.5 7-3.5M3 13.5 10 17l7-3.5" /></>,
    shield: <><path d="M10 2.5 16 5v4.3c0 3.8-2.5 6.7-6 8.2-3.5-1.5-6-4.4-6-8.2V5l6-2.5Z" /><path d="m7.5 9.5 1.7 1.7 3.5-3.5" /></>,
    book: <><path d="M3 4.5A2.5 2.5 0 0 1 5.5 2H16v13H5.5A2.5 2.5 0 0 0 3 17.5v-13Z" /><path d="M3 17.5A2.5 2.5 0 0 1 5.5 15H16M6.5 5.5h6M6.5 8.5h6" /></>,
    chart: <><path d="M3 16.5V10m4 6.5V6m4 10.5v-4m4 4V3" /><path d="M1.5 17.5h15" /></>,
    users: <><circle cx="7" cy="6" r="2.5" /><path d="M2.5 16v-1.5A4.5 4.5 0 0 1 7 10h1" /><circle cx="13" cy="8" r="2.5" /><path d="M10.5 12h1A4.5 4.5 0 0 1 16 16.5" /></>,
    check: <path d="m4 10 4 4 8-8" />,
    menu: <><path d="M3 5h14M3 10h14M3 15h14" /></>,
    close: <><path d="m4 4 12 12M16 4 4 16" /></>,
    lock: <><rect x="3.5" y="8" width="13" height="9" rx="1.5" /><path d="M6.5 8V5.5a3.5 3.5 0 0 1 7 0V8" /></>,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
      {paths[name] || paths.layers}
    </svg>
  );
};

const LandingPage: React.FC<LandingPageProps> = ({ systemName, systemTagline, systemLogo, onAccessPortal }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>('.landing-section');
    if (!('IntersectionObserver' in window)) {
      sections.forEach(section => section.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });

    sections.forEach(section => {
      section.classList.add('landing-reveal');
      observer.observe(section);
    });
    return () => observer.disconnect();
  }, []);
  const logo = systemLogo
    ? systemLogo.startsWith('../') ? systemLogo.replace('../', '') : systemLogo
    : '';
  const nav = [
    ['Platform', '#platform'],
    ['Modules', '#modules'],
    ['Portals', '#portals'],
    ['About', '#academics'],
    ['Contact', '#contact'],
  ];
  const faqs = [
    ['What is the Unified School Information Management System?', 'It is a shared digital workspace that brings learner records, academic processes, school services, and operational information together. Access is organized by each user’s assigned role.'],
    ['How do I access my portal?', 'Use Access Portal and sign in with the account provided by your school. The system routes you to the workspace authorized for your account. If you need access, contact your school administrator.'],
    ['Can I access all student information?', 'No. Portal access and records are restricted according to account role and the system’s authorization rules. Users should only access information needed for their school responsibilities.'],
    ['Which school forms and reports are available?', 'The current system includes SF1, SF2, SF5, SF7, and SF8-related workflows. Other applicable SF1–SF10, Kindergarten, ALS, and SHS reports depend on configured, current templates and school requirements. The system does not claim DepEd certification or direct LIS integration.'],
    ['Can schools use only selected modules?', 'Available work areas depend on the school’s configuration and the permissions assigned to each account. Contact your system administrator about which workflows are enabled for your institution.'],
  ];

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="landing-page">
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a className="landing-brand" href="#home" aria-label={`${systemName} home`} onClick={closeMenu}>
            <span className="landing-brand-mark">
              {logo ? <img src={logo} alt="" /> : <span aria-hidden="true">S</span>}
            </span>
            <span className="landing-brand-copy">
              <strong>{systemName}</strong>
              <small>{systemTagline}</small>
            </span>
          </a>
          <button className="landing-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
          <nav className={`landing-links${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
            {nav.map(([label, target]) => <a key={target} href={target} onClick={closeMenu}>{label}</a>)}
            <button type="button" className="landing-nav-cta" onClick={() => { closeMenu(); onAccessPortal(); }}>
              Access Portal <Icon name="arrow" size={17} />
            </button>
          </nav>
        </div>
      </header>

      <main>
        <section className="landing-hero" id="home">
          <div className="landing-hero-inner">
            <div className="landing-hero-copy">
              <p className="landing-eyebrow"><span /> A CONNECTED SCHOOL, BY DESIGN</p>
              <h1>One platform.<br />Every school operation.<br /><em>Connected.</em></h1>
              <p className="landing-hero-description">
                A unified information ecosystem for the people, learning, records, and daily work that keep a school moving.
              </p>
              <div className="landing-hero-actions">
                <button className="landing-button landing-button-primary" type="button" onClick={onAccessPortal}>
                  Access Portal <Icon name="arrow" size={18} />
                </button>
                <a className="landing-button landing-button-secondary" href="#platform">
                  Explore the platform <span aria-hidden="true">↓</span>
                </a>
              </div>
              <div className="landing-trust-line"><span className="landing-status-dot" /> One secure sign-in. Role-based school workspaces.</div>
            </div>
            <div className="landing-preview-wrap" aria-label="Illustrative platform interface preview">
              <div className="landing-preview-label"><span /> PLATFORM WORKSPACE <span className="landing-preview-label-note">INTERFACE PREVIEW · NO LIVE SCHOOL DATA</span></div>
              <div className="landing-preview">
                <aside className="landing-preview-sidebar">
                  <div className="landing-preview-brand"><span>S</span><i /></div>
                  <div className="landing-preview-side-active"><span>◫</span></div>
                  <div className="landing-preview-side-icon">▦</div>
                  <div className="landing-preview-side-icon">▤</div>
                  <div className="landing-preview-side-icon">⌂</div>
                  <div className="landing-preview-side-icon">◷</div>
                  <div className="landing-preview-side-bottom">•••</div>
                </aside>
                <div className="landing-preview-main">
                  <div className="landing-preview-topbar">
                    <div><span className="preview-crumb">Workspace</span><b> / Overview</b></div>
                    <div className="landing-preview-profile"><span className="preview-avatar">A</span><i><b>School workspace</b><small>Authorized account</small></i></div>
                  </div>
                  <div className="landing-preview-content">
                    <div className="preview-heading">
                      <div><small>INSTITUTIONAL OVERVIEW</small><h3>School operations</h3></div>
                      <span className="preview-year">Academic workspace</span>
                    </div>
                    <div className="preview-kpis">
                      <div><span>Learner records</span><b className="preview-line preview-line-long" /><i>Registry</i></div>
                      <div><span>Academic records</span><b className="preview-line preview-line-mid" /><i>Gradebook</i></div>
                      <div><span>School operations</span><b className="preview-line preview-line-short" /><i>Services</i></div>
                    </div>
                    <div className="preview-panel-row">
                      <div className="preview-chart-panel">
                        <div className="preview-panel-title"><b>Connected workflows</b><span>Platform view</span></div>
                        <div className="preview-chart">
                          <div className="preview-chart-grid"><i /><i /><i /><i /></div>
                          <svg viewBox="0 0 390 120" preserveAspectRatio="none" aria-hidden="true">
                            <path d="M0 94 C35 88 47 68 78 76 S123 90 154 62 S196 77 226 48 S269 60 300 31 S350 44 390 15" fill="none" stroke="#2864c5" strokeWidth="2.5" />
                            <path d="M0 94 C35 88 47 68 78 76 S123 90 154 62 S196 77 226 48 S269 60 300 31 S350 44 390 15 V120 H0Z" fill="url(#chartFill)" opacity=".8" />
                            <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#2864c5" stopOpacity=".17" /><stop offset="1" stopColor="#2864c5" stopOpacity="0" /></linearGradient></defs>
                          </svg>
                        </div>
                        <div className="preview-chart-axis"><span>Records</span><span>Learning</span><span>Services</span><span>Reports</span></div>
                      </div>
                      <div className="preview-activity-panel">
                        <div className="preview-panel-title"><b>School work areas</b><span>Modules</span></div>
                        <p><i className="preview-dot blue" /> Learner registry <span>Records</span></p>
                        <p><i className="preview-dot green" /> Academics & grading <span>Learning</span></p>
                        <p><i className="preview-dot gold" /> School services <span>Operations</span></p>
                        <p><i className="preview-dot violet" /> Forms & reporting <span>Records</span></p>
                      </div>
                    </div>
                    <div className="preview-workflow">
                      <div><span>LEARNER LIFECYCLE</span><b>Admission</b></div><i>→</i>
                      <div><span>ACADEMICS</span><b>Class & learning</b></div><i>→</i>
                      <div><span>RECORDS</span><b>Progress & reports</b></div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="landing-preview-caption"><span>ONE SHARED FOUNDATION</span><span>Different roles. Connected work.</span></div>
            </div>
          </div>
          <div className="landing-hero-foot"><span>INSTITUTIONAL INFORMATION, BROUGHT TOGETHER</span><span>SCROLL TO EXPLORE ↓</span></div>
        </section>

        <section className="landing-overview landing-section" id="platform">
          <div className="landing-overview-aside">
            <p className="landing-eyebrow"><span /> PLATFORM OVERVIEW</p>
            <h2>One school.<br /><em>One connected view.</em></h2>
          </div>
          <div className="landing-overview-copy">
            <p className="landing-lead">School information shouldn’t live in disconnected workflows.</p>
            <p>{systemName} connects school departments, academic processes, learner records, personnel, and support operations through a centralized platform. Teams work from shared records—with access shaped by their responsibilities.</p>
            <a href="#modules" className="landing-text-link">Explore the system modules <Icon name="arrow" size={18} /></a>
          </div>
          <div className="landing-overview-strip">
            <div><span className="overview-icon"><Icon name="layers" /></span><b>Shared foundation</b><small>Connected records across school work.</small></div>
            <div><span className="overview-icon"><Icon name="users" /></span><b>Role-specific spaces</b><small>The right workspace for each role.</small></div>
            <div><span className="overview-icon"><Icon name="chart" /></span><b>Clearer operations</b><small>Reports that bring context together.</small></div>
          </div>
        </section>

        <section className="landing-modules landing-section" id="modules">
          <div className="landing-section-heading">
            <div><p className="landing-eyebrow"><span /> A WHOLE-SCHOOL TOOLKIT</p><h2>Connected by the work<br />that matters.</h2></div>
            <p>Purpose-built work areas bring academic, administrative, and student-support processes into one school information ecosystem.</p>
          </div>
          <div className="landing-module-grid">
            {modules.map(([name, description], index) => (
              <article className="landing-module" key={name}>
                <span className="landing-module-index">{String(index + 1).padStart(2, '0')}</span>
                <div><h3>{name}</h3><p>{description}</p></div>
                <span className="landing-module-mark" aria-hidden="true">↗</span>
              </article>
            ))}
          </div>
          <p className="landing-module-note">Module availability is subject to school configuration and assigned account permissions.</p>
        </section>

        <section className="landing-portals landing-section" id="portals">
          <div className="landing-portals-intro">
            <p className="landing-eyebrow"><span /> ONE PLATFORM, MANY PERSPECTIVES</p>
            <h2>Each role has<br />a place to work.</h2>
            <p>Separate workspaces help school teams focus on their responsibilities while working within the same information system.</p>
            <button className="landing-button landing-button-light" type="button" onClick={onAccessPortal}>Access your portal <Icon name="arrow" size={18} /></button>
          </div>
          <div className="landing-portal-list">
            {portals.map(([name, role], index) => (
              <div className="landing-portal-item" key={role}>
                <span className="landing-portal-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="landing-portal-avatar">{name.charAt(0)}</span>
                <b>{name}</b>
                <span className="landing-portal-access">ROLE-BASED ACCESS</span>
                <Icon name="arrow" size={16} />
              </div>
            ))}
          </div>
        </section>

        <section className="landing-academics landing-section" id="academics">
          <div className="landing-academics-copy">
            <p className="landing-eyebrow"><span /> ACADEMIC MANAGEMENT</p>
            <h2>From the first<br />enrollment to the<br /><em>permanent record.</em></h2>
            <p>Keep academic processes connected over the learner lifecycle. Coordinate curriculum and class setup, schedules, assessments, grading, promotion, and the records that follow a student through school.</p>
            <ul className="landing-check-list">
              <li><Icon name="check" size={16} /> Curriculum and subject assignment</li>
              <li><Icon name="check" size={16} /> Class schedules and section management</li>
              <li><Icon name="check" size={16} /> Examinations, grading, and E-Class Record workflows</li>
              <li><Icon name="check" size={16} /> Promotion and academic history</li>
            </ul>
          </div>
          <div className="landing-academic-visual" aria-label="Academic record interface illustration">
            <div className="academic-sheet">
              <div className="academic-sheet-top"><span className="academic-seal">S</span><div><small>ACADEMIC RECORDS</small><b>Learner progress</b></div><span className="academic-status">RECORD VIEW</span></div>
              <div className="academic-student"><span className="academic-student-avatar">LR</span><div><b>Learner record</b><small>Profile · Class · Academic history</small></div><span className="academic-period">School year</span></div>
              <div className="academic-table">
                <div className="academic-table-head"><span>Learning area</span><span>Assessment</span><span>Quarter</span><span>Record</span></div>
                {['Language', 'Mathematics', 'Science', 'Araling Panlipunan'].map((subject, index) => (
                  <div className="academic-table-row" key={subject}><b>{subject}</b><span>{index % 2 ? 'Class activity' : 'Written work'}</span><span>Q{index < 2 ? '1' : '2'}</span><i><span /></i></div>
                ))}
              </div>
              <div className="academic-sheet-foot"><span>CONNECTED TO CLASS & ASSESSMENT RECORDS</span><span>ACADEMIC WORKSPACE</span></div>
            </div>
            <div className="academic-floating-note"><span className="academic-note-icon"><Icon name="book" size={18} /></span><span><b>Continuity across the school year</b><small>Progress, promotion, and records in context</small></span></div>
          </div>
        </section>

        <section className="landing-forms landing-section" id="forms">
          <div className="landing-forms-art">
            <div className="forms-page forms-page-back"><span>SF 02</span><i /><i /><i /><i /></div>
            <div className="forms-page forms-page-front"><div className="forms-page-brand">SCHOOL RECORDS</div><span className="forms-page-number">SF 01</span><b>School Register</b><small>LEARNER RECORDS</small><i /><i /><i /><i /><i /></div>
            <div className="forms-stamp">REPORTING<br />WORKFLOW</div>
          </div>
          <div className="landing-forms-copy">
            <p className="landing-eyebrow"><span /> SCHOOL FORMS & REPORTING</p>
            <h2>Reporting workflows,<br /><em>built for school context.</em></h2>
            <p>Keep school reporting closer to the records behind it. The system includes digital workflows for SF1, SF2, SF5, SF7, and SF8-related data, with configurable settings for school-specific form details.</p>
            <div className="forms-supported"><span>SF1</span><span>SF2</span><span>SF5</span><span>SF7</span><span>SF8</span><small>Current system workflows</small></div>
            <p className="forms-caveat">Other applicable SF1–SF10, Kindergarten, ALS, and SHS forms require the appropriate versioned templates to be configured and maintained for the school year; availability depends on the school’s deployment. Confirm coverage before use. This platform does not claim official DepEd certification or direct LIS integration.</p>
          </div>
        </section>

        <section className="landing-workflow landing-section">
          <div className="landing-section-heading">
            <div><p className="landing-eyebrow"><span /> INTEGRATED SCHOOL WORKFLOW</p><h2>One learner journey.<br />Connected at every step.</h2></div>
            <p>Bring together the milestones and records that matter—from first application through the permanent academic record.</p>
          </div>
          <div className="landing-lifecycle">
            {workflow.map((step, index) => (
              <div className="landing-lifecycle-step" key={step}>
                <span>{String(index + 1).padStart(2, '0')}</span><i aria-hidden="true">{index === workflow.length - 1 ? '✓' : '·'}</i><b>{step}</b>
              </div>
            ))}
          </div>
          <div className="landing-lifecycle-caption"><span>ADMISSIONS & REGISTRY</span><i /><span>ACADEMIC OPERATIONS</span><i /><span>RECORDS & REPORTING</span></div>
        </section>

        <section className="landing-security landing-section" id="security">
          <div className="landing-security-mark"><Icon name="shield" size={36} /></div>
          <div className="landing-security-copy">
            <p className="landing-eyebrow"><span /> SECURITY & DATA PROTECTION</p>
            <h2>School records deserve<br />thoughtful safeguards.</h2>
            <p>Access is tied to individual accounts and assigned roles. Server-validated sessions and auditable authentication activity help protect school records and support responsible use.</p>
          </div>
          <div className="landing-security-points">
            <div><span><Icon name="lock" size={18} /></span><b>Secure sign-in</b><small>School-issued accounts, authenticated by the system.</small></div>
            <div><span><Icon name="users" size={18} /></span><b>Role-based permissions</b><small>Workspaces and data access follow assigned responsibilities.</small></div>
            <div><span><Icon name="check" size={18} /></span><b>Auditable activity</b><small>Authentication events recorded for administrative oversight.</small></div>
          </div>
          <p className="landing-security-note" id="access">Schools should configure access and retention in line with their policies and applicable data privacy requirements. No external security certification is implied.</p>
        </section>

        <section className="landing-analytics landing-section">
          <div className="landing-analytics-copy">
            <p className="landing-eyebrow"><span /> ANALYTICS & INSIGHTS</p>
            <h2>Make school information<br /><em>easier to understand.</em></h2>
            <p>Authorized personnel can bring together institutional reports and operational views to understand school activity across records, academics, attendance, and services.</p>
            <p className="landing-analytics-footnote">Information is shown according to the signed-in user’s access. The illustration contains no live school figures.</p>
          </div>
          <div className="landing-analytics-visual">
            <div className="analytics-window">
              <div className="analytics-window-top"><span>INSTITUTIONAL REPORTS</span><span>AUTHORIZED VIEW</span></div>
              <div className="analytics-window-title"><b>School insights</b><span>Reporting workspace</span></div>
              <div className="analytics-view-tabs"><span className="is-selected">Overview</span><span>Academics</span><span>Attendance</span><span>Services</span></div>
              <div className="analytics-viz">
                <div className="analytics-axis"><i /><i /><i /><i /></div>
                <div className="analytics-bars">{[48, 73, 58, 88, 65, 95, 70, 82, 57, 78, 64, 91].map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}</div>
              </div>
              <div className="analytics-legend"><span><i /> Learner records</span><span><i /> Academic activity</span><span><i /> School services</span></div>
            </div>
          </div>
        </section>

        <section className="landing-faq landing-section" id="faq">
          <div className="landing-faq-heading"><p className="landing-eyebrow"><span /> GOOD TO KNOW</p><h2>Questions, answered.</h2><p>Clear information for school teams and portal users.</p></div>
          <div className="landing-faq-list">
            {faqs.map(([question, answer], index) => (
              <div className={`landing-faq-item${openFaq === index ? ' is-open' : ''}`} key={question}>
                <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}>
                  <span>{question}</span><i aria-hidden="true">{openFaq === index ? '−' : '+'}</i>
                </button>
                {openFaq === index && <p>{answer}</p>}
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing-footer" id="contact">
        <div className="landing-footer-main">
          <div className="landing-footer-brand">
            <a className="landing-brand" href="#home">
              <span className="landing-brand-mark">{logo ? <img src={logo} alt="" /> : <span aria-hidden="true">S</span>}</span>
              <span className="landing-brand-copy"><strong>{systemName}</strong><small>{systemTagline}</small></span>
            </a>
            <p>A shared digital foundation for the people, learning, and operations of a school.</p>
          </div>
          <div className="landing-footer-col"><b>Explore</b><a href="#platform">Platform overview</a><a href="#modules">System modules</a><a href="#portals">Portals</a><a href="#forms">School reporting</a></div>
          <div className="landing-footer-col"><b>Information</b><a href="#security">Privacy policy & data protection</a><a href="#access">Terms of use & responsible access</a><a href="#faq">Frequently asked questions</a></div>
          <div className="landing-footer-contact"><b>Portal access & support</b><p>For account access, permissions, or school-specific support, contact your school system administrator.</p><button type="button" onClick={onAccessPortal}>Sign in to your portal <Icon name="arrow" size={17} /></button></div>
        </div>
        <div className="landing-footer-bottom"><span>© {new Date().getFullYear()} {systemName}. All rights reserved.</span><span>Designed for connected school operations.</span></div>
      </footer>
    </div>
  );
};

export default LandingPage;
