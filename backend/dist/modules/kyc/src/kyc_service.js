"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KycService = void 0;
const prisma_1 = require("../../../shared/prisma");
const logger_1 = require("../../../shared/logger");
const event_bus_1 = require("../../../shared/event_bus");
const driver_api_1 = require("../../driver_api");
class KycService {
    static async submitDocument(driverId, docType, s3Key) {
        await prisma_1.prisma.document.create({
            data: {
                driverId,
                docType,
                s3Key,
                verificationStatus: 'PENDING',
            },
        });
        logger_1.logger.info({ driverId, docType }, 'Document submitted for verification');
        const driverProfile = await prisma_1.prisma.driverProfile.findUnique({ where: { driverId } });
        if (driverProfile) {
            event_bus_1.eventBus.emit('kyc.document_submitted', { driverId, docType, s3Key });
        }
    }
    static async getKycStatus(driverId) {
        const driverProfile = await prisma_1.prisma.driverProfile.findUnique({
            where: { driverId },
            include: { driver: { include: { documents: true } } },
        });
        if (!driverProfile) {
            return { status: 'NOT_SUBMITTED', documents: [] };
        }
        return {
            status: driverProfile.kycStatus,
            documents: driverProfile.driver.documents.map(d => ({
                id: d.id,
                type: d.docType,
                status: d.verificationStatus,
                s3Key: d.s3Key,
            })),
        };
    }
    static async approveDriver(driverId, approvedBy) {
        const traceId = Math.random().toString(36).substring(7);
        console.log(`[TRACE-SERVICE-${traceId}-1] KycService.approveDriver start - driverId: ${driverId}, approvedBy: ${approvedBy}`);
        console.time(`[TRACE-SERVICE-${traceId}] KycService.approveDriver TOTAL`);
        const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;
        console.log(`[TRACE-SERVICE-${traceId}-2] Checking existing driverProfile status...`);
        console.time(`[TRACE-SERVICE-${traceId}-DB1] prisma.driverProfile.findUnique`);
        const existingProfile = await prisma_1.prisma.driverProfile.findUnique({ where: { driverId } });
        console.timeEnd(`[TRACE-SERVICE-${traceId}-DB1] prisma.driverProfile.findUnique`);
        if (existingProfile && existingProfile.kycStatus === 'APPROVED') {
            console.log(`[TRACE-SERVICE-${traceId}-3] Driver is already APPROVED (early exit)`);
            driver_api_1.driverKycStore.set(driverId, { status: 'approved' });
            logger_1.logger.info({ driverId }, 'Driver KYC is already approved');
            console.timeEnd(`[TRACE-SERVICE-${traceId}] KycService.approveDriver TOTAL`);
            return;
        }
        console.log(`[TRACE-SERVICE-${traceId}-4] Querying prisma.user.findUnique...`);
        console.time(`[TRACE-SERVICE-${traceId}-DB2] prisma.user.findUnique`);
        let user = await prisma_1.prisma.user.findUnique({ where: { id: driverId } });
        console.timeEnd(`[TRACE-SERVICE-${traceId}-DB2] prisma.user.findUnique`);
        if (!user) {
            console.log(`[TRACE-SERVICE-${traceId}-5a] User not found. Creating user in DB...`);
            console.time(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.create`);
            await prisma_1.prisma.user.create({
                data: {
                    id: driverId,
                    phone: '+919999999999',
                    role: 'DRIVER',
                    status: 'ACTIVE',
                },
            });
            console.timeEnd(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.create`);
        }
        else {
            console.log(`[TRACE-SERVICE-${traceId}-5b] User found. Updating user status to ACTIVE...`);
            console.time(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.update`);
            await prisma_1.prisma.user.update({
                where: { id: driverId },
                data: {
                    status: 'ACTIVE',
                },
            });
            console.timeEnd(`[TRACE-SERVICE-${traceId}-DB3] prisma.user.update`);
        }
        console.log(`[TRACE-SERVICE-${traceId}-6] Upserting driverProfile in DB...`);
        console.time(`[TRACE-SERVICE-${traceId}-DB4] prisma.driverProfile.upsert`);
        await prisma_1.prisma.driverProfile.upsert({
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
        driver_api_1.driverKycStore.set(driverId, { status: 'approved' });
        console.log(`[TRACE-SERVICE-${traceId}-7] In-memory store updated. Emitting event bus signal...`);
        logger_1.logger.info({ driverId, approvedBy: adminId }, 'Driver KYC approved');
        event_bus_1.eventBus.emit('kyc.approved', { driverId, approvedBy: adminId });
        console.log(`[TRACE-SERVICE-${traceId}-8] KycService.approveDriver complete!`);
        console.timeEnd(`[TRACE-SERVICE-${traceId}] KycService.approveDriver TOTAL`);
    }
    static async rejectDriver(driverId, reason, approvedBy) {
        const traceId = Math.random().toString(36).substring(7);
        console.log(`[TRACE-REJECT-SRV-${traceId}-1] KycService.rejectDriver start - driverId: ${driverId}, approvedBy: ${approvedBy}`);
        console.time(`[TRACE-REJECT-SRV-${traceId}] KycService.rejectDriver TOTAL`);
        const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;
        console.log(`[TRACE-REJECT-SRV-${traceId}-2] Checking existing driverProfile status...`);
        console.time(`[TRACE-REJECT-SRV-${traceId}-DB1] prisma.driverProfile.findUnique`);
        const existingProfile = await prisma_1.prisma.driverProfile.findUnique({ where: { driverId } });
        console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB1] prisma.driverProfile.findUnique`);
        if (existingProfile && existingProfile.kycStatus === 'REJECTED') {
            console.log(`[TRACE-REJECT-SRV-${traceId}-3] Driver is already REJECTED (early exit)`);
            driver_api_1.driverKycStore.set(driverId, { status: 'rejected' });
            logger_1.logger.info({ driverId }, 'Driver KYC is already rejected');
            console.timeEnd(`[TRACE-REJECT-SRV-${traceId}] KycService.rejectDriver TOTAL`);
            return;
        }
        console.log(`[TRACE-REJECT-SRV-${traceId}-4] Querying prisma.user.findUnique...`);
        console.time(`[TRACE-REJECT-SRV-${traceId}-DB2] prisma.user.findUnique`);
        let user = await prisma_1.prisma.user.findUnique({ where: { id: driverId } });
        console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB2] prisma.user.findUnique`);
        if (!user) {
            console.log(`[TRACE-REJECT-SRV-${traceId}-5a] User not found. Creating user with BLOCKED status...`);
            console.time(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.create`);
            await prisma_1.prisma.user.create({
                data: {
                    id: driverId,
                    phone: '+919999999999',
                    role: 'DRIVER',
                    status: 'BLOCKED',
                },
            });
            console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.create`);
        }
        else {
            console.log(`[TRACE-REJECT-SRV-${traceId}-5b] User found. Updating user status to BLOCKED...`);
            console.time(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.update`);
            await prisma_1.prisma.user.update({
                where: { id: driverId },
                data: {
                    status: 'BLOCKED',
                },
            });
            console.timeEnd(`[TRACE-REJECT-SRV-${traceId}-DB3] prisma.user.update`);
        }
        console.log(`[TRACE-REJECT-SRV-${traceId}-6] Upserting driverProfile with REJECTED status...`);
        console.time(`[TRACE-REJECT-SRV-${traceId}-DB4] prisma.driverProfile.upsert`);
        await prisma_1.prisma.driverProfile.upsert({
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
        driver_api_1.driverKycStore.set(driverId, { status: 'rejected' });
        console.log(`[TRACE-REJECT-SRV-${traceId}-7] In-memory store updated. Emitting event bus signal...`);
        logger_1.logger.info({ driverId, reason, approvedBy: adminId }, 'Driver KYC rejected');
        event_bus_1.eventBus.emit('kyc.rejected', { driverId, reason, approvedBy: adminId });
        console.log(`[TRACE-REJECT-SRV-${traceId}-8] KycService.rejectDriver complete!`);
        console.timeEnd(`[TRACE-REJECT-SRV-${traceId}] KycService.rejectDriver TOTAL`);
    }
    static async requestResubmission(driverId, reason) {
        const driverProfile = await prisma_1.prisma.driverProfile.findUnique({ where: { driverId } });
        if (!driverProfile) {
            throw new Error('Driver profile not found');
        }
        await prisma_1.prisma.driverProfile.update({
            where: { driverId },
            data: {
                kycStatus: 'PENDING',
                approvalNote: reason,
                updatedAt: new Date(),
            },
        });
        logger_1.logger.info({ driverId, reason }, 'Driver KYC resubmission requested');
    }
    static async getPendingApprovals(status = 'PENDING', page = 1, limit = 10) {
        const skip = (page - 1) * limit;
        const filterStatus = status.toUpperCase();
        const whereClause = {
            driver: { role: 'DRIVER' },
        };
        if (filterStatus !== 'ALL') {
            whereClause.kycStatus = filterStatus;
        }
        const [drivers, total] = await Promise.all([
            prisma_1.prisma.driverProfile.findMany({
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
            prisma_1.prisma.driverProfile.count({ where: whereClause }),
        ]);
        return {
            drivers: drivers.map(d => ({
                id: d.driverId,
                name: d.driver.name,
                phone: d.driver.phone,
                avatar: d.driver.avatar || null,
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
exports.KycService = KycService;
