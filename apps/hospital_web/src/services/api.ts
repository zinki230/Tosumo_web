import axios from 'axios'

// ── Configuration de l'URL API ──────────────────────────────────────────────
const PRODUCTION_API_BASE_URL = 'https://tosumobackend-production-2848b294.up.railway.app/api/v1'

const getApiBaseUrl = (): string => {
  const configured = import.meta.env?.VITE_API_BASE_URL?.trim()
  if (configured) return configured

  if (typeof window !== 'undefined' && window.location.hostname !== 'localhost') {
    // Production connects to the shared Railway API directly.
    return PRODUCTION_API_BASE_URL
  }

  return 'http://localhost:4000/api/v1'
}

// ── Base client ──────────────────────────────────────────────────────────────
const client = axios.create({
  baseURL: getApiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
  timeout: 20_000,
})

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('tosumo_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

client.interceptors.response.use(
  (res) => res,
  async (err) => {
    // A bad login is a normal form error. Do not reload the page here, or the
    // Login screen loses the server message before it can display it.
    const isLoginRequest = err.config?.url?.includes('/auth/login')
    if (err.response?.status === 401 && !isLoginRequest) {
      localStorage.removeItem('tosumo_token')
      localStorage.removeItem('tosumo_user')
      window.location.href = '/login'
    }

    const config = err.config
    const attempts = config?._retryCount ?? 0
    const status = err.response?.status
    const retryable = ['ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK'].includes(err.code) || status >= 500
    if (config && config.method?.toLowerCase() === 'get' && attempts < 1 && retryable && status !== 401) {
      config._retryCount = attempts + 1
      await new Promise((resolve) => setTimeout(resolve, 600))
      return client.request(config)
    }
    return Promise.reject(err)
  },
)

declare module 'axios' {
  export interface InternalAxiosRequestConfig {
    _retryCount?: number
  }
}

/** Return a useful API error message without hiding the server's explanation. */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    const message = error.response?.data?.message
    if (message) return message
    if (error.code === 'ERR_NETWORK') return 'Impossible de joindre le serveur. Vérifiez votre connexion.'
  }
  return fallback
}

// ── Types ────────────────────────────────────────────────────────────────────
export interface Doctor {
  id: string
  firstName: string
  lastName: string
  fullName: string
  specialty: string
  licenseNumber: string
  phone: string
  email: string
  profilePhotoUrl?: string
  isVerified: boolean
  isAvailable: boolean
  averageRating: number
  totalRatings: number
  city?: string
  institution?: string
  patientCount?: number
}

export interface Patient {
  id: string
  firstName: string
  lastName: string
  fullName: string
  nin?: string
  dateOfBirth?: string
  age?: number
  gender?: string
  bloodType?: string
  phone?: string
  email?: string
  city?: string
  profilePhotoUrl?: string
  isVerified: boolean
  chronicConditions: string[]
  allergies: string[]
  treatingDoctorId?: string
  treatingDoctor?: Doctor
  lastVisit?: string
  lastAppointment?: Appointment
}

export interface PatientMedia {
  id: string
  title: string
  type: string
  url: string
  date?: string | null
  source?: string
}
export interface AdminRole { id: string; slug: string; name: string; permissions: string[] }

export interface Appointment {
  id: string
  patientId: string
  doctorId: string
  patientName?: string
  doctorName?: string
  appointmentDate: string
  startTime: string
  endTime: string
  type: string
  status: string
  reason?: string
}

export interface TrackingEntry {
  patient: Patient
  doctor: Doctor
  lastAppointmentDate?: string
  nextAppointmentDate?: string
  appointmentCount: number
  consultationCount: number
  visitCount: number
  interactionCount: number
  lastActivityAt: string
  lastStatus: string
}

export interface DashboardStats {
  totalDoctors: number
  totalPatients: number
  totalAppointments: number
  todayAppointments: number
  verifiedPatients: number
  activeRelationships: number
}

export interface Institution {
  id: string
  name: string
  type: string
  phone?: string
  email?: string
  address?: string
  city?: string
  region?: string
  logoUrl?: string
  isVerified: boolean
}
export interface AuthUser {
  id: string
  phone?: string
  email?: string
  role: 'patient' | 'doctor' | 'institution_admin' | 'admin' | 'superadmin' | string
  institutionId?: string
  institutionName?: string
}

export interface AdminUser {
  id: string
  email?: string | null
  phone?: string | null
  role: string
  isActive: boolean
  isEmailVerified: boolean
  lastLoginAt?: string | null
  createdAt: string
}

export interface AdminDoctor {
  id: string
  firstName: string
  lastName: string
  specialty: string
  licenseNumber: string
  isVerified: boolean
  isAvailable?: boolean
  averageRating?: number
  totalRatings?: number
  rejectionReason?: string | null
  submittedAt?: string | null
  verifiedAt?: string | null
  createdAt: string
  title?: string | null
  bio?: string | null
  profilePhotoUrl?: string | null
  consultationFee?: number
  yearsOfExperience?: number
  address?: string | null
  city?: string | null
  region?: string | null
  languages?: string[]
  education?: unknown
  certifications?: unknown
  documents?: unknown
  user?: { email?: string | null; phone?: string | null; isActive?: boolean; lastLoginAt?: string | null }
  institutions?: Array<{ institutionId?: string; isPrimary?: boolean; institution?: { id?: string; name?: string; city?: string; region?: string } }>
}

export interface AdminAppointment {
  id: string
  patientId?: string
  doctorId?: string
  appointmentDate: string
  startTime?: string
  endTime?: string
  status: string
  type?: string
  reason?: string
  patient?: { id?: string; firstName?: string; lastName?: string; user?: { email?: string | null } }
  doctor?: { id?: string; firstName?: string; lastName?: string; specialty?: string }
  institution?: { name?: string }
}

export interface AuditLog {
  id: string
  action: string
  entity: string
  entityId?: string | null
  description: string
  metadata?: Record<string, unknown> | null
  ipAddress?: string | null
  userAgent?: string | null
  createdAt: string
  user?: { email?: string | null; role?: string }
}

export interface AuditLogResult {
  logs: AuditLog[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

const unwrapAdminData = <T,>(response: { data?: { data?: T } }): T => response.data?.data as T

export const adminApi = {
  dashboard: async () => unwrapAdminData(await client.get('/admin/dashboard')) as {
    stats: { totalUsers: number; totalPatients: number; totalDoctors: number; totalAppointments: number; pendingVerifications: number }
    revenue: number
  },
  users: async () => (unwrapAdminData(await client.get('/admin/users')) as AdminUser[]) ?? [],
  roles: async () => (unwrapAdminData(await client.get('/admin/roles')) as AdminRole[]) ?? [],
  createRole: async (data: { name: string; permissions: string[] }) => client.post('/admin/roles', data),
  updateRole: async (id: string, data: { name: string; permissions: string[] }) => client.put(`/admin/roles/${id}`, data),
  toggleUserStatus: async (id: string) => client.put(`/admin/users/${id}/toggle-status`),
  updateUserRole: async (id: string, role: string) => client.put(`/admin/users/${id}/role`, { role }),
  createStaff: async (data: { email: string; phone: string; password: string; role: string; institutionId?: string }) => client.post('/admin/staff', data),
  updateDoctor: async (id: string, data: Record<string, unknown>) => client.put(`/doctors/admin/${id}`, data),
  doctors: async (filters: { isVerified?: boolean | 'all'; isActive?: boolean | 'all' } = {}) => (unwrapAdminData(await client.get('/admin/doctors', {
    params: {
      isVerified: filters.isVerified ?? 'all',
      isActive: filters.isActive ?? 'all',
    },
  })) as AdminDoctor[]) ?? [],
  verifyDoctor: async (id: string, isVerified: boolean, rejectionReason?: string) =>
    client.put(`/admin/doctors/${id}/verify`, { isVerified, rejectionReason }),
  appointments: async (params?: { status?: string; startDate?: string; endDate?: string }) =>
    (unwrapAdminData(await client.get('/admin/appointments', { params })) as AdminAppointment[]) ?? [],
  auditLogs: async (params?: { action?: string; entity?: string; search?: string; from?: string; to?: string; page?: number; limit?: number }) =>
    (unwrapAdminData(await client.get('/admin/audit-logs', { params })) as AuditLogResult),
}

// ── Institutions ─────────────────────────────────────────────────────────────
export const institutionsApi = {
  managed: async (): Promise<Institution[]> => (unwrapAdminData(await client.get('/institutions/manage')) as Institution[]) ?? [],
  createManaged: async (data: Partial<Institution>) => client.post('/institutions/manage', data),
  updateManaged: async (id: string, data: Partial<Institution>) => client.put(`/institutions/manage/${id}`, data),
  deleteManaged: async (id: string) => client.delete(`/institutions/manage/${id}`),
  localities: async () => {
    const response = await client.get('/institutions/localities')
    const data = response.data?.data ?? response.data
    return data as { region: Array<{ id: string; name_local: string }>; division: Array<{ id: string; name_local: string; parent_id: string }>; subdivision: Array<{ id: string; name_local: string; parent_id: string }> }
  },
  list: async (): Promise<Institution[]> => {
    const res = await client.get('/institutions', { params: { limit: 200 } })
    const raw: unknown[] = res.data?.data?.institutions ?? res.data?.data ?? res.data ?? []
    return raw.map(mapInstitution)
  },
  register: async (data: {
    name: string
    type: string
    phone: string
    email: string
    password: string
    address?: string
    city: string
    region: string
  }) => {
    const res = await client.post('/auth/register/institution', data)
    return res.data
  },
  createDoctor: async (data: {
    firstName: string
    lastName: string
    phone: string
    email?: string
    specialty: string
    licenseNumber: string
  }) => {
    const res = await client.post('/institutions/doctors', data)
    return {
      ...(res.data?.data ?? {}),
      credentials: res.data?.credentials ?? res.data?.data?.credentials,
    }
  },
  getDoctors: async () => {
    const res = await client.get('/institutions/doctors/list')
    return res.data?.data ?? []
  },
}

// ── Auth ─────────────────────────────────────────────────────────────────────
export const authApi = {
  login: async (phone: string, password: string) => {
    const normalizedPhone = phone.trim().replace(/[\s-]/g, '')
    const res = await client.post('/auth/login', { phone: normalizedPhone, password })
    const token = res.data?.data?.tokens?.accessToken ?? res.data?.data?.accessToken ?? res.data?.accessToken
    const user = res.data?.data?.user as AuthUser | undefined

    if (token) {
      localStorage.setItem('tosumo_token', token)
      if (user) localStorage.setItem('tosumo_user', JSON.stringify(user))
    }

    return res.data
  },
  permissions: async () => (unwrapAdminData(await client.get('/admin/me/permissions')) as string[]) ?? [],
  registerDoctor: async (data: {
    firstName: string
    lastName: string
    email: string
    phone: string
    password: string
    specialty: string
    licenseNumber: string
    institutionId: string
  }) => {
    const res = await client.post('/auth/register/doctor', data)
    return res.data
  },
  changePassword: async (currentPassword: string, newPassword: string) => {
    const res = await client.put('/auth/change-password', { currentPassword, newPassword })
    return res.data
  },
  logout: () => {
    localStorage.removeItem('tosumo_token')
    localStorage.removeItem('tosumo_user')
    localStorage.removeItem('tosumo_permissions')
  },
  logoutRemote: async () => {
    try {
      await client.post('/auth/logout')
    } finally {
      authApi.logout()
    }
  },
  getUser: (): AuthUser | null => {
    const raw = localStorage.getItem('tosumo_user')
    if (!raw) return null
    try {
      return JSON.parse(raw) as AuthUser
    } catch {
      return null
    }
  },
  isAuthenticated: () => !!localStorage.getItem('tosumo_token'),
}
// Doctors ──────────────────────────────────────────────────────────────────
export const doctorsApi = {
  list: async (params?: { search?: string; specialty?: string; page?: number; limit?: number }) => {
    const res = await client.get('/doctors', { params: { ...params, limit: params?.limit ?? 50 } })
    const raw: unknown[] = res.data?.data?.doctors ?? res.data?.data ?? res.data ?? []
    return raw.map(mapDoctor)
  },

  getById: async (id: string): Promise<Doctor> => {
    const res = await client.get(`/doctors/${id}`)
    return mapDoctor(res.data?.data ?? res.data)
  },

  /** All patients who had at least one appointment with this doctor */
  getPatients: async (doctorId: string): Promise<Patient[]> => {
    const res = await client.get(`/doctors/${doctorId}/patients`).catch(async () => {
      // Fallback: query appointments and extract distinct patients
      const apptRes = await client.get('/appointments', {
        params: { doctorId, limit: 200 },
      })
      return apptRes
    })
    const raw: unknown[] = res.data?.data?.patients ?? res.data?.data ?? res.data ?? []
    return raw.map(mapPatient)
  },
}

// ── Patients ─────────────────────────────────────────────────────────────────
export const patientsApi = {
  list: async (params?: { search?: string; verified?: boolean; page?: number; limit?: number }) => {
    const res = await client.get('/patients', { params: { ...params, limit: params?.limit ?? 100 } })
    const raw: unknown[] = res.data?.data?.patients ?? res.data?.data ?? res.data ?? []
    return raw.map(mapPatient)
  },

  getById: async (id: string): Promise<Patient> => {
    const res = await client.get(`/patients/${id}`)
    return mapPatient(res.data?.data ?? res.data)
  },
  getMedia: async (id: string): Promise<PatientMedia[]> => {
    const res = await client.get(`/patients/${id}/media`)
    return (res.data?.data ?? []) as PatientMedia[]
  },

  getAppointments: async (patientId: string): Promise<Appointment[]> => {
    const res = await client.get('/appointments', { params: { patientId, limit: 50 } })
    const raw: unknown[] = res.data?.data?.appointments ?? res.data?.data ?? res.data ?? []
    return raw.map(mapAppointment)
  },
}

// ── Appointments ──────────────────────────────────────────────────────────────
export const appointmentsApi = {
  list: async (params?: {
    doctorId?: string
    patientId?: string
    status?: string
    startDate?: string
    endDate?: string
    limit?: number
  }) => {
    const res = await client.get('/appointments', { params: { ...params, limit: params?.limit ?? 200 } })
    const raw: unknown[] = res.data?.data?.appointments ?? res.data?.data ?? res.data ?? []
    return raw.map(mapAppointment)
  },
}

// ── Tracking ──────────────────────────────────────────────────────────────────
export const trackingApi = {
  getAll: async (limit = 500): Promise<TrackingEntry[]> => {
    // Build the activity view from the stable admin endpoints. Some deployed
    // API versions do not yet expose /admin/tracking.
    const [appointments, patients, doctors] = await Promise.all([
      adminApi.appointments(),
      patientsApi.list({ limit }),
      doctorsApi.list({ limit }),
    ])
    const patientById = new Map(patients.map((patient) => [patient.id, patient]))
    const doctorById = new Map(doctors.map((doctor) => [doctor.id, doctor]))
    const grouped = new Map<string, TrackingEntry>()
    for (const appointment of appointments) {
      const patientId = appointment.patientId ?? appointment.patient?.id
      const doctorId = appointment.doctorId ?? appointment.doctor?.id
      if (!patientId || !doctorId) continue
      const patient = patientById.get(patientId)
      const doctor = doctorById.get(doctorId)
      if (!patient || !doctor) continue
      const key = `${doctorId}::${patientId}`
      const existing = grouped.get(key)
      const date = appointment.appointmentDate
      const isUpcoming = new Date(date).getTime() > Date.now() && appointment.status !== 'cancelled'
      if (!existing) {
        grouped.set(key, {
          patient,
          doctor,
          lastAppointmentDate: date,
          ...(isUpcoming ? { nextAppointmentDate: date } : {}),
          appointmentCount: 1,
          consultationCount: 0,
          visitCount: 0,
          interactionCount: 1,
          lastActivityAt: date,
          lastStatus: appointment.status,
        })
        continue
      }
      existing.appointmentCount += 1
      existing.interactionCount += 1
      if (date > (existing.lastAppointmentDate ?? '')) existing.lastAppointmentDate = date
      if (isUpcoming && date < (existing.nextAppointmentDate ?? '9999')) existing.nextAppointmentDate = date
      if (date > existing.lastActivityAt) { existing.lastActivityAt = date; existing.lastStatus = appointment.status }
    }
    return [...grouped.values()].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)).slice(0, limit)
  },

  getDashboardStats: async (): Promise<DashboardStats> => {
    const [doctors, patients, appointments] = await Promise.all([
      doctorsApi.list(),
      patientsApi.list({ limit: 500 }),
      adminApi.appointments(),
    ])
    const today = new Date().toISOString().split('T')[0]
    return {
      totalDoctors: doctors.length,
      totalPatients: patients.length,
      totalAppointments: appointments.length,
      todayAppointments: appointments.filter((a) => a.appointmentDate.startsWith(today)).length,
      verifiedPatients: patients.filter((p) => p.isVerified).length,
      activeRelationships: new Set(appointments.map((a) => `${a.doctorId}::${a.patientId}`)).size,
    }
  },
}

// ── Mappers ──────────────────────────────────────────────────────────────────
function mapDoctor(raw: unknown): Doctor {
  const r = raw as Record<string, unknown>
  const user = r['user'] as Record<string, unknown> | undefined
  const firstName =
    (r['firstName'] as string) ?? (user?.['firstName'] as string) ?? ''
  const lastName =
    (r['lastName'] as string) ?? (user?.['lastName'] as string) ?? ''
  const institutions = r['institutions'] as Array<{ institution?: { name?: string } }> | undefined
  const institution =
    institutions?.find((i) => i.institution?.name)?.institution?.name ?? undefined

  return {
    id: (r['id'] as string) ?? '',
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim() || 'Médecin',
    specialty: (r['specialty'] as string) ?? '',
    licenseNumber: (r['licenseNumber'] as string) ?? '',
    phone: (user?.['phone'] as string) ?? (r['phone'] as string) ?? '',
    email: (user?.['email'] as string) ?? (r['email'] as string) ?? '',
    profilePhotoUrl: (r['profilePhotoUrl'] as string) ?? undefined,
    isVerified: (r['isVerified'] as boolean) ?? false,
    isAvailable: (r['isAvailable'] as boolean) ?? true,
    averageRating: Number(r['averageRating'] ?? 0),
    totalRatings: Number(r['totalRatings'] ?? 0),
    city: (r['city'] as string) ?? undefined,
    institution,
  }
}

function mapPatient(raw: unknown): Patient {
  const r = raw as Record<string, unknown>
  const user = r['user'] as Record<string, unknown> | undefined
  const firstName =
    (r['firstName'] as string) ?? (user?.['firstName'] as string) ?? ''
  const lastName =
    (r['lastName'] as string) ?? (user?.['lastName'] as string) ?? ''
  const dob = (r['dateOfBirth'] as string) ?? undefined
  const age = dob ? Math.floor((Date.now() - new Date(dob).getTime()) / 3.156e10) : undefined

  return {
    id: (r['id'] as string) ?? '',
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim() || 'Patient',
    nin: (r['nin'] as string) ?? undefined,
    dateOfBirth: dob,
    age,
    gender: (r['gender'] as string) ?? undefined,
    bloodType: (r['bloodType'] as string) ?? undefined,
    phone: (user?.['phone'] as string) ?? (r['phone'] as string) ?? undefined,
    email: (user?.['email'] as string) ?? (r['email'] as string) ?? undefined,
    city: (r['city'] as string) ?? undefined,
    profilePhotoUrl: (r['profilePhotoUrl'] as string) ?? undefined,
    isVerified: (r['isVerified'] as boolean) ?? false,
    chronicConditions:
      ((r['chronicConditions'] as string[]) ?? (r['chronicDiseases'] as string[]) ?? []),
    allergies: (r['allergies'] as string[]) ?? [],
    lastVisit: (r['lastVisit'] as string) ?? undefined,
  }
}

function mapAppointment(raw: unknown): Appointment {
  const r = raw as Record<string, unknown>
  const patient = r['patient'] as Record<string, unknown> | undefined
  const patientUser = patient?.['user'] as Record<string, unknown> | undefined
  const doctor = r['doctor'] as Record<string, unknown> | undefined
  const doctorUser = doctor?.['user'] as Record<string, unknown> | undefined

  const pFirst = (patient?.['firstName'] as string) ?? (patientUser?.['firstName'] as string) ?? ''
  const pLast = (patient?.['lastName'] as string) ?? (patientUser?.['lastName'] as string) ?? ''
  const dFirst = (doctor?.['firstName'] as string) ?? (doctorUser?.['firstName'] as string) ?? ''
  const dLast = (doctor?.['lastName'] as string) ?? (doctorUser?.['lastName'] as string) ?? ''

  return {
    id: (r['id'] as string) ?? '',
    patientId: (r['patientId'] as string) ?? '',
    doctorId: (r['doctorId'] as string) ?? '',
    patientName: `${pFirst} ${pLast}`.trim() || undefined,
    doctorName: `${dFirst} ${dLast}`.trim() || undefined,
    appointmentDate:
      (r['appointmentDate'] as string) ?? (r['date'] as string) ?? new Date().toISOString(),
    startTime: (r['startTime'] as string) ?? '',
    endTime: (r['endTime'] as string) ?? '',
    type: (r['type'] as string) ?? 'consultation',
    status: (r['status'] as string) ?? 'pending',
    reason: (r['reason'] as string) ?? undefined,
  }
}

function mapInstitution(raw: unknown): Institution {
  const r = raw as Record<string, unknown>
  return {
    id: (r['id'] as string) ?? '',
    name: (r['name'] as string) ?? '',
    type: (r['type'] as string) ?? '',
    phone: (r['phone'] as string) ?? undefined,
    email: (r['email'] as string) ?? undefined,
    address: (r['address'] as string) ?? undefined,
    city: (r['city'] as string) ?? undefined,
    region: (r['region'] as string) ?? undefined,
    logoUrl: (r['logoUrl'] as string) ?? undefined,
    isVerified: (r['isVerified'] as boolean) ?? false,
  }
}

export default client
