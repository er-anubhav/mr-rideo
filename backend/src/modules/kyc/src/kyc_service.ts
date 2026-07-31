import { prisma } from '../../../shared/prisma';
import { logger } from '../../../shared/logger';
import { eventBus } from '../../../shared/event_bus';
import { driverKycStore } from '../../driver_api';

export class KycService {
  public static async submitDocument(driverId: string, docType: string, s3Key: string): Promise<void> {
    await prisma.document.create({
      data: {
        driverId,
        docType,
        s3Key,
        verificationStatus: 'PENDING',
      },
    });

    logger.info({ driverId, docType }, 'Document submitted for verification');

    const driverProfile = await prisma.driverProfile.findUnique({ where: { driverId } });
    if (driverProfile) {
      eventBus.emit('kyc.document_submitted', { driverId, docType, s3Key });
    }
  }

  public static async getKycStatus(driverId: string): Promise<{
    status: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
    documents: Array<{ id: string; type: string; status: string; s3Key: string }>;
  }> {
    const driverProfile = await prisma.driverProfile.findUnique({
      where: { driverId },
      include: { driver: { include: { documents: true } } },
    });

    if (!driverProfile) {
      return { status: 'NOT_SUBMITTED', documents: [] };
    }

    return {
      status: driverProfile.kycStatus as any,
      documents: driverProfile.driver.documents.map(d => ({
        id: d.id,
        type: d.docType,
        status: d.verificationStatus,
        s3Key: d.s3Key,
      })),
    };
  }

  public static async approveDriver(driverId: string, approvedBy: string): Promise<void> {
    const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;

    const existingProfile = await prisma.driverProfile.findUnique({ where: { driverId } });
    if (existingProfile && existingProfile.kycStatus === 'APPROVED') {
      driverKycStore.set(driverId, { status: 'approved' });
      logger.info({ driverId }, 'Driver KYC is already approved');
      return;
    }

    let user = await prisma.user.findUnique({ where: { id: driverId } });
    if (!user) {
      await prisma.user.create({
        data: {
          id: driverId,
          phone: '+919999999999',
          role: 'DRIVER',
          status: 'ACTIVE',
        },
      });
    } else {
      await prisma.user.update({
        where: { id: driverId },
        data: {
          status: 'ACTIVE',
        },
      });
    }

    await prisma.driverProfile.upsert({
      where: { driverId },
      update: {
        kycStatus: 'APPROVED',
        approvedBy: adminId,
        approvalNote: 'Approved by admin',
        updatedAt: new Date(),
      },
      create: {
        driverId,
        kycStatus: 'APPROVED',
        approvedBy: adminId,
        approvalNote: 'Approved by admin',
        vehicleType: 'cab',
        licencePlate: 'APPROVED',
      },
    });

    driverKycStore.set(driverId, { status: 'approved' });

    logger.info({ driverId, approvedBy: adminId }, 'Driver KYC approved');

    eventBus.emit('kyc.approved', { driverId, approvedBy: adminId });
  }

  public static async rejectDriver(driverId: string, reason: string, approvedBy: string): Promise<void> {
    const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;

    const existingProfile = await prisma.driverProfile.findUnique({ where: { driverId } });
    if (existingProfile && existingProfile.kycStatus === 'REJECTED') {
      driverKycStore.set(driverId, { status: 'rejected' });
      logger.info({ driverId }, 'Driver KYC is already rejected');
      return;
    }

    let user = await prisma.user.findUnique({ where: { id: driverId } });
    if (!user) {
      await prisma.user.create({
        data: {
          id: driverId,
          phone: '+919999999999',
          role: 'DRIVER',
          status: 'BLOCKED',
        },
      });
    } else {
      await prisma.user.update({
        where: { id: driverId },
        data: {
          status: 'BLOCKED',
        },
      });
    }

    await prisma.driverProfile.upsert({
      where: { driverId },
      update: {
        kycStatus: 'REJECTED',
        approvalNote: reason || 'Rejected by admin',
        approvedBy: adminId,
        updatedAt: new Date(),
      },
      create: {
        driverId,
        kycStatus: 'REJECTED',
        approvalNote: reason || 'Rejected by admin',
        approvedBy: adminId,
        vehicleType: 'cab',
        licencePlate: 'REJECTED',
      },
    });

    driverKycStore.set(driverId, { status: 'rejected' });

    logger.info({ driverId, reason, approvedBy: adminId }, 'Driver KYC rejected');

    eventBus.emit('kyc.rejected', { driverId, reason, approvedBy: adminId });
  }

  public static async requestResubmission(driverId: string, reason: string): Promise<void> {
    const driverProfile = await prisma.driverProfile.findUnique({ where: { driverId } });
    if (!driverProfile) {
      throw new Error('Driver profile not found');
    }

    await prisma.driverProfile.update({
      where: { driverId },
      data: {
        kycStatus: 'PENDING',
        approvalNote: reason,
        updatedAt: new Date(),
      },
    });

    logger.info({ driverId, reason }, 'Driver KYC resubmission requested');
  }

  public static async getPendingApprovals(status: string = 'PENDING', page: number = 1, limit: number = 10): Promise<{
    drivers: Array<{
      id: string;
      name: string | null;
      phone: string;
      avatar: string | null;
      vehicleType: string;
      vehicleMake: string;
      vehicleModel: string;
      licencePlate: string;
      kycStatus: string;
      approvalNote: string | null;
      createdAt: Date;
      documents: Array<{
        id: string;
        docType: string;
        s3Key: string;
        verificationStatus: string;
        createdAt: Date;
      }>;
    }>;
    total: number;
    page: number;
    limit: number;
  }> {
    const skip = (page - 1) * limit;
    const filterStatus = status.toUpperCase();
    const whereClause: any = {
      driver: { role: 'DRIVER' },
    };
    if (filterStatus !== 'ALL') {
      whereClause.kycStatus = filterStatus;
    }

    const [drivers, total] = await Promise.all([
      prisma.driverProfile.findMany({
        where: whereClause,
        include: {
          driver: {
            include: {
              documents: true,
            },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.driverProfile.count({ where: whereClause }),
    ]);

    return {
      drivers: drivers.map(d => ({
        id: d.driverId,
        name: d.driver.name,
        phone: d.driver.phone,
        avatar: (d.driver as any).avatar || null,
        vehicleType: d.vehicleType || 'cab',
        vehicleMake: d.vehicleMake || '',
        vehicleModel: d.vehicleModel || '',
        licencePlate: d.licencePlate || '',
        kycStatus: d.kycStatus,
        approvalNote: d.approvalNote,
        createdAt: d.createdAt,
        documents: d.driver.documents.map(doc => ({
          id: doc.id,
          docType: doc.docType,
          s3Key: doc.s3Key,
          verificationStatus: doc.verificationStatus,
          createdAt: doc.createdAt,
        })),
      })),
      total,
      page,
      limit,
    };
  }
}