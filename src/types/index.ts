export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'ILS' | 'JPY' | 'AUD' | 'CAD' | 'CHF';

export interface ExchangeRate {
  code: CurrencyCode;
  symbol: string;
  name: string;
  rateAgainstUSD: number; // 1 USD = X in this currency
}

export interface FxAutoUpdateSettings {
  enabled: boolean;
  scheduleHourIsrael: number; // Default 9 (09:00 Asia/Jerusalem)
  lastSyncedIsraelDate?: string; // YYYY-MM-DD in Asia/Jerusalem
  lastSyncedAt?: string; // ISO timestamp
  lastRate?: number; // Last synced USD -> ILS rate
  source?: string; // e.g. "Google Finance (USD-ILS)"
  lastError?: string;
}

export type TripStatus =
  | 'Draft'
  | 'Proposed'
  | 'Confirmed'
  | 'In Progress'
  | 'completed but not cost reconciled'
  | 'completed and reconciled'
  | 'Cancelled';

export interface HotelInfo {
  id: string;
  name: string;
  city: string;
  country: string;
  address: string;
  starRating: number;
  imageUrl: string;
  galleryUrls: string[];
  description: string;
  roomType: string;
  boardBasis: 'Room Only' | 'Bed & Breakfast' | 'Half Board' | 'Full Board' | 'All Inclusive';
  amenities: string[];
  checkInTime: string;
  checkOutTime: string;
  confirmationRef?: string;
  conciergeNotes?: string;
  contactPhone: string;
  websiteUrl?: string;
  pricePerNight: number;
  currency: CurrencyCode;
  costBasis?: 'global' | 'perPerson';
  ourCost?: number;
}

export type ActivityBookingStatus =
  | 'to be booked'
  | 'booking requested'
  | 'confirmed'
  | 'Unbooked'
  | 'Booking Requested'
  | 'Confirmed';

export interface ItineraryActivity {
  id: string;
  timeSlot: string; // "09:00 - 11:30"
  startTime: string; // "09:00"
  endTime: string; // "11:30"
  title: string;
  description: string;
  location: string;
  supplierId?: string; // Links to supplier (could be lone provider)
  included: boolean;
  costToClient?: number;
  ourCost?: number;
  costBasis?: 'global' | 'perPerson' | 'noCost';
  costEstimate?: number;
  isOptional?: boolean;
  optionalParticipants?: string[]; // Internal operator-only list of participant names who selected this optional activity (never shown on client live link)
  currency: CurrencyCode;
  category?: 'Sightseeing' | 'Dining' | 'Transport' | 'Culture' | 'Leisure' | 'Adventure' | string;
  bookingStatus?: ActivityBookingStatus; // 'to be booked' | 'booking requested' | 'confirmed'
  assignedBookingStaffId?: string; // Specific worker profile assigned to book
  bookingDeadline?: string; // Date or timeframe by which activity should be booked (YYYY-MM-DD)
  bookingTimeframe?: string; // e.g. "Within 48 hours", "By Oct 10"
  followUpDate?: string; // Follow up date when booking requested (YYYY-MM-DD)
  bookingTaskId?: string; // ID of auto-generated employee task
  expenseId?: string; // ID of auto-generated expense
  internalNotes?: string; // Internal notes not seen by the client
  address?: string; // Optional street address for the activity (visible to guide & staff)
  contactPhone?: string; // Optional contact phone number for the activity (visible to guide & staff)
  otherNotes?: string; // Optional additional notes for the activity (visible to guide & staff)
  includeInFeedbackSurvey?: boolean; // When true, included in the anonymous post-tour feedback survey
}

export interface HotelStay {
  id: string;
  hotelId: string;
  hotelName: string;
  checkIn: string;
  checkOut: string;
  roomRatePerNight: number;
  privateRoomRatePerNight?: number;
  currency: CurrencyCode;
  isPrivateRoom?: boolean;
  costBasis?: 'global' | 'perPerson';
  ourCost?: number;
}

export interface PricingBand {
  id?: string;
  minGuests: number;
  maxGuests?: number;
  pricePerGuest: number;
  freePlaces: number;
}

export type ItineraryMealPlan =
  | 'no_meals_provided'
  | 'breakfast_daily'
  | 'breakfast_and_dinner_daily'
  | 'all_meals_daily';

export type DayMealsIncluded =
  | 'no_meals'
  | 'breakfast'
  | 'breakfast_and_dinner'
  | 'all_meals';

export interface ItineraryDay {
  id: string;
  dayNumber: number;
  date: string; // YYYY-MM-DD
  title: string;
  summary: string;
  bannerImage?: string; // Optional small photo banner displayed above/between days on live links
  bannerLabel?: string; // Optional short tag badge on the day banner (e.g. "ARRIVAL", defaults to "DAY 01")
  showBannerOverlay?: boolean; // Whether to overlay the day badge, date & heading on the banner (defaults to true)
  hotelId?: string; // Hotel for this night
  hotelName?: string; // Hotel name entered or designated for this night
  hotelStays?: HotelStay[];
  mealsIncluded?: DayMealsIncluded; // Meals included for this day
  operatorNotes?: string; // Internal operator-only notes for this day (never shown in client live links)
  costBasis?: 'global' | 'perPerson';
  ourCost?: number;
  activities: ItineraryActivity[];
}

export interface PendingHotelAssignment {
  hotelId: string;
  hotelName: string;
  targetDays: ItineraryDay[];
}

export interface TourCrewCostConfig {
  guideDailyCost: number;
  daysWithoutGuide: number;
  driverDailyCost: number;
  daysWithoutDriver: number;
  guideRoomNights: number;
  guideRoomNightlyCost: number;
  driverRoomNights: number;
  driverRoomNightlyCost: number;
}

export interface Itinerary {
  id: string;
  code: string; // e.g. "VOY-2026-081"
  title: string;
  tourName?: string; // Dedicated tour name created when configuring the tour
  clientId: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: TripStatus;
  leadStaffId: string;
  partySize: number;
  pricingMode: 'package' | 'perPerson'; // Added field
  pricingBands?: PricingBand[];
  currency: CurrencyCode;
  totalClientPrice: number;
  depositRequired: number;
  heroImage: string;
  logoUrl?: string; // Particular custom logo or branding badge on this itinerary
  guideSupplierId?: string; // Linked supplier ID for the dedicated tour guide
  guideName?: string; // Dedicated tour guide
  driverName?: string; // Dedicated chauffeur / driver
  overview: string;
  itineraryDescription?: string; // Optional editorial intro shown above Day 1 on live links
  days: ItineraryDay[];
  highlights: string[];
  inclusions: string[];
  exclusions: string[];
  clientNotes?: string;
  generalNotes?: string; // Editable internal general notes for this tour (never shown on client live links)
  mealPlan?: ItineraryMealPlan; // Default meal plan selected at itinerary creation
  hideMealsOnLiveLink?: boolean; // When true, hides the Meals Included section on the client live link
  showHeroTitleAndDates?: boolean; // When false, displays only the full hero banner image without overlaid tour name & dates on the live link
  crewCostConfig?: TourCrewCostConfig; // Tour setup guide/driver daily & room cost parameters
  generalProjectedCosts?: GeneralProjectedCostItem[]; // Whole-tour projected expenses (bus, guide, transfers, etc.)
  freePlaces?: {
    count: number;
    agencyName?: string;
    note?: string;
  };
  hasReviewer?: boolean; // Indicates a designated reviewer is configured (credentials stored separately)
  reviewerSalt?: string; // Public per-itinerary cryptographic salt for server-side scrypt verification
  hasGuideAccess?: boolean; // Indicates a tour guide live-link login is configured (credentials stored separately)
  guideSalt?: string; // Public per-itinerary cryptographic salt for server-side scrypt guide verification
  lastUpdated: string;
}

export interface ItineraryReviewerConfig {
  id: string; // Matches tripId
  tripId: string;
  reviewerEmail: string;
  reviewerSalt: string;
  verifierId: string;
  commentKey: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface ItineraryReviewerVerifier {
  id: string; // 64-char hex scrypt-derived verifier ID
  tripId: string;
  reviewerEmail: string;
  commentKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface ItineraryReviewComment {
  id: string;
  tripId: string;
  scope: 'general' | 'activity';
  dayId?: string;
  dayNumber?: number;
  activityId?: string;
  activityTitle?: string;
  authorType: 'reviewer' | 'staff';
  authorEmail: string;
  authorName: string;
  content: string;
  resolved?: boolean;
  commentKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface ItineraryGuideConfig {
  id: string; // Matches tripId
  tripId: string;
  guideName: string;
  guideEmail: string;
  guideSalt: string;
  verifierId: string;
  accessKey: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface ItineraryGuideVerifier {
  id: string; // 64-char hex scrypt-derived verifier ID
  tripId: string;
  guideName: string;
  guideEmail: string;
  accessKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface SurveyRatedItem {
  itemId: string;
  label: string;
  dayNumber?: number;
  rating: number; // 1 (worst) to 5 (best)
}

export interface ItineraryFeedbackSurveyResponse {
  id: string;
  tripId: string;
  submittedAt: string; // ISO timestamp
  activityRatings: SurveyRatedItem[];
  guideRating?: number; // 1 to 5
  guideName?: string;
  driverRating?: number; // 1 to 5
  driverName?: string;
  hotelRatings: SurveyRatedItem[];
  overallComment?: string;
}

export type ProjectedCostCategory =
  | 'Transport & Fleet'
  | 'Guide / Tour Director'
  | 'Accommodations'
  | 'Security & VIP Handling'
  | 'Catering & Dining'
  | 'Attractions & Permits'
  | 'General Logistics'
  | 'Other';

export interface GeneralProjectedCostItem {
  id: string;
  title: string; // e.g. "Dedicated 50-Seat VIP Coach Bus (entire tour)", "Lead Licensed Guide (7 days)"
  category: ProjectedCostCategory;
  costEstimate: number;
  estimatedAmount?: number;
  assignedDays?: number;
  currency: CurrencyCode;
  supplierId?: string; // Optional linked vendor
  notes?: string;
  createdAt: string;
  costBasis?: 'global' | 'perPerson';
}

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type TaskStatus = 'Todo' | 'In Progress' | 'Review' | 'Completed';

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  department: 'Tour Directing' | 'Logistics & Dispatch' | 'Finance & Invoicing' | 'Supplier Relations' | 'Executive Management';
  skills: string[];
  bio: string;
  email: string;
  phone: string;
  avatar?: string;
  activeLocation?: string;
  // Login & Password Access Control
  username?: string;
  password?: string;
  isApproved?: boolean;
  isAdmin?: boolean;
  lastLogin?: string;
  mustChangePassword?: boolean;
  passwordResetCode?: string;
  passwordResetExpiresAt?: string;
  // Staff Operations & Travel Passport Details
  passportNumber?: string;
  passportCountry?: string;
  passportExpiry?: string;
  // Financial View Permissions: 'full' or 'restricted' (managed strictly by system administrator)
  financialView?: 'full' | 'restricted';
}

export interface Task {
  id: string;
  title: string;
  description: string;
  tripId?: string;
  clientId?: string;
  assignedStaffId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string; // YYYY-MM-DD
  isReminder: boolean;
  reminderTriggerDaysBeforeTrip?: number;
  category: 'Vouchers' | 'Logistics' | 'Payment' | 'Client Care' | 'Supplier' | 'Compliance';
  completedAt?: string;
  staffEmailReminderEnabled?: boolean;
  staffEmailReminderStatus?: 'Scheduled' | 'Sent' | 'Failed' | 'Disabled';
  staffEmailReminderSentAt?: string;
  isSnoozed?: boolean;
  snoozedUntil?: string; // YYYY-MM-DD
  linkedActivityId?: string;
  linkedSupplierInvoiceId?: string;
  linkedMorningReminderId?: string;
  linkedFlightId?: string;
}

export type PaymentStatus = 'Draft' | 'Sent' | 'Partially Paid' | 'Paid' | 'Overdue';

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  date: string;
  amount: number;
  currency: CurrencyCode;
  convertedAmountUSD: number;
  paymentMethod: 'Bank Wire' | 'Credit Card' | 'Stripe' | 'AMEX' | 'Cheque';
  reference: string;
  notes?: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  tripId: string;
  clientId: string;
  issueDate: string;
  dueDate: string;
  currency: CurrencyCode;
  exchangeRateApplied: number; // vs USD
  subtotal: number;
  taxRatePercent: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: PaymentStatus;
  items: InvoiceItem[];
  paymentTerms: string;
  payments: PaymentRecord[];
  isCreditNote?: boolean; // When true, represents a credit note issued to client
  invoiceType?: 'full' | 'part' | 'deposit' | 'balance'; // Whether invoice covers full price, a deposit/part payment, or remaining balance
  partPaymentPercentage?: number; // e.g. 30 for 30% deposit
  parentInvoiceNumber?: string; // Reference to prior part payment invoice(s) for this tour
  totalTourPriceSnapshot?: number; // Snapshot of full tour contracted price
  notes?: string;
}

export type ExpenseCategory =
  | 'Hotel / Lodging'
  | 'Private Guide & Expert'
  | 'Vehicle & Chauffeur'
  | 'Attractions & Permits'
  | 'Meals & Wine'
  | 'Flights / Trains'
  | 'Office & Admin'
  | 'Software & Marketing'
  | 'Insurance & Legal'
  | 'Other';

export interface Expense {
  id: string;
  title: string;
  tripId?: string; // Optional: if undefined, general operational overhead
  supplierId?: string;
  category: ExpenseCategory;
  date: string;
  amount: number;
  currency: CurrencyCode;
  convertedAmountUSD: number;
  paymentStatus: 'Pending' | 'Paid' | 'Reimbursed';
  paymentMethod: 'Company Card' | 'Wire Transfer' | 'Petty Cash' | 'Direct Debit';
  receiptRef?: string;
  isGeneralOverhead: boolean;
  notes?: string;
  createdByStaffId?: string;
  createdByUid?: string;
  createdBy?: string;
  visibleToAll?: boolean;
  linkedCostId?: string;
}

export type OtherIncomeCategory =
  | 'Consulting'
  | 'Agency Retainer'
  | 'Commission'
  | 'Advisory'
  | 'Training & Workshops'
  | 'Other';

export type OtherIncomePaymentStatus = 'Paid' | 'Invoiced / Pending' | 'Received';

export interface OtherIncome {
  id: string;
  title: string;
  sourceType: OtherIncomeCategory;
  clientOrAgencyName: string;
  date: string; // YYYY-MM-DD
  amount: number;
  currency: CurrencyCode;
  paymentStatus: OtherIncomePaymentStatus;
  invoiceReference?: string;
  notes?: string;
  createdAt?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

export interface CommunicationRecord {
  id: string;
  clientId: string;
  staffId: string;
  date: string; // YYYY-MM-DD HH:mm
  type: 'Email' | 'Phone Call' | 'WhatsApp' | 'In-Person Meeting' | 'Trip Debrief';
  subject: string;
  summary: string;
  nextFollowUpDate?: string;
}

export interface InvoiceReminder {
  id: string;
  tripId: string;
  clientId: string;
  reminderText: string;
}

export interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  companyOrFamily?: string;
  vipTier?: 'Standard' | 'Silver VIP' | 'Gold VIP' | 'Platinum VIP' | 'Family Office' | string;
  nationality: string;
  dietaryRestrictions: string[];
  preferences: string[];
  passportExpiry?: string;
  emergencyContact: {
    name: string;
    phone: string;
    relationship: string;
  };
  notes: string;
  createdAt: string;
}

export type SupplierCategory = 'Accommodation' | 'Guide' | 'Transport' | 'Activities & Dining';

export interface Supplier {
  id: string;
  name: string;
  category: SupplierCategory;
  isLoneProvider: boolean; // CRITICAL: If true, cannot be booked simultaneously by another group
  loneProviderType?: 'Exclusive Specialist Guide' | 'Private Yacht Charter' | 'Sole Luxury Van/Chauffeur' | 'Private Villa Host' | 'Bespoke Sommelier';
  city: string;
  country: string;
  contactPerson: string;
  email: string;
  phone: string;
  whatsappNumber: string;
  rating: number;
  notes: string;
}

export type SupplierBookingStatus = 'Requested' | 'Confirmed' | 'Voucher Issued' | 'Paid' | 'Cancelled';

export interface SupplierBooking {
  id: string;
  supplierId: string;
  tripId: string;
  serviceDescription: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  guestsCount: number;
  status: SupplierBookingStatus;
  confirmationNumber?: string;
  voucherNumber?: string;
  cost: number;
  currency: CurrencyCode;
  notes?: string;
  autoRemindersEnabled?: boolean;
  whatsappReminderStatus?: 'Scheduled' | 'Sent' | 'Failed' | 'Disabled';
  whatsappReminderSentAt?: string;
  whatsappReminderSentBy?: string;
  whatsappMessageId?: string;
  whatsappReminderError?: string;
  whatsappLastTestDate?: string;
  whatsappLastTestSentAt?: string;
  emailReminderStatus?: 'Scheduled' | 'Sent' | 'Failed' | 'Disabled';
  emailReminderSentAt?: string;
  sourceActivityId?: string;
  sourceType?: 'activity' | 'general_cost' | 'tour_guide' | 'manual';
  sourceItineraryCode?: string;
}

export interface WhatsAppAutomationSettings {
  id: 'whatsapp_automation';
  enabled: boolean;
  testMode: boolean;
  testPhoneNumber: string;
  sendHourIsrael: number; // 0..23 in Asia/Jerusalem
  templateMode: 'custom_template' | 'hello_world';
  templateName: string;
  templateLang: string;
  lastRunAt?: string;
  lastRunSummary?: string;
  lastRunSentCount?: number;
  lastRunFailedCount?: number;
}

export interface ConflictNotice {
  id: string;
  severity: 'CRITICAL' | 'WARNING';
  type: 'LONE_PROVIDER_DOUBLE_BOOKING' | 'SCHEDULE_OVERLAP' | 'MISSING_ACCOMMODATION';
  title: string;
  description: string;
  tripId1: string;
  tripCode1: string;
  tripId2?: string;
  tripCode2?: string;
  date: string;
  supplierId?: string;
  supplierName?: string;
  resolutionHint: string;
}

export interface SavedDescriptionSnippet {
  id: string;
  keywords: string[];
  title: string;
  category?: string;
  location: string;
  defaultDurationHours: number;
  description: string;
  costEstimate?: number;
  recommendedSupplierId?: string;
}

export interface ActivityCatalogItem {
  id: string;
  name: string;
  description: string;
  durationHours: number; // Length of time in hours (e.g. 2.5)
  category?: string; // Optional activity classification
  location?: string;
  costEstimate?: number;
  currency?: CurrencyCode;
  supplierId?: string;
  included?: boolean;
  keyword?: string; // e.g. "masada", "deadsea", "wine" - typed while holding Shift to auto-insert
}

export type SupplierInvoiceStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Paid' | 'Overdue';

export interface SupplierInvoice {
  id: string;
  invoiceNumber: string; // e.g. "INV-AVI-8821"
  supplierId: string;
  tripId?: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  amount: number;
  currency: CurrencyCode;
  description: string;
  status: SupplierInvoiceStatus;
  isCredit?: boolean; // When true, represents a supplier credit / refund note
  isGeneralOverhead?: boolean; // When true, represents general corporate / administrative overhead instead of a tour
  isAlreadyAccountedForInItinerary?: boolean; // When true, ignore in gross profit calculations
  assignedStaffId?: string;
  createdByStaffId?: string; // ID of the staff user who added the invoice
  createdByUid?: string; // Auth UID of creator
  createdBy?: string; // Name of the creator
  visibleToAll?: boolean; // When true, price is visible even to restricted financial users
  paymentReminderEnabled?: boolean;
  linkedTaskId?: string;
  linkedCostId?: string;
  paidAt?: string;
  paymentMethod?: string;
  notes?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

export interface ApprovedTeamMember {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: 'admin' | 'staff';
  financialView?: 'full' | 'restricted';
  status: 'approved' | 'pending' | 'rejected';
  approvedAt?: string;
  approvedBy?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ItineraryPassport {
  id: string;
  tripId: string;
  participantName: string;
  nationality?: string;
  passportNumber?: string;
  dateOfIssue?: string; // YYYY-MM-DD
  dateOfExpiry?: string; // YYYY-MM-DD
  insurancePolicyNumber?: string; // Optional travel insurance policy number
  dietaryRequirements?: string;
  religiousObservance?: string; // Shabbat or other religious observance
  allergiesMedical?: string; // Allergies & medical information
  notes?: string; // Other notes
  createdAt: string;
  lastEditedBy?: string;
}

export interface RoomingListRoom {
  id: string;
  roomLabel: string; // e.g. "Room 1" or "Room 402"
  roomType?: string; // e.g. "King Suite", "Twin (2 Beds)", "Connecting Double"
  occupantIds?: string[]; // Optional linked ItineraryPassport IDs
  occupantNames: string[]; // Guest names assigned to this room
  notes?: string; // Optional room-specific notes (e.g. Shabbat manual key, crib, accessible)
}

export interface ItineraryRoomingList {
  id: string;
  tripId: string;
  hotelId?: string;
  hotelName: string;
  checkIn?: string; // YYYY-MM-DD
  checkOut?: string; // YYYY-MM-DD
  notes?: string; // Optional hotel-level rooming notes
  rooms: RoomingListRoom[];
  createdAt: string;
  updatedAt?: string;
  lastEditedBy?: string;
}

export type FlightPaymentStatus =
  | 'Pending'
  | 'Partially Paid'
  | 'Paid'
  | 'Not Required'
  | 'Overdue';

export interface FlightLegDetails {
  airline?: string;
  flightNumber?: string;
  departureAirport?: string;
  arrivalAirport?: string;
  departureDate?: string; // YYYY-MM-DD
  departureTime?: string; // HH:mm
  arrivalDate?: string; // YYYY-MM-DD
  arrivalTime?: string; // HH:mm
}

export interface ItineraryFlight {
  id: string;
  tripId: string;
  groupLabel?: string; // Optional label e.g. "Main Group (JFK)", "London Group"
  bookingReference?: string; // Optional PNR / airline locator
  arrivalFlight?: FlightLegDetails;
  departureFlight?: FlightLegDetails;
  ticketsPurchased?: number;
  depositPaymentDeadline?: string; // YYYY-MM-DD
  depositDeadlineAssigneeId?: string;
  depositPaymentStatus?: FlightPaymentStatus;
  lastDayToReduceNumbers?: string; // YYYY-MM-DD
  reduceNumbersAssigneeId?: string;
  lastDayToPayBalance?: string; // YYYY-MM-DD
  payBalanceAssigneeId?: string;
  balancePaymentStatus?: FlightPaymentStatus;
  lastDayToSubmitNames?: string; // YYYY-MM-DD
  submitNamesAssigneeId?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

export interface WorkspaceAuditFields {
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

// ==========================================
// MORNING (GREEN INVOICE) ACCOUNTING MODULE
// ==========================================

export type MorningDocumentTypeCode = 305 | 400 | 320 | 330 | 300 | 10;

export type MorningHebrewDocName =
  | 'חשבונית מס'
  | 'קבלה'
  | 'חשבונית מס / קבלה'
  | 'חשבונית זיכוי'
  | 'חשבון עסקה'
  | 'הצעת מחיר';

// Morning API v1 vatType: 0 = Standard VAT added (תוספת מע"מ), 1 = VAT included (כולל מע"מ), 2 = VAT exempt (פטור ממע"מ)
export type MorningVatType = 0 | 1 | 2;

// Morning API v1 payment.type: 1 = Cash, 2 = Check, 3 = Credit Card, 4 = Bank Transfer, 10 = Bit/PayBox
export type MorningPaymentMethodCode = 1 | 2 | 3 | 4 | 10;

export interface MorningIncomeLineItem {
  id: string;
  description: string;
  quantity: number;
  price: number;
  vatType: MorningVatType;
  catalogNum?: string;
}

export interface MorningPaymentLine {
  id: string;
  date: string; // YYYY-MM-DD
  type: MorningPaymentMethodCode;
  price: number;
  currency: CurrencyCode;
  reference?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccount?: string;
  chequeNum?: string;
  cardLast4?: string;
  dealType?: 1 | 2; // 1 = Regular, 2 = Payments
  notes?: string;
}

export interface MorningCustomerInput {
  mode: 'morning-search' | 'manual';
  morningClientId?: string;
  name: string;
  taxId?: string; // ח.פ / עוסק מורשה / ת.ז
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  saveToMorning?: boolean;
}

export interface MorningDocumentDraftInput {
  type: MorningDocumentTypeCode;
  lang: 'he' | 'en';
  currency: CurrencyCode;
  date: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  description?: string;
  remarks?: string;
  footer?: string;
  client: MorningCustomerInput;
  vatType: MorningVatType;
  vatRatePercent: number; // e.g., 18 in Israel
  income: MorningIncomeLineItem[];
  payment: MorningPaymentLine[];
  linkedDocumentIds: string[];
  linkedDocumentLabel?: string;
  requestAllocationNumber: boolean;
  manualAllocationNumber?: string;
}

export type MorningDocumentPaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid' | 'Not Applicable';

export interface MorningDocumentPaymentEntry {
  id: string;
  date: string;
  amount: number;
  currency: CurrencyCode;
  methodCode: MorningPaymentMethodCode;
  methodLabel: string;
  reference?: string;
  notes?: string;
  linkedMorningReceiptNumber?: string;
  recordedBy?: string;
  recordedAt: string;
}

export interface MorningDocumentRecord {
  id: string;
  companyName: 'IPCS Holdings Limited';
  environment: 'sandbox' | 'production';
  issueState: 'issued-live' | 'preview-only-unissued';
  type: MorningDocumentTypeCode;
  hebrewName: MorningHebrewDocName;
  englishName: string;
  officialMorningId?: string;
  officialNumber?: string;
  pdfUrl?: string;
  originalPdfUrl?: string;
  allocationNumber?: string;
  allocationStatus?: 'not-required' | 'verified-and-received' | 'unverified-pending';
  date: string;
  dueDate?: string;
  lang: 'he' | 'en';
  currency: CurrencyCode;
  client: MorningCustomerInput;
  vatType: MorningVatType;
  vatRatePercent: number;
  subtotalBeforeVat: number;
  vatAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: MorningDocumentPaymentStatus;
  income: MorningIncomeLineItem[];
  paymentsReceivedOnIssue: MorningPaymentLine[];
  paymentHistory: MorningDocumentPaymentEntry[];
  linkedDocumentIds: string[];
  linkedDocumentLabel?: string;
  description?: string;
  remarks?: string;
  issuedAt?: string;
  createdAt: string;
  createdBy?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

export interface MorningPaymentReminder {
  id: string;
  companyName: 'IPCS Holdings Limited';
  sourceType: 'morning-document' | 'standalone-deposit' | 'standalone-balance';
  morningDocumentId?: string; // Firestore record ID
  morningDocumentNumber?: string;
  morningDocumentHebrewType?: MorningHebrewDocName;
  title: string;
  clientName: string;
  clientEmail?: string;
  currency: CurrencyCode;
  totalDue: number;
  paidAmount: number;
  balanceDue: number;
  dueDate: string; // YYYY-MM-DD
  assignedStaffId?: string;
  assignedStaffName?: string;
  linkedTaskId?: string;
  status: 'Open' | 'Partially Paid' | 'Closed';
  notes?: string;
  paymentHistory: MorningDocumentPaymentEntry[];
  createdAt: string;
  createdBy?: string;
  closedAt?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

export interface MorningRemoteClient {
  id: string;
  name: string;
  taxId?: string;
  emails: string[];
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  active?: boolean;
}

export interface MorningRemoteDocument {
  id: string;
  number: string;
  type: number;
  documentDate: string;
  amount: number;
  currency: string;
  clientName?: string;
  clientTaxId?: string;
  pdfUrl?: string;
  allocationNumber?: string;
  status?: number | string;
}

export interface MorningAccountVerificationState {
  connectionVerified: boolean;
  environment: 'sandbox' | 'production';
  verifiedAt?: string;
  businessName?: string;
  businessId?: string;
  businessTaxId?: string;
  businessCurrency?: string;
  clientsSearchVerified: boolean;
  documentsSearchVerified: boolean;
  previewEndpointVerified: boolean;
  allocationSupportVerified: boolean;
  allocationDetails?: string;
  verifiedDocumentTypes: MorningDocumentTypeCode[];
  liveIssuingUnlocked: boolean;
  summary: string;
  guidance?: string;
}

// ==========================================
// AI ITINERARY DESIGNER & TEMPLATE DAYS
// ==========================================

export type TemplateActivityPositionRule =
  | 'none'
  | 'must_be_first'
  | 'must_be_last'
  | 'middle_of_day'
  | 'before_lunch'
  | 'after_lunch';

export interface TemplateDayActivity {
  id: string;
  title: string;
  description: string;
  location: string;
  category?: string;
  durationHours: number;
  preferredStartTime?: string; // Optional HH:mm anchor (e.g. "09:00")
  isFixedTime?: boolean; // Lock preferredStartTime when possible
  isLunch?: boolean; // Marks activity as the day's lunch slot
  positionRule?: TemplateActivityPositionRule; // Activity placement constraint inside the day
  supplierId?: string; // May reference a Lone Provider or Guide
  included: boolean;
  costEstimate?: number;
  costToClient?: number;
  ourCost?: number;
  costBasis?: 'global' | 'perPerson' | 'noCost';
  currency: CurrencyCode;
  internalNotes?: string;
}

export interface DayTemplate {
  id: string;
  name: string;
  destination: string;
  requiredStayLocation?: string; // e.g. "Jerusalem" — only schedule when group is staying in this city/region
  summary: string;
  description?: string;
  disallowedWeekdays: number[]; // 0 = Sun, 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri, 6 = Sat
  requiredWeekdays?: number[]; // Optional whitelist: template MUST fall on one of these weekdays (0=Sun..6=Sat)
  excludeJewishIsraeliHolidays?: boolean; // Cannot fall on Jewish or Israeli national holidays (not including Shabbat)
  mustNotBeFirstDay?: boolean; // Must NOT be placed on Day 1 (first day of itinerary)
  preferredPosition?: 'any' | 'first' | 'last';
  pairedTemplateId?: string; // Optional ID of another DayTemplate that must run back-to-back with this day
  pairingMode?: 'adjacent_either' | 'immediately_before' | 'immediately_after'; // Default: adjacent_either
  recommendedHotelName?: string;
  customDayStartTime?: string; // Time of first activity (start HH:mm)
  customLastActivityTime?: string; // Time of last activity (start HH:mm)
  customDayEndTime?: string; // Optional override for daily touring end (HH:mm)
  customMinGapMinutes?: number; // Optional override for buffer minutes between activities
  customLunchWindowStart?: string; // Optional override for lunch window start (HH:mm)
  customLunchWindowEnd?: string; // Optional override for lunch window end (HH:mm)
  disableAutoLunch?: boolean; // Skip auto-inserting/enforcing lunch slot for this template day
  aiRuleNotes?: string; // Specific operational rules passed directly to AI Builder when selected
  tags?: string[];
  activities: TemplateDayActivity[];
  createdAt?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedAt?: string;
}

export interface StayCityBlock {
  id: string;
  city: string;
  nights: number;
  mustIncludeShabbat?: boolean; // Friday night / Shabbat stay in this city
  mustIncludeSaturdayNight?: boolean; // Saturday night (Motzei Shabbat) stay in this city
  preferredHotelName?: string;
}

export interface AiSchedulingRules {
  enforceWeekdayRules: boolean;
  enforceStayLocationRules: boolean;
  globalDisallowedWeekdays: number[]; // Weekdays where active/structured touring should be avoided globally
  excludeJewishIsraeliHolidaysGlobally?: boolean; // Prevent structured template days from falling on Jewish/Israeli holidays (excluding Shabbat)
  avoidAllLoneProviderClashes: boolean;
  autoRearrangeDaysToAvoidClashes: boolean;
  enforceLunchRule: boolean;
  lunchWindowStart: string; // e.g. "12:30"
  lunchWindowEnd: string; // e.g. "14:00"
  lunchDurationMinutes: number; // e.g. 60
  lunchDefaultTitle: string;
  lunchDefaultLocation?: string;
  minGapMinutesBetweenActivities: number; // e.g. 30
  dayStartTime: string; // e.g. "09:00"
  dayEndTime: string; // e.g. "18:30"
  generalTourInstructions: string;
  stayCityPlan: StayCityBlock[];
  customPromptRules: string;
}

export interface AiDesignedActivity {
  title: string;
  description: string;
  location: string;
  category: string;
  startTime: string;
  endTime: string;
  supplierId?: string;
  isLunch?: boolean;
  positionRule?: TemplateActivityPositionRule;
  included?: boolean;
  costEstimate?: number;
  internalNotes?: string;
}

export interface AiDesignedDay {
  dayNumber: number;
  date: string; // YYYY-MM-DD
  weekdayName: string;
  stayLocation?: string;
  sourceTemplateId?: string;
  sourceTemplateName?: string;
  title: string;
  summary: string;
  recommendedHotelName?: string;
  placementReason: string;
  wasReordered?: boolean;
  activities: AiDesignedActivity[];
}

export interface AiDesignedItineraryResponse {
  tourTitle: string;
  overview: string;
  highlights: string[];
  rearrangementNotes: string[];
  warnings: string[];
  days: AiDesignedDay[];
}
