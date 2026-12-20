import { Router } from 'express';
import { PatientController } from './patient.controller';
import { authenticate, authorize } from '@shared/middleware/auth';
import { UserRole, AuthenticatedRequest } from '@shared/types';
import { Response, NextFunction } from 'express';
import prisma from '@shared/database/prisma';

const router = Router();
const controller = new PatientController();
router.delete('/account', authenticate, controller.deleteAccount);
router.get('/:id/media', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN, UserRole.INSTITUTION_ADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const patientId = String(req.params.id);
    if (req.user!.role === UserRole.INSTITUTION_ADMIN) {
      const institutionId = req.user!.institutionId;
      if (!institutionId || !await prisma.patient.findFirst({ where: { id: patientId, deletedAt: null, OR: [
        { consultations: { some: { institutionId, deletedAt: null } } },
        { appointments: { some: { institutionId, deletedAt: null } } },
      ] }, select: { id: true } })) return res.status(404).json({ success: false, message: 'Patient introuvable' });
    }
    const patient = await prisma.patient.findFirst({ where: { id: patientId, deletedAt: null }, select: {
      profilePhotoUrl: true,
      medicalBooklets: { where: { deletedAt: null, fileUrl: { not: null } }, select: { id: true, title: true, bookletType: true, fileUrl: true, recordDate: true, createdAt: true } },
      labResults: { where: { deletedAt: null, resultFileUrl: { not: null } }, select: { id: true, testName: true, resultFileUrl: true, resultDate: true, createdAt: true } },
      imagingResults: { where: { deletedAt: null }, select: { id: true, imagingType: true, imageUrls: true, reportFileUrl: true, resultDate: true, createdAt: true } },
    } });
    if (!patient) return res.status(404).json({ success: false, message: 'Patient introuvable' });
    const media = [
      ...(patient.profilePhotoUrl ? [{ id: 'profile', title: 'Photo de profil', type: 'photo', url: patient.profilePhotoUrl, source: 'Profil' }] : []),
      ...patient.medicalBooklets.flatMap((item) => item.fileUrl ? [{ id: item.id, title: item.title, type: item.bookletType, url: item.fileUrl, date: item.recordDate ?? item.createdAt, source: 'Carnet médical' }] : []),
      ...patient.labResults.flatMap((item) => item.resultFileUrl ? [{ id: item.id, title: item.testName, type: 'laboratoire', url: item.resultFileUrl, date: item.resultDate ?? item.createdAt, source: 'Résultat de laboratoire' }] : []),
      ...patient.imagingResults.flatMap((item) => [
        ...item.imageUrls.map((url, index) => ({ id: `${item.id}-${index}`, title: `Imagerie ${item.imagingType}`, type: 'radiologie', url, date: item.resultDate ?? item.createdAt, source: 'Imagerie médicale' })),
        ...(item.reportFileUrl ? [{ id: `${item.id}-report`, title: `Compte rendu ${item.imagingType}`, type: 'radiologie', url: item.reportFileUrl, date: item.resultDate ?? item.createdAt, source: 'Compte rendu' }] : []),
      ]),
    ];
    res.json({ success: true, data: media });
  } catch (error) { next(error); }
});
router.get('/', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN, UserRole.INSTITUTION_ADMIN), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 100), 500);
    const search = String(req.query.search ?? '').trim();
    const where: Record<string, unknown> = { deletedAt: null };

    if (req.query.verified !== undefined) {
      where.isVerified = req.query.verified === 'true';
    }

    // Restrict institution admins to patients seen by this institution or its doctors.
    if (req.user!.role === 'institution_admin') {
      if (!req.user!.institutionId) return res.status(403).json({ success: false, message: 'Institution access is not configured' });
      const institutionId = req.user!.institutionId;
      where.AND = [{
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
        ],
      }];
    }

    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { nin: { contains: search, mode: 'insensitive' } },
        { user: { phone: { contains: search } } },
      ];
    }

    const patients = await prisma.patient.findMany({
      where,
      include: { 
        user: { 
          select: { email: true, phone: true } 
        } 
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    res.json({ success: true, data: patients });
  } catch (error) {
    next(error);
  }
});
router.get('/profile', authenticate, controller.getProfile);
router.put('/profile', authenticate, controller.updateProfile);
router.post('/onboard', authenticate, controller.onboard);
router.get('/medical-card', authenticate, controller.getMedicalCard);
router.get('/emergency-contacts', authenticate, controller.getEmergencyContacts);
router.post('/emergency-contacts', authenticate, controller.addEmergencyContact);
router.put('/emergency-contacts/:contactId', authenticate, controller.updateEmergencyContact);
router.delete('/emergency-contacts/:contactId', authenticate, controller.deleteEmergencyContact);
router.get('/medical-booklets', authenticate, controller.getMedicalBooklets);
router.post('/medical-booklets', authenticate, controller.addMedicalBooklet);
router.delete('/medical-booklets/:bookletId', authenticate, controller.deleteMedicalBooklet);
router.get('/journey', authenticate, controller.getJourney);
router.get('/appointments', authenticate, controller.getAppointments);
router.get('/medical-records', authenticate, controller.getMedicalRecords);
router.post('/:id/visits', authenticate, controller.recordVisit);
router.get('/:id', authenticate, controller.getPatientByIdOrUserId);
router.put('/:id', authenticate, controller.updateByDoctor);
router.post('/', authenticate, controller.createPatient);

export default router;
