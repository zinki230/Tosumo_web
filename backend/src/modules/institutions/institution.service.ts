import { InstitutionRepository } from './institution.repository';
import { BadRequestError, NotFoundError, ConflictError, ForbiddenError } from '@shared/utils/errors';
import { hashPassword } from '@shared/utils/password';
import { normalizeCameroonPhone } from '@shared/utils/phone';
import prisma from '@shared/database/prisma';
import { Prisma } from '@prisma/client';
import crypto from 'crypto';

function generateTemporaryPassword(): string {
  // Generate a password that already satisfies the password-change policy.
  const groups = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghjkmnpqrstuvwxyz',
    '23456789',
  ];
  const chars = groups.join('');
  const password = groups.map((group) => group[crypto.randomInt(0, group.length)]);
  while (password.length < 14) password.push(chars[crypto.randomInt(0, chars.length)]);
  for (let i = password.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [password[i], password[j]] = [password[j], password[i]];
  }
  return password.join('');
}

function placeholderEmailForPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return `phone-${digits}@tosumo.cm`;
}

export class InstitutionService {
  private repository = new InstitutionRepository();

  async getAll(filters?: { type?: string; city?: string; region?: string }) {
    return this.repository.findAll(filters);
  }

  async getById(id: string) {
    const institution = await this.repository.findById(id);
    if (!institution) throw new NotFoundError('Institution not found');
    return institution;
  }

  async create(data: Record<string, unknown>) {
    return this.repository.create(data as any);
  }

  async createForAdmin(data: {
    name: string;
    type: string;
    phone: string;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    region?: string | null;
    isVerified?: boolean;
  }) {
    const phone = normalizeCameroonPhone(data.phone);
    if (!phone) throw new BadRequestError('Un numéro de téléphone camerounais valide est requis pour le compte administrateur.');

    const suppliedEmail = data.email?.trim().toLowerCase() || '';
    if (suppliedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail)) {
      throw new BadRequestError('Adresse email invalide.');
    }
    const email = suppliedEmail || `phone-${phone.replace(/\D/g, '')}@tosumo.cm`;
    const existingPhone = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (existingPhone) throw new ConflictError('Ce numéro est déjà associé à un compte utilisateur.');
    const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingEmail) throw new ConflictError('Cette adresse email est déjà associée à un compte utilisateur.');

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    let institution;
    try {
      institution = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, phone, passwordHash, role: 'institution_admin', isActive: true },
        });
        return tx.institution.create({
          data: {
            name: data.name,
            type: data.type,
            phone,
            email: suppliedEmail || null,
            address: data.address || null,
            city: data.city || null,
            region: data.region || null,
            isVerified: Boolean(data.isVerified),
            createdByUserId: user.id,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target ?? '');
        if (target.includes('phone')) throw new ConflictError('Ce numéro est déjà associé à un compte utilisateur.');
        if (target.includes('email')) throw new ConflictError('Cette adresse email est déjà associée à un compte utilisateur.');
      }
      throw error;
    }

    return {
      institution,
      credentials: {
        phone,
        ...(suppliedEmail ? { email: suppliedEmail } : {}),
        temporaryPassword,
      },
    };
  }

  async listForAdmin() { return this.repository.findAllForAdmin(); }
  async updateForAdmin(id: string, data: Record<string, unknown>) {
    const current = await prisma.institution.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundError('Institution not found');
    const allowed = ['name', 'type', 'phone', 'email', 'address', 'city', 'region', 'latitude', 'longitude', 'logoUrl', 'isVerified'];
    const clean = Object.fromEntries(Object.entries(data).filter(([key]) => allowed.includes(key)));
    return this.repository.update(id, { ...clean, version: { increment: 1 } });
  }
  async deleteForAdmin(id: string) {
    const current = await prisma.institution.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundError('Institution not found');
    return prisma.institution.update({ where: { id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
  }

  async createDoctor(institutionAdminUserId: string, data: {
    firstName: string;
    lastName: string;
    phone: string;
    specialty: string;
    licenseNumber: string;
    email?: string;
  }) {
    // Verify the admin belongs to an institution
    const admin = await prisma.user.findUnique({
      where: { id: institutionAdminUserId },
      include: { createdInstitutions: true }
    });

    if (!admin || admin.role !== 'institution_admin') {
      throw new ForbiddenError('Only institution admins can create doctor accounts');
    }

    if (!admin.createdInstitutions || admin.createdInstitutions.length === 0) {
      throw new ForbiddenError('No institution found for this admin');
    }

    const institutionId = admin.createdInstitutions[0].id;

    // Normalize phone
    const phone = normalizeCameroonPhone(data.phone);
    if (!phone) {
      throw new BadRequestError('Invalid Cameroon phone number');
    }

    const email = data.email?.trim().toLowerCase() || placeholderEmailForPhone(phone);

    // Check if phone already exists
    const existingUser = await prisma.user.findUnique({ where: { phone } });
    if (existingUser) {
      throw new ConflictError('This phone number is already registered');
    }

    // Email is unique in the shared User collection too. Check it before the
    // transaction so the portal gets a useful 409 instead of an opaque 500.
    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new ConflictError('This email address is already registered');
    }

    // Check if license number already exists
    const existingLicense = await prisma.doctor.findUnique({ 
      where: { licenseNumber: data.licenseNumber } 
    });
    if (existingLicense) {
      throw new ConflictError('This license number is already registered');
    }

    // Generate temporary password
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);

    // Create user, doctor profile, and institution link in transaction
    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            phone,
            passwordHash,
            role: 'doctor',
            isActive: true,
          }
        });

        const doctor = await tx.doctor.create({
          data: {
            userId: user.id,
            firstName: data.firstName,
            lastName: data.lastName,
            specialty: data.specialty,
            licenseNumber: data.licenseNumber,
            isVerified: true, // Auto-verified since created by institution
          }
        });

        await tx.doctorInstitution.create({
          data: {
            doctorId: doctor.id,
            institutionId,
            isPrimary: true,
            role: 'attending'
          }
        });

        return { user, doctor, temporaryPassword };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target)
          ? error.meta.target.join(',')
          : String(error.meta?.target ?? '');
        if (target.includes('email')) {
          throw new ConflictError('This email address is already registered');
        }
        if (target.includes('phone')) {
          throw new ConflictError('This phone number is already registered');
        }
        if (target.includes('licenseNumber')) {
          throw new ConflictError('This license number is already registered');
        }
        throw new ConflictError('A doctor with these details is already registered');
      }
      throw error;
    }

    return {
      institutionId,
      doctor: {
        id: result.doctor.id,
        firstName: result.doctor.firstName,
        lastName: result.doctor.lastName,
        phone: result.user.phone,
        email: result.user.email,
        specialty: result.doctor.specialty,
        licenseNumber: result.doctor.licenseNumber,
      },
      credentials: {
        phone: result.user.phone,
        temporaryPassword: result.temporaryPassword,
      }
    };
  }

  async getDoctorsByInstitution(institutionId: string) {
    const doctors = await prisma.doctor.findMany({
      where: {
        institutions: {
          some: {
            institutionId: institutionId
          }
        },
        deletedAt: null,
        user: { isDemoAccount: false },
      },
      include: {
        user: {
          select: {
            phone: true,
            email: true,
            isActive: true,
            lastLoginAt: true
          }
        },
        institutions: {
          where: { institutionId },
          select: {
            role: true,
            isPrimary: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return doctors.map(doc => ({
      id: doc.id,
      firstName: doc.firstName,
      lastName: doc.lastName,
      fullName: `${doc.firstName} ${doc.lastName}`,
      phone: doc.user.phone,
      email: doc.user.email,
      specialty: doc.specialty,
      licenseNumber: doc.licenseNumber,
      isVerified: doc.isVerified,
      isActive: doc.user.isActive,
      lastLoginAt: doc.user.lastLoginAt,
      role: doc.institutions[0]?.role,
      isPrimary: doc.institutions[0]?.isPrimary,
      createdAt: doc.createdAt
    }));
  }
}
