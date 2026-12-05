
export enum UserRole {
  ADMIN = 'ADMIN',
  ADVISER = 'ADVISER',
  PRINCIPAL = 'PRINCIPAL',
  TEACHER = 'TEACHER',
  STUDENT = 'STUDENT',
  REGISTRAR = 'REGISTRAR',
  PARENT = 'PARENT',
  ACCOUNTING = 'ACCOUNTING',
  LIBRARIAN = 'LIBRARIAN',
  GUIDANCE = 'GUIDANCE',
  NURSE = 'NURSE',
  HR = 'HR',
  MAINTENANCE = 'MAINTENANCE',
}

export enum GradeLevel {
  KINDER = 'Kindergarten',
  G1 = 'Grade 1',
  G2 = 'Grade 2',
  G3 = 'Grade 3',
  G4 = 'Grade 4',
  G5 = 'Grade 5',
  G6 = 'Grade 6',
  G7 = 'Grade 7',
  G8 = 'Grade 8',
  G9 = 'Grade 9',
  G10 = 'Grade 10',
  G11 = 'Grade 11',
  G12 = 'Grade 12'
}

export enum Shift {
  AM = 'AM',
  PM = 'PM'
}

export enum AppointmentStatus {
  REGULAR = 'Regular Permanent',
  PROVISIONAL = 'Provisional',
  SUBSTITUTE = 'Substitute',
  CONTRACTUAL = 'Contractual'
}

export interface TeacherAvailability {
  days: string[];
  startTime: string;
  endTime: string;
}

export interface Teacher {
  id: string;
  employeeId: string;
  name: string;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  gender: 'Male' | 'Female';
  fundSource?: string | null;
  position: string;
  natureOfAppointment?: string | null;
  status: AppointmentStatus;
  isAdviserEligible: boolean;
  specialization: string[];
  degree: string;
  baccalaureate?: string | null;
  major?: string | null;
  minor?: string | null;
  postGraduate?: string | null;
  learningAreas?: string | null;
  others?: string | null;
  yearsInService: number;
  availability: TeacherAvailability[];
  dateOfAppointment?: string | null;
  dateOfBirth?: string | null;
}

export interface Section {
  id: string;
  name: string;
  gradeLevel: GradeLevel | string;
  schoolYear: string;
  adviserId: string | null;
  room: string; // Added field
  shift: Shift;
  capacity: number;
  status: 'OK' | 'PENDING';
}

export interface Student {
  id: string;
  lrn: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  nameExtension?: string | null;
  gender: 'Male' | 'Female';
  dateOfBirth?: string | null;
  placeOfBirth?: string | null;
  citizenship?: string | null;
  motherTongue?: string | null;
  ipGroup?: string | null;
  religion?: string | null;
  address?: string | null;
  addressStreet?: string | null;
  addressBarangay?: string | null;
  addressCity?: string | null;
  addressProvince?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  previousSchool?: string | null;
  previousGrade?: string | null;
  gradeLevel: GradeLevel | string;
  schoolYear: string;
  sectionId: string | null;
  previousSection?: string | null;
  enrolledAt: string;
  generalAverage?: number | null;
  actionTaken?: string | null;
  didNotMeetExpectations?: string | null;
  kinderStandardScore?: number | null;
  kinderInterpretation?: string | null;
  kinderAppraisal?: string | null;
  enrollmentStatus?: 'DRAFT' | 'ENROLLED' | 'WITHDRAWN';
  importBatch?: string | null;
  sf1Remarks?: string | null;
}

export interface StudentFamily {
  studentId: string;
  fatherName?: string | null;
  fatherContact?: string | null;
  motherName?: string | null;
  motherContact?: string | null;
  guardianName?: string | null;
  guardianRelationship?: string | null;
  guardianContact?: string | null;
  guardianAddress?: string | null;
  emergencyContactName?: string | null;
  emergencyContactNumber?: string | null;
  emergencyRelationship?: string | null;
}

export const SF1_INDICATORS = [
  { code: 'T/O', label: 'Transferred Out', requiredInfo: 'Name of Public (P) / Private (PR) School & Effectivity Date' },
  { code: 'T/I', label: 'Transferred IN', requiredInfo: 'Name of Public (P) / Private (PR) School & Effectivity Date' },
  { code: 'DRP', label: 'Dropped', requiredInfo: 'Reason and Effectivity Date' },
  { code: 'LE',  label: 'Late Enrollment', requiredInfo: 'Reason (Enrollment beyond 1st Friday of June)' },
  { code: 'CCT', label: 'CCT Recipient', requiredInfo: 'CCT Control/reference number & Effectivity Date' },
  { code: 'B/A', label: 'Balik-Aral', requiredInfo: 'Name of school last attended & Year' },
  { code: 'LWD', label: 'Learner With Disability', requiredInfo: 'Specify' },
  { code: 'ACL', label: 'Accelerated', requiredInfo: 'Specify Level & Effectivity Data' },
] as const;

export const computeAgeAsOfFirstFridayJune = (dobStr?: string | null, schoolYear?: string): number | '' => {
  if (!dobStr) return '';
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return '';
  const startYearMatch = String(schoolYear || '').match(/^(\d{4})/);
  const refYear = startYearMatch ? parseInt(startYearMatch[1], 10) : new Date().getFullYear();
  // Find 1st Friday of June in refYear (month index 5 = June)
  const june1 = new Date(refYear, 5, 1);
  const dayOfWeek = june1.getDay(); // 0=Sun..5=Fri..6=Sat
  const daysUntilFriday = (5 - dayOfWeek + 7) % 7;
  const firstFriday = new Date(refYear, 5, 1 + daysUntilFriday);

  let age = firstFriday.getFullYear() - dob.getFullYear();
  const mDiff = firstFriday.getMonth() - dob.getMonth();
  if (mDiff < 0 || (mDiff === 0 && firstFriday.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 ? age : '';
};

export type SF2AttendanceCode = '' | 'A' | 'TL' | 'TC';

export interface SF2SchoolDay {
  date: string;     // YYYY-MM-DD (or slot key when imported)
  label: string;    // Day number e.g. "03"
  dayShort: string; // M | T | W | TH | F | S
}

export interface SF2AttendanceRecord {
  id?: string;
  schoolYear: string;
  sectionId: string;
  monthKey: string; // YYYY-MM
  studentId: string;
  dailyCodes: Record<string, SF2AttendanceCode>;
  remarks?: string | null;
}

export interface SF2MonthConfig {
  schoolYear: string;
  sectionId: string;
  monthKey: string;
  schoolDays: SF2SchoolDay[];
  overrides?: Record<string, string>;
}

export const SF2_DROPOUT_REASONS = [
  { group: 'a. Domestic-Related Factors', code: 'a.1', label: 'Had to take care of siblings' },
  { group: 'a. Domestic-Related Factors', code: 'a.2', label: 'Early marriage/pregnancy' },
  { group: 'a. Domestic-Related Factors', code: 'a.3', label: "Parents' attitude toward schooling" },
  { group: 'a. Domestic-Related Factors', code: 'a.4', label: 'Family problems' },
  { group: 'b. Individual-Related Factors', code: 'b.1', label: 'Illness' },
  { group: 'b. Individual-Related Factors', code: 'b.2', label: 'Overage' },
  { group: 'b. Individual-Related Factors', code: 'b.3', label: 'Death' },
  { group: 'b. Individual-Related Factors', code: 'b.4', label: 'Drug Abuse' },
  { group: 'b. Individual-Related Factors', code: 'b.5', label: 'Poor academic performance' },
  { group: 'b. Individual-Related Factors', code: 'b.6', label: 'Lack of interest/Distractions' },
  { group: 'b. Individual-Related Factors', code: 'b.7', label: 'Hunger/Malnutrition' },
  { group: 'c. School-Related Factors', code: 'c.1', label: 'Teacher Factor' },
  { group: 'c. School-Related Factors', code: 'c.2', label: 'Physical condition of classroom' },
  { group: 'c. School-Related Factors', code: 'c.3', label: 'Peer influence' },
  { group: 'd. Geographic/Environmental', code: 'd.1', label: 'Distance between home and school' },
  { group: 'd. Geographic/Environmental', code: 'd.2', label: 'Armed conflict (incl. Tribal wars & clanfeuds)' },
  { group: 'd. Geographic/Environmental', code: 'd.3', label: 'Calamities/Disasters' },
  { group: 'e. Financial-Related', code: 'e.1', label: 'Child labor, work' },
  { group: 'f. Others', code: 'f', label: 'Others (specify)' },
] as const;

export const getDefaultSF2SchoolDays = (monthKey: string): SF2SchoolDay[] => {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const year = m ? parseInt(m[1], 10) : now.getFullYear();
  const monthIdx = m ? parseInt(m[2], 10) - 1 : now.getMonth();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const dayShorts = ['SU', 'M', 'T', 'W', 'TH', 'F', 'S'];
  const result: SF2SchoolDay[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIdx, d);
    const dow = dt.getDay();
    if (dow >= 1 && dow <= 5) {
      const dd = String(d).padStart(2, '0');
      const mm = String(monthIdx + 1).padStart(2, '0');
      result.push({
        date: `${year}-${mm}-${dd}`,
        label: dd,
        dayShort: dayShorts[dow],
      });
    }
  }
  return result.slice(0, 25);
};

export const countMaxConsecutiveAbsences = (
  dailyCodes: Record<string, SF2AttendanceCode> | undefined,
  schoolDays: SF2SchoolDay[]
): number => {
  if (!dailyCodes || schoolDays.length === 0) return 0;
  let maxStreak = 0;
  let streak = 0;
  for (const day of schoolDays) {
    if (dailyCodes[day.date] === 'A') {
      streak++;
      if (streak > maxStreak) maxStreak = streak;
    } else {
      streak = 0;
    }
  }
  return maxStreak;
};

export interface Schedule {
  id: string;
  sectionId: string;
  subject: string;
  subjectId?: string | null;
  teacherId: string;
  schoolYear: string;
  startTime: string; // e.g., "07:30"
  endTime: string;   // e.g., "08:30"
  days: string[];    // e.g., ["M", "T", "W", "Th", "F"]
}

export interface ImportLog {
  id: string;
  timestamp: string;
  type: 'STUDENTS' | 'TEACHERS' | 'SECTIONS';
  successCount: number;
  errorCount: number;
  details: string[];
}

export interface Subject {
  name: string;
  code: string;
}

export interface AcademicSubject {
  id: string;
  name: string;
  code: string;
  gradeLevel: string;
  learningArea?: string | null;
  description?: string | null;
  isActive: boolean | number;
}

export interface Curriculum {
  id: string;
  name: string;
  schoolYear: string;
  version: string;
  status: 'DRAFT' | 'ACTIVE';
}

export interface CurriculumSubject {
  id: string;
  curriculumId: string;
  subjectId: string;
  gradeLevel: string;
  weeklyHours: number | null;
  isRequired: boolean | number;
  sortOrder: number;
  subjectName: string;
  subjectCode: string;
  learningArea?: string | null;
}

export interface TeachingAssignment {
  id: string;
  teacherId: string;
  subjectId: string;
  sectionId: string;
  schoolYear: string;
  weeklyHours: number;
  isActive: boolean | number;
  teacherName: string;
  subjectName: string;
  subjectCode: string;
  sectionName: string;
  gradeLevel: string;
  room?: string | null;
}

export interface SchoolRoom {
  id: string;
  name: string;
  building?: string | null;
  capacity?: number | null;
  isActive: boolean | number;
}

export interface GradeComponent {
  id: string;
  schoolYear: string;
  sectionId: string;
  subjectId: string;
  quarter: number;
  name: string;
  maxScore: number;
  weight: number;
  sortOrder: number;
}

export interface StudentGrade {
  id: string;
  studentId: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  gender?: string;
  componentScores: Record<string, number | ''>;
  quarterGrade: number | null;
  remarks?: string | null;
}

export interface GradePeriodLock {
  id: string;
  status: 'OPEN' | 'LOCKED' | 'APPROVED';
  lockedBy?: string | null;
  lockedAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
}

// ── New SIMS entities ──────────────────────────────────────────────────────

export interface Announcement {
  id: string;
  title: string;
  body: string;
  targetRole?: string | null;
  targetGrade?: string | null;
  schoolYear: string;
  postedBy: string;
  postedByUsername?: string;
  isActive: boolean | number;
  isRead?: boolean;
  createdAt: string;
}

export interface LibraryBook {
  id: string;
  title: string;
  author?: string | null;
  isbn?: string | null;
  publisher?: string | null;
  publishedYear?: number | null;
  category?: string | null;
  callNumber?: string | null;
  totalCopies: number;
  availableCopies: number;
  isActive: boolean | number;
}

export interface LibraryTransaction {
  id: string;
  bookId: string;
  bookTitle?: string;
  author?: string;
  studentId?: string | null;
  borrowerName?: string | null;
  firstName?: string;
  lastName?: string;
  borrowedAt: string;
  dueDate: string;
  returnedAt?: string | null;
  status: 'BORROWED' | 'RETURNED' | 'LOST' | 'DAMAGED';
  remarks?: string | null;
}

export interface GuidanceRecord {
  id: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  counselorId: string;
  counselorName?: string;
  sessionDate: string;
  sessionType: 'INDIVIDUAL' | 'GROUP' | 'REFERRAL' | 'PARENT_CONSULT' | 'FOLLOW_UP';
  concern?: string | null;
  notes?: string | null;
  followUpDate?: string | null;
  isConfidential: boolean | number;
}

export interface GuidanceReferral {
  id: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  referredBy: string;
  referredByName?: string;
  referredTo: string;
  counselorName?: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'PENDING' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  resolution?: string | null;
  referralDate: string;
}

export interface HealthRecord {
  id: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  schoolYear: string;
  recordDate: string;
  recordType: 'SCREENING' | 'CLINIC_VISIT' | 'INCIDENT' | 'HEIGHT_WEIGHT' | 'BMI';
  heightCm?: number | null;
  weightKg?: number | null;
  bmi?: number | null;
  bmiStatus?: string | null;
  complaint?: string | null;
  diagnosis?: string | null;
  treatment?: string | null;
}

export interface SF8Row {
  studentId: string;
  firstName?: string;
  lastName?: string;
  gender?: string;
  gradeLevel?: string;
  heightCm?: number | null;
  weightKg?: number | null;
  bmi?: number | null;
  bmiStatus?: string | null;
  nutritionalStatus?: string | null;
  vision?: string | null;
  hearing?: string | null;
  dentalCaries?: string | null;
  remarks?: string | null;
}

export interface FeeType {
  id: string;
  name: string;
  amount: number;
  gradeLevel?: string | null;
  schoolYear: string;
  isRequired: boolean | number;
  isActive: boolean | number;
  sortOrder: number;
}

export interface Payment {
  id: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  lrn?: string;
  schoolYear: string;
  amount: number;
  paymentDate: string;
  paymentMethod: 'CASH' | 'BANK' | 'GCASH' | 'MAYA' | 'CHECK' | 'OTHER';
  referenceNo?: string | null;
  receiptNo?: string | null;
  feeName?: string | null;
  status: 'POSTED' | 'VOID';
}

export interface Classroom {
  id: string;
  buildingId?: string | null;
  buildingName?: string;
  name: string;
  roomNumber?: string | null;
  floor?: number | null;
  capacity: number;
  roomType: 'CLASSROOM' | 'LABORATORY' | 'LIBRARY' | 'OFFICE' | 'CLINIC' | 'OTHER';
  isActive: boolean | number;
}

export interface Asset {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  classroomId?: string | null;
  classroomName?: string;
  condition: 'GOOD' | 'FAIR' | 'POOR' | 'DISPOSED';
  quantity: number;
  purchaseDate?: string | null;
  purchasePrice?: number | null;
  serialNumber?: string | null;
  notes?: string | null;
}

export interface MaintenanceRequest {
  id: string;
  classroomId?: string | null;
  classroomName?: string;
  assetId?: string | null;
  assetName?: string;
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  requestedBy: string;
  requestedByName?: string;
  assignedTo?: string | null;
  requestDate: string;
  completedDate?: string | null;
}

export interface DocumentRequest {
  id: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  lrn?: string;
  requestedBy?: string | null;
  documentType: string;
  purpose?: string | null;
  copies: number;
  status: 'PENDING' | 'PROCESSING' | 'READY' | 'RELEASED' | 'CANCELLED';
  requestDate: string;
  releasedDate?: string | null;
  processedByName?: string;
  notes?: string | null;
}

export interface Examination {
  id: string;
  schoolYear: string;
  gradeLevel: string;
  sectionId?: string | null;
  sectionName?: string;
  subjectId: string;
  subjectName?: string;
  subjectCode?: string;
  quarter: number;
  examType: 'PERIODICAL' | 'UNIT_TEST' | 'DIAGNOSTIC' | 'FORMATIVE' | 'PERFORMANCE';
  title: string;
  examDate?: string | null;
  duration?: number | null;
  totalItems: number;
  totalPoints: number;
  isPublished: boolean | number;
  createdByName?: string;
}

export interface ExamResult {
  id: string;
  examinationId: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  gender?: string;
  score?: number | null;
  percentage?: number | null;
  remarks?: string | null;
}

export interface PromotionRecord {
  id: string;
  studentId: string;
  firstName?: string;
  lastName?: string;
  lrn?: string;
  schoolYear: string;
  gradeLevel: string;
  sectionId?: string | null;
  sectionName?: string;
  generalAverage?: number | null;
  action: 'PROMOTED' | 'RETAINED' | 'GRADUATED' | 'TRANSFERRED' | 'DROPPED' | 'COMPLETED';
  nextGradeLevel?: string | null;
  remarks?: string | null;
}

export interface PersonnelProfile {
  id: string;
  name?: string;
  employeeNo?: string | null;
  position: string;
  department?: string | null;
  appointmentType: 'PERMANENT' | 'PROVISIONAL' | 'TEMPORARY' | 'CASUAL' | 'CONTRACTUAL' | 'CO_TERMINUS';
  employmentStart?: string | null;
  salaryGrade?: string | null;
  monthlySalary?: number | null;
}

export interface LeaveRecord {
  id: string;
  personnelId: string;
  personnelName?: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED';
  reason?: string | null;
}

export interface CalendarEvent {
  id: string;
  schoolYear: string;
  title: string;
  description?: string | null;
  eventDate: string;
  endDate?: string | null;
  eventType: 'HOLIDAY' | 'EXAM' | 'SCHOOL_EVENT' | 'MEETING' | 'SUSPENSION' | 'OTHER';
  affectsAll: boolean | number;
}

export const getSubjectsByGradeLevel = (gradeLevel: GradeLevel): Subject[] => {
  const baseSubjects: Subject[] = [
    { name: 'Filipino', code: 'FIL' },
    { name: 'English', code: 'ENG' },
    { name: 'Mathematics', code: 'MATH' },
    { name: 'Science', code: 'SCI' },
    { name: 'Araling Panlipunan', code: 'AP' },
    { name: 'Edukasyon sa Pagpapakatao (EsP)', code: 'ESP' },
    { name: 'Music', code: 'MUS' },
    { name: 'Arts', code: 'ART' },
    { name: 'Physical Education', code: 'PE' },
    { name: 'Health', code: 'HEA' }
  ];

  switch (gradeLevel) {
    case GradeLevel.KINDER:
      return [
        { name: 'Filipino', code: 'FIL' },
        { name: 'English', code: 'ENG' },
        { name: 'Mathematics', code: 'MATH' },
        { name: 'Science', code: 'SCI' },
        { name: 'Music', code: 'MUS' },
        { name: 'Arts', code: 'ART' },
        { name: 'Physical Education', code: 'PE' },
        { name: 'Health', code: 'HEA' },
        { name: 'Edukasyon sa Pagpapakatao (EsP)', code: 'ESP' }
      ];
    case GradeLevel.G1:
    case GradeLevel.G2:
    case GradeLevel.G3:
      return [
        { name: 'Mother Tongue', code: 'MT' },
        ...baseSubjects
      ];
    case GradeLevel.G4:
    case GradeLevel.G5:
    case GradeLevel.G6:
      return [
        ...baseSubjects,
        { name: 'EPP / TLE', code: 'EPP' }
      ];
    case GradeLevel.G7:
    case GradeLevel.G8:
    case GradeLevel.G9:
    case GradeLevel.G10:
    case GradeLevel.G11:
    case GradeLevel.G12:
      return [
        { name: 'Filipino', code: 'FIL' },
        { name: 'English', code: 'ENG' },
        { name: 'Mathematics', code: 'MATH' },
        { name: 'Science', code: 'SCI' },
        { name: 'Araling Panlipunan', code: 'AP' },
        { name: 'Edukasyon sa Pagpapakatao (EsP)', code: 'ESP' },
        { name: 'Music', code: 'MUS' },
        { name: 'Arts', code: 'ART' },
        { name: 'Physical Education', code: 'PE' },
        { name: 'Health', code: 'HEA' },
        { name: 'Technology and Livelihood Education (TLE)', code: 'TLE' }
      ];
    default:
      return [];
  }
};
