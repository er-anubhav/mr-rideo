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
    const traceId = Math.random().toString(36).substring(7);
    console.log(`[TRACE-SERVICE-${traceId}-1] KycService.approveDriver start - driverId: ${driverId}, approvedBy: ${approvedBy}`);
    console.time(`[TRACE-SERVICE-${traceId}] KycService.approveDriver TOTAL`);

    const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;

    console.log(`[TRACE-SERVICE-${traceId}-2] Checking existing driverProfile status...`);
    console.time(`[TRACE-SERVICE-${traceId}-DB1] prisma.driverProfile.findUnique`);
    const existingProfile = await prisma.driverProfile.findUnique({ where: { driverId } });
    console.timeEnd(`[TRACE-SERVICE-${traceId}-DB1] prisma.driverProfile.findUnique`);

    if (existingProfile && existingProfile.kycStatus === 'APPROVED') {
      console.log(`[TRACE-SERVICE-${traceId}-3] Driver is already APPROVED (early exit)`);
      driverKycStore.set(driverId, { status: 'approved' });
      logger.info({ driverId }, 'Driver KYC is already approved');
      console.timeEnd(`[TRACE-SERVICE-${traceId}] KycService.approveDriver TOTAL`);
      return;
    }

    console.log(`[TRACE-SERVICE-${traceId}-4] Querying prisma.user.findUnique...`);
    console.time(`[TRACE-SERVICE-${traceId}-DB2] prisma.user.findUnique`);
    let user = await prisma.user.findUnique({ where: { id: driverId } });
    console.timeEnd(`[TRACE-SERVICE-${traceId}-DB2] prisma.user.findUnique`);

    if (!user) {
      console.log(`[TRACE-SERVICE-${traceId}-5a] User not found. Creating user in DB...`);
      console.time(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.create`);
      await prisma.user.create({
        data: {
          id: driverId,
          phone: '+919999999999',
          role: 'DRIVER',
          status: 'ACTIVE',
        },
      });
      console.timeEnd(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.create`);
    } else {
      console.log(`[TRACE-SERVICE-${traceId}-5b] User found. Updating user status to ACTIVE...`);
      console.time(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.update`);
      await prisma.user.update({
        where: { id: driverId },
        data: {
          status: 'ACTIVE',
        },
      });
      console.timeEnd(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.update`);
    }

    console.log(`[TRACE-SERVICE-${traceId}-6] Upserting driverProfile in DB...`);
    console.time(`[TRACE-SERVICE-${traceId}-DB4] prisma.driverProfile.upsert`);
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
    console.timeEnd(`[TRACE-SERVICE-${traceId}-DB4] prisma.driverProfile.upsert`);

    driverKycStore.set(driverId, { status: 'approved' });
    console.log(`[TRACE-SERVICE-${traceId}-7] In-memory store updated. Emitting event bus signal...`);
    logger.info({ driverId, approvedBy: adminId }, 'Driver KYC approved');

    eventBus.emit('kyc.approved', { driverId, approvedBy: adminId });
    console.log(`[TRACE-SERVICE-${traceId}-8] KycService.approveDriver complete!`);
    console.timeEnd(`[TRACE-SERVICE-${traceId}] KycService.approveDriver TOTAL`);
  }

  public static async rejectDriver(driverId: string, reason: string, approvedBy: string): Promise<void> {
    const traceId = Math.random().toString(36).substring(7);
    console.log(`[TRACE-REJECT-SRV-${traceId}-1] KycService.rejectDriver start - driverId: ${driverId}, approvedBy: ${approvedBy}`);
    console.time(`[TRACE-REJECT-SRV-${traceId}] KycService.rejectDriver TOTAL`);

    const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;

    console.log(`[TRACE-REJECT-SRV-${traceId}-2] Checking existing driverProfile status...`);
    console.time(`[TRACE-REJECT-SRV-${traceId}-DB1] prisma.driverProfile.findUnique`);
    const existingProfile = await prisma.driverProfile.findUnique({ where: { driverId } });
    console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB1] prisma.driverProfile.findUnique`);

    if (existingProfile && existingProfile.kycStatus === 'REJECTED') {
      console.log(`[TRACE-REJECT-SRV-${traceId}-3] Driver is already REJECTED (early exit)`);
      driverKycStore.set(driverId, { status: 'rejected' });
      logger.info({ driverId }, 'Driver KYC is already rejected');
      console.timeEnd(`[TRACE-REJECT-SRV-${traceId}] KycService.rejectDriver TOTAL`);
      return;
    }

    console.log(`[TRACE-REJECT-SRV-${traceId}-4] Querying prisma.user.findUnique...`);
    console.time(`[TRACE-REJECT-SRV-${traceId}-DB2] prisma.user.findUnique`);
    let user = await prisma.user.findUnique({ where: { id: driverId } });
    console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB2] prisma.user.findUnique`);

    if (!user) {
      console.log(`[TRACE-REJECT-SRV-${traceId}-5a] User not found. Creating user with BLOCKED status...`);
      console.time(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.create`);
      await prisma.user.create({
        data: {
          id: driverId,
          phone: '+919999999999',
          role: 'DRIVER',
          status: 'BLOCKED',
        },
      });
      console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.create`);
    } else {
      console.log(`[TRACE-REJECT-SRV-${traceId}-5b] User found. Updating user status to BLOCKED...`);
      console.time(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.update`);
      await prisma.user.update({
        where: { id: driverId },
        data: {
          status: 'BLOCKED',
        },
      });
      console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.update`);
    }

    console.log(`[TRACE-REJECT-SRV-${traceId}-6] Upserting driverProfile with REJECTED status...`);
    console.time(`[TRACE-REJECT-SRV-${traceId}-DB4] prisma.driverProfile.upsert`);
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
    console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB4] prisma.driverProfile.upsert`);

    driverKycStore.set(driverId, { status: 'rejected' });
    console.log(`[TRACE-REJECT-SRV-${traceId}-7] In-memory store updated. Emitting event bus signal...`);
    logger.info({ driverId, reason, approvedBy: adminId }, 'Driver KYC rejected');

    eventBus.emit('kyc.rejected', { driverId, reason, approvedBy: adminId });
    console.log(`[TRACE-REJECT-SRV-${traceId}-8] KycService.rejectDriver complete!`);
    console.timeEnd(`[TRACE-REJECT-SRV-${traceId}] KycService.rejectDriver TOTAL`);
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