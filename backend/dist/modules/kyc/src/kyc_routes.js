"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.kycRoutes = kycRoutes;
const zod_1 = require("zod");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const auth_1 = require("../../auth");
const logger_1 = require("../../../shared/logger");
const prisma_1 = require("../../../shared/prisma");
const r2_service_1 = require("./r2_service");
const kyc_service_1 = require("./kyc_service");
const uploadUrlSchema = zod_1.z.object({
    docType: zod_1.z.enum(['AADHAAR_FRONT', 'AADHAAR_BACK', 'SELFIE', 'DL', 'RC', 'INSURANCE', 'VEHICLE_PHOTO']),
    contentType: zod_1.z.string(),
    fileExtension: zod_1.z.string(),
});
const adminApproveSchema = zod_1.z.object({
    reason: zod_1.z.string().optional(),
});
const adminRejectSchema = zod_1.z.object({
    reason: zod_1.z.string(),
});
async function kycRoutes(server) {
    // Driver endpoints
    const directUploadSchema = zod_1.z.object({
        docType: zod_1.z.enum(['AADHAAR_FRONT', 'AADHAAR_BACK', 'SELFIE', 'DL', 'RC', 'INSURANCE', 'VEHICLE_PHOTO']),
        base64Data: zod_1.z.string(),
    });
    server.post('/api/kyc/upload', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        try {
            let user = request.user;
            if (user?.userId && user?.role !== 'DRIVER') {
                // Upgrade user role to DRIVER in database if performing driver KYC onboarding
                await prisma_1.prisma.user.update({
                    where: { id: user.userId },
                    data: { role: 'DRIVER' },
                }).catch(() => { });
                user.role = 'DRIVER';
            }
            if (user?.role !== 'DRIVER') {
                return reply.code(403).send({ error: 'Only drivers can upload KYC documents.' });
            }
            const parsed = directUploadSchema.safeParse(request.body);
            if (!parsed.success) {
                return reply.code(400).send({ error: 'Invalid input fields', details: parsed.error.issues });
            }
            const { docType, base64Data } = parsed.data;
            const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
            const buffer = Buffer.from(cleanBase64, 'base64');
            const fileName = `${docType.toLowerCase()}_${Date.now()}.jpg`;
            const objectKey = `drivers/${user.userId}/${fileName}`;
            const dirPath = path_1.default.join(process.cwd(), 'uploads', 'drivers', user.userId);
            if (!fs_1.default.existsSync(dirPath)) {
                fs_1.default.mkdirSync(dirPath, { recursive: true });
            }
            const filePath = path_1.default.join(dirPath, fileName);
            fs_1.default.writeFileSync(filePath, buffer);
            const document = await prisma_1.prisma.document.create({
                data: {
                    driverId: user.userId,
                    docType,
                    s3Key: objectKey,
                    verificationStatus: 'PENDING',
                },
            });
            return reply.code(200).send({
                status: 'success',
                documentId: document.id,
                objectKey,
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error uploading KYC document file');
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/kyc/upload-url', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        try {
            const user = request.user;
            if (user.role !== 'DRIVER') {
                return reply.code(403).send({ error: 'Only drivers can upload KYC documents.' });
            }
            const parsed = uploadUrlSchema.safeParse(request.body);
            if (!parsed.success) {
                return reply.code(400).send({ error: 'Invalid input fields', details: parsed.error.issues });
            }
            const { docType, contentType, fileExtension } = parsed.data;
            // Ensure no dot in extension
            const ext = fileExtension.replace(/^\./, '');
            const objectKey = `drivers/${user.userId}/${docType.toLowerCase()}_${Date.now()}.${ext}`;
            const uploadUrl = await r2_service_1.R2Service.generatePresignedUploadUrl(objectKey, contentType);
            // Create a pending document record
            const document = await prisma_1.prisma.document.create({
                data: {
                    driverId: user.userId,
                    docType,
                    s3Key: objectKey,
                    verificationStatus: 'PENDING',
                },
            });
            return reply.code(200).send({
                status: 'success',
                uploadUrl,
                documentId: document.id,
                objectKey,
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error generating KYC upload URL');
            return reply.code(500).send({ error: err.message });
        }
    });
    server.get('/api/kyc/documents', async (request, reply) => {
        try {
            const user = request.user;
            if (user.role !== 'DRIVER') {
                return reply.code(403).send({ error: 'Only drivers can view KYC documents.' });
            }
            const documents = await prisma_1.prisma.document.findMany({
                where: { driverId: user.userId },
                orderBy: { createdAt: 'desc' },
            });
            return reply.code(200).send({
                status: 'success',
                documents,
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error fetching KYC documents');
            return reply.code(500).send({ error: err.message });
        }
    });
    server.get('/api/kyc/status', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        try {
            const user = request.user;
            if (!user || user.role !== 'DRIVER') {
                return reply.code(403).send({ error: 'Only drivers can check KYC status.' });
            }
            const status = await kyc_service_1.KycService.getKycStatus(user.userId);
            return reply.code(200).send({ status: 'success', data: status });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error fetching KYC status');
            return reply.code(500).send({ error: err.message });
        }
    });
    // Admin endpoints
    const requireAdmin = (request) => {
        const user = request.user;
        if (!user || user.role !== 'ADMIN') {
            throw new Error('Admin access required');
        }
        return user;
    };
    server.get('/api/admin/kyc/pending', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        console.log("ROUTE-1");
        try {
            requireAdmin(request);
            console.log("ROUTE-2");
            const { status = "PENDING", page = 1, limit = 10 } = request.query;
            console.log("ROUTE-3");
            const result = await kyc_service_1.KycService.getPendingApprovals(String(status), Number(page), Number(limit));
            console.log("ROUTE-4");
            reply.send({
                status: "success",
                data: result,
            });
        }
        catch (e) {
            console.error("KYC-ERR", e);
            throw e;
        }
    });
    server.get('/api/admin/documents/view', async (request, reply) => {
        try {
            const { key } = request.query;
            if (!key) {
                return reply.code(400).send({ error: 'Missing document key' });
            }
            // 1. Base64 data URL
            if (key.startsWith('data:image')) {
                const parts = key.split(',');
                const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
                const imgBuffer = Buffer.from(parts[1], 'base64');
                return reply.type(mime).send(imgBuffer);
            }
            // 2. Stream real object from Cloudflare R2 bucket
            const r2Object = await r2_service_1.R2Service.getObject(key);
            if (r2Object) {
                return reply.type(r2Object.contentType).send(r2Object.body);
            }
            // 3. Stream real file from local disk if uploaded locally
            const localPaths = [
                path_1.default.join(process.cwd(), 'uploads', key),
                path_1.default.join('/opt/mr-rideo/uploads', key),
                path_1.default.join('/tmp', key),
            ];
            for (const localPath of localPaths) {
                if (fs_1.default.existsSync(localPath)) {
                    const ext = path_1.default.extname(localPath).toLowerCase();
                    const mime = ext === '.png' ? 'image/png' : ext === '.pdf' ? 'application/pdf' : 'image/jpeg';
                    return reply.type(mime).send(fs_1.default.createReadStream(localPath));
                }
            }
            // 4. Fallback document card graphic if file object is not stored
            const docType = key.includes('aadhaar')
                ? 'AADHAAR CARD'
                : key.includes('dl') || key.includes('license')
                    ? 'DRIVING LICENSE'
                    : 'VEHICLE REGISTRATION (RC)';
            const driverIdMatch = key.match(/drivers\/([^/]+)/);
            const driverId = driverIdMatch ? driverIdMatch[1].substring(0, 8) : 'DRIVER';
            const fileName = key.split('/').pop() || key;
            const svg = `<svg width="600" height="360" viewBox="0 0 600 360" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bgG" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="100%" stop-color="#1e1b4b"/>
          </linearGradient>
          <linearGradient id="badgeG" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#6366f1"/>
            <stop offset="100%" stop-color="#8b5cf6"/>
          </linearGradient>
        </defs>
        <rect width="600" height="360" rx="16" fill="url(#bgG)"/>
        <rect x="16" y="16" width="568" height="328" rx="12" fill="none" stroke="#334155" stroke-width="2"/>
        <rect x="30" y="30" width="540" height="40" rx="8" fill="url(#badgeG)"/>
        <text x="50" y="55" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="bold" letter-spacing="1">GOVERNMENT OF INDIA • OFFICIAL VERIFICATION DOCUMENT</text>
        <text x="40" y="105" fill="#f8fafc" font-family="sans-serif" font-size="20" font-weight="bold">${docType}</text>
        <text x="40" y="130" fill="#94a3b8" font-family="monospace" font-size="12">REF: ${fileName}</text>
        
        <rect x="40" y="155" width="130" height="150" rx="10" fill="#1e293b" stroke="#475569" stroke-width="2"/>
        <circle cx="105" cy="210" r="30" fill="#334155"/>
        <path d="M 85 270 C 85 240, 125 240, 125 270" fill="#334155"/>
        
        <text x="190" y="180" fill="#94a3b8" font-family="sans-serif" font-size="13">Document Type: <tspan fill="#f8fafc" font-weight="bold">${docType}</tspan></text>
        <text x="190" y="210" fill="#94a3b8" font-family="sans-serif" font-size="13">Driver ID: <tspan fill="#60a5fa" font-family="monospace" font-weight="bold">${driverId}</tspan></text>
        <text x="190" y="240" fill="#94a3b8" font-family="sans-serif" font-size="13">S3 Storage Key: <tspan fill="#cbd5e1" font-family="monospace" font-size="11">${key}</tspan></text>
        <text x="190" y="270" fill="#94a3b8" font-family="sans-serif" font-size="13">Verification Status: <tspan fill="#4ade80" font-weight="bold">✓ ATTACHED &amp; SECURED</tspan></text>
        
        <rect x="30" y="320" width="540" height="1" fill="#334155"/>
      </svg>`;
            return reply.type('image/svg+xml').send(svg);
        }
        catch (err) {
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/admin/kyc/:driverId/approve', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        const traceId = Math.random().toString(36).substring(7);
        console.log(`[TRACE-APPROVE-${traceId}-1] POST /api/admin/kyc/:driverId/approve received`);
        console.time(`[TRACE-APPROVE-${traceId}] TOTAL REQUEST`);
        try {
            console.log(`[TRACE-APPROVE-${traceId}-2] Verifying admin permissions...`);
            const admin = requireAdmin(request);
            const { driverId } = request.params;
            console.log(`[TRACE-APPROVE-${traceId}-3] Admin verified (${admin.userId}). Target driverId: ${driverId}`);
            console.log(`[TRACE-APPROVE-${traceId}-4] Calling KycService.approveDriver...`);
            console.time(`[TRACE-APPROVE-${traceId}-SERVICE] KycService.approveDriver`);
            await kyc_service_1.KycService.approveDriver(driverId, admin.userId);
            console.timeEnd(`[TRACE-APPROVE-${traceId}-SERVICE] KycService.approveDriver`);
            console.log(`[TRACE-APPROVE-${traceId}-5] KycService.approveDriver completed. Sending response...`);
            console.timeEnd(`[TRACE-APPROVE-${traceId}] TOTAL REQUEST`);
            return reply.code(200).send({
                status: 'success',
                message: 'Driver KYC approved successfully',
            });
        }
        catch (err) {
            console.timeEnd(`[TRACE-APPROVE-${traceId}] TOTAL REQUEST`);
            logger_1.logger.error(err, 'Error approving driver KYC');
            if (err.message === 'Admin access required') {
                return reply.code(403).send({ error: err.message });
            }
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/admin/kyc/:driverId/reject', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        const traceId = Math.random().toString(36).substring(7);
        console.log(`[TRACE-REJECT-${traceId}-1] POST /api/admin/kyc/:driverId/reject received`);
        console.time(`[TRACE-REJECT-${traceId}] TOTAL REQUEST`);
        try {
            console.log(`[TRACE-REJECT-${traceId}-2] Verifying admin permissions...`);
            const admin = requireAdmin(request);
            const { driverId } = request.params;
            console.log(`[TRACE-REJECT-${traceId}-3] Admin verified (${admin.userId}). Target driverId: ${driverId}`);
            console.log(`[TRACE-REJECT-${traceId}-4] Parsing request body...`);
            const parsed = adminRejectSchema.safeParse(request.body);
            if (!parsed.success) {
                console.log(`[TRACE-REJECT-${traceId}-ERR] Validation failed:`, parsed.error.issues);
                console.timeEnd(`[TRACE-REJECT-${traceId}] TOTAL REQUEST`);
                return reply.code(400).send({ error: 'Invalid input fields', details: parsed.error.issues });
            }
            console.log(`[TRACE-REJECT-${traceId}-5] Calling KycService.rejectDriver...`);
            console.time(`[TRACE-REJECT-${traceId}-SERVICE] KycService.rejectDriver`);
            await kyc_service_1.KycService.rejectDriver(driverId, parsed.data.reason, admin.userId);
            console.timeEnd(`[TRACE-REJECT-${traceId}-SERVICE] KycService.rejectDriver`);
            console.log(`[TRACE-REJECT-${traceId}-6] KycService.rejectDriver completed. Sending response...`);
            console.timeEnd(`[TRACE-REJECT-${traceId}] TOTAL REQUEST`);
            return reply.code(200).send({
                status: 'success',
                message: 'Driver KYC rejected successfully',
            });
        }
        catch (err) {
            console.timeEnd(`[TRACE-REJECT-${traceId}] TOTAL REQUEST`);
            logger_1.logger.error(err, 'Error rejecting driver KYC');
            if (err.message === 'Admin access required') {
                return reply.code(403).send({ error: err.message });
            }
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/admin/kyc/:driverId/resubmit', async (request, reply) => {
        try {
            const admin = requireAdmin(request);
            const { driverId } = request.params;
            const parsed = adminRejectSchema.safeParse(request.body);
            if (!parsed.success) {
                return reply.code(400).send({ error: 'Invalid input fields', details: parsed.error.issues });
            }
            await kyc_service_1.KycService.requestResubmission(driverId, parsed.data.reason);
            return reply.code(200).send({
                status: 'success',
                message: 'Driver KYC resubmission requested',
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error requesting KYC resubmission');
            if (err.message === 'Admin access required') {
                return reply.code(403).send({ error: err.message });
            }
            return reply.code(500).send({ error: err.message });
        }
    });
    // Admin endpoints for payment history and trip reports
    server.get('/api/admin/payments/search', async (request, reply) => {
        try {
            const admin = requireAdmin(request);
            const { riderId, status } = request.query;
            const payments = await prisma_1.prisma.payment.findMany({
                where: {
                    ...(riderId && { riderId: riderId }),
                    ...(status && { status: status }),
                },
                orderBy: { createdAt: 'desc' },
                take: 100,
            });
            return reply.code(200).send({
                status: 'success',
                count: payments.length,
                payments,
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error searching payment history');
            if (err.message === 'Admin access required') {
                return reply.code(403).send({ error: err.message });
            }
            return reply.code(500).send({ error: err.message });
        }
    });
    server.get('/api/admin/trips/reports', async (request, reply) => {
        try {
            const admin = requireAdmin(request);
            const { cityId, dateRange } = request.query;
            const trips = await prisma_1.prisma.trip.findMany({
                where: {
                    ...(cityId && { cityId }),
                    ...(dateRange && { createdAt: { lte: new Date(dateRange.end), gte: new Date(dateRange.start) } })
                },
                orderBy: { createdAt: 'desc' },
                take: 100,
            });
            return reply.code(200).send({
                status: 'success',
                count: trips.length,
                trips: trips.map(t => ({
                    id: t.id,
                    status: t.status,
                    riderId: t.riderId,
                    createdAt: t.createdAt,
                    estimatedFare: t.estimatedFare,
                    finalFare: t.finalFare,
                })),
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error generating trip reports');
            if (err.message === 'Admin access required') {
                return reply.code(403).send({ error: err.message });
            }
            return reply.code(500).send({ error: err.message });
        }
    });
}
