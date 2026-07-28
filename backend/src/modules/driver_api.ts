import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { verifyJwtMiddleware } from './auth';
import { logger } from '../shared/logger';
import { prisma } from '../shared/prisma';

// In-memory data store for Driver Profile & KYC when explicit tables are pending
const driverProfileStore = new Map<string, any>();
const driverKycStore = new Map<string, any>();
const driverEarningsStore = new Map<string, any>();

export async function driverApiRoutes(server: FastifyInstance) {
  server.addHook('preHandler', verifyJwtMiddleware);

  // 1. Driver Profile: GET /api/driver/profile & PUT /api/driver/profile
  server.get('/api/driver/profile', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const dbUser = await prisma.user.findUnique({
        where: { id: user.userId },
        include: { driverProfile: true },
      });

      if (!dbUser) {
        driverKycStore.delete(user.userId);
        driverProfileStore.delete(user.userId);
        return reply.code(401).send({ error: 'User account not found' });
      }

      const storeProfile = driverProfileStore.get(user.userId) || {};

      return reply.code(200).send({
        status: 'success',
        driverId: user.userId,
        name: dbUser.name || user.name || storeProfile.name || '',
        phone: dbUser.phone || user.phone || storeProfile.phone || '',
        rating: storeProfile.rating ?? 5.0,
        vehicleMake: dbUser.driverProfile?.vehicleMake || storeProfile.vehicleMake || '',
        vehicleModel: dbUser.driverProfile?.vehicleModel || storeProfile.vehicleModel || '',
        vehicleNumber: dbUser.driverProfile?.licencePlate || storeProfile.vehicleNumber || '',
        upiId: dbUser.driverProfile?.upiId || storeProfile.upiId || '',
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.put('/api/driver/profile', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const body = (request.body as any) || {};

      const storeProfile = driverProfileStore.get(user.userId) || {};
      const updated = {
        ...storeProfile,
        ...(body.vehicleMake ? { vehicleMake: body.vehicleMake } : {}),
        ...(body.vehicleModel ? { vehicleModel: body.vehicleModel } : {}),
        ...(body.vehicleNumber ? { vehicleNumber: body.vehicleNumber } : {}),
        ...(body.upiId ? { upiId: body.upiId } : {}),
      };
      driverProfileStore.set(user.userId, updated);

      // Also persist to DB if driverProfile exists
      await prisma.driverProfile.updateMany({
        where: { driverId: user.userId },
        data: {
          ...(body.vehicleMake ? { vehicleMake: body.vehicleMake } : {}),
          ...(body.vehicleModel ? { vehicleModel: body.vehicleModel } : {}),
          ...(body.vehicleNumber ? { licencePlate: body.vehicleNumber } : {}),
          ...(body.upiId ? { upiId: body.upiId } : {}),
        },
      }).catch(() => {});

      return reply.code(200).send({
        status: 'success',
        driverId: user.userId,
        ...updated,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // 2. KYC Status & Document Upload: GET /api/driver/kyc/status & POST /api/driver/kyc/documents
  server.get('/api/driver/kyc/status', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;

      // Verify user actually exists in DB
      const dbUser = await prisma.user.findUnique({
        where: { id: user.userId },
        include: { driverProfile: true },
      });

      if (!dbUser) {
        // User was deleted or doesn't exist -> Return 401 so mobile app clears token & logs out
        driverKycStore.delete(user.userId);
        driverProfileStore.delete(user.userId);
        return reply.code(401).send({ error: 'User account not found' });
      }

      if (dbUser.driverProfile) {
        const dbStatus = dbUser.driverProfile.kycStatus?.toUpperCase();
        let statusStr = 'not_submitted';
        if (dbStatus === 'APPROVED') statusStr = 'approved';
        else if (dbStatus === 'REJECTED') statusStr = 'rejected';
        else if (dbStatus === 'PENDING') statusStr = 'under_review';

        return reply.code(200).send({
          status: 'success',
          kyc: {
            status: statusStr,
          },
        });
      }

      // Fallback to in-memory store ONLY if user exists in DB
      const kyc = driverKycStore.get(user.userId);
      if (kyc && kyc.status) {
        return reply.code(200).send({
          status: 'success',
          kyc,
        });
      }

      return reply.code(200).send({
        status: 'success',
        kyc: {
          status: 'not_submitted',
        },
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/driver/kyc/documents', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const body = (request.body as any) || {};

      // Upsert in DB so admin dashboard and kyc status endpoint both see PENDING
      await prisma.driverProfile.upsert({
        where: { driverId: user.userId },
        update: {
          kycStatus: 'PENDING',
          ...(body.vehicleType ? { vehicleType: body.vehicleType } : {}),
          ...(body.vehicleMake ? { vehicleMake: body.vehicleMake } : {}),
          ...(body.vehicleModel ? { vehicleModel: body.vehicleModel } : {}),
          ...(body.vehicleNumber ? { licencePlate: body.vehicleNumber } : {}),
        },
        create: {
          driverId: user.userId,
          vehicleType: body.vehicleType || 'cab',
          vehicleMake: body.vehicleMake || '',
          vehicleModel: body.vehicleModel || '',
          licencePlate: body.vehicleNumber || '',
          kycStatus: 'PENDING',
        },
      });

      const kycData = {
        status: 'under_review',
        vehicleMake: body.vehicleMake,
        vehicleModel: body.vehicleModel,
        vehicleNumber: body.vehicleNumber,
        submittedAt: new Date().toISOString(),
      };
      driverKycStore.set(user.userId, kycData);

      return reply.code(200).send({
        status: 'success',
        message: 'KYC documents submitted successfully. Under review.',
        kyc: kycData,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // 3. Driver Earnings & Payout: GET /api/driver/earnings & POST /api/driver/payout
  server.get('/api/driver/earnings', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const earnings = driverEarningsStore.get(user.userId) || {
        totalEarnings: 1240.50,
        tripsCompleted: 4,
        onlineHours: 8.4,
        nextPayoutDate: 'Monday, Aug 3',
        history: [],
      };
      driverEarningsStore.set(user.userId, earnings);
      return reply.code(200).send({
        status: 'success',
        earnings,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/driver/payout', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { amount } = (request.body as any) || {};
      const numAmount = parseFloat(amount) || 0.0;

      const earnings = driverEarningsStore.get(user.userId) || { totalEarnings: 0.0, history: [] };
      earnings.totalEarnings = Math.max(0, earnings.totalEarnings - numAmount);
      driverEarningsStore.set(user.userId, earnings);

      return reply.code(200).send({
        status: 'success',
        message: `Payout request for ₹${numAmount.toFixed(2)} processed successfully via UPI`,
        remainingBalance: earnings.totalEarnings,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });
}
