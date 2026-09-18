export interface PolicySection {
  id: string;
  title: string;
  lastUpdated: string;
  summary: string;
  content: {
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }[];
}

export const COMPANY_INFO = {
  legalName: 'DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED',
  brandName: 'Mr. Rideo',
  cin: 'U72900UP2023PTC187421',
  supportEmail: 'mr.rideo.india@gmail.com',
  grievanceEmail: 'mr.rideo.india@gmail.com',
  phone: '+91 98731 60572',
  hours: '24 hours a day, 7 days a week',
  address: {
    line1: 'Door to Destination Technologies Private Limited',
    line2: 'Sector 62, Noida, Gautam Buddha Nagar',
    city: 'Noida',
    state: 'Uttar Pradesh',
    pincode: '201309',
    country: 'India',
  },
  grievanceOfficer: {
    name: 'Grievance Officer',
    designation: 'Head of Customer Trust & Compliance',
    email: 'mr.rideo.india@gmail.com',
    turnaround: '24-hour acknowledgement, resolution within 15 days',
  },
};

export const FARES = [
  {
    category: 'Mr. Rideo Auto',
    type: 'auto',
    icon: 'Auto',
    tagline: 'Quick & economical 3-wheeler daily rides',
    baseFare: '₹30 (first 1.5 km)',
    perKm: '₹12 / km',
    waitingCharge: '₹1.00 / min (after 3 mins free wait)',
    features: ['Metered / transparent upfront rates', 'Zero haggling or cancellation surprises', 'Beat local traffic easily'],
    popular: true,
  },
  {
    category: 'Mr. Rideo Cab (Economy)',
    type: 'cab',
    icon: 'Car',
    tagline: 'Comfortable air-conditioned Hatchbacks & Compact Sedans',
    baseFare: '₹50 (first 2 km)',
    perKm: '₹14 - ₹16 / km',
    waitingCharge: '₹1.50 / min (after 3 mins free wait)',
    features: ['AC included', 'Boot space for luggage', '100% verified commercial drivers'],
    popular: false,
  },
  {
    category: 'Mr. Rideo Cab (Sedan / Premium)',
    type: 'cab_premium',
    icon: 'Car',
    tagline: 'Spacious Sedans for business & airport travel',
    baseFare: '₹70 (first 2 km)',
    perKm: '₹18 - ₹20 / km',
    waitingCharge: '₹2.00 / min (after 3 mins free wait)',
    features: ['Top-rated drivers', 'Maximum legroom & comfort', 'Seamless highway & airport rides'],
    popular: false,
  },
  {
    category: 'Mr. Rideo Moto (Bike Taxi)',
    type: 'moto',
    icon: 'Bike',
    tagline: 'Fastest single-passenger mobility across town',
    baseFare: '₹20 (first 1.5 km)',
    perKm: '₹8 / km',
    waitingCharge: '₹1.00 / min (after 2 mins free wait)',
    features: ['Sanitized helmets provided', 'Cheapest way to commute', 'Zip through heavy peak hour jams'],
    popular: false,
  },
];

export const TERMS_AND_CONDITIONS: PolicySection = {
  id: 'terms',
  title: 'Terms & Conditions of Service',
  lastUpdated: 'September 18, 2026',
  summary:
    'These Terms of Service constitute a legally binding agreement between you ("User", "Rider", or "Driver-Partner") and DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED governing your use of the Mr. Rideo mobile application, website, and ride aggregation platform.',
  content: [
    {
      heading: '1. Company Details & Platform Overview',
      paragraphs: [
        'Mr. Rideo is owned and operated by DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED, a company incorporated under the Companies Act, 2013 with registered office at Sector 62, Noida, Uttar Pradesh 201309, India ("Company", "Mr. Rideo", "we", "us", or "our").',
        'Mr. Rideo operates as a digital technology intermediary and aggregator under Section 79 of the Information Technology Act, 2000 and the Motor Vehicle Aggregator Guidelines, 2020. The platform connects commuters ("Riders") with independent third-party commercial transportation providers ("Driver-Partners"). Mr. Rideo does not itself own vehicles or operate passenger transport services.',
      ],
    },
    {
      heading: '2. User Eligibility & Account Registration',
      paragraphs: [
        'To use Mr. Rideo, you must be at least 18 years of age and legally competent to enter into contracts under the Indian Contract Act, 1872.',
        'Users must provide an authentic mobile phone number verified via One-Time Password (OTP). You agree to provide accurate, current, and complete details and update them whenever necessary. You are responsible for all activities occurring under your account.',
      ],
    },
    {
      heading: '3. Booking, Dispatch & Trip Acceptance',
      paragraphs: [
        'When you submit a trip request via the Mr. Rideo app or web portal, our dispatch algorithm searches for available nearby Driver-Partners. A trip is confirmed only once an individual Driver-Partner accepts the dispatch request and a unique One-Time Password (OTP) is generated for ride commencement.',
        'The Driver-Partner must verify the OTP before starting the trip. Mr. Rideo reserves the right to decline or cancel a booking in the event of fraud, safety concerns, or driver unavailability.',
      ],
    },
    {
      heading: '4. Fares, Payments & RBI Compliance',
      paragraphs: [
        'All fares displayed before trip confirmation are transparent estimates computed from base fare, distance (km), estimated duration, tolls, and applicable statutory taxes including GST.',
        'Payment may be settled via Cash directly to the Driver-Partner or via digital electronic channels including Unified Payments Interface (UPI) dynamic QR code, Debit Cards, Credit Cards, or Net Banking processed through our Reserve Bank of India (RBI) authorized payment aggregator partner (Razorpay).',
        'Under RBI tokenization directives, Mr. Rideo does not store your raw card numbers, CVVs, or bank net banking credentials on its servers. All payment flows adhere strictly to PCI-DSS Level 1 security standards.',
      ],
    },
    {
      heading: '5. Independent Contractor Relationship',
      paragraphs: [
        'Driver-Partners are independent third-party contractors and are not employees, agents, or joint-venturers of Door to Destination Technologies Private Limited.',
        'Each Driver-Partner is solely responsible for maintaining valid commercial driver licenses, vehicle registration certificates (RC), commercial insurance coverage, pollution under control (PUC) certificates, and fitness certificates as required by the Motor Vehicles Act, 1988.',
      ],
    },
    {
      heading: '6. User Conduct, Safety & Zero Tolerance',
      paragraphs: [
        'Users agree to behave with respect and courtesy towards Driver-Partners and fellow passengers. Intoxication, physical abuse, verbal harassment, dangerous behavior, carrying illicit goods, or causing vehicle damage will result in immediate permanent account termination and referral to law enforcement agencies.',
        'Mr. Rideo provides an in-app SOS emergency feature and live location sharing with designated contacts for passenger and driver safety.',
      ],
    },
    {
      heading: '7. Limitation of Liability',
      paragraphs: [
        'To the maximum extent permitted by applicable Indian law, Door to Destination Technologies Private Limited shall not be liable for indirect, incidental, special, exemplary, punitive, or consequential damages arising out of or related to transportation services arranged via the platform.',
        'In no event shall our total aggregate liability for all claims arising out of any trip exceed the total fare paid by the user for the specific trip in dispute.',
      ],
    },
    {
      heading: '8. Governing Law & Jurisdiction',
      paragraphs: [
        'These Terms and Conditions are governed by and construed in accordance with the laws of the Republic of India. Any disputes, claims, or controversies arising out of or in connection with these Terms shall be subject to the exclusive jurisdiction of the competent courts in Gautam Buddha Nagar (Noida) / New Delhi, India.',
      ],
    },
  ],
};

export const PRIVACY_POLICY: PolicySection = {
  id: 'privacy',
  title: 'Privacy Policy',
  lastUpdated: 'September 18, 2026',
  summary:
    'DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED ("Mr. Rideo") is committed to protecting your privacy and personal data in accordance with the Digital Personal Data Protection Act, 2023 (DPDP) and the Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011.',
  content: [
    {
      heading: '1. Information We Collect',
      paragraphs: [
        'We collect information you provide directly, telemetry data generated during platform use, and information from third-party partners as described below:',
      ],
      bullets: [
        'Profile Information: Name, verified mobile phone number, email address, and profile photo.',
        'Precise Geolocation Data: With your explicit permission, we collect precise real-time GPS location from your mobile device while the Mr. Rideo app is in foreground and background during an active trip. This telemetry is strictly necessary for route navigation, pickup accuracy, live ride tracking, driver safety, and fare calculation.',
        'Driver-Partner Verification Data: Driving License, Aadhaar KYC verification, PAN card, Vehicle Registration Certificate (RC), Commercial Vehicle Insurance, and bank account/UPI details for payout settlements.',
        'Device & Network Data: Device hardware model, operating system version, unique device identifiers, IP address, and push notification tokens (Firebase Cloud Messaging).',
        'Transaction Metadata: Payment transaction IDs, amounts, payment timestamps, and payment statuses (Success, Pending, Failed). We do NOT store card CVVs or net banking credentials.',
      ],
    },
    {
      heading: '2. Purpose of Data Processing',
      paragraphs: [
        'Your personal and location data is processed exclusively for legitimate operational purposes:',
      ],
      bullets: [
        'Matching riders with the nearest available Driver-Partner.',
        'Displaying live GPS vehicle tracking to riders and designated emergency contacts.',
        'Computing accurate fare estimates based on actual route distance and duration.',
        'Facilitating seamless contactless UPI payments via dynamic QR generation.',
        'Investigating safety incidents, processing refunds, and resolving customer support inquiries.',
        'Complying with statutory reporting requirements under the Motor Vehicle Aggregator Guidelines.',
      ],
    },
    {
      heading: '3. Data Sharing & Third-Party Disclosure',
      paragraphs: [
        'We do not sell, rent, or trade your personal data to third parties for commercial advertising. We disclose necessary data only under the following lawful conditions:',
      ],
      bullets: [
        'With Driver-Partners: We share rider pickup name, pickup GPS coordinates, and masked phone numbers to enable ride fulfillment.',
        'With Payment Aggregators: We share transaction amounts and order IDs with RBI-authorized payment aggregators (Razorpay Software Private Limited) to process secure online payments.',
        'With Emergency Services & Law Enforcement: In case of an SOS trigger or valid court order / legal process issued by Indian judicial authorities.',
      ],
    },
    {
      heading: '4. Data Security & Storage Standards',
      paragraphs: [
        'All data in transit is encrypted using Transport Layer Security (TLS 1.3/HTTPS). Authoritative data at rest is stored in secure, enterprise-grade cloud databases with strict role-based access control and continuous automated auditing.',
        'Location telemetry is processed in ephemeral memory and discarded after trip completion and dispute resolution windows expire.',
      ],
    },
    {
      heading: '5. User Rights & Account Deletion',
      paragraphs: [
        'You have the right to review, update, or request the deletion of your personal data at any time.',
        'To request permanent account and data deletion, send an email to mr.rideo.india@gmail.com with your registered mobile phone number. Account deletion requests are processed within 7 business days, subject to legal record retention requirements (e.g. tax and invoice records required by Indian law).',
      ],
    },
    {
      heading: '6. Grievance Officer Contact',
      paragraphs: [
        'In accordance with Rule 3(2) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, the contact details of the Grievance Officer are:',
        'Name: Grievance Officer | Door to Destination Technologies Private Limited',
        'Address: Sector 62, Noida, Uttar Pradesh - 201309, India',
        'Email: mr.rideo.india@gmail.com',
        'Turnaround Time: Acknowledgement within 24 hours; resolution within 15 days.',
      ],
    },
  ],
};

export const REFUND_POLICY: PolicySection = {
  id: 'refund',
  title: 'Cancellation & Refund Policy',
  lastUpdated: 'September 18, 2026',
  summary:
    'DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED ("Mr. Rideo") believes in transparent, fair pricing and customer satisfaction. This Cancellation & Refund Policy outlines the terms under which rides can be cancelled and how refunds are issued.',
  content: [
    {
      heading: '1. Rider Cancellation Policy',
      paragraphs: [
        'Riders may cancel a booking at any time via the Mr. Rideo mobile app or web interface. To protect both riders and driver-partners, cancellation charges apply as follows:',
      ],
      bullets: [
        'Free Cancellation Window: You can cancel your ride FREE OF CHARGE within 3 minutes of a driver accepting your booking, provided the driver has not yet reached the pickup location.',
        'Cancellation Fee: A standard fee of ₹25 (Auto/Moto) or ₹50 (Cab) applies if you cancel after 3 minutes of driver assignment, or if the driver has already arrived at your pickup location.',
        'Driver Delay Exemption: If the assigned driver is delayed by more than 10 minutes past the original Estimated Time of Arrival (ETA), NO cancellation fee will be charged even if you cancel.',
        'Rider No-Show: If the driver arrives at your pickup point and waits for more than 5 minutes without contact or boarding, the driver may cancel the trip, and a standard cancellation fee will be charged to your account.',
      ],
    },
    {
      heading: '2. Driver-Partner Cancellation Policy',
      paragraphs: [
        'Driver-Partners are expected to fulfill all accepted ride requests. In the rare event a driver cancels due to vehicle breakdown or emergency, the system immediately reassigns the trip to the next nearest driver at no additional charge to the rider.',
        'Drivers with recurring, unjustified cancellations are subject to algorithmic penalties and account review.',
      ],
    },
    {
      heading: '3. Refund Scenarios & Eligibility',
      paragraphs: [
        'Riders are eligible for an immediate, full refund under the following verified circumstances:',
      ],
      bullets: [
        'Technical Glitch / Duplicate Deduction: If your bank account or UPI was debited multiple times for a single trip, or charged for an unconfirmed trip.',
        'Unjustified Cancellation Fee: If a cancellation fee was levied due to GPS inaccuracy, driver delay, or driver refusing the ride.',
        'Incomplete / Failed Trip: If the vehicle experienced mechanical failure en route and the ride could not be completed, and you were charged upfront.',
        'Significant Overcharging: If a fare discrepancy occurred due to route calculation errors or system anomaly.',
      ],
    },
    {
      heading: '4. Refund Process & Turnaround Time (RBI Mandate)',
      paragraphs: [
        'Review & Approval SLA: All refund and dispute claims submitted via the in-app support desk or emailed to mr.rideo.india@gmail.com are audited and resolved by our support team within 24 to 48 hours.',
        'Original Payment Source Reversal: Once approved, refunds are initiated immediately and credited directly back to the original source account (UPI VPA, Debit Card, Credit Card, or Net Banking) through our authorized payment aggregator partner (Razorpay).',
        'Credit Timeline: The refunded amount will reflect in your bank or UPI account within 5 to 7 business days, depending on your issuing bank’s clearing schedule.',
        'No Hidden Charges: Zero deduction or convenience fee is retained on legitimate refunds. The full approved amount is returned.',
      ],
    },
    {
      heading: '5. Raising a Refund Request',
      paragraphs: [
        'To request a refund, follow these simple steps:',
        '1. Open the Mr. Rideo app, navigate to "Ride History", select the trip in question, and tap "Help / Report Issue".',
        '2. Or email mr.rideo.india@gmail.com with your registered mobile phone number, Trip ID, and screenshot of the payment debit.',
        'Our customer support team will investigate your request and issue a resolution within 24 hours.',
      ],
    },
  ],
};

export const CONTACT_POLICY: PolicySection = {
  id: 'contact',
  title: 'Contact Us & Grievance Redressal',
  lastUpdated: 'September 18, 2026',
  summary:
    'We are here to assist you 24/7. Get in touch with our customer support team or designated grievance officer.',
  content: [
    {
      heading: '1. Registered Corporate Office',
      paragraphs: [
        'DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED',
        'Sector 62, Noida, Gautam Buddha Nagar, Uttar Pradesh - 201309, India.',
        'CIN: U72900UP2023PTC187421',
        'Brand Name: Mr. Rideo',
      ],
    },
    {
      heading: '2. Customer Helpline & Email',
      paragraphs: [
        'Customer Support Email: mr.rideo.india@gmail.com',
        'Customer Helpline: +91 98731 60572',
        'Operating Hours: 24 hours a day, 7 days a week, 365 days a year',
        'In-App Support: Available directly from the "Help & Support" menu in the Mr. Rideo Rider and Driver mobile applications.',
      ],
    },
    {
      heading: '3. Grievance Redressal Mechanism',
      paragraphs: [
        'In accordance with the Information Technology Act, 2000 and the Consumer Protection (E-Commerce) Rules, 2020, you may contact our designated Grievance Officer for escalated issues, privacy concerns, or unresolved payment disputes:',
        'Name: Grievance Redressal Officer',
        'Email: mr.rideo.india@gmail.com (Subject: Attention: Grievance Officer)',
        'Postal Address: Door to Destination Technologies Private Limited, Sector 62, Noida, UP 201309.',
        'Acknowledgement: Within 24 hours of receipt of grievance.',
        'Resolution: Redressal within 15 working days.',
      ],
    },
  ],
};

export const PRICING_POLICY: PolicySection = {
  id: 'pricing',
  title: 'Pricing & Fare Policy',
  lastUpdated: 'September 18, 2026',
  summary:
    'Transparent, upfront, and fair fare calculation for every ride. No hidden fees or unexpected post-ride surcharges.',
  content: [
    {
      heading: '1. Upfront Fare Transparency',
      paragraphs: [
        'At Mr. Rideo, the fare estimate you see before booking is the fare you pay, subject only to actual route changes or extended waiting time requested by the passenger.',
        'Our pricing algorithm complies with the Motor Vehicle Aggregator Guidelines, ensuring equitable earnings for Driver-Partners and affordable rides for commuters.',
      ],
    },
    {
      heading: '2. Fare Components',
      paragraphs: [
        'Every ride fare consists of the following transparent components:',
      ],
      bullets: [
        'Base Fare: Fixed starting rate covering the initial pickup and first 1.5 km to 2 km.',
        'Distance Fare: Calculated per kilometer of the journey taken.',
        'Waiting Time Charge: Nominal per-minute charge levied only after the initial complimentary 3-minute wait period has lapsed.',
        'Toll Taxes & Parking: Any municipal toll bridge charges or parking fees encountered on the trip are payable by the rider at actual cost.',
        'Goods & Services Tax (GST): Charged as per the Government of India tax rules under Section 9(5) of the CGST Act, 2017.',
      ],
    },
    {
      heading: '3. Contactless Dynamic UPI Payments',
      paragraphs: [
        'When your trip concludes, the driver’s smartphone screen displays an authentic, NPCI-standard UPI QR code tailored specifically to your trip fare and registered to DOOR TO DESTINATION TECHNOLOGIES PRIVATE LIMITED.',
        'You can scan this QR code with any UPI app (Google Pay, PhonePe, Paytm, BHIM, Cred, or your bank app) to settle the exact fare instantly without handling cash or waiting for change.',
      ],
    },
  ],
};
