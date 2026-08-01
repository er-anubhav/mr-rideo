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
        const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            // Single-statement atomic conditional update: only update if kycStatus is NOT already APPROVED
            const updated = await tx.driverProfile.updateMany({
                where: {
                    driverId,
                    kycStatus: { not: 'APPROVED' },
                },
                data: {
                    kycStatus: 'APPROVED',
                    approvedBy: adminId,
                    approvalNote: 'Approved by admin',
                    updatedAt: new Date(),
                },
            });
            if (updated.count === 0) {
                // Record was either already APPROVED or does not exist yet
                const existing = await tx.driverProfile.findUnique({ where: { driverId } });
                if (!existing) {
                    await tx.user.upsert({
                        where: { id: driverId },
                        update: { status: 'ACTIVE' },
                        create: { id: driverId, phone: '+919999999999', role: 'DRIVER', status: 'ACTIVE' },
                    });
                    // Use upsert to guarantee atomic ON CONFLICT handling if concurrent inserts occur
                    await tx.driverProfile.upsert({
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
                    return { alreadyProcessed: false };
                }
                return { alreadyProcessed: true };
            }
            await tx.user.upsert({
                where: { id: driverId },
                update: { status: 'ACTIVE' },
                create: { id: driverId, phone: '+919999999999', role: 'DRIVER', status: 'ACTIVE' },
            });
            return { alreadyProcessed: false };
        });
        driver_api_1.driverKycStore.set(driverId, { status: 'approved' });
        if (!result.alreadyProcessed) {
            logger_1.logger.info({ driverId, approvedBy: adminId }, 'Driver KYC approved');
            event_bus_1.eventBus.emit('kyc.approved', { driverId, approvedBy: adminId });
        }
        else {
            logger_1.logger.info({ driverId }, 'Driver KYC is already approved');
        }
    }
    static async rejectDriver(driverId, reason, approvedBy) {
        const adminId = (approvedBy && approvedBy.length === 36) ? approvedBy : null;
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            // Single-statement atomic conditional update: only update if kycStatus is NOT already REJECTED
            const updated = await tx.driverProfile.updateMany({
                where: {
                    driverId,
                    kycStatus: { not: 'REJECTED' },
                },
                data: {
                    kycStatus: 'REJECTED',
                    approvalNote: reason || 'Rejected by admin',
                    approvedBy: adminId,
                    updatedAt: new Date(),
                },
            });
            if (updated.count === 0) {
                // Record was either already REJECTED or does not exist yet
                const existing = await tx.driverProfile.findUnique({ where: { driverId } });
                if (!existing) {
                    await tx.user.upsert({
                        where: { id: driverId },
                        update: { status: 'BLOCKED' },
                        create: { id: driverId, phone: '+919999999999', role: 'DRIVER', status: 'BLOCKED' },
                    });
                    // Use upsert to guarantee atomic ON CONFLICT handling if concurrent inserts occur
                    await tx.driverProfile.upsert({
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
                    return { alreadyProcessed: false };
                }
                return { alreadyProcessed: true };
            }
            await tx.user.upsert({
                where: { id: driverId },
                update: { status: 'BLOCKED' },
                create: { id: driverId, phone: '+919999999999', role: 'DRIVER', status: 'BLOCKED' },
            });
            return { alreadyProcessed: false };
        });
        driver_api_1.driverKycStore.set(driverId, { status: 'rejected' });
        if (!result.alreadyProcessed) {
            logger_1.logger.info({ driverId, reason, approvedBy: adminId }, 'Driver KYC rejected');
            event_bus_1.eventBus.emit('kyc.rejected', { driverId, reason, approvedBy: adminId });
        }
        else {
            logger_1.logger.info({ driverId }, 'Driver KYC is already rejected');
        }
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
        console.log("SERVICE-1");
        const skip = (page - 1) * limit;
        const filterStatus = status.toUpperCase();
        const whereClause = {
            driver: { role: 'DRIVER' },
        };
        if (filterStatus !== 'ALL') {
            whereClause.kycStatus = filterStatus;
        }
        console.log("SERVICE-2");
        console.time("findMany");
        const drivers = await prisma_1.prisma.driverProfile.findMany({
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
        });
        console.timeEnd("findMany");
        console.time("count");
        const total = await prisma_1.prisma.driverProfile.count({ where: whereClause });
        console.timeEnd("count");
        console.log("SERVICE-3");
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
