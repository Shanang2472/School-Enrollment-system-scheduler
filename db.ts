
import { Teacher, Student, Section, Schedule, GradeLevel, Shift, AppointmentStatus } from './types';

// Dynamic API base URL - automatically uses the current server's hostname and port
// This allows the app to work both locally and on network devices
// We use window.location.origin + the path to the API directory
const API_BASE = '/api';

async function apiRequest(endpoint: string, options: RequestInit = {}): Promise<any> {
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`${API_BASE}${endpoint}`, {
    credentials: 'same-origin',
    headers: isFormData
      ? options.headers
      : {
          'Content-Type': 'application/json',
          ...options.headers,
        },
    ...options,
  });

  if (!response.ok) {
    let errorMsg = response.statusText;
    try {
      const errData = await response.json();
      if (errData && errData.error) {
        errorMsg = typeof errData.error === 'string' ? errData.error : JSON.stringify(errData.error);
        if (errData.details) {
          errorMsg += ' - ' + JSON.stringify(errData.details);
        }
      }
    } catch (e) {
      // JSON parsing failed, fallback to statusText
    }
    throw new Error(`API error: ${errorMsg}`);
  }

  return response.json();
}

export const db = {
  login: async (username: string, password: string): Promise<any> => {
    return apiRequest('/auth.php', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  getSession: async (): Promise<any> => {
    return apiRequest('/auth.php');
  },

  logout: async (): Promise<void> => {
    await apiRequest('/auth.php', {
      method: 'DELETE',
    });
  },

  getBranding: async (): Promise<any[]> => {
    const response = await apiRequest('/auth.php?action=branding');
    return response.settings || [];
  },

  getPortalData: async (schoolYear: string): Promise<any> => {
    const params = new URLSearchParams({ schoolYear });
    return apiRequest(`/portal.php?${params.toString()}`);
  },

  listAccounts: async (): Promise<any[]> => {
    const response = await apiRequest('/auth.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'list_accounts' }),
    });
    return response.accounts || [];
  },

  createPortalAccount: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/auth.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'create_account', ...payload }),
    });
  },

  getAcademicData: async (schoolYear: string, gradeLevel?: string): Promise<any> => {
    const params = new URLSearchParams({ schoolYear });
    if (gradeLevel) params.set('gradeLevel', gradeLevel);
    return apiRequest(`/academic.php?${params.toString()}`);
  },

  saveAcademicRecord: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/academic.php', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getGrades: async (schoolYear: string, sectionId: string, subjectId: string, quarter: number): Promise<any> => {
    const params = new URLSearchParams({ schoolYear, sectionId, subjectId, quarter: String(quarter) });
    return apiRequest(`/grades.php?${params.toString()}`);
  },

  saveGradeRecord: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/grades.php', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteAcademicRecord: async (action: string, id: string): Promise<any> => {
    return apiRequest(`/academic.php?action=${encodeURIComponent(action)}&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getStudentServices: async (studentId: string): Promise<any> => {
    return apiRequest(`/student_services.php?studentId=${encodeURIComponent(studentId)}`);
  },

  getEnrollmentApplications: async (schoolYear?: string): Promise<any[]> => {
    const query = schoolYear ? `&schoolYear=${encodeURIComponent(schoolYear)}` : '';
    return apiRequest(`/student_services.php?action=applications${query}`);
  },

  getEnrollmentRequirements: async (): Promise<any[]> => {
    return apiRequest('/student_services.php?action=requirements');
  },

  saveStudentFamily: async (payload: any): Promise<any> => {
    return apiRequest('/student_services.php?action=family', {
      method: 'POST',
      body: JSON.stringify({ action: 'family', ...payload }),
    });
  },

  getStudentFamilies: async (schoolYear?: string): Promise<any[]> => {
    try {
      const query = schoolYear ? `&schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/student_services.php?action=families${query}`);
    } catch (error) {
      console.error('Failed to fetch student families:', error);
      return [];
    }
  },

  saveStudentFamiliesBatch: async (items: any[]): Promise<any> => {
    if (items.length === 0) return { success: true, count: 0 };
    return apiRequest('/student_services.php?action=family_batch', {
      method: 'POST',
      body: JSON.stringify({ action: 'family_batch', items }),
    });
  },

  createEnrollmentApplication: async (payload: any): Promise<any> => {
    return apiRequest('/student_services.php?action=application', {
      method: 'POST',
      body: JSON.stringify({ action: 'application', ...payload }),
    });
  },

  reviewEnrollmentApplication: async (payload: any): Promise<any> => {
    return apiRequest('/student_services.php?action=review_application', {
      method: 'POST',
      body: JSON.stringify({ action: 'review_application', ...payload }),
    });
  },

  recordStudentTransfer: async (payload: any): Promise<any> => {
    return apiRequest('/student_services.php?action=transfer', {
      method: 'POST',
      body: JSON.stringify({ action: 'transfer', ...payload }),
    });
  },

  recordStudentWithdrawal: async (payload: any): Promise<any> => {
    return apiRequest('/student_services.php?action=withdrawal', {
      method: 'POST',
      body: JSON.stringify({ action: 'withdrawal', ...payload }),
    });
  },

  uploadStudentDocument: async (studentId: string, documentType: string, file: File): Promise<any> => {
    const form = new FormData();
    form.append('action', 'document');
    form.append('studentId', studentId);
    form.append('documentType', documentType);
    form.append('document', file);
    return apiRequest('/student_services.php?action=document', {
      method: 'POST',
      body: form,
      headers: {},
    });
  },

  getTeachers: async (): Promise<Teacher[]> => {
    try {
      return await apiRequest('/teachers.php');
    } catch (error) {
      console.error('Failed to fetch teachers:', error);
      return [];
    }
  },

  saveTeachers: async (teachers: Teacher[]): Promise<Teacher[]> => {
    try {
      const updatedTeachers: Teacher[] = [];

      for (const teacher of teachers) {
        // A real DB id from PHP uniqid('t') starts with 't' and has NO dashes.
        // Generated/imported IDs contain dashes (e.g. 't-imp-...', 'imp-...').
        const isExisting = teacher.id.startsWith('t') && !teacher.id.includes('-');
        if (isExisting) {
          // Existing teacher — update
          await apiRequest('/teachers.php', {
            method: 'PUT',
            body: JSON.stringify(teacher),
          });
          updatedTeachers.push(teacher);
        } else {
          // New teacher — create
          const response = await apiRequest('/teachers.php', {
            method: 'POST',
            body: JSON.stringify(teacher),
          });
          updatedTeachers.push({ ...teacher, id: response.id || teacher.id });
        }
      }

      return updatedTeachers;
    } catch (error) {
      console.error('Failed to save teachers:', error);
      throw error;
    }
  },

  getStudents: async (schoolYear?: string): Promise<Student[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/students.php${query}`);
    } catch (error) {
      console.error('Failed to fetch students:', error);
      return [];
    }
  },

  saveStudents: async (students: Student[]): Promise<Student[]> => {
    if (students.length === 0) return [];
    try {
      // Always use POST with ON DUPLICATE KEY UPDATE in PHP — handles both
      // inserts and updates reliably regardless of ID format.
      const response = await apiRequest('/students.php', {
        method: 'POST',
        body: JSON.stringify(students),
      });
      if (Array.isArray(response?.ids)) {
        return students.map((student, index) => ({
          ...student,
          id: response.ids[index] || student.id,
        }));
      }
      return students;
    } catch (error) {
      console.error('Failed to save students:', error);
      throw error;
    }
  },

  deleteStudent: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/students.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete student:', error);
      throw error;
    }
  },

  getSections: async (schoolYear?: string): Promise<Section[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/sections.php${query}`);
    } catch (error) {
      console.error('Failed to fetch sections:', error);
      return [];
    }
  },

  saveSections: async (sections: Section[]): Promise<void> => {
    try {
      for (const section of sections) {
        // A real DB id from PHP starts with 's' and has NO dashes.
        // Generated/imported IDs contain dashes (e.g. 's-imp-...').
        const isExisting = section.id.startsWith('s') && !section.id.includes('-');
        if (isExisting) {
          // Existing section — update
          await apiRequest('/sections.php', {
            method: 'PUT',
            body: JSON.stringify(section),
          });
        } else {
          // New section — create
          await apiRequest('/sections.php', {
            method: 'POST',
            body: JSON.stringify(section),
          });
        }
      }
    } catch (error) {
      console.error('Failed to save sections:', error);
    }
  },

  deleteSection: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/sections.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete section:', error);
      throw error;
    }
  },

  deleteTeacher: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/teachers.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete teacher:', error);
      throw error;
    }
  },

  getSchedules: async (schoolYear?: string): Promise<Schedule[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/schedules.php${query}`);
    } catch (error) {
      console.error('Failed to fetch schedules:', error);
      return [];
    }
  },

  saveSchedules: async (schedules: Schedule[]): Promise<void> => {
    if (schedules.length === 0) return;
    
    // We can now send the entire array to our new batch-enabled API
    // If IDs start with 'new', it's a POST (create), otherwise PUT (update)
    // For simplicity, we split them here or just use POST/PUT appropriately
    const toCreate = schedules.filter(s => s.id.startsWith('new-') || s.id.includes('imp-'));
    const toUpdate = schedules.filter(s => !s.id.startsWith('new-') && !s.id.includes('imp-'));

    if (toCreate.length > 0) {
      await apiRequest('/schedules.php', {
        method: 'POST',
        body: JSON.stringify(toCreate),
      });
    }

    if (toUpdate.length > 0) {
      await apiRequest('/schedules.php', {
        method: 'PUT',
        body: JSON.stringify(toUpdate),
      });
    }
  },

  deleteSchedule: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/schedules.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete schedule:', error);
      throw error;
    }
  },

  generateAISchedules: async (payload: {
    teachers: Teacher[];
    sections: Section[];
    subjectsMap: Record<string, string[]>;
    timeSlots: string[];
    shift: Shift;
  }): Promise<Schedule[]> => {
    try {
      return await apiRequest('/generate_schedule.php', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch (error) {
      console.error('Failed to generate AI schedules:', error);
      throw error;
    }
  },

  deleteDuplicateSections: async (): Promise<{ message: string, deletedSections: any[] }> => {
    try {
      const response = await apiRequest('/delete_duplicates.php', {
        method: 'DELETE',
      });
      return response;
    } catch (error) {
      console.error('Failed to delete duplicate sections:', error);
      throw error;
    }
  },

  getSettings: async (): Promise<any[]> => {
    try {
      return await apiRequest('/settings.php');
    } catch (error) {
      console.error('Failed to fetch settings:', error);
      return [];
    }
  },

  saveSettings: async (settings: any[]): Promise<void> => {
    try {
      for (const setting of settings) {
        await apiRequest('/settings.php', {
          method: 'POST',
          body: JSON.stringify(setting),
        });
      }
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  },

  getSF5Imports: async (schoolYear?: string): Promise<any[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/sf5_imports.php${query}`);
    } catch (error) {
      console.error('Failed to fetch SF5 imports:', error);
      return [];
    }
  },

  getSF5Import: async (id: number): Promise<any> => {
    try {
      return await apiRequest(`/sf5_imports.php?id=${id}`);
    } catch (error) {
      console.error('Failed to fetch SF5 import:', error);
      return null;
    }
  },

  saveSF5Imports: async (imports: any[]): Promise<void> => {
    try {
      await apiRequest('/sf5_imports.php', {
        method: 'POST',
        body: JSON.stringify(imports),
      });
    } catch (error) {
      console.error('Failed to save SF5 imports:', error);
    }
  },

  deleteSF5Import: async (id: number): Promise<void> => {
    try {
      await apiRequest(`/sf5_imports.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete SF5 import:', error);
    }
  },

  updateSF5Import: async (importRecord: any): Promise<void> => {
    try {
      await apiRequest('/sf5_imports.php', {
        method: 'PUT',
        body: JSON.stringify(importRecord),
      });
    } catch (error) {
      console.error('Failed to update SF5 import:', error);
      throw error;
    }
  },

  getSF2Attendance: async (schoolYear: string, sectionId: string, monthKey: string): Promise<{ records: any[]; config: any | null }> => {
    try {
      const qs = new URLSearchParams({ schoolYear, sectionId, monthKey }).toString();
      return await apiRequest(`/sf2_attendance.php?${qs}`);
    } catch (error) {
      console.error('Failed to fetch SF2 attendance:', error);
      return { records: [], config: null };
    }
  },

  getSF2Summary: async (schoolYear: string, monthKey?: string): Promise<any[]> => {
    try {
      const params: Record<string, string> = { action: 'summary', schoolYear };
      if (monthKey) params.monthKey = monthKey;
      return await apiRequest(`/sf2_attendance.php?${new URLSearchParams(params).toString()}`);
    } catch (error) {
      console.error('Failed to fetch SF2 summary:', error);
      return [];
    }
  },

  saveSF2Attendance: async (payload: {
    schoolYear: string;
    sectionId: string;
    monthKey: string;
    records: any[];
    schoolDays?: any[];
    overrides?: Record<string, string>;
  }): Promise<any> => {
    return await apiRequest('/sf2_attendance.php', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ── Announcements ─────────────────────────────────────────────────────────
  getAnnouncements: async (schoolYear: string, unreadOnly = false): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ schoolYear });
      if (unreadOnly) params.set('unreadOnly', '1');
      return await apiRequest(`/announcements.php?${params.toString()}`);
    } catch { return []; }
  },

  createAnnouncement: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/announcements.php', { method: 'POST', body: JSON.stringify(payload) });
  },

  markAnnouncementRead: async (id: string): Promise<void> => {
    try {
      await apiRequest('/announcements.php', { method: 'POST', body: JSON.stringify({ action: 'mark_read', id }) });
    } catch {}
  },

  deleteAnnouncement: async (id: string): Promise<void> => {
    await apiRequest(`/announcements.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // ── Library ───────────────────────────────────────────────────────────────
  getLibraryBooks: async (search?: string, category?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'books' });
      if (search) params.set('search', search);
      if (category) params.set('category', category);
      return await apiRequest(`/library.php?${params.toString()}`);
    } catch { return []; }
  },

  getLibraryTransactions: async (studentId?: string, status?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'transactions' });
      if (studentId) params.set('studentId', studentId);
      if (status) params.set('status', status);
      return await apiRequest(`/library.php?${params.toString()}`);
    } catch { return []; }
  },

  saveLibraryBook: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/library.php', { method: 'POST', body: JSON.stringify({ action: 'save_book', ...payload }) });
  },

  issueBook: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/library.php', { method: 'POST', body: JSON.stringify({ action: 'issue_book', ...payload }) });
  },

  returnBook: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/library.php', { method: 'POST', body: JSON.stringify({ action: 'return_book', ...payload }) });
  },

  // ── Guidance ──────────────────────────────────────────────────────────────
  getGuidanceRecords: async (studentId?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'records' });
      if (studentId) params.set('studentId', studentId);
      return await apiRequest(`/guidance.php?${params.toString()}`);
    } catch { return []; }
  },

  getGuidanceReferrals: async (studentId?: string, status?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'referrals' });
      if (studentId) params.set('studentId', studentId);
      if (status) params.set('status', status);
      return await apiRequest(`/guidance.php?${params.toString()}`);
    } catch { return []; }
  },

  saveGuidanceRecord: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/guidance.php', { method: 'POST', body: JSON.stringify({ action: 'save_record', ...payload }) });
  },

  saveGuidanceReferral: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/guidance.php', { method: 'POST', body: JSON.stringify({ action: 'save_referral', ...payload }) });
  },

  // ── Health ────────────────────────────────────────────────────────────────
  getHealthRecords: async (studentId: string, schoolYear?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'records', studentId });
      if (schoolYear) params.set('schoolYear', schoolYear);
      return await apiRequest(`/health.php?${params.toString()}`);
    } catch { return []; }
  },

  getHealthProfile: async (studentId: string): Promise<any> => {
    try {
      return await apiRequest(`/health.php?resource=profile&studentId=${encodeURIComponent(studentId)}`);
    } catch { return null; }
  },

  getSF8Data: async (schoolYear: string, sectionId?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'sf8', schoolYear });
      if (sectionId) params.set('sectionId', sectionId);
      return await apiRequest(`/health.php?${params.toString()}`);
    } catch { return []; }
  },

  saveHealthRecord: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/health.php', { method: 'POST', body: JSON.stringify({ action: 'save_record', ...payload }) });
  },

  saveSF8Data: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/health.php', { method: 'POST', body: JSON.stringify({ action: 'save_sf8', ...payload }) });
  },

  // ── Accounting ────────────────────────────────────────────────────────────
  getFeeTypes: async (schoolYear: string): Promise<any[]> => {
    try {
      return await apiRequest(`/accounting.php?resource=fee_types&schoolYear=${encodeURIComponent(schoolYear)}`);
    } catch { return []; }
  },

  getStudentAccount: async (studentId: string, schoolYear: string): Promise<any> => {
    try {
      return await apiRequest(`/accounting.php?resource=student_account&studentId=${encodeURIComponent(studentId)}&schoolYear=${encodeURIComponent(schoolYear)}`);
    } catch { return null; }
  },

  getAccountingSummary: async (schoolYear: string): Promise<any> => {
    try {
      return await apiRequest(`/accounting.php?resource=summary&schoolYear=${encodeURIComponent(schoolYear)}`);
    } catch { return null; }
  },

  saveFeeType: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/accounting.php', { method: 'POST', body: JSON.stringify({ action: 'save_fee_type', ...payload }) });
  },

  assessStudent: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/accounting.php', { method: 'POST', body: JSON.stringify({ action: 'assess_student', ...payload }) });
  },

  postPayment: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/accounting.php', { method: 'POST', body: JSON.stringify({ action: 'post_payment', ...payload }) });
  },

  getPayments: async (schoolYear: string, studentId?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'payments', schoolYear });
      if (studentId) params.set('studentId', studentId);
      return await apiRequest(`/accounting.php?${params.toString()}`);
    } catch { return []; }
  },

  // ── Facilities ────────────────────────────────────────────────────────────
  getClassrooms: async (): Promise<any[]> => {
    try { return await apiRequest('/facilities.php?resource=classrooms'); } catch { return []; }
  },

  getAssets: async (classroomId?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'assets' });
      if (classroomId) params.set('classroomId', classroomId);
      return await apiRequest(`/facilities.php?${params.toString()}`);
    } catch { return []; }
  },

  getMaintenanceRequests: async (status?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'requests' });
      if (status) params.set('status', status);
      return await apiRequest(`/facilities.php?${params.toString()}`);
    } catch { return []; }
  },

  saveFacility: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/facilities.php', { method: 'POST', body: JSON.stringify(payload) });
  },

  // ── Document Requests ─────────────────────────────────────────────────────
  getDocumentRequests: async (studentId?: string, status?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams();
      if (studentId) params.set('studentId', studentId);
      if (status) params.set('status', status);
      return await apiRequest(`/document_requests.php?${params.toString()}`);
    } catch { return []; }
  },

  submitDocumentRequest: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/document_requests.php', { method: 'POST', body: JSON.stringify({ action: 'submit', ...payload }) });
  },

  updateDocumentRequestStatus: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/document_requests.php', { method: 'POST', body: JSON.stringify({ action: 'update_status', ...payload }) });
  },

  // ── Examinations ──────────────────────────────────────────────────────────
  getExaminations: async (schoolYear: string, sectionId?: string, subjectId?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ schoolYear });
      if (sectionId) params.set('sectionId', sectionId);
      if (subjectId) params.set('subjectId', subjectId);
      return await apiRequest(`/examinations.php?${params.toString()}`);
    } catch { return []; }
  },

  getExamResults: async (examId: string): Promise<any[]> => {
    try {
      return await apiRequest(`/examinations.php?resource=results&examId=${encodeURIComponent(examId)}`);
    } catch { return []; }
  },

  saveExamination: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/examinations.php', { method: 'POST', body: JSON.stringify({ action: 'save_exam', ...payload }) });
  },

  deleteExamination: async (examId: string): Promise<any> => {
    return apiRequest(`/examinations.php?id=${encodeURIComponent(examId)}`, { method: 'DELETE' });
  },

  saveExamResults: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/examinations.php', { method: 'POST', body: JSON.stringify({ action: 'save_results', ...payload }) });
  },

  // ── Promotion ─────────────────────────────────────────────────────────────
  getPromotionSummary: async (schoolYear: string, sectionId: string): Promise<any[]> => {
    try {
      return await apiRequest(`/promotion.php?schoolYear=${encodeURIComponent(schoolYear)}&sectionId=${encodeURIComponent(sectionId)}`);
    } catch { return []; }
  },

  getPromotionRecords: async (schoolYear: string, gradeLevel?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'records', schoolYear });
      if (gradeLevel) params.set('gradeLevel', gradeLevel);
      return await apiRequest(`/promotion.php?${params.toString()}`);
    } catch { return []; }
  },

  savePromotion: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/promotion.php', { method: 'POST', body: JSON.stringify({ action: 'save_promotion', ...payload }) });
  },

  // ── HR ────────────────────────────────────────────────────────────────────
  getPersonnelProfiles: async (): Promise<any[]> => {
    try { return await apiRequest('/hr.php'); } catch { return []; }
  },

  getLeaveRecords: async (personnelId?: string): Promise<any[]> => {
    try {
      const params = new URLSearchParams({ resource: 'leaves' });
      if (personnelId) params.set('personnelId', personnelId);
      return await apiRequest(`/hr.php?${params.toString()}`);
    } catch { return []; }
  },

  savePersonnelProfile: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/hr.php', { method: 'POST', body: JSON.stringify({ action: 'save_profile', ...payload }) });
  },

  submitLeaveRequest: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/hr.php', { method: 'POST', body: JSON.stringify({ action: 'submit_leave', ...payload }) });
  },

  // ── Calendar ──────────────────────────────────────────────────────────────
  getCalendarEvents: async (schoolYear: string): Promise<any[]> => {
    try {
      return await apiRequest(`/calendar.php?schoolYear=${encodeURIComponent(schoolYear)}`);
    } catch { return []; }
  },

  saveCalendarEvent: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/calendar.php', { method: 'POST', body: JSON.stringify(payload) });
  },

  // ── Analytics ─────────────────────────────────────────────────────────────
  getAnalytics: async (report: string, schoolYear: string, params?: Record<string, string>): Promise<any> => {
    try {
      const qs = new URLSearchParams({ report, schoolYear, ...params });
      return await apiRequest(`/analytics.php?${qs.toString()}`);
    } catch { return null; }
  },

  // ── Parent-student links ──────────────────────────────────────────────────
  getParentPortal: async (schoolYear: string): Promise<any> => {
    try {
      return await apiRequest(`/portal.php?schoolYear=${encodeURIComponent(schoolYear)}`);
    } catch { return null; }
  },

  // ── Auth extras ───────────────────────────────────────────────────────────
  loginWithMfa: async (username: string, password: string, totpCode: string): Promise<any> => {
    return apiRequest('/auth.php', {
      method: 'POST',
      body: JSON.stringify({ username, password, totpCode }),
    });
  },

  changeOwnPassword: async (currentPassword: string, newPassword: string): Promise<any> => {
    return apiRequest('/auth.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'change_own_password', currentPassword, newPassword }),
    });
  },

  updateAccount: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/auth.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'update_account', ...payload }),
    });
  },

  // ── Security & Compliance ─────────────────────────────────────────────────
  getSecurityOverview: async (): Promise<any> => {
    try { return await apiRequest('/security.php?action=security_overview'); } catch { return null; }
  },

  getAuditLogs: async (params: {
    limit?: number; offset?: number; search?: string;
    entityType?: string; from?: string; to?: string;
  } = {}): Promise<{ logs: any[]; total: number }> => {
    try {
      const qs = new URLSearchParams({ action: 'audit_logs' });
      if (params.limit)      qs.set('limit',      String(params.limit));
      if (params.offset)     qs.set('offset',     String(params.offset));
      if (params.search)     qs.set('search',     params.search);
      if (params.entityType) qs.set('entityType', params.entityType);
      if (params.from)       qs.set('from',       params.from);
      if (params.to)         qs.set('to',         params.to);
      return await apiRequest(`/security.php?${qs.toString()}`);
    } catch { return { logs: [], total: 0 }; }
  },

  getActiveSessions: async (): Promise<any[]> => {
    try {
      const r = await apiRequest('/security.php?action=sessions');
      return r.sessions || [];
    } catch { return []; }
  },

  revokeSession: async (sessionId: string): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke_session', sessionId }),
    });
  },

  getLoginEvents: async (limit = 100, offset = 0): Promise<any[]> => {
    try {
      const r = await apiRequest(`/security.php?action=login_events&limit=${limit}&offset=${offset}`);
      return r.events || [];
    } catch { return []; }
  },

  getAccountReview: async (): Promise<any[]> => {
    try {
      const r = await apiRequest('/security.php?action=account_review');
      return r.accounts || [];
    } catch { return []; }
  },

  getDataAccessHistory: async (entityType?: string, limit = 100, offset = 0): Promise<any[]> => {
    try {
      const qs = new URLSearchParams({ action: 'data_access', limit: String(limit), offset: String(offset) });
      if (entityType) qs.set('entityType', entityType);
      const r = await apiRequest(`/security.php?${qs.toString()}`);
      return r.records || [];
    } catch { return []; }
  },

  getIncidents: async (): Promise<any[]> => {
    try {
      const r = await apiRequest('/security.php?action=list_incidents');
      return r.incidents || [];
    } catch { return []; }
  },

  createIncident: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'create_incident', ...payload }),
    });
  },

  updateIncident: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'update_incident', ...payload }),
    });
  },

  getBackupRecords: async (): Promise<any[]> => {
    try {
      const r = await apiRequest('/security.php?action=backup_status');
      return r.backups || [];
    } catch { return []; }
  },

  recordBackup: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'record_backup', ...payload }),
    });
  },

  generateMfaSecret: async (): Promise<{ secret: string; otpauthUrl: string }> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'mfa_generate_secret' }),
    });
  },

  verifyAndEnableMfa: async (code: string): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'mfa_verify_and_enable', code }),
    });
  },

  disableMfa: async (userId?: string): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'mfa_disable', userId }),
    });
  },

  getPrivacySettings: async (): Promise<Record<string, string>> => {
    try {
      const r = await apiRequest('/security.php?action=privacy_settings');
      return r.settings || {};
    } catch { return {}; }
  },

  savePrivacySettings: async (payload: Record<string, string>): Promise<any> => {
    return apiRequest('/security.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'privacy_settings', ...payload }),
    });
  },

  // ── Exam Questionnaire ────────────────────────────────────────────────────

  /** Staff: get all questions for an exam (full data with answers) */
  getExamQuestions: async (examId: string): Promise<any[]> => {
    try {
      return await apiRequest(`/exam_questionnaire.php?resource=questions&examId=${encodeURIComponent(examId)}`);
    } catch { return []; }
  },

  /** Student: get questions (stripped of answers) + own saved answers + submission status */
  getStudentExamSession: async (examId: string): Promise<any> => {
    return apiRequest(`/exam_questionnaire.php?resource=questions&examId=${encodeURIComponent(examId)}`);
  },

  /** Student: list all published/open exams for the logged-in student */
  getStudentExams: async (schoolYear: string): Promise<any[]> => {
    return apiRequest(`/exam_questionnaire.php?resource=student_exams&schoolYear=${encodeURIComponent(schoolYear)}`);
  },

  /** Student: view own results after submission */
  getStudentExamResults: async (examId: string): Promise<any> => {
    return apiRequest(`/exam_questionnaire.php?resource=my_results&examId=${encodeURIComponent(examId)}`);
  },

  /** Staff: view all submissions for an exam */
  getExamSubmissions: async (examId: string): Promise<any[]> => {
    try {
      return await apiRequest(`/exam_questionnaire.php?resource=submissions&examId=${encodeURIComponent(examId)}`);
    } catch { return []; }
  },

  /** Staff: create or update a question */
  saveExamQuestion: async (payload: Record<string, unknown>): Promise<any> => {
    return apiRequest('/exam_questionnaire.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'save_question', ...payload }),
    });
  },

  /** Staff: reorder questions */
  reorderExamQuestions: async (items: { id: string; sortOrder: number }[]): Promise<any> => {
    return apiRequest('/exam_questionnaire.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'reorder_questions', items }),
    });
  },

  /** Staff: delete a question */
  deleteExamQuestion: async (questionId: string): Promise<any> => {
    return apiRequest(`/exam_questionnaire.php?questionId=${encodeURIComponent(questionId)}`, { method: 'DELETE' });
  },

  /** Student: auto-save or final submit answers */
  submitExamAnswers: async (examId: string, answers: Record<string, string>, isFinal: boolean): Promise<any> => {
    return apiRequest('/exam_questionnaire.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'submit_answers', examinationId: examId, answers, isFinal }),
    });
  },

  /** Staff: manually grade an essay answer */
  gradeEssayAnswer: async (answerId: string, pointsEarned: number): Promise<any> => {
    return apiRequest('/exam_questionnaire.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'grade_essay', answerId, pointsEarned }),
    });
  },

  /** Staff: set open/close datetime window on an exam */
  updateExamWindow: async (examinationId: string, openAt: string | null, closeAt: string | null): Promise<any> => {
    return apiRequest('/exam_questionnaire.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'update_exam_window', examinationId, openAt, closeAt }),
    });
  },
};

