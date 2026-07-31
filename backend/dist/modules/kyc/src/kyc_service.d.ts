export declare class KycService {
    static submitDocument(driverId: string, docType: string, s3Key: string): Promise<void>;
    static getKycStatus(driverId: string): Promise<{
        status: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
        documents: Array<{
            id: string;
            type: string;
            status: string;
            s3Key: string;
        }>;
    }>;
    static approveDriver(driverId: string, approvedBy: string): Promise<void>;
    static rejectDriver(driverId: string, reason: string, approvedBy: string): Promise<void>;
    static requestResubmission(driverId: string, reason: string): Promise<void>;
    static getPendingApprovals(status?: string, page?: number, limit?: number): Promise<{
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
    }>;
}
