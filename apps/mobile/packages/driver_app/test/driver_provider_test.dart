import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared/shared.dart';
import 'package:driver_app/providers/driver_state_providers.dart';

void main() {
  group('DriverStateNotifier Tests', () {
    late DriverStateNotifier notifier;

    setUp(() {
      WidgetsFlutterBinding.ensureInitialized();
      DriverRideStateStore.instance.clear();
      notifier = DriverStateNotifier();
    });

    test('Initial state is correct', () {
      expect(notifier.state.dutyStatus, DriverDutyStatus.offline);
      expect(notifier.state.kycStatus, KycStatus.notStarted);
      expect(notifier.state.driverLat, 0.0);
      expect(notifier.state.driverLng, 0.0);
      expect(notifier.state.earnings, 0.0);
      expect(notifier.state.tripsCompletedCount, 0);
    });

    test('KYC flow transitions state correctly', () {
      notifier.setVehicleDetails(
        name: "Vikram",
        type: "cab",
        make: "Maruti",
        model: "Swift",
        number: "UP32-AB-9999",
      );
      expect(notifier.state.vehicleMake, "Maruti");
      expect(notifier.state.vehicleModel, "Swift");
      expect(notifier.state.vehicleNumber, "UP32-AB-9999");
      expect(notifier.state.kycStatus, KycStatus.docsPending);

      notifier.submitKycDocuments();
      expect(notifier.state.kycStatus, KycStatus.underReview);

      notifier.approveKyc();
      expect(notifier.state.kycStatus, KycStatus.approved);

      notifier.updateUpiId("driver@upi");
      expect(notifier.state.upiId, "driver@upi");
    });

    test('Ingest incoming request via DriverRideSyncManager', () async {
      final event = NormalizedDriverEvent(
        tripId: 'trip_101',
        rideVersion: BigInt.from(1),
        dutyStatus: DriverDutyStatus.incomingRequest,
        backendState: 'OFFERED',
        riderName: 'Anubhav Tripathi',
        riderPhone: '+919999999999',
        pickupAddress: 'India Gate',
        dropoffAddress: 'Connaught Place',
        price: 350.0,
        otp: '4820',
        timestamp: DateTime.now(),
        eventType: 'incoming_dispatch',
      );

      DriverRideSyncManager.instance.ingestLifecycleEvent(event, source: 'TEST');

      expect(notifier.state.dutyStatus, DriverDutyStatus.incomingRequest);
      expect(notifier.state.riderName, "Anubhav Tripathi");
      expect(notifier.state.price, 350.0);
      expect(notifier.state.otp, "4820");

      await notifier.declineRide();
      expect(notifier.state.dutyStatus, DriverDutyStatus.online);
    });

    test('StateNotifier reacts to DriverRideSyncManager transitions', () async {
      // 1. Initial offer (V1)
      final v1 = NormalizedDriverEvent(
        tripId: 'trip_101',
        rideVersion: BigInt.from(1),
        dutyStatus: DriverDutyStatus.incomingRequest,
        backendState: 'OFFERED',
        riderName: 'Anubhav Tripathi',
        price: 350.0,
        otp: '4820',
        timestamp: DateTime.now(),
        eventType: 'incoming_dispatch',
      );
      DriverRideSyncManager.instance.ingestLifecycleEvent(v1, source: 'TEST');
      expect(notifier.state.dutyStatus, DriverDutyStatus.incomingRequest);

      // 2. Accept transition (V2 ASSIGNED)
      final v2 = NormalizedDriverEvent(
        tripId: 'trip_101',
        rideVersion: BigInt.from(2),
        dutyStatus: DriverDutyStatus.arrivingToPickup,
        backendState: 'ASSIGNED',
        riderName: 'Anubhav Tripathi',
        price: 350.0,
        otp: '4820',
        timestamp: DateTime.now(),
        eventType: 'driver_matched',
      );
      DriverRideSyncManager.instance.ingestLifecycleEvent(v2, source: 'TEST');
      expect(notifier.state.dutyStatus, DriverDutyStatus.arrivingToPickup);

      // 3. Arrive transition (V3 ARRIVED)
      final v3 = NormalizedDriverEvent(
        tripId: 'trip_101',
        rideVersion: BigInt.from(3),
        dutyStatus: DriverDutyStatus.arrivedAtPickup,
        backendState: 'ARRIVED',
        timestamp: DateTime.now(),
        eventType: 'driver_arrived',
      );
      DriverRideSyncManager.instance.ingestLifecycleEvent(v3, source: 'TEST');
      expect(notifier.state.dutyStatus, DriverDutyStatus.arrivedAtPickup);

      // 4. Start trip transition (V4 IN_PROGRESS)
      final v4 = NormalizedDriverEvent(
        tripId: 'trip_101',
        rideVersion: BigInt.from(4),
        dutyStatus: DriverDutyStatus.tripInProgress,
        backendState: 'IN_PROGRESS',
        timestamp: DateTime.now(),
        eventType: 'ride_started',
      );
      DriverRideSyncManager.instance.ingestLifecycleEvent(v4, source: 'TEST');
      expect(notifier.state.dutyStatus, DriverDutyStatus.tripInProgress);

      // 5. Complete trip transition (V5 COMPLETED)
      final v5 = NormalizedDriverEvent(
        tripId: 'trip_101',
        rideVersion: BigInt.from(5),
        dutyStatus: DriverDutyStatus.tripCompleted,
        backendState: 'COMPLETED',
        price: 350.0,
        timestamp: DateTime.now(),
        eventType: 'ride_completed',
      );
      DriverRideSyncManager.instance.ingestLifecycleEvent(v5, source: 'TEST');
      expect(notifier.state.dutyStatus, DriverDutyStatus.tripCompleted);
    });
  });
}
