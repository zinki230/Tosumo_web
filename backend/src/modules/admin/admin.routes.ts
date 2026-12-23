import { Router } from 'express';
import { authenticate } from '@shared/middleware/auth';
import { AuthenticatedRequest } from '@shared/types';
import { Response, NextFunction } from 'express';
import prisma from '@shared/database/prisma';
import { AuditService } from '../audit/audit.service';
import { DoctorService } from '../doctors/doctor.service';
import { authorize } from '@shared/middleware/auth';
import { UserRole } from '@shared/types';
import { hashPassword } from '@shared/utils/password';
import { normalizeCameroonPhone } from '@shared/utils/phone';

const router = Router();
const auditService = new AuditService();
const doctorService = new DoctorService();
const dashboardRoles = [UserRole.ADMIN, UserRole.SUPERADMIN, UserRole.INSTITUTION_ADMIN];
const rolePermissions = ['dashboard.read', 'patients.read', 'patients.manage', 'doctors.read', 'doctors.manage', 'appointments.read', 'appointments.manage', 'institutions.manage', 'users.manage', 'audit.read', 'reports.export'];

router.get('/me/permissions', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const permissions = req.user!.role === UserRole.SUPERADMIN || req.user!.role === UserRole.ADMIN
      ? rolePermissions
      : req.user!.role === UserRole.INSTITUTION_ADMIN
        ? ['dashboard.read', 'patients.read', 'doctors.read', 'doctors.manage', 'appointments.read', 'audit.read']
        : (await prisma.adminRole.findUnique({ where: { slug: req.user!.role }, select: { permissions: true } }))?.permissions ?? [];
    res.json({ success: true, data: permissions });
  } catch (error) { next(error); }
});

router.get('/roles', authenticate, authorize(UserRole.SUPERADMIN), async (_req, res, next) => {
  try { res.json({ success: true, data: await prisma.adminRole.findMany({ orderBy: { name: 'asc' } }) }); } catch (error) { next(error); }
});
router.post('/roles', authenticate, authorize(UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const slug = String(req.body?.slug ?? name).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const requestedPermissions: unknown[] = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
    const permissions: string[] = [...new Set<string>(requestedPermissions.filter((value): value is string => typeof value === 'string' && rolePermissions.includes(value)))];
    if (name.length < 2 || name.length > 60 || !slug || ['patient', 'doctor', 'admin', 'superadmin', 'institution_admin'].includes(slug)) return res.status(400).json({ success: false, message: 'Nom ou identifiant de rôle invalide' });
    const role = await prisma.adminRole.create({ data: { name, slug, permissions } });
    await auditService.logRequest(req, { userId: req.user!.userId, action: 'create_role', entity: 'admin_role', entityId: role.id, description: `Création du rôle ${name}`, metadata: { permissions } });
    res.status(201).json({ success: true, data: role });
  } catch (error: any) { if (error?.code === 'P2002') return res.status(409).json({ success: false, message: 'Ce rôle existe déjà' }); next(error); }
});
router.put('/roles/:id', authenticate, authorize(UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const requestedPermissions: unknown[] = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
    const permissions: string[] = [...new Set<string>(requestedPermissions.filter((value): value is string => typeof value === 'string' && rolePermissions.includes(value)))];
    if (name.length < 2 || name.length > 60) return res.status(400).json({ success: false, message: 'Nom de rôle invalide' });
    const role = await prisma.adminRole.update({ where: { id: String(req.params.id) }, data: { name, permissions } });
    await auditService.logRequest(req, { userId: req.user!.userId, action: 'update_role', entity: 'admin_role', entityId: role.id, description: `Modification du rôle ${name}`, metadata: { permissions } });
    res.json({ success: true, data: role });
  } catch (error) { next(error); }
});

router.post('/staff', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (![UserRole.ADMIN, UserRole.SUPERADMIN].includes(req.user!.role as UserRole)) return res.status(403).json({ success: false, message: 'Seuls les administrateurs système peuvent créer des comptes de gestion' });
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const phone = normalizeCameroonPhone(String(req.body?.phone ?? ''));
    const password = String(req.body?.password ?? '');
    const role = String(req.body?.role ?? '');
    const customRole = await prisma.adminRole.findUnique({ where: { slug: role } });
    if (!email.includes('@') || !phone || password.length < 8 || (!customRole && ![UserRole.ADMIN, UserRole.INSTITUTION_ADMIN].includes(role as UserRole))) return res.status(400).json({ success: false, message: 'Email, téléphone, mot de passe (8 caractères minimum) et rôle valides obligatoires' });
    if (customRole && req.user!.role !== UserRole.SUPERADMIN) return res.status(403).json({ success: false, message: 'Seul un super administrateur peut créer un compte avec un rôle personnalisé' });
    const institutionId = String(req.body?.institutionId ?? '');
    if (role === UserRole.INSTITUTION_ADMIN && !institutionId) return res.status(400).json({ success: false, message: 'Choisissez un établissement pour ce compte' });
    if (role === UserRole.ADMIN && req.user!.role !== UserRole.SUPERADMIN) return res.status(403).json({ success: false, message: 'Seul un super administrateur peut créer un administrateur système' });
    const passwordHash = await hashPassword(password);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, phone, passwordHash, role }, select: { id: true, email: true, phone: true, role: true, isActive: true, isEmailVerified: true, lastLoginAt: true, createdAt: true } });
      if (role === UserRole.INSTITUTION_ADMIN) {
        const institution = await tx.institution.findFirst({ where: { id: institutionId, deletedAt: null } });
        if (!institution) throw new Error('Établissement introuvable');
        await tx.institution.update({ where: { id: institutionId }, data: { createdByUserId: created.id } });
      }
      return created;
    });
    await auditService.logRequest(req, { userId: req.user!.userId, action: 'create_staff', entity: 'user', entityId: user.id, description: `Création d’un compte ${role}`, metadata: { role } });
    res.status(201).json({ success: true, data: user });
  } catch (error: any) {
    if (error?.code === 'P2002') return res.status(409).json({ success: false, message: 'Cet email ou téléphone est déjà utilisé' });
    if (error?.message === 'Établissement introuvable') return res.status(404).json({ success: false, message: error.message });
    next(error);
  }
});

// Get all users
router.get('/users', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const users = await prisma.user.findMany({
      where: { deletedAt: null, isDemoAccount: false },
      select: { id: true, email: true, phone: true, role: true, isActive: true, isEmailVerified: true, lastLoginAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: users });
  } catch (error) { next(error); }
});

// Change roles for staff account management.
router.put('/users/:id/role', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const role = String(req.body?.role ?? '');
    const allowed = [UserRole.PATIENT, UserRole.DOCTOR, UserRole.INSTITUTION_ADMIN, UserRole.ADMIN, UserRole.SUPERADMIN];
    const customRole = await prisma.adminRole.findUnique({ where: { slug: role } });
    if (!allowed.includes(role as UserRole) && !customRole) return res.status(400).json({ success: false, message: 'Rôle invalide' });
    const id = String(req.params.id);
    if (id === req.user!.userId) return res.status(400).json({ success: false, message: 'Vous ne pouvez pas modifier votre propre rôle' });
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target || target.deletedAt) return res.status(404).json({ success: false, message: 'Compte introuvable' });
    if ([UserRole.ADMIN, UserRole.INSTITUTION_ADMIN, UserRole.SUPERADMIN].includes(role as UserRole) && req.user!.role !== UserRole.SUPERADMIN) return res.status(403).json({ success: false, message: 'Seul un super administrateur peut attribuer un rôle de gestion' });
    if (customRole && req.user!.role !== UserRole.SUPERADMIN) return res.status(403).json({ success: false, message: 'Seul un super administrateur peut attribuer un rôle personnalisé' });
    if (target.role === UserRole.SUPERADMIN && req.user!.role !== UserRole.SUPERADMIN) return res.status(403).json({ success: false, message: 'Seul un super administrateur peut modifier ce compte' });
    const updated = await prisma.user.update({ where: { id }, data: { role }, select: { id: true, email: true, phone: true, role: true, isActive: true } });
    await auditService.logRequest(req, { userId: req.user!.userId, action: 'change_role', entity: 'user', entityId: id, description: `Rôle du compte ${target.email} modifié`, metadata: { previousRole: target.role, newRole: role } });
    return res.json({ success: true, data: updated });
  } catch (error) { next(error); }
});

// Toggle user active status
router.put('/users/:id/toggle-status', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (req.user!.userId === req.params.id) {
      return res.status(400).json({ success: false, message: 'You cannot change your own access status' });
    }
    const user = await prisma.user.findUnique({ where: { id: req.params.id as string } });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === UserRole.SUPERADMIN) {
      return res.status(403).json({ success: false, message: 'Un compte superadmin ne peut pas être suspendu' });
    }
    if ([UserRole.ADMIN, UserRole.SUPERADMIN, UserRole.INSTITUTION_ADMIN].includes(user.role as UserRole) && req.user!.role !== UserRole.SUPERADMIN) return res.status(403).json({ success: false, message: 'Seul un super administrateur peut suspendre un compte de gestion' });

    const updated = await prisma.user.update({
      where: { id: req.params.id as string },
      data: { isActive: !user.isActive },
      select: { id: true, email: true, phone: true, role: true, isActive: true },
    });

    await auditService.logRequest(req, {
      userId: req.user!.userId,
      action: user.isActive ? 'deactivate' : 'activate',
      entity: 'user',
      entityId: req.params.id as string,
      description: `${user.isActive ? 'Suspension' : 'Réactivation'} du compte ${updated.email}`,
      metadata: { previousStatus: user.isActive ? 'active' : 'suspended', newStatus: updated.isActive ? 'active' : 'suspended' },
    });

    res.json({ success: true, data: updated });
  } catch (error) { next(error); }
});

// Verify doctor
router.put('/doctors/:id/verify', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { isVerified, rejectionReason } = req.body;
    const doctor = await doctorService.verifyDoctor(req.params.id as string, isVerified, rejectionReason);

    await auditService.logRequest(req, {
      userId: req.user!.userId,
      action: isVerified ? 'verify_doctor' : 'reject_doctor',
      entity: 'doctor',
      entityId: req.params.id as string,
      description: `${isVerified ? 'Validation' : 'Refus'} du dossier de Dr ${doctor.firstName} ${doctor.lastName}`,
      metadata: {
        isVerified: Boolean(isVerified),
        ...(typeof rejectionReason === 'string' && rejectionReason.trim() ? { rejectionReason: rejectionReason.trim().slice(0, 500) } : {}),
      },
    });

    res.json({ success: true, data: doctor });
  } catch (error) { next(error); }
});

// Get all doctors (admin view)
router.get('/doctors', authenticate, authorize(...dashboardRoles), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { isVerified, specialty } = req.query;
    const isActive = req.query.isActive;
    const userFilter: Record<string, unknown> = { deletedAt: null, isDemoAccount: false };
    if (isActive === 'true' || isActive === 'false') userFilter.isActive = isActive === 'true';
    const where: Record<string, unknown> = { deletedAt: null, user: userFilter };
    if (isVerified === 'true' || isVerified === 'false') where.isVerified = isVerified === 'true';
    if (specialty) where.specialty = specialty;
    if (req.user!.role === UserRole.INSTITUTION_ADMIN) {
      if (!req.user!.institutionId) return res.status(403).json({ success: false, message: 'Institution access is not configured' });
      where.institutions = { some: { institutionId: req.user!.institutionId } };
    }

    const doctors = await prisma.doctor.findMany({
      where,
      include: { user: { select: { email: true, phone: true, isActive: true, lastLoginAt: true } }, institutions: { include: { institution: { select: { id: true, name: true, city: true, region: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: doctors });
  } catch (error) { next(error); }
});

// Get all appointments (admin view)
router.get('/appointments', authenticate, authorize(...dashboardRoles), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { status, startDate, endDate } = req.query;
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (startDate && endDate) {
      const inclusiveEndDate = new Date(endDate as string);
      inclusiveEndDate.setHours(23, 59, 59, 999);
      where.appointmentDate = { gte: new Date(startDate as string), lte: inclusiveEndDate };
    }
    if (req.user!.role === UserRole.INSTITUTION_ADMIN) {
      if (!req.user!.institutionId) return res.status(403).json({ success: false, message: 'Institution access is not configured' });
      where.institutionId = req.user!.institutionId;
    }

    const appointments = await prisma.appointment.findMany({
      where,
      include: { patient: { include: { user: { select: { email: true } } } }, doctor: true, institution: true },
      orderBy: { appointmentDate: 'desc' },
    });
    res.json({ success: true, data: appointments });
  } catch (error) { next(error); }
});

// Get audit logs (admin)
router.get('/audit-logs', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN, UserRole.INSTITUTION_ADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const queryString = (key: string) => typeof req.query[key] === 'string' ? (req.query[key] as string).trim() : '';
    const page = Math.max(1, Math.floor(Number(queryString('page')) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(queryString('limit')) || 50)));
    const fromValue = queryString('from');
    const toValue = queryString('to');
    const from = fromValue ? new Date(`${fromValue}T00:00:00.000Z`) : undefined;
    const to = toValue ? new Date(`${toValue}T23:59:59.999Z`) : undefined;
    if (req.user!.role === UserRole.INSTITUTION_ADMIN && !req.user!.institutionId) {
      return res.status(403).json({ success: false, message: 'Institution access is not configured' });
    }
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      return res.status(400).json({ success: false, message: 'Invalid audit date filter' });
    }
    const result = await auditService.getAllLogs({
      action: queryString('action') || undefined,
      entity: queryString('entity') || undefined,
      userId: queryString('userId') || undefined,
      institutionId: req.user!.role === UserRole.INSTITUTION_ADMIN ? req.user!.institutionId : undefined,
      search: queryString('search').slice(0, 120) || undefined,
      from,
      to,
      page,
      limit,
    });
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
});

router.get('/tracking', authenticate, authorize(...dashboardRoles), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const isInstitutionAdmin = req.user!.role === UserRole.INSTITUTION_ADMIN;
    const institutionId = isInstitutionAdmin ? req.user!.institutionId : undefined;
    if (isInstitutionAdmin && !institutionId) {
      return res.status(403).json({ success: false, message: 'Institution access is not configured' });
    }
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const appointmentWhere = institutionId ? {
      deletedAt: null,
      OR: [
        { institutionId },
        { doctor: { institutions: { some: { institutionId } } } },
      ],
    } : { deletedAt: null };
    const [appointments, consultations, visits] = await Promise.all([
      prisma.appointment.findMany({
        where: appointmentWhere,
        include: { patient: { include: { user: { select: { email: true, phone: true } } } }, doctor: { include: { user: { select: { email: true, phone: true } } } } },
        orderBy: { appointmentDate: 'desc' },
        take: limit,
      }),
      prisma.consultation.findMany({
        where: { deletedAt: null, ...(institutionId ? { institutionId } : {}) },
        include: { patient: { include: { user: { select: { email: true, phone: true } } } }, doctor: { include: { user: { select: { email: true, phone: true } } } } },
        orderBy: { consultationDate: 'desc' },
        take: limit,
      }),
      prisma.visit.findMany({
        where: { doctorId: { not: null }, ...(institutionId ? { institutionId } : {}) },
        include: {
          medicalCard: { include: { patient: { include: { user: { select: { email: true, phone: true } } } } } },
          doctor: { include: { user: { select: { email: true, phone: true } } } },
        },
        orderBy: { visitDate: 'desc' },
        take: limit,
      }),
    ]);

    type ActivityEntry = {
      patient: unknown;
      doctor: unknown;
      lastAppointmentDate?: string;
      nextAppointmentDate?: string;
      appointmentCount: number;
      consultationCount: number;
      visitCount: number;
      interactionCount: number;
      lastStatus: string;
      lastActivityAt: string;
    };
    const entries = new Map<string, ActivityEntry>();
    const addActivity = (data: {
      patientId: string;
      doctorId: string;
      patient: unknown;
      doctor: unknown;
      date: Date;
      kind: 'appointment' | 'consultation' | 'visit';
      status: string;
      appointmentDate?: Date;
    }) => {
      const key = `${data.doctorId}::${data.patientId}`;
      const current = entries.get(key) ?? {
        patient: data.patient,
        doctor: data.doctor,
        appointmentCount: 0,
        consultationCount: 0,
        visitCount: 0,
        interactionCount: 0,
        lastStatus: data.status,
        lastActivityAt: data.date.toISOString(),
      };
      if (data.kind === 'appointment') current.appointmentCount += 1;
      if (data.kind === 'consultation') current.consultationCount += 1;
      if (data.kind === 'visit') current.visitCount += 1;
      current.interactionCount += 1;
      if (data.kind === 'appointment' && data.appointmentDate) {
        const dateString = data.appointmentDate.toISOString();
        const isUpcoming = data.appointmentDate > new Date() && data.status !== 'cancelled';
        if (isUpcoming && (!current.nextAppointmentDate || dateString < current.nextAppointmentDate)) current.nextAppointmentDate = dateString;
        if (!current.lastAppointmentDate || dateString > current.lastAppointmentDate) current.lastAppointmentDate = dateString;
      }
      if (data.date.toISOString() >= current.lastActivityAt) {
        current.lastActivityAt = data.date.toISOString();
        current.lastStatus = data.status;
      }
      entries.set(key, current);
    };

    for (const row of appointments) addActivity({ patientId: row.patientId, doctorId: row.doctorId, patient: row.patient, doctor: row.doctor, date: row.appointmentDate, appointmentDate: row.appointmentDate, kind: 'appointment', status: row.status });
    for (const row of consultations) addActivity({ patientId: row.patientId, doctorId: row.doctorId, patient: row.patient, doctor: row.doctor, date: row.consultationDate, kind: 'consultation', status: 'consultation' });
    for (const row of visits) {
      if (row.doctor) addActivity({ patientId: row.medicalCard.patientId, doctorId: row.doctorId!, patient: row.medicalCard.patient, doctor: row.doctor, date: row.visitDate, kind: 'visit', status: 'verified' });
    }

    const data = [...entries.values()].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)).slice(0, limit);
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

// Dashboard stats (admin)
router.get('/dashboard', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const [
      totalUsers,
      totalPatients,
      totalDoctors,
      totalAppointments,
      pendingVerifications,
      revenue,
    ] = await Promise.all([
      prisma.user.count({ where: { isActive: true, deletedAt: null, isDemoAccount: false } }),
      prisma.patient.count({ where: { deletedAt: null, user: { deletedAt: null, isDemoAccount: false } } }),
      // Keep the dashboard count aligned with the verified, active public/mobile directory.
      prisma.doctor.count({ where: { isVerified: true, deletedAt: null, user: { isActive: true, deletedAt: null, isDemoAccount: false } } }),
      prisma.appointment.count({ where: { deletedAt: null } }),
      prisma.doctor.count({ where: { isVerified: false } }),
      prisma.paymentTransaction.aggregate({ _sum: { amount: true }, where: { status: 'completed' } }),
    ]);

    res.json({
      success: true,
      data: {
        stats: { totalUsers, totalPatients, totalDoctors, totalAppointments, pendingVerifications },
        revenue: revenue._sum.amount || 0,
      },
    });
  } catch (error) { next(error); }
});

router.get('/stats', authenticate, authorize(...dashboardRoles), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const isInstitutionAdmin = req.user!.role === 'institution_admin';
    const institutionId = isInstitutionAdmin ? req.user!.institutionId : undefined;
    if (isInstitutionAdmin && !institutionId) {
      return res.status(403).json({ success: false, message: 'Institution access is not configured' });
    }

    // Base queries with institution filtering when needed
    const doctorWhere = institutionId ? {
      deletedAt: null,
      user: { isDemoAccount: false },
      institutions: { some: { institutionId } }
    } : { deletedAt: null, user: { isDemoAccount: false } };

    const patientWhere = institutionId ? {
      deletedAt: null,
      user: { isDemoAccount: false },
      OR: [
        { appointments: { some: {
          deletedAt: null,
          OR: [
            { institutionId },
            { doctor: { institutions: { some: { institutionId } } } },
          ],
        } } },
        { consultations: { some: { institutionId, deletedAt: null } } },
        { medicalCard: { is: { visits: { some: { institutionId } } } } },
      ]
    } : { deletedAt: null, user: { isDemoAccount: false } };

    const appointmentWhere = institutionId ? {
      deletedAt: null,
      OR: [
        { institutionId },
        { doctor: { institutions: { some: { institutionId } } } },
      ],
    } : { deletedAt: null };

    const todayAppointmentWhere = institutionId ? {
      deletedAt: null,
      OR: [
        { institutionId },
        { doctor: { institutions: { some: { institutionId } } } },
      ],
      appointmentDate: { gte: today, lt: tomorrow }
    } : {
      deletedAt: null,
      appointmentDate: { gte: today, lt: tomorrow }
    };

    const verifiedPatientWhere = institutionId ? {
      deletedAt: null,
      isVerified: true,
      user: { isDemoAccount: false },
      OR: [
        { appointments: { some: {
          deletedAt: null,
          OR: [
            { institutionId },
            { doctor: { institutions: { some: { institutionId } } } },
          ],
        } } },
        { consultations: { some: { institutionId, deletedAt: null } } },
        { medicalCard: { is: { visits: { some: { institutionId } } } } },
      ]
    } : {
      deletedAt: null,
      isVerified: true,
      user: { isDemoAccount: false },
    };

    const appointmentsForRelationships = prisma.appointment.findMany({
      where: appointmentWhere,
      select: { doctorId: true, patientId: true },
    });
    const consultationsForRelationships = prisma.consultation.findMany({
      where: { deletedAt: null, ...(institutionId ? { institutionId } : {}) },
      select: { doctorId: true, patientId: true },
    });
    const visitsForRelationships = prisma.visit.findMany({
      where: { ...(institutionId ? { institutionId } : {}), doctorId: { not: null } },
      select: { doctorId: true, medicalCard: { select: { patientId: true } } },
    });

    const [
      totalDoctors,
      totalPatients,
      totalAppointments,
      todayAppointments,
      verifiedPatients,
      appointmentRelationships,
      consultationRelationships,
      visitRelationships,
    ] = await Promise.all([
      prisma.doctor.count({ where: doctorWhere }),
      prisma.patient.count({ where: patientWhere }),
      prisma.appointment.count({ where: appointmentWhere }),
      prisma.appointment.count({ where: todayAppointmentWhere }),
      prisma.patient.count({ where: verifiedPatientWhere }),
      appointmentsForRelationships,
      consultationsForRelationships,
      visitsForRelationships,
    ]);
    const relationships = new Set([
      ...appointmentRelationships.map((row) => `${row.doctorId}::${row.patientId}`),
      ...consultationRelationships.map((row) => `${row.doctorId}::${row.patientId}`),
      ...visitRelationships
        .filter((row) => row.doctorId)
        .map((row) => `${row.doctorId}::${row.medicalCard.patientId}`),
    ]);

    res.json({
      success: true,
      data: {
        totalDoctors,
        totalPatients,
        totalAppointments,
        todayAppointments,
        verifiedPatients,
        activeRelationships: relationships.size,
      },
    });
  } catch (error) {
    next(error);
  }
});
export default router;
