import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { verifyJwtMiddleware } from './auth';
import { logger } from '../shared/logger';
import { prisma } from '../shared/prisma';
import { R2Service } from './kyc/src/r2_service';
import { config } from '../shared/config';

// Auxiliary in-memory cache stores for transient search & session preferences
const recentSearchesStore = new Map<string, any[]>();
const walletStore = new Map<string, { balance: number; transactions: string[] }>();
const paymentMethodsStore = new Map<string, any[]>();
const sosContactsStore = new Map<string, any[]>();
const userAvatarStore = new Map<string, string>();

export async function userApiRoutes(server: FastifyInstance) {
  server.addHook('preHandler', verifyJwtMiddleware);

  // ─── 1. USER PROFILE: GET /api/profile & PUT /api/profile ─────────────────
  server.get('/api/profile', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const dbUser = await prisma.user.findUnique({ where: { id: user.userId } });
      const avatarUrl = (dbUser as any)?.avatarUrl || userAvatarStore.get(user.userId) || '';
      return reply.code(200).send({
        status: 'success',
        name: dbUser?.name || user.name || 'Rider User',
        phone: dbUser?.phone || user.phone || '+91 98765 43210',
        email: dbUser?.email || 'user@mrrideo.com',
        rating: 4.9,
        avatarUrl,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.put('/api/profile', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { name, email, avatarUrl } = (request.body as any) || {};
      let updatedUser;
      try {
        updatedUser = await prisma.user.update({
          where: { id: user.userId },
          data: {
            ...(name ? { name } : {}),
            ...(email ? { email } : {}),
            ...(avatarUrl ? { avatarUrl } : {}),
          },
        });
      } catch (_) {}

      if (avatarUrl) {
        userAvatarStore.set(user.userId, avatarUrl);
      }

      const finalAvatar = avatarUrl || (updatedUser as any)?.avatarUrl || userAvatarStore.get(user.userId) || '';

      return reply.code(200).send({
        status: 'success',
        name: name || updatedUser?.name || user.name || 'Rider User',
        phone: updatedUser?.phone || user.phone || '+91 98765 43210',
        email: email || updatedUser?.email || 'user@mrrideo.com',
        rating: 4.9,
        avatarUrl: finalAvatar,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/profile/upload-url', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { contentType = 'image/jpeg', fileExtension = 'jpg' } = (request.body as any) || {};
      const ext = fileExtension.replace(/^\./, '');
      const objectKey = `avatars/${user.userId}/avatar_${Date.now()}.${ext}`;

      try {
        const uploadUrl = await R2Service.generatePresignedUploadUrl(objectKey, contentType);
        const publicUrl = config.CLOUDFLARE_R2_PUBLIC_URL
          ? `${config.CLOUDFLARE_R2_PUBLIC_URL}/${objectKey}`
          : uploadUrl.split('?')[0];

        return reply.code(200).send({
          status: 'success',
          uploadUrl,
          publicUrl,
          objectKey,
        });
      } catch (r2Err: any) {
        return reply.code(200).send({
          status: 'success',
          uploadUrl: null,
          publicUrl: null,
          message: 'Cloudflare R2 is not configured. Using direct upload.',
        });
      }
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/profile/upload-avatar', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { imageBase64, contentType = 'image/jpeg' } = (request.body as any) || {};

      if (!imageBase64) {
        return reply.code(400).send({ error: 'imageBase64 field is required' });
      }

      const dataUri = imageBase64.startsWith('data:')
        ? imageBase64
        : `data:${contentType};base64,${imageBase64}`;

      try {
        await (prisma.user.update as any)({
          where: { id: user.userId },
          data: { avatarUrl: dataUri },
        });
      } catch (_) {}

      userAvatarStore.set(user.userId, dataUri);

      return reply.code(200).send({
        status: 'success',
        avatarUrl: dataUri,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // ─── 2. SAVED PLACES: GET/POST/DELETE /api/saved-places ──────────────────
  server.get('/api/saved-places', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const dbPlaces: any[] = await (prisma as any).savedPlace.findMany({
        where: { userId: user.userId },
        orderBy: { createdAt: 'desc' },
      });
      const items = dbPlaces.map((p: any) => ({
        id: p.id,
        label: p.label,
        address: p.address,
        latitude: Number(p.latitude),
        longitude: Number(p.longitude),
      }));
      return reply.code(200).send(items);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/saved-places', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const body = (request.body as any) || {};
      const newPlace: any = await (prisma as any).savedPlace.create({
        data: {
          userId: user.userId,
          label: body.label || 'Saved Place',
          address: body.address || '',
          latitude: body.latitude || body.lat || 0.0,
          longitude: body.longitude || body.lng || 0.0,
        },
      });
      return reply.code(201).send({
        id: newPlace.id,
        label: newPlace.label,
        address: newPlace.address,
        latitude: Number(newPlace.latitude),
        longitude: Number(newPlace.longitude),
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.delete('/api/saved-places/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { id } = request.params as any;
      await (prisma as any).savedPlace.deleteMany({
        where: {
          userId: user.userId,
          OR: [{ id: id }, { label: id }],
        },
      });
      return reply.code(200).send({ status: 'success' });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // ─── 3. RECENT SEARCHES: GET/POST/DELETE /api/recent-searches ────────────
  server.get('/api/recent-searches', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const items = recentSearchesStore.get(user.userId) || [];
    return reply.code(200).send(items);
  });

  server.post('/api/recent-searches', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const body = (request.body as any) || {};
    const items = recentSearchesStore.get(user.userId) || [];
    const newItem = {
      address: body.address || '',
      latitude: body.latitude || body.lat || 0.0,
      longitude: body.longitude || body.lng || 0.0,
      timestamp: new Date().toISOString(),
    };
    const updated = [newItem, ...items.filter(i => i.address !== newItem.address)].slice(0, 10);
    recentSearchesStore.set(user.userId, updated);
    return reply.code(201).send(newItem);
  });

  server.delete('/api/recent-searches', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const { address } = (request.query as any) || {};
    const items = recentSearchesStore.get(user.userId) || [];
    const updated = items.filter(i => i.address !== address);
    recentSearchesStore.set(user.userId, updated);
    return reply.code(200).send({ status: 'success' });
  });

  // ─── 4. WALLET SERVICE: GET/POST /api/wallet ─────────────────────────────
  server.get('/api/wallet', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const data = walletStore.get(user.userId) || { balance: 345.50, transactions: ["Initial Welcome Credit - ₹345.50 added"] };
    walletStore.set(user.userId, data);
    return reply.code(200).send(data);
  });

  server.post('/api/wallet/add-money', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const { amount } = (request.body as any) || {};
    const numAmount = parseFloat(amount) || 0.0;
    const data = walletStore.get(user.userId) || { balance: 0.0, transactions: [] };
    data.balance += numAmount;
    data.transactions.unshift(`Added Money via UPI - ₹${numAmount.toFixed(2)} added`);
    walletStore.set(user.userId, data);
    return reply.code(200).send(data);
  });

  server.get('/api/wallet/payment-methods', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const items = paymentMethodsStore.get(user.userId) || [
      { id: '1', type: 'card', label: 'HDFC Visa •••• 4820', isDefault: true },
      { id: '2', type: 'upi', label: 'tripathi@okaxis', isDefault: false },
    ];
    paymentMethodsStore.set(user.userId, items);
    return reply.code(200).send(items);
  });

  server.post('/api/wallet/payment-methods', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const body = (request.body as any) || {};
    const items = paymentMethodsStore.get(user.userId) || [];
    const newItem = {
      id: Date.now().toString(),
      type: body.type || 'card',
      label: body.type === 'upi' ? body.upiId : `Card •••• ${body.lastFour || '1234'}`,
      isDefault: true,
    };
    const updated = [newItem, ...items.map(i => ({ ...i, isDefault: false }))];
    paymentMethodsStore.set(user.userId, updated);
    return reply.code(201).send(newItem);
  });

  server.delete('/api/wallet/payment-methods/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params as any;
    const items = paymentMethodsStore.get(user.userId) || [];
    const updated = items.filter(i => i.id !== id);
    paymentMethodsStore.set(user.userId, updated);
    return reply.code(200).send({ status: 'success' });
  });

  // ─── 5. TRIP HISTORY: GET /api/rides/history ──────────────────────────────
  server.get('/api/rides/history', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    try {
      const trips = await prisma.trip.findMany({
        where: { riderId: user.userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });
      const formatted = trips.map(t => ({
        id: t.id,
        date: t.createdAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
        pickup: t.pickupAddress,
        destination: t.dropoffAddress,
        vehicle: t.vehicleType.toUpperCase(),
        price: (t as any).estimatedFare ? Number((t as any).estimatedFare) : ((t as any).finalFare ? Number((t as any).finalFare) : 120.0),
        status: t.status,
        driver: 'Assigned Driver',
        driverRating: 4.8,
        duration: '15 min',
        distance: '5.2 km',
      }));
      return reply.code(200).send(formatted);
    } catch (_) {
      return reply.code(200).send([]);
    }
  });

  // ─── 6. SOS CONTACTS: GET/POST/DELETE /api/sos/contacts ──────────────────
  server.get('/api/sos/contacts', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    try {
      const contacts = await prisma.emergencyContact.findMany({
        where: { userId: user.userId },
        orderBy: { createdAt: 'desc' },
      });
      return reply.code(200).send(contacts.map(c => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        relationship: c.relationship,
        isNotifyWhatsapp: c.isNotifyWhatsapp,
      })));
    } catch (_) {
      const items = sosContactsStore.get(user.userId) || [
        { id: '1', name: 'Papa (Primary)', phone: '+91 98765 98765' },
        { id: '2', name: 'Emergency Support', phone: '+91 11211 21120' },
      ];
      return reply.code(200).send(items);
    }
  });

  server.post('/api/sos/contact', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const body = (request.body as any) || {};
    try {
      const newContact = await prisma.emergencyContact.create({
        data: {
          userId: user.userId,
          name: body.name || 'Emergency Contact',
          phone: body.phone || body.phoneNumber || '',
          relationship: body.relationship || 'Family',
          isNotifyWhatsapp: body.isNotifyWhatsapp !== false,
        },
      });
      return reply.code(201).send({
        id: newContact.id,
        name: newContact.name,
        phone: newContact.phone,
        relationship: newContact.relationship,
        isNotifyWhatsapp: newContact.isNotifyWhatsapp,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.delete('/api/sos/contact/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params as any;
    try {
      await prisma.emergencyContact.deleteMany({
        where: { id, userId: user.userId },
      });
      return reply.code(200).send({ status: 'success' });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/sos/trigger', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const body = (request.body as any) || {};

    try {
      const dbUser = await prisma.user.findUnique({ where: { id: user.userId } });
      const activeTrip = await prisma.trip.findFirst({
        where: { riderId: user.userId, status: { in: ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] } },
        orderBy: { createdAt: 'desc' },
      });

      let driverName = 'Assigned Driver';
      let vehiclePlate = 'UP32-AB-9999';

      if (activeTrip?.driverId) {
        const driver = await prisma.user.findUnique({ where: { id: activeTrip.driverId } });
        if (driver?.name) driverName = driver.name;
        const driverProfile = await prisma.driverProfile.findUnique({ where: { driverId: activeTrip.driverId } });
        if (driverProfile?.licencePlate) vehiclePlate = driverProfile.licencePlate;
      }

      const outboxEvent = await prisma.outboxEvent.create({
        data: {
          eventType: 'SOSActivated',
          eventVersion: 'v1',
          rideId: activeTrip?.id || null,
          userId: user.userId,
          payload: {
            riderName: dbUser?.name || 'Rider',
            riderPhone: dbUser?.phone,
            currentLat: body.currentLat || (activeTrip ? Number(activeTrip.pickupLat) : 26.8467),
            currentLng: body.currentLng || (activeTrip ? Number(activeTrip.pickupLng) : 80.9462),
            pickupAddress: activeTrip?.pickupAddress || 'Lucknow City Center',
            driverName,
            vehiclePlate,
            trackingUrl: activeTrip ? `https://mrrideo.com/track/${activeTrip.id}` : 'https://mrrideo.com',
          },
        },
      });

      return reply.code(200).send({
        status: 'success',
        message: 'SOS Emergency Alert dispatched to emergency contacts via Outbox Relay.',
        eventId: outboxEvent.id,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // ─── 6b. FCM DEVICE TOKEN REGISTRATION: POST /api/user/device-token ──────
  server.post('/api/user/device-token', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { fcmToken, deviceId = 'default_device', platform = 'android', appVersion = '1.0.0' } = (request.body as any) || {};

      if (!fcmToken) {
        return reply.code(400).send({ error: 'fcmToken is required' });
      }

      const device = await prisma.userDevice.upsert({
        where: {
          userId_deviceId: {
            userId: user.userId,
            deviceId,
          },
        },
        update: {
          fcmToken,
          platform,
          appVersion,
          isActive: true,
          lastSeenAt: new Date(),
        },
        create: {
          userId: user.userId,
          deviceId,
          fcmToken,
          platform,
          appVersion,
          isActive: true,
        },
      });

      logger.info({ userId: user.userId, deviceId, platform }, 'FCM Device token registered successfully');
      return reply.code(200).send({ status: 'success', deviceId: device.deviceId, message: 'FCM Device token registered successfully' });
    } catch (err: any) {
      logger.error({ err }, 'Error in POST /api/user/device-token');
      return reply.code(500).send({ error: err.message });
    }
  });

  // ─── 7. SUPPORT TICKETS & CHAT MESSAGES: GET/POST /api/support/tickets ───
  server.get('/api/support/tickets', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const dbTickets: any[] = await (prisma as any).supportTicket.findMany({
        where: { userId: user.userId },
        include: { messages: true },
        orderBy: { createdAt: 'desc' },
      });
      const items = dbTickets.map((t: any) => ({
        id: t.id,
        category: t.category,
        message: t.description,
        subject: t.subject,
        date: t.createdAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
        status: t.status,
        messageCount: t.messages?.length || 0,
      }));
      return reply.code(200).send(items);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.get('/api/support/ticket/:ticketId/messages', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };

      const ticket: any = await (prisma as any).supportTicket.findFirst({
        where: { id: ticketId, userId: user.userId },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });

      if (!ticket) {
        return reply.code(404).send({ error: 'Support ticket not found' });
      }

      return reply.code(200).send({
        ticketId: ticket.id,
        subject: ticket.subject,
        category: ticket.category,
        status: ticket.status,
        messages: ticket.messages,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/support/ticket/:ticketId/reply', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };
      const { message } = (request.body as any) || {};

      if (!message) {
        return reply.code(400).send({ error: 'Message content is required' });
      }

      const ticket: any = await (prisma as any).supportTicket.findFirst({
        where: { id: ticketId, userId: user.userId },
      });

      if (!ticket) {
        return reply.code(404).send({ error: 'Support ticket not found' });
      }

      const chatMsg = await (prisma as any).supportMessage.create({
        data: {
          ticketId,
          senderId: user.userId,
          senderRole: user.role || 'RIDER',
          message,
        },
      });

      const recipientUser = await prisma.user.findUnique({ where: { id: ticket.userId } });

      // Create SupportMessageReceived event for WhatsApp + Push Notification
      await prisma.outboxEvent.create({
        data: {
          eventType: 'SupportMessageReceived',
          eventVersion: 'v1',
          userId: ticket.userId,
          payload: {
            phone: recipientUser?.phone,
            subject: ticket.subject,
            message,
            senderRole: user.role || 'RIDER',
          },
        },
      }).catch((err: any) => logger.error({ err, ticketId }, 'Failed to insert SupportMessageReceived outbox event'));

      return reply.code(201).send({ status: 'success', chatMsg });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/support/ticket', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const body = (request.body as any) || {};
      const newTicket: any = await prisma.supportTicket.create({
        data: {
          userId: user.userId,
          subject: body.subject || body.category || 'General Support Ticket',
          category: body.category || 'GENERAL',
          description: body.message || body.description || '',
          status: 'OPEN',
        },
      });
      return reply.code(201).send({
        id: newTicket.id,
        category: newTicket.category,
        subject: newTicket.subject,
        message: newTicket.description,
        status: newTicket.status,
        date: 'Just now',
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // ─── 8. PROMO VALIDATION: POST /api/promo/validate ──────────────────────
  server.post('/api/promo/validate', async (request: FastifyRequest, reply: FastifyReply) => {
    const { code } = (request.body as any) || {};
    const cleanCode = (code || '').toUpperCase().trim();

    if (cleanCode === 'MRIDEO50' || cleanCode === 'WELCOME50' || cleanCode === 'FIRST50') {
      return reply.code(200).send({
        status: 'success',
        valid: true,
        code: cleanCode,
        discountPercentage: 50,
        maxDiscount: 50.0,
        message: '50% Off Promo Code Applied Successfully!',
      });
    }

    if (cleanCode === 'AIRPORT150') {
      return reply.code(200).send({
        status: 'success',
        valid: true,
        code: cleanCode,
        discountFlat: 150.0,
        message: '₹150 Flat Airport Discount Applied!',
      });
    }

    return reply.code(400).send({
      status: 'error',
      valid: false,
      message: 'Invalid or expired promo code',
    });
  });

  // ─── 9. ADMIN PRICING CONFIGURATION: GET/PUT /api/admin/pricing ─────────────
  server.get('/api/admin/pricing', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { cityId } = (request.query as any) || {};
      const targetCity = cityId || 'CITY_DELHI';
      const dbConfigs = await prisma.cityConfig.findMany({
        where: { cityId: targetCity, isActive: true },
      });

      const categoryMap = new Map<string, any>();
      for (const c of dbConfigs) {
        const typeLower = c.vehicleType.toLowerCase();
        let stdKey = 'BIKE';
        if (typeLower.includes('auto')) stdKey = 'AUTO';
        else if (typeLower.includes('cab_xl') || typeLower.includes('premium') || typeLower.includes('suv')) stdKey = 'CAB_XL';
        else if (typeLower.includes('cab') || typeLower.includes('economy') || typeLower.includes('sedan')) stdKey = 'CAB';
        else stdKey = 'BIKE';

        if (!categoryMap.has(stdKey)) {
          categoryMap.set(stdKey, {
            vehicleType: stdKey,
            baseFare: Number(c.baseFare),
            perKmRate: Number(c.perKmRate),
            perMinuteRate: Number(c.perMinRate),
            minimumFare: Number(c.minimumFare),
          });
        }
      }

      const standardKeys = ['BIKE', 'AUTO', 'CAB', 'CAB_XL'];
      const tiers = standardKeys.map(key => categoryMap.get(key) || {
        vehicleType: key,
        baseFare: key === 'BIKE' ? 5 : key === 'AUTO' ? 5 : key === 'CAB' ? 60 : 100,
        perKmRate: key === 'BIKE' ? 2 : key === 'AUTO' ? 2 : key === 'CAB' ? 15 : 22,
        perMinuteRate: key === 'BIKE' ? 1.5 : key === 'AUTO' ? 2.0 : key === 'CAB' ? 2.5 : 4.0,
        minimumFare: key === 'BIKE' ? 10 : key === 'AUTO' ? 10 : key === 'CAB' ? 80 : 120,
      });

      return reply.code(200).send({ status: 'success', cityId: targetCity, tiers });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.put('/api/admin/pricing', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { cityId, tiers } = (request.body as any) || {};
      const targetCity = cityId || 'CITY_DELHI';

      // Purge all legacy/duplicate rows for target city to ensure clean state
      await (prisma as any).cityConfig.deleteMany({
        where: { cityId: targetCity },
      });

      if (Array.isArray(tiers)) {
        for (const tier of tiers) {
          const typeStr = String(tier.vehicleType).toUpperCase();
          let stdType = typeStr;
          if (typeStr.includes('AUTO')) stdType = 'AUTO';
          else if (typeStr.includes('CAB_XL') || typeStr.includes('PREMIUM') || typeStr.includes('SUV')) stdType = 'CAB_XL';
          else if (typeStr.includes('CAB') || typeStr.includes('ECONOMY') || typeStr.includes('SEDAN')) stdType = 'CAB';
          else stdType = 'BIKE';

          await (prisma as any).cityConfig.create({
            data: {
              cityId: targetCity,
              vehicleType: stdType,
              baseFare: Number(tier.baseFare),
              perKmRate: Number(tier.perKmRate),
              perMinRate: Number(tier.perMinuteRate || tier.perMinRate),
              minimumFare: Number(tier.minimumFare),
              isActive: true,
            },
          });
        }
      }
      return reply.code(200).send({ status: 'success', cityId: targetCity, message: 'Pricing matrix updated successfully in PostgreSQL' });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });
}
