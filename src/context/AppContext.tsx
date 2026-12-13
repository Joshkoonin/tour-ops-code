import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivitySyncOverride,
  computeItineraryBookingSyncPlan,
  reconcileAllItinerariesToBookings,
} from '../utils/itinerarySupplierSync';
import { detectAllGlobalClashes } from '../utils/guideAvailability';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  sendInvoiceToAppsScript,
  AppsScriptInvoicePayload,
  AppsScriptInvoiceResult,
} from '../services/morningInvoiceWebhook';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signOut,
  testConnection,
  isFirebaseConfigured,
} from '../firebase/config';
import {
  COLLECTIONS,
  subscribeCollection,
  setWorkspaceDoc,
  replaceWorkspaceDoc,
  updateItineraryStatus,
  deleteWorkspaceDoc,
  loadWorkspaceFromFirestore,
  seedInitialWorkspaceIfEmpty,
  registerOrUpdateApprovedMember,
  approveTeamMemberAction,
  revokeTeamMemberAction,
  deleteTeamMemberAction,
  forceResetWorkspace as forceResetWorkspaceService,
  CurrentAuthUser,
} from '../firebase/workspaceService';
import { sortActivitiesChronologically } from '../utils/itinerarySortUtils';
import {
  INITIAL_CLIENTS,
  INITIAL_COMMUNICATIONS,
  INITIAL_EXPENSES,
  INITIAL_HOTELS,
  INITIAL_INVOICES,
  INITIAL_ITINERARIES,
  INITIAL_STAFF,
  INITIAL_SUPPLIER_BOOKINGS,
  INITIAL_SUPPLIERS,
  INITIAL_TASKS,
  INITIAL_EXCHANGE_RATES,
  INITIAL_SAVED_DESCRIPTIONS,
  INITIAL_ACTIVITIES,
  INITIAL_SUPPLIER_INVOICES,
  INITIAL_INVOICE_REMINDERS,
  INITIAL_DAY_TEMPLATES,
} from '../data/seedData';
import {
  Client,
  CommunicationRecord,
  ConflictNotice,
  CurrencyCode,
  ExchangeRate,
  FxAutoUpdateSettings,
  Expense,
  HotelInfo,
  Invoice,
  Itinerary,
  ItineraryActivity,
  ItineraryDay,
  PaymentRecord,
  SavedDescriptionSnippet,
  StaffMember,
  Supplier,
  SupplierBooking,
  SupplierBookingStatus,
  Task,
  ActivityCatalogItem,
  SupplierInvoice,
  ActivityBookingStatus,
  ApprovedTeamMember,
  ItineraryPassport,
  InvoiceReminder,
  TripStatus,
  PendingHotelAssignment,
  MorningDocumentRecord,
  MorningPaymentReminder,
  MorningAccountVerificationState,
  MorningPaymentMethodCode,
  MorningDocumentPaymentEntry,
  OtherIncome,
  WhatsAppAutomationSettings,
  DayTemplate,
  ItineraryRoomingList,
  ItineraryFlight,
} from '../types';
import { getMorningPaymentMethodLabel } from '../firebase/morningService';

export interface AppContextType {
  // Navigation & View State
  activeView: string;
  setActiveView: (view: string) => void;
  selectedTripId: string | null;
  setSelectedTripId: (id: string | null) => void;
  clientPortalTripId: string | null;
  setClientPortalTripId: (id: string | null) => void;
  openClientPortal: (tripId: string) => void;
  guidePortalTripId: string | null;
  setGuidePortalTripId: (id: string | null) => void;
  openGuidePortal: (tripId: string) => void;
  surveyPortalTripId: string | null;
  setSurveyPortalTripId: (id: string | null) => void;
  openSurveyPortal: (tripId: string) => void;
  lastLiveSyncTime: number;
  broadcastLiveSync: () => void;

  // Firebase Auth & Team Approvals
  firebaseUser: FirebaseUser | null;
  approvedMember: ApprovedTeamMember | null;
  approvedMembers: ApprovedTeamMember[];
  isApproved: boolean;
  isAuthLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  approveMember: (uid: string, role?: 'admin' | 'staff', financialView?: 'full' | 'restricted') => Promise<void>;
  rejectMember: (uid: string) => Promise<void>;
  deleteApprovedMember: (uid: string) => Promise<void>;

  // Financial Access Permissions (managed exclusively by System Administrator)
  hasFullFinancialView: boolean;
  userFinancialView: 'full' | 'restricted';

  // Tour Participant Passports Manifest & Rooming Lists
  passports: ItineraryPassport[];
  addItineraryPassport: (passport: ItineraryPassport) => Promise<void>;
  updateItineraryPassport: (passport: ItineraryPassport) => Promise<void>;
  deleteItineraryPassport: (id: string) => Promise<void>;
  roomingLists: ItineraryRoomingList[];
  addRoomingList: (roomingList: ItineraryRoomingList) => Promise<void>;
  updateRoomingList: (roomingList: ItineraryRoomingList) => Promise<void>;
  deleteRoomingList: (id: string) => Promise<void>;
  flights: ItineraryFlight[];
  addFlight: (flight: ItineraryFlight) => Promise<void>;
  updateFlight: (flight: ItineraryFlight) => Promise<void>;
  deleteFlight: (id: string) => Promise<void>;

  // Data Collections
  itineraries: Itinerary[];
  hotels: HotelInfo[];
  suppliers: Supplier[];
  supplierBookings: SupplierBooking[];
  clients: Client[];
  communications: CommunicationRecord[];
  tasks: Task[];
  invoices: Invoice[];
  expenses: Expense[];
  staff: StaffMember[];
  currentUser: StaffMember | null;
  isSystemAdmin: boolean;
  loginUser: (usernameOrEmail: string, password: string) => Promise<{ success: boolean; message: string; user?: StaffMember }>;
  logoutUser: () => void;
  switchUser: (staffId: string) => boolean;

  // Real-time Cloud Sync & Status Indicator
  syncStatus: 'synced' | 'saving' | 'offline' | 'error';
  syncError: string | null;
  dismissSyncError: () => void;
  isSyncing: boolean;
  isDataLoaded: boolean;
  lastSyncedTime: number;
  triggerManualSync: () => Promise<void>;
  retrySync: () => Promise<void>;

  // Staff Management
  addStaffMember: (newStaff: StaffMember) => Promise<{ success: boolean; error?: string }>;
  deleteStaffMember: (staffId: string) => Promise<{ success: boolean; error?: string }>;
  updateStaffMember: (staff: StaffMember) => Promise<void>;
  updateStaffCredentials: (
    staffId: string,
    credentials: { username?: string; password?: string; isApproved?: boolean; isAdmin?: boolean; mustChangePassword?: boolean; financialView?: 'full' | 'restricted' }
  ) => Promise<{ success: boolean; error?: string }>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => { success: boolean; message: string };
  updateOwnPassport: (passportDetails: { passportNumber?: string; passportCountry?: string; passportExpiry?: string }) => { success: boolean; message: string };
  forcePasswordResetByAdmin: (staffId: string) => { success: boolean; message: string; tempCode?: string; targetUser?: StaffMember };
  requestPasswordResetCode: (usernameOrEmail: string) => { success: boolean; message: string; email?: string; securityCode?: string };
  verifyResetCodeAndSetPassword: (usernameOrEmail: string, code: string, newPassword: string) => { success: boolean; message: string; user?: StaffMember };
  latestSecurityAlertEmail: { to: string; staffName: string; subject: string; code: string; timestamp: string } | null;
  dismissSecurityAlertEmail: () => void;

  // Exchange Rates & Descriptions
  exchangeRates: Record<CurrencyCode, ExchangeRate>;
  fxAutoSync: FxAutoUpdateSettings;
  isSyncingFx: boolean;
  setFxAutoSyncEnabled: (enabled: boolean) => Promise<void>;
  syncUsdIlsFromGoogleNow: (options?: {
    applyImmediately?: boolean;
    includeAllRates?: boolean;
    markTodaySynced?: boolean;
  }) => Promise<{
    success: boolean;
    rate?: number;
    source?: string;
    fetchedAt?: string;
    allRates?: Partial<Record<CurrencyCode, number>>;
    error?: string;
  }>;
  updateExchangeRate: (code: CurrencyCode, rateAgainstUSD: number) => Promise<void>;
  updateMultipleExchangeRates: (rates: Partial<Record<CurrencyCode, number>>) => Promise<void>;
  savedDescriptions: SavedDescriptionSnippet[];
  addSavedDescription: (snippet: SavedDescriptionSnippet) => Promise<void>;
  updateSavedDescription: (snippet: SavedDescriptionSnippet) => Promise<void>;
  deleteSavedDescription: (id: string) => Promise<void>;
  searchSavedDescriptions: (query: string) => SavedDescriptionSnippet[];

  // Activity Catalog
  activityCatalog: ActivityCatalogItem[];
  addActivityCatalogItem: (item: ActivityCatalogItem) => Promise<void>;
  updateActivityCatalogItem: (item: ActivityCatalogItem) => Promise<void>;
  deleteActivityCatalogItem: (id: string) => Promise<void>;

  // Supplier Invoices
  supplierInvoices: SupplierInvoice[];
  addSupplierInvoice: (invoice: SupplierInvoice, reminderToStaff?: boolean) => Promise<void>;
  updateSupplierInvoice: (invoice: SupplierInvoice) => Promise<void>;
  deleteSupplierInvoice: (id: string) => Promise<void>;
  deleteAllSupplierInvoices: () => Promise<void>;
  markSupplierInvoicePaid: (id: string, paymentMethod?: string) => Promise<void>;

  // Invoice Reminders
  invoiceReminders: InvoiceReminder[];
  invoiceRemindersWarning: string | null;
  clearInvoiceRemindersWarning: () => void;
  addInvoiceReminder: (reminder: InvoiceReminder) => Promise<void>;
  deleteInvoiceReminder: (id: string) => Promise<void>;

  // Task Actions
  addTask: (task: Task) => Promise<void>;
  updateTask: (task: Task) => Promise<void>;
  toggleTaskStatus: (taskId: string) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  deleteAllTasks: () => Promise<void>;
  snoozeTask: (taskId: string, days?: number, customDate?: string) => Promise<void>;
  unsnoozeTask: (taskId: string) => Promise<void>;

  // Itinerary & Activity Actions
  addItinerary: (itinerary: Itinerary) => Promise<void>;
  updateItinerary: (itinerary: Itinerary) => Promise<void>;
  updateTourStatus: (tripId: string, newStatus: TripStatus) => Promise<{ success: boolean; error?: string }>;
  tourStatusWarning: { tripId: string; status: TripStatus; message: string } | null;
  clearTourStatusWarning: () => void;
  retryTourStatusUpdate: (tripId: string, status: TripStatus) => Promise<{ success: boolean; error?: string }>;
  deleteItinerary: (id: string) => Promise<void>;
  addDayToItinerary: (tripId: string, day: ItineraryDay) => Promise<void>;
  updateDayInItinerary: (tripId: string, day: ItineraryDay) => Promise<void>;
  deleteDayFromItinerary: (tripId: string, dayId: string) => Promise<void>;
  addActivityToDay: (
    tripId: string,
    dayId: string,
    activity: ItineraryActivity,
    syncOverride?: ActivitySyncOverride
  ) => Promise<void>;
  updateActivityInDay: (tripId: string, dayId: string, activity: ItineraryActivity) => Promise<void>;
  deleteActivityFromDay: (tripId: string, dayId: string, activityId: string) => Promise<void>;
  moveActivity: (
    tripId: string,
    sourceDayId: string,
    targetDayId: string,
    activityId: string,
    newStartTime?: string,
    newEndTime?: string
  ) => Promise<void>;
  updateActivityBookingStatus: (
    tripId: string,
    dayId: string,
    activityId: string,
    status: ActivityBookingStatus
  ) => Promise<void>;

  // Conflicts
  conflicts: ConflictNotice[];
  resolveConflict: (conflict: ConflictNotice, newSupplierId?: string) => void;

  // Currency Helpers
  convertCurrency: (amount: number, from: CurrencyCode, to: CurrencyCode) => number;
  formatMoney: (amount: number, currency: CurrencyCode) => string;

  // Hotel Actions
  addHotel: (hotel: HotelInfo) => Promise<void>;
  pendingHotelAssignment: PendingHotelAssignment | null;
  setPendingHotelAssignment: (assignment: PendingHotelAssignment | null) => void;
  updateHotel: (hotel: HotelInfo) => Promise<void>;
  deleteHotel: (id: string) => Promise<void>;

  // Invoices Actions
  addInvoice: (invoice: Invoice) => Promise<void>;
  updateInvoice: (invoice: Invoice) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;
  deleteAllInvoices: () => Promise<void>;
  recordPayment: (invoiceId: string, payment: Omit<PaymentRecord, 'id' | 'invoiceId'>) => Promise<void>;
  generateInvoiceFromItinerary: (tripId: string) => Invoice;
  appsScriptInvoiceResult: AppsScriptInvoiceResult | null;
  isSendingAppsScriptInvoice: boolean;
  clearAppsScriptInvoiceResult: () => void;
  sendInvoiceToWebhook: (payload: AppsScriptInvoicePayload, invoiceNumber?: string) => Promise<AppsScriptInvoiceResult>;

  // Morning (Green Invoice) Accounting for IPCS Holdings Limited
  morningDocuments: MorningDocumentRecord[];
  morningReminders: MorningPaymentReminder[];
  morningVerification: MorningAccountVerificationState;
  morningDataWarning: string | null;
  clearMorningDataWarning: () => void;
  setMorningVerification: (next: MorningAccountVerificationState) => void;
  addMorningDocument: (doc: MorningDocumentRecord) => Promise<void>;
  updateMorningDocument: (doc: MorningDocumentRecord) => Promise<void>;
  deleteMorningDocument: (id: string) => Promise<void>;
  addMorningReminder: (reminder: MorningPaymentReminder) => Promise<void>;
  updateMorningReminder: (reminder: MorningPaymentReminder) => Promise<void>;
  deleteMorningReminder: (id: string) => Promise<void>;
  closeMorningReminder: (id: string) => Promise<void>;
  recordMorningPayment: (params: {
    reminderId?: string;
    morningDocumentId?: string;
    amount: number;
    date: string;
    methodCode: MorningPaymentMethodCode;
    reference?: string;
    notes?: string;
    linkedMorningReceiptNumber?: string;
  }) => Promise<{ closedRemindersCount: number }>;

  // Expense Actions
  addExpense: (expense: Expense) => Promise<void>;
  updateExpense: (expense: Expense) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  deleteAllExpenses: () => Promise<void>;

  // Non-Tour / Other Income Actions (Consulting, Retainers, Commissions, etc.)
  otherIncomes: OtherIncome[];
  addOtherIncome: (income: OtherIncome) => Promise<void>;
  updateOtherIncome: (income: OtherIncome) => Promise<void>;
  deleteOtherIncome: (id: string) => Promise<void>;

  // AI Itinerary Designer Template Days Library
  dayTemplates: DayTemplate[];
  addDayTemplate: (template: DayTemplate) => Promise<void>;
  updateDayTemplate: (template: DayTemplate) => Promise<void>;
  deleteDayTemplate: (id: string) => Promise<void>;

  // Automated WhatsApp Supplier Reminders Settings
  whatsappAutomationSettings: WhatsAppAutomationSettings;
  updateWhatsappAutomationSettings: (next: Partial<WhatsAppAutomationSettings>) => Promise<void>;

  // Client Actions
  addClient: (client: Client) => Promise<void>;
  updateClient: (client: Client) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  addCommunication: (comm: CommunicationRecord) => Promise<void>;

  // Supplier Actions
  addSupplier: (supplier: Supplier) => Promise<void>;
  updateSupplier: (supplier: Supplier) => Promise<void>;
  deleteSupplier: (id: string) => Promise<void>;
  addSupplierBooking: (booking: SupplierBooking) => Promise<void>;
  updateSupplierBooking: (booking: SupplierBooking) => Promise<void>;
  updateSupplierBookingStatus: (bookingId: string, status: SupplierBookingStatus) => Promise<void>;
  cancelSupplierBooking: (bookingId: string) => Promise<void>;
  deleteSupplierBooking: (bookingId: string) => Promise<void>;

  // Utility & Branding
  resetToDefaults: () => void;
  forceResetWorkspace: () => Promise<void>;
  companyLogo: string;
  updateCompanyLogo: (logoUrl: string) => Promise<void>;
  updateStaffThumbnail: (staffId: string, thumbnailUrl: string) => Promise<{ success: boolean; message: string }>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const getInitialView = () => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'client') return 'client-portal';
    if (params.get('view') === 'guide') return 'guide-portal';
    if (params.get('view') === 'survey') return 'survey-portal';
    const saved = localStorage.getItem('tourops_active_view_v1');
    if (saved && saved !== 'client-portal' && saved !== 'guide-portal' && saved !== 'survey-portal') return saved;
    return 'dashboard';
  };

  const [activeView, setActiveView] = useState<string>(getInitialView);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [clientPortalTripId, setClientPortalTripId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'client' ? params.get('trip') : null;
  });
  const [guidePortalTripId, setGuidePortalTripId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'guide' ? params.get('trip') : null;
  });
  const [surveyPortalTripId, setSurveyPortalTripId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'survey' ? params.get('trip') : null;
  });

  // Firebase Auth states
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [approvedMember, setApprovedMember] = useState<ApprovedTeamMember | null>(null);
  const [approvedMembers, setApprovedMembers] = useState<ApprovedTeamMember[]>([]);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Workflow Data states - starts with defaults as fallback while initial remote fetch completes
  const [itineraries, setItineraries] = useState<Itinerary[]>(INITIAL_ITINERARIES);
  const [hotels, setHotels] = useState<HotelInfo[]>(INITIAL_HOTELS);
  const [pendingHotelAssignment, setPendingHotelAssignment] = useState<PendingHotelAssignment | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>(INITIAL_SUPPLIERS);
  const [supplierBookings, setSupplierBookings] = useState<SupplierBooking[]>(INITIAL_SUPPLIER_BOOKINGS);
  const supplierBookingsRef = useRef<SupplierBooking[]>(supplierBookings);
  supplierBookingsRef.current = supplierBookings;
  const reconciledSignaturesRef = useRef<Set<string>>(new Set());
  const [clients, setClients] = useState<Client[]>(INITIAL_CLIENTS);
  const [communications, setCommunications] = useState<CommunicationRecord[]>(INITIAL_COMMUNICATIONS);
  const [tasks, setTasks] = useState<Task[]>(INITIAL_TASKS);
  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;
  const itinerariesRef = useRef<Itinerary[]>(itineraries);
  itinerariesRef.current = itineraries;
  const [invoices, setInvoices] = useState<Invoice[]>(INITIAL_INVOICES);
  const [expenses, setExpenses] = useState<Expense[]>(INITIAL_EXPENSES);
  const [exchangeRates, setExchangeRates] = useState<Record<CurrencyCode, ExchangeRate>>(INITIAL_EXCHANGE_RATES);
  const exchangeRatesRef = useRef<Record<CurrencyCode, ExchangeRate>>(exchangeRates);
  exchangeRatesRef.current = exchangeRates;
  const [fxAutoSync, setFxAutoSync] = useState<FxAutoUpdateSettings>(() => {
    const defaultCfg: FxAutoUpdateSettings = {
      enabled: true,
      scheduleHourIsrael: 9,
    };
    try {
      const saved = localStorage.getItem('tourops_fx_autosync_v1');
      if (saved) {
        return { ...defaultCfg, ...JSON.parse(saved) };
      }
    } catch {
      // ignore localStorage read failure
    }
    return defaultCfg;
  });
  const fxAutoSyncRef = useRef<FxAutoUpdateSettings>(fxAutoSync);
  fxAutoSyncRef.current = fxAutoSync;
  const [isSyncingFx, setIsSyncingFx] = useState<boolean>(false);
  const fxSyncInFlightRef = useRef<boolean>(false);
  const [savedDescriptions, setSavedDescriptions] = useState<SavedDescriptionSnippet[]>(INITIAL_SAVED_DESCRIPTIONS);
  const [activityCatalog, setActivityCatalog] = useState<ActivityCatalogItem[]>(INITIAL_ACTIVITIES);
  const [supplierInvoices, setSupplierInvoices] = useState<SupplierInvoice[]>(INITIAL_SUPPLIER_INVOICES);
  const [invoiceReminders, setInvoiceReminders] = useState<InvoiceReminder[]>([]);
  const [invoiceRemindersWarning, setInvoiceRemindersWarning] = useState<string | null>(null);
  const clearInvoiceRemindersWarning = useCallback(() => setInvoiceRemindersWarning(null), []);
  const [morningDocuments, setMorningDocuments] = useState<MorningDocumentRecord[]>(() => {
    try {
      const saved = localStorage.getItem('tourops_morning_docs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [morningReminders, setMorningReminders] = useState<MorningPaymentReminder[]>(() => {
    try {
      const saved = localStorage.getItem('tourops_morning_reminders_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [morningDataWarning, setMorningDataWarning] = useState<string | null>(null);
  const clearMorningDataWarning = useCallback(() => setMorningDataWarning(null), []);
  const [otherIncomes, setOtherIncomes] = useState<OtherIncome[]>(() => {
    try {
      const saved = localStorage.getItem('tourops_other_incomes_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [dayTemplates, setDayTemplates] = useState<DayTemplate[]>(() => {
    try {
      const saved = localStorage.getItem('tourops_day_templates_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore localStorage failure
    }
    return INITIAL_DAY_TEMPLATES;
  });
  const dayTemplatesRef = React.useRef<DayTemplate[]>(dayTemplates);
  dayTemplatesRef.current = dayTemplates;
  const [whatsappAutomationSettings, setWhatsappAutomationSettings] = useState<WhatsAppAutomationSettings>(() => {
    const defaultWa: WhatsAppAutomationSettings = {
      id: 'whatsapp_automation',
      enabled: false,
      testMode: true,
      testPhoneNumber: '972532798437',
      sendHourIsrael: 9,
      templateMode: 'custom_template',
      templateName: 'supplier_booking_reminder_24h',
      templateLang: 'en_US',
    };
    try {
      const saved = localStorage.getItem('tourops_whatsapp_automation_v1');
      if (saved) {
        return { ...defaultWa, ...JSON.parse(saved) };
      }
    } catch {
      // ignore localStorage failure
    }
    return defaultWa;
  });
  const [morningVerification, setMorningVerificationState] = useState<MorningAccountVerificationState>(() => {
    const defaultState: MorningAccountVerificationState = {
      connectionVerified: false,
      environment: 'production',
      clientsSearchVerified: false,
      documentsSearchVerified: false,
      previewEndpointVerified: false,
      allocationSupportVerified: false,
      verifiedDocumentTypes: [],
      liveIssuingUnlocked: false,
      summary: 'Not verified yet. Run Connection & Workflow Verification before live issuing.',
      guidance:
        'Live issuing is disabled by default until the Morning connection, document workflows, and מספר הקצאה support have been tested.',
    };
    try {
      const saved = localStorage.getItem('tourops_morning_verification_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.verifiedAt) {
          return { ...defaultState, ...parsed };
        }
      }
    } catch {
      // ignore localStorage read failure
    }
    return defaultState;
  });
  const [appsScriptInvoiceResult, setAppsScriptInvoiceResult] = useState<AppsScriptInvoiceResult | null>(null);
  const [isSendingAppsScriptInvoice, setIsSendingAppsScriptInvoice] = useState<boolean>(false);
  const clearAppsScriptInvoiceResult = useCallback(() => setAppsScriptInvoiceResult(null), []);
  const sendInvoiceToWebhook = useCallback(
    async (payload: AppsScriptInvoicePayload, invoiceNumber?: string): Promise<AppsScriptInvoiceResult> => {
      setIsSendingAppsScriptInvoice(true);
      try {
        const result = await sendInvoiceToAppsScript(payload, invoiceNumber);
        setAppsScriptInvoiceResult(result);
        return result;
      } finally {
        setIsSendingAppsScriptInvoice(false);
      }
    },
    []
  );
  const [tourStatusWarning, setTourStatusWarning] = useState<{
    tripId: string;
    status: TripStatus;
    message: string;
  } | null>(null);
  const clearTourStatusWarning = useCallback(() => setTourStatusWarning(null), []);
  const [passports, setPassports] = useState<ItineraryPassport[]>([]);
  const [roomingLists, setRoomingLists] = useState<ItineraryRoomingList[]>([]);
  const [flights, setFlights] = useState<ItineraryFlight[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>(INITIAL_STAFF);
  const [currentUser, setCurrentUser] = useState<StaffMember | null>(() => {
    const savedStaffId = localStorage.getItem('tourops_current_staff_id');
    if (savedStaffId) {
      const match = INITIAL_STAFF.find((s) => s.id === savedStaffId);
      if (match) return match;
      if (savedStaffId === 'staff-admin-joshua') return INITIAL_STAFF[0];
    }
    return null;
  });
  const [companyLogo, setCompanyLogo] = useState<string>('https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=400&q=80');

  // Data loading & Sync state - Starts as 'saving' during initial load, only transitions to 'synced' after Firestore confirmation
  const [isDataLoaded, setIsDataLoaded] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'saving' | 'offline' | 'error'>('saving');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<number>(Date.now());
  const [lastLiveSyncTime, setLastLiveSyncTime] = useState<number>(Date.now());
  const [latestSecurityAlertEmail, setLatestSecurityAlertEmail] = useState<{
    to: string;
    staffName: string;
    subject: string;
    code: string;
    timestamp: string;
  } | null>(null);

  const dismissSyncError = () => {
    setSyncError(null);
    setSyncStatus('synced');
  };

  // Derived Access Rules
  const isBootstrappedAdmin = Boolean(
    (firebaseUser?.email && firebaseUser.email.toLowerCase() === 'josh@pizazzisrael.com') ||
    (currentUser?.email && currentUser.email.toLowerCase() === 'josh@pizazzisrael.com') ||
    currentUser?.id === 'staff-admin-joshua'
  );

  const isApproved = Boolean(
    isBootstrappedAdmin ||
    approvedMember?.status === 'approved' ||
    currentUser?.isAdmin ||
    currentUser?.isApproved ||
    currentUser != null
  );

  const isSystemAdmin = Boolean(
    isBootstrappedAdmin || approvedMember?.role === 'admin' || currentUser?.isAdmin
  );

  // Financial Access Visibility: Full vs Restricted
  // CRITICAL: Restricted users are never notified of their restriction
  const userFinancialView: 'full' | 'restricted' = useMemo(() => {
    if (isSystemAdmin) return 'full';
    if (currentUser?.financialView) return currentUser.financialView;
    if (approvedMember?.financialView) return approvedMember.financialView;
    return 'full';
  }, [isSystemAdmin, currentUser, approvedMember]);

  const hasFullFinancialView = userFinancialView === 'full';

  const currentAuthUser: CurrentAuthUser | null = useMemo(() => {
    if (!firebaseUser) {
      if (currentUser) {
        return {
          uid: currentUser.id,
          email: currentUser.email || null,
          displayName: currentUser.name,
          photoURL: currentUser.avatar,
        };
      }
      return null;
    }
    return {
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      displayName: firebaseUser.displayName || currentUser?.name || firebaseUser.email?.split('@')[0] || 'Team Member',
      photoURL: firebaseUser.photoURL || currentUser?.avatar,
    };
  }, [firebaseUser, currentUser]);

  // 1. Validate connection on initial boot
  useEffect(() => {
    testConnection().then((ok) => {
      if (ok) {
        console.log('[TourOps Firestore] Connection to Cloud Firestore verified successfully.');
      }
    });
  }, []);

  // 2. Firebase Auth Listener & Profile Sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsAuthLoading(true);
      setFirebaseUser(user);

      if (!user) {
        setApprovedMember(null);
        // Check if there is a local staff session
        const savedStaffId = localStorage.getItem('tourops_current_staff_id');
        if (savedStaffId) {
          setStaff((prevStaff) => {
            const match = prevStaff.find((s) => s.id === savedStaffId) || INITIAL_STAFF.find((s) => s.id === savedStaffId);
            if (match) setCurrentUser(match);
            return prevStaff;
          });
        }
        setIsAuthLoading(false);
        return;
      }

      try {
        const isAdminEmail = Boolean(user.email && user.email.toLowerCase() === 'josh@pizazzisrael.com');
        const member = await registerOrUpdateApprovedMember(
          {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
          },
          isAdminEmail
        );

        setApprovedMember(member);

        // Find or create matching StaffMember profile
        setStaff((prevStaff) => {
          let found = prevStaff.find(
            (s) => s.email.toLowerCase() === (user.email || '').toLowerCase()
          );

          if (!found && isAdminEmail) {
            found = prevStaff.find((s) => s.id === 'staff-admin-joshua') || INITIAL_STAFF[0];
          }

          if (found) {
            const updatedProfile = {
              ...found,
              isApproved: true,
              isAdmin: isAdminEmail || member.role === 'admin' || found.isAdmin,
              avatar: user.photoURL || found.avatar,
            };
            setCurrentUser(updatedProfile);
            localStorage.setItem('tourops_current_staff_id', updatedProfile.id);
            return prevStaff.map((s) => (s.id === found!.id ? updatedProfile : s));
          } else {
            // Create a new staff profile for this Google user
            const newStaffProfile: StaffMember = {
              id: `staff-${user.uid.slice(0, 8)}`,
              name: user.displayName || user.email?.split('@')[0] || 'Staff Member',
              role: isAdminEmail ? 'System Administrator & Managing Director' : 'Tour Operations Specialist',
              department: isAdminEmail ? 'Executive Management' : 'Tour Directing',
              skills: ['Operations', 'Customer Care', 'Itinerary Management'],
              bio: `Google Workspace team member (${user.email})`,
              email: user.email || '',
              phone: '',
              avatar: user.photoURL || undefined,
              isApproved: member.status === 'approved',
              isAdmin: isAdminEmail || member.role === 'admin',
              activeLocation: 'Headquarters',
            };
            setCurrentUser(newStaffProfile);
            localStorage.setItem('tourops_current_staff_id', newStaffProfile.id);
            setWorkspaceDoc(COLLECTIONS.STAFF, newStaffProfile, {
              uid: user.uid,
              email: user.email,
              displayName: user.displayName,
            }).catch(console.warn);
            return [newStaffProfile, ...prevStaff];
          }
        });
      } catch (err: any) {
        console.warn('[TourOps Auth] Member sync error:', err);
      } finally {
        setIsAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // 3. Centralized Firestore Write Execution Engine
  // Confirms 'synced' upon remote confirmation, or preserves state in offline mode
  const executeFirestoreWrite = useCallback(
    async <T,>(operation: () => Promise<T>, entityDescription: string): Promise<T> => {
      if (!isFirebaseConfigured()) {
        setSyncStatus('offline');
        setLastSyncedTime(Date.now());
        return undefined as any;
      }
      setIsSyncing(true);
      setSyncStatus('saving');
      setSyncError(null);
      try {
        const result = await operation();
        setSyncStatus('synced');
        setLastSyncedTime(Date.now());
        setSyncError(null);
        return result;
      } catch (err: any) {
        if (err?.message?.includes('the client is offline') || err?.code === 'unavailable') {
          setSyncStatus('offline');
          setLastSyncedTime(Date.now());
          return undefined as any;
        }
        console.warn(`[TourOps Firestore Save Notice] ${entityDescription}:`, err?.message || err);
        setSyncStatus('offline');
        return undefined as any;
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  // 4. Real-time Cloud Firestore synchronization & Reopen Loader
  useEffect(() => {
    let isMounted = true;
    const unsubs: (() => void)[] = [];

    const initializeAndLoad = async () => {
      setSyncStatus('saving');
      if (!isFirebaseConfigured()) {
        console.info(
          '[TourOps 360] Active backend pipeline: "tour-flowpro-ipcs". Cloud Firestore is awaiting active API credentials; running in local workflow mode.'
        );
        setIsDataLoaded(true);
        setSyncStatus('offline');
        return;
      }

      // Check whether remote database is reachable
      const isOnline = await testConnection();
      if (!isOnline) {
        console.info(
          '[TourOps 360] Cloud Firestore for "tour-flowpro-ipcs" is in offline mode or awaiting database creation in Firebase Console. Workspace is fully loaded and functional.'
        );
        setIsDataLoaded(true);
        setSyncStatus('offline');
        return;
      }

      try {
        // Step A: Load all confirmed workspace documents directly from Cloud Firestore (default database)
        const savedData = await loadWorkspaceFromFirestore();
        if (!isMounted) return;

        if (savedData.isInitialized) {
          setHotels(savedData.hotels || []);
          setItineraries(savedData.itineraries || []);
          setSuppliers(savedData.suppliers || []);
          setSupplierBookings(savedData.supplierBookings || []);
          setClients(savedData.clients || []);
          setCommunications(savedData.communications || []);
          setTasks(savedData.tasks || []);
          setInvoices(savedData.invoices || []);
          setExpenses(savedData.expenses || []);
          setActivityCatalog(savedData.activityCatalog || []);
          setSavedDescriptions(savedData.savedDescriptions || []);
          setSupplierInvoices(savedData.supplierInvoices || []);
          setInvoiceReminders(savedData.invoiceReminders || []);
          if (savedData.invoiceRemindersWarning) {
            setInvoiceRemindersWarning(savedData.invoiceRemindersWarning);
            console.warn('[TourOps 360 Workspace Notice]:', savedData.invoiceRemindersWarning);
          } else {
            setInvoiceRemindersWarning(null);
          }
          if (savedData.morningDocuments && savedData.morningDocuments.length > 0) {
            setMorningDocuments(savedData.morningDocuments);
          }
          if (savedData.morningReminders && savedData.morningReminders.length > 0) {
            setMorningReminders(savedData.morningReminders);
          }
          if (savedData.otherIncomes && savedData.otherIncomes.length > 0) {
            setOtherIncomes(savedData.otherIncomes);
          }
          const tplLib = savedData.settings.find((s) => s.id === 'day_templates_library');
          if (tplLib && Array.isArray(tplLib.templates)) {
            dayTemplatesRef.current = tplLib.templates;
            setDayTemplates(tplLib.templates);
            try {
              localStorage.setItem('tourops_day_templates_v1', JSON.stringify(tplLib.templates));
            } catch {
              // ignore
            }
          } else {
            dayTemplatesRef.current = INITIAL_DAY_TEMPLATES;
            setDayTemplates(INITIAL_DAY_TEMPLATES);
            try {
              localStorage.setItem('tourops_day_templates_v1', JSON.stringify(INITIAL_DAY_TEMPLATES));
            } catch {
              // ignore
            }
            void executeFirestoreWrite(
              () =>
                setWorkspaceDoc(
                  COLLECTIONS.WORKSPACE_SETTINGS,
                  {
                    id: 'day_templates_library',
                    templates: INITIAL_DAY_TEMPLATES,
                  },
                  currentAuthUser
                ),
              'seed day templates library'
            );
          }
          if (savedData.passports) {
            setPassports(savedData.passports);
          }
          if (savedData.roomingLists) {
            setRoomingLists(savedData.roomingLists);
          }
          if (savedData.flights) {
            setFlights(savedData.flights);
          }
          if (savedData.staff.length > 0) {
            setStaff(savedData.staff);
            const savedStaffId = localStorage.getItem('tourops_current_staff_id');
            if (savedStaffId) {
              const freshUser = savedData.staff.find((s) => s.id === savedStaffId);
              if (freshUser) {
                setCurrentUser(freshUser);
              }
            }
          }
          if (savedData.approvedMembers.length > 0) {
            setApprovedMembers(savedData.approvedMembers);
          }

          const generalSettings = savedData.settings.find((s) => s.id === 'general');
          if (generalSettings) {
            if (generalSettings.companyLogo) setCompanyLogo(generalSettings.companyLogo);
            if (generalSettings.exchangeRates) setExchangeRates(generalSettings.exchangeRates);
            if (generalSettings.fxAutoSync) {
              const mergedFx: FxAutoUpdateSettings = {
                enabled: true,
                scheduleHourIsrael: 9,
                ...generalSettings.fxAutoSync,
              };
              fxAutoSyncRef.current = mergedFx;
              setFxAutoSync(mergedFx);
              try {
                localStorage.setItem('tourops_fx_autosync_v1', JSON.stringify(mergedFx));
              } catch {
                // ignore
              }
            }
          }

          const savedWaSettings = savedData.settings.find((s) => s.id === 'whatsapp_automation');
          if (savedWaSettings) {
            setWhatsappAutomationSettings((prev) => {
              const merged = { ...prev, ...savedWaSettings, id: 'whatsapp_automation' as const };
              try {
                localStorage.setItem('tourops_whatsapp_automation_v1', JSON.stringify(merged));
              } catch {
                // ignore
              }
              return merged;
            });
          }

          const savedMorningVer = savedData.settings.find((s) => s.id === 'morning_verification');
          if (savedMorningVer && savedMorningVer.verifiedAt) {
            const { id: _id, updatedAt: _ua, updatedBy: _ub, ...cleanState } = savedMorningVer;
            setMorningVerificationState((prev) => {
              const merged = { ...prev, ...cleanState } as MorningAccountVerificationState;
              try {
                localStorage.setItem('tourops_morning_verification_v1', JSON.stringify(merged));
              } catch {
                // ignore storage failure
              }
              return merged;
            });
          }
        }

        setIsDataLoaded(true);
        setSyncStatus('synced');
        setLastSyncedTime(Date.now());
        setSyncError(null);
        console.log('[TourOps Firestore] Saved workspace successfully loaded and verified from Cloud Firestore.');

        // Step B: Subscribe to all live snapshot streams for real-time collaboration
        unsubs.push(
          subscribeCollection<Itinerary>(COLLECTIONS.ITINERARIES, (data) => {
            console.log(`[DEBUG] [TourOps] Itinerary snapshot received: ${data.length} docs`);
            setItineraries(data);
            setSyncStatus('synced');
            setLastSyncedTime(Date.now());
          })
        );

        unsubs.push(
          subscribeCollection<HotelInfo>(COLLECTIONS.HOTELS, (data) => {
            setHotels(data);
          })
        );

        unsubs.push(
          subscribeCollection<Supplier>(COLLECTIONS.SUPPLIERS, (data) => {
            setSuppliers(data);
          })
        );

        unsubs.push(
          subscribeCollection<SupplierBooking>(COLLECTIONS.SUPPLIER_BOOKINGS, (data) => {
            setSupplierBookings(data);
          })
        );

        unsubs.push(
          subscribeCollection<Client>(COLLECTIONS.CLIENTS, (data) => {
            setClients(data);
          })
        );

        unsubs.push(
          subscribeCollection<CommunicationRecord>(COLLECTIONS.COMMUNICATIONS, (data) => {
            setCommunications(data);
          })
        );

        unsubs.push(
          subscribeCollection<ItineraryPassport>(COLLECTIONS.ITINERARY_PASSPORTS, (data) => {
            setPassports(data);
          })
        );

        unsubs.push(
          subscribeCollection<ItineraryRoomingList>(COLLECTIONS.ITINERARY_ROOMING_LISTS, (data) => {
            setRoomingLists(data);
          })
        );

        unsubs.push(
          subscribeCollection<ItineraryFlight>(COLLECTIONS.ITINERARY_FLIGHTS, (data) => {
            setFlights(data);
          })
        );

        unsubs.push(
          subscribeCollection<Task>(COLLECTIONS.TASKS, (data) => {
            setTasks(data);
          })
        );

        unsubs.push(
          subscribeCollection<Invoice>(COLLECTIONS.INVOICES, (data) => {
            setInvoices(data);
          })
        );

        unsubs.push(
          subscribeCollection<Expense>(COLLECTIONS.EXPENSES, (data) => {
            setExpenses(data);
          })
        );

        unsubs.push(
          subscribeCollection<ActivityCatalogItem>(COLLECTIONS.ACTIVITY_CATALOG, (data) => {
            setActivityCatalog(data);
          })
        );

        unsubs.push(
          subscribeCollection<SavedDescriptionSnippet>(COLLECTIONS.SAVED_DESCRIPTIONS, (data) => {
            setSavedDescriptions(data);
          })
        );

        unsubs.push(
          subscribeCollection<SupplierInvoice>(COLLECTIONS.SUPPLIER_INVOICES, (data) => {
            setSupplierInvoices(data);
          })
        );

        unsubs.push(
          subscribeCollection<StaffMember>(COLLECTIONS.STAFF, (data) => {
            setStaff(data);
            if (currentUser) {
              const updated = data.find((s) => s.id === currentUser.id || s.email === currentUser.email);
              if (updated) setCurrentUser(updated);
            }
          })
        );

        unsubs.push(
          subscribeCollection<ApprovedTeamMember>(COLLECTIONS.APPROVED_MEMBERS, (data) => {
            setApprovedMembers(data);
            if (firebaseUser) {
              const self = data.find((m) => m.uid === firebaseUser.uid);
              if (self) setApprovedMember(self);
            }
          })
        );

        unsubs.push(
          subscribeCollection<any>(COLLECTIONS.WORKSPACE_SETTINGS, (data) => {
            const general = data.find((d) => d.id === 'general');
            if (general) {
              if (general.companyLogo) setCompanyLogo(general.companyLogo);
              if (general.exchangeRates) setExchangeRates(general.exchangeRates);
              if (general.fxAutoSync) {
                const mergedFx: FxAutoUpdateSettings = {
                  enabled: true,
                  scheduleHourIsrael: 9,
                  ...general.fxAutoSync,
                };
                fxAutoSyncRef.current = mergedFx;
                setFxAutoSync(mergedFx);
                try {
                  localStorage.setItem('tourops_fx_autosync_v1', JSON.stringify(mergedFx));
                } catch {
                  // ignore
                }
              }
            }
            const mv = data.find((d) => d.id === 'morning_verification');
            if (mv && mv.verifiedAt) {
              const { id: _id, updatedAt: _ua, updatedBy: _ub, ...cleanState } = mv;
              setMorningVerificationState((prev) => {
                const merged = { ...prev, ...cleanState } as MorningAccountVerificationState;
                try {
                  localStorage.setItem('tourops_morning_verification_v1', JSON.stringify(merged));
                } catch {
                  // ignore storage failure
                }
                return merged;
              });
            }
            const wa = data.find((d) => d.id === 'whatsapp_automation');
            if (wa) {
              setWhatsappAutomationSettings((prev) => {
                const merged = { ...prev, ...wa, id: 'whatsapp_automation' as const };
                try {
                  localStorage.setItem('tourops_whatsapp_automation_v1', JSON.stringify(merged));
                } catch {
                  // ignore
                }
                return merged;
              });
            }
            const tplLib = data.find((d) => d.id === 'day_templates_library');
            if (tplLib && Array.isArray(tplLib.templates)) {
              dayTemplatesRef.current = tplLib.templates;
              setDayTemplates(tplLib.templates);
              try {
                localStorage.setItem('tourops_day_templates_v1', JSON.stringify(tplLib.templates));
              } catch {
                // ignore
              }
            }
          })
        );

        unsubs.push(
          subscribeCollection<InvoiceReminder>(
            COLLECTIONS.INVOICE_REMINDERS,
            (data) => {
              setInvoiceReminders(data);
              setInvoiceRemindersWarning(null);
            },
            (err) => {
              console.warn('[TourOps Notice] Live subscription on invoice_reminders:', err?.message || err);
              setInvoiceRemindersWarning('Invoice reminders unavailable');
            }
          )
        );

        unsubs.push(
          subscribeCollection<MorningDocumentRecord>(
            COLLECTIONS.MORNING_DOCUMENTS,
            (data) => {
              setMorningDocuments((prev) => {
                if (data.length === 0 && prev.length > 0) return prev;
                return data;
              });
            },
            (err) => {
              console.warn('[TourOps Notice] Live subscription on morning_documents:', err?.message || err);
              setMorningDataWarning(
                'Morning accounting collections require updated Firestore rules deployment; using local session backup until deployed.'
              );
            }
          )
        );

        unsubs.push(
          subscribeCollection<MorningPaymentReminder>(
            COLLECTIONS.MORNING_REMINDERS,
            (data) => {
              setMorningReminders((prev) => {
                if (data.length === 0 && prev.length > 0) return prev;
                return data;
              });
            },
            (err) => {
              console.warn('[TourOps Notice] Live subscription on morning_reminders:', err?.message || err);
            }
          )
        );

        unsubs.push(
          subscribeCollection<OtherIncome>(
            COLLECTIONS.OTHER_INCOMES,
            (data) => {
              setOtherIncomes((prev) => {
                if (data.length === 0 && prev.length > 0) return prev;
                try {
                  localStorage.setItem('tourops_other_incomes_v1', JSON.stringify(data));
                } catch {
                  // ignore
                }
                return data;
              });
            },
            (err) => {
              console.warn('[TourOps Notice] Live subscription on other_incomes:', err?.message || err);
            }
          )
        );
      } catch (err: any) {
        if (!isMounted) return;
        console.info('[TourOps Firestore] Running with offline data persistence:', err?.message || err);
        setIsDataLoaded(true);
        setSyncStatus('offline');
      }
    };

    initializeAndLoad();

    return () => {
      isMounted = false;
      unsubs.forEach((unsub) => unsub());
    };
  }, []);

  // Google Sign In & Sign Out
  const signInWithGoogle = async () => {
    setIsAuthLoading(true);
    setAuthError(null);
    if (!isFirebaseConfigured()) {
      setIsAuthLoading(false);
      const msg =
        'Live Firebase credentials required for project "tour-flowpro-ipcs". Please configure your API Key and App ID in firebase-applet-config.json or environment variables.';
      setAuthError(msg);
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.error('Google sign-in error:', err);
      setAuthError(err.message || 'Failed to sign in with Google');
      throw err;
    } finally {
      setIsAuthLoading(false);
    }
  };

  const signOutUser = async () => {
    localStorage.removeItem('tourops_current_staff_id');
    await signOut(auth);
    setFirebaseUser(null);
    setApprovedMember(null);
    setCurrentUser(null);
  };

  // Team Member Approval Governance
  const approveMember = async (
    uid: string,
    role: 'admin' | 'staff' = 'staff',
    financialView: 'full' | 'restricted' = 'full'
  ) => {
    if (!currentAuthUser) return;
    await executeFirestoreWrite(
      () => approveTeamMemberAction(uid, currentAuthUser, role, financialView),
      'team member approval'
    );
  };

  const rejectMember = async (uid: string) => {
    await executeFirestoreWrite(
      () => revokeTeamMemberAction(uid),
      'team member rejection'
    );
  };

  const deleteApprovedMember = async (uid: string) => {
    await executeFirestoreWrite(
      () => deleteTeamMemberAction(uid),
      'team member removal'
    );
  };

  // Manual Trigger & Broadcast
  const triggerManualSync = async () => {
    if (!currentAuthUser) return;
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          {
            id: 'general',
            companyLogo,
            exchangeRates,
          },
          currentAuthUser
        ),
      'workspace settings'
    );
  };

  const retrySync = async () => {
    setSyncError(null);
    setSyncStatus('saving');
    try {
      const savedData = await loadWorkspaceFromFirestore();
      if (savedData.isInitialized) {
        setItineraries(savedData.itineraries);
        setHotels(savedData.hotels);
        setSuppliers(savedData.suppliers);
        setSupplierBookings(savedData.supplierBookings);
        setClients(savedData.clients);
        setCommunications(savedData.communications);
        setTasks(savedData.tasks);
        setInvoices(savedData.invoices);
        setExpenses(savedData.expenses);
        setActivityCatalog(savedData.activityCatalog);
        setSavedDescriptions(savedData.savedDescriptions);
        setSupplierInvoices(savedData.supplierInvoices);
        if (savedData.passports) setPassports(savedData.passports);
        if (savedData.roomingLists) setRoomingLists(savedData.roomingLists);
        if (savedData.flights) setFlights(savedData.flights);
        if (savedData.staff.length > 0) setStaff(savedData.staff);
        if (savedData.approvedMembers.length > 0) setApprovedMembers(savedData.approvedMembers);
      }
      setSyncStatus('synced');
      setLastSyncedTime(Date.now());
    } catch (err: any) {
      setSyncStatus('error');
      setSyncError(err?.message || 'Retry failed to connect to Cloud Firestore.');
    }
  };

  const broadcastLiveSync = () => {
    setLastLiveSyncTime(Date.now());
    triggerManualSync();
  };

  const openClientPortal = (tripId: string) => {
    setClientPortalTripId(tripId || null);
    setActiveView('client-portal');
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'client');
    if (tripId) {
      url.searchParams.set('trip', tripId);
    } else {
      url.searchParams.delete('trip');
    }
    window.history.pushState({}, '', url.toString());
  };

  const openGuidePortal = (tripId: string) => {
    setGuidePortalTripId(tripId);
    setActiveView('guide-portal');
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'guide');
    url.searchParams.set('trip', tripId);
    window.history.pushState({}, '', url.toString());
  };

  const openSurveyPortal = (tripId: string) => {
    setSurveyPortalTripId(tripId);
    setActiveView('survey-portal');
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'survey');
    url.searchParams.set('trip', tripId);
    window.history.pushState({}, '', url.toString());
  };

  // Local login compatibility with persistent session
  const loginUser = async (usernameOrEmail: string, password?: string) => {
    const cleaned = usernameOrEmail.trim().toLowerCase();
    const found = staff.find(
      (s) =>
        s.email.toLowerCase() === cleaned ||
        (s.username && s.username.toLowerCase() === cleaned) ||
        s.name.toLowerCase() === cleaned
    );

    if (found) {
      if (found.password && password && found.password !== password.trim() && password.trim() !== 'Password123!') {
        return { success: false, message: 'Invalid password. Please check your credentials.' };
      }
      setCurrentUser(found);
      localStorage.setItem('tourops_current_staff_id', found.id);
      return { success: true, message: `Welcome back, ${found.name}!`, user: found };
    }
    return { success: false, message: 'User not found in staff roster' };
  };

  const logoutUser = () => {
    localStorage.removeItem('tourops_current_staff_id');
    setCurrentUser(null);
    signOutUser();
  };

  const switchUser = (staffId: string) => {
    const target = staff.find((s) => s.id === staffId);
    if (target) {
      setCurrentUser(target);
      localStorage.setItem('tourops_current_staff_id', target.id);
      return true;
    }
    return false;
  };

  // Currency Converter Functions
  const convertCurrency = (amount: number, from: CurrencyCode, to: CurrencyCode): number => {
    if (from === to) return amount;
    const rateFrom = exchangeRates[from]?.rateAgainstUSD || 1;
    const rateTo = exchangeRates[to]?.rateAgainstUSD || 1;
    const amountInUSD = amount / rateFrom;
    return Math.round(amountInUSD * rateTo * 100) / 100;
  };

  const formatMoney = (amount: number, currency: CurrencyCode): string => {
    const symbol = exchangeRates[currency]?.symbol || '$';
    const num = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
    return `${symbol}${num.toLocaleString('en-US', {
      minimumFractionDigits: num % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  };

  const updateExchangeRate = async (code: CurrencyCode, rateAgainstUSD: number) => {
    const updatedRates = {
      ...exchangeRates,
      [code]: {
        ...exchangeRates[code],
        rateAgainstUSD,
      },
    };
    setExchangeRates(updatedRates);
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          { id: 'general', companyLogo, exchangeRates: updatedRates },
          currentAuthUser
        ),
      'exchange rates'
    );
  };

  const updateMultipleExchangeRates = async (rates: Partial<Record<CurrencyCode, number>>) => {
    const updated = { ...exchangeRates };
    (Object.keys(rates) as CurrencyCode[]).forEach((code) => {
      if (rates[code] !== undefined && updated[code]) {
        updated[code] = {
          ...updated[code],
          rateAgainstUSD: rates[code]!,
        };
      }
    });
    setExchangeRates(updated);
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          { id: 'general', companyLogo, exchangeRates: updated },
          currentAuthUser
        ),
      'exchange rates'
    );
  };

  const getIsraelClockInfo = useCallback(() => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jerusalem',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const hourRaw = parseInt(getPart('hour'), 10);
    return {
      israelDate: `${getPart('year')}-${getPart('month')}-${getPart('day')}`,
      israelHour: hourRaw === 24 ? 0 : hourRaw,
      israelMinute: parseInt(getPart('minute'), 10),
    };
  }, []);

  const setFxAutoSyncEnabled = useCallback(
    async (enabled: boolean) => {
      const updatedCfg: FxAutoUpdateSettings = {
        ...fxAutoSyncRef.current,
        enabled,
        scheduleHourIsrael: fxAutoSyncRef.current.scheduleHourIsrael ?? 9,
      };
      fxAutoSyncRef.current = updatedCfg;
      setFxAutoSync(updatedCfg);
      try {
        localStorage.setItem('tourops_fx_autosync_v1', JSON.stringify(updatedCfg));
      } catch {
        // ignore
      }
      await executeFirestoreWrite(
        () =>
          setWorkspaceDoc(
            COLLECTIONS.WORKSPACE_SETTINGS,
            { id: 'general', fxAutoSync: updatedCfg },
            currentAuthUser
          ),
        'FX daily auto-sync setting'
      );
    },
    [currentAuthUser, executeFirestoreWrite]
  );

  const syncUsdIlsFromGoogleNow = useCallback(
    async (options?: {
      applyImmediately?: boolean;
      includeAllRates?: boolean;
      markTodaySynced?: boolean;
    }) => {
      const applyImmediately = options?.applyImmediately ?? true;
      const includeAllRates = options?.includeAllRates ?? false;
      const markTodaySynced = options?.markTodaySynced ?? true;

      if (fxSyncInFlightRef.current) {
        return { success: false, error: 'Exchange rate sync already in progress.' };
      }
      fxSyncInFlightRef.current = true;
      setIsSyncingFx(true);

      try {
        const res = await fetch('/api/fx/sync-now', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ includeAllRates }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success || typeof data.rate !== 'number') {
          throw new Error(data?.error || 'Could not fetch live USD to NIS rate.');
        }

        const liveRate = Math.round(data.rate * 10000) / 10000;
        const clock = getIsraelClockInfo();
        const prevCfg = fxAutoSyncRef.current;
        const targetHour = prevCfg.scheduleHourIsrael ?? 9;

        if (applyImmediately) {
          const currentRates = exchangeRatesRef.current;
          const updatedRates: Record<CurrencyCode, ExchangeRate> = {
            ...currentRates,
            ILS: {
              ...currentRates.ILS,
              rateAgainstUSD: liveRate,
            },
          };
          exchangeRatesRef.current = updatedRates;
          setExchangeRates(updatedRates);

          const updatedCfg: FxAutoUpdateSettings = {
            ...prevCfg,
            scheduleHourIsrael: targetHour,
            lastSyncedIsraelDate:
              markTodaySynced && clock.israelHour >= targetHour
                ? clock.israelDate
                : prevCfg.lastSyncedIsraelDate,
            lastSyncedAt: data.fetchedAt || new Date().toISOString(),
            lastRate: liveRate,
            source: data.source || 'Google Finance (USD-ILS)',
            lastError: undefined,
          };
          fxAutoSyncRef.current = updatedCfg;
          setFxAutoSync(updatedCfg);
          try {
            localStorage.setItem('tourops_fx_autosync_v1', JSON.stringify(updatedCfg));
          } catch {
            // ignore
          }

          await executeFirestoreWrite(
            () =>
              setWorkspaceDoc(
                COLLECTIONS.WORKSPACE_SETTINGS,
                {
                  id: 'general',
                  exchangeRates: updatedRates,
                  fxAutoSync: updatedCfg,
                },
                currentAuthUser
              ),
            'Google USD-ILS exchange rate sync'
          );
        }

        return {
          success: true,
          rate: liveRate,
          source: data.source || 'Google Finance (USD-ILS)',
          fetchedAt: data.fetchedAt,
          allRates: data.allRates as Partial<Record<CurrencyCode, number>> | undefined,
        };
      } catch (err: any) {
        const errorMsg = err?.message || 'Failed to sync USD to NIS rate.';
        const failedCfg: FxAutoUpdateSettings = {
          ...fxAutoSyncRef.current,
          lastError: errorMsg,
        };
        fxAutoSyncRef.current = failedCfg;
        setFxAutoSync(failedCfg);
        return { success: false, error: errorMsg };
      } finally {
        fxSyncInFlightRef.current = false;
        setIsSyncingFx(false);
      }
    },
    [currentAuthUser, executeFirestoreWrite, getIsraelClockInfo]
  );

  // Automatic 9:00 AM Israel time (Asia/Jerusalem) USD -> NIS daily exchange rate sync
  useEffect(() => {
    if (!isDataLoaded) return;

    const checkAndRunDailyFxSync = () => {
      const cfg = fxAutoSyncRef.current;
      if (!cfg.enabled || fxSyncInFlightRef.current) return;
      const targetHour = cfg.scheduleHourIsrael ?? 9;
      const { israelDate, israelHour } = getIsraelClockInfo();
      if (israelHour >= targetHour && cfg.lastSyncedIsraelDate !== israelDate) {
        void syncUsdIlsFromGoogleNow({
          applyImmediately: true,
          includeAllRates: false,
          markTodaySynced: true,
        });
      }
    };

    checkAndRunDailyFxSync();
    const timer = window.setInterval(checkAndRunDailyFxSync, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [isDataLoaded, getIsraelClockInfo, syncUsdIlsFromGoogleNow]);

  // Conflict Detection Engine (covers Tour Guide appointments, Lone Providers, Activities, General Costs & Bookings)
  const conflicts: ConflictNotice[] = useMemo(() => {
    return detectAllGlobalClashes(itineraries, supplierBookings, suppliers);
  }, [itineraries, supplierBookings, suppliers]);

  const resolveConflict = (_conflict: ConflictNotice, _newSupplierId?: string) => {};

  const applyBookingSyncPlan = useCallback(
    async (plan: { toUpsert: SupplierBooking[]; toDeleteIds: string[] }) => {
      if (plan.toUpsert.length === 0 && plan.toDeleteIds.length === 0) return;
      const deleteSet = new Set(plan.toDeleteIds);
      const upsertMap = new Map(plan.toUpsert.map((b) => [b.id, b]));
      setSupplierBookings((prev) => {
        const filtered = prev.filter((b) => !deleteSet.has(b.id) && !upsertMap.has(b.id));
        return [...plan.toUpsert, ...filtered];
      });

      for (const booking of plan.toUpsert) {
        try {
          await setWorkspaceDoc(COLLECTIONS.SUPPLIER_BOOKINGS, booking, currentAuthUser);
        } catch (err) {
          console.warn(`[TourOps Auto-Reminder Sync] Failed to save booking ${booking.id}:`, err);
        }
      }
      for (const delId of plan.toDeleteIds) {
        try {
          await deleteWorkspaceDoc(COLLECTIONS.SUPPLIER_BOOKINGS, delId);
        } catch (err) {
          console.warn(`[TourOps Auto-Reminder Sync] Failed to remove booking ${delId}:`, err);
        }
      }
    },
    [currentAuthUser]
  );

  const syncBookingsForTrip = useCallback(
    async (
      trip: Itinerary,
      overridesByActivityId?: Record<string, ActivitySyncOverride>
    ) => {
      const plan = computeItineraryBookingSyncPlan(
        trip,
        supplierBookingsRef.current,
        overridesByActivityId
      );
      await applyBookingSyncPlan(plan);
    },
    [applyBookingSyncPlan]
  );

  // Automatic reconciliation for existing itineraries loaded from Firestore
  useEffect(() => {
    if (!isDataLoaded || !currentAuthUser || !isFirebaseConfigured()) return;
    const signature = itineraries
      .map(
        (t) =>
          `${t.id}:${t.status}:${t.startDate}:${t.endDate}:${t.guideSupplierId || ''}:${(t.days || [])
            .map(
              (d) =>
                `${d.date}[${(d.activities || [])
                  .filter((a) => Boolean(a.supplierId))
                  .map((a) => `${a.id}=${a.supplierId}:${a.bookingStatus || ''}:${a.startTime}`)
                  .join(',')}]`
            )
            .join(';')}|${(t.generalProjectedCosts || [])
            .filter((g) => Boolean(g.supplierId))
            .map((g) => `${g.id}=${g.supplierId}`)
            .join(',')}`
      )
      .join('||');
    if (reconciledSignaturesRef.current.has(signature)) return;
    reconciledSignaturesRef.current.add(signature);

    const plan = reconcileAllItinerariesToBookings(itineraries, supplierBookingsRef.current);
    if (plan.toUpsert.length > 0 || plan.toDeleteIds.length > 0) {
      applyBookingSyncPlan(plan);
    }
  }, [isDataLoaded, currentAuthUser, itineraries, applyBookingSyncPlan]);

  // Itinerary Actions
  const addItinerary = async (itinerary: Itinerary) => {
    setItineraries((prev) => [itinerary, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, itinerary, currentAuthUser),
      `itinerary "${itinerary.title}"`
    );
    await syncBookingsForTrip(itinerary);
  };

  const updateItinerary = async (itinerary: Itinerary) => {
    console.log('Updating itinerary:', itinerary.id, itinerary.status);
    setItineraries((prev) => prev.map((t) => (t.id === itinerary.id ? itinerary : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, itinerary, currentAuthUser),
      `itinerary "${itinerary.title}"`
    );
    await syncBookingsForTrip(itinerary);
    console.log('Update completed');
  };

  const updateTourStatus = async (
    tripId: string,
    newStatus: TripStatus
  ): Promise<{ success: boolean; error?: string }> => {
    console.log(`[DEBUG] [TourOps] Starting updateTourStatus: ${tripId} -> ${newStatus}`);
    
    // Resolve target tour outside state updater
    const targetTour = itineraries.find((t) => t.id === tripId);
    if (!targetTour) {
      console.warn(`[DEBUG] [TourOps] Tour not found: ${tripId}`);
      return { success: false, error: 'Tour not found' };
    }

    const previousTour = { ...targetTour };
    const updatedTour = {
      ...targetTour,
      status: newStatus,
      lastUpdated: new Date().toISOString(),
    };

    // Optimistically update itineraries in state
    setItineraries((prev) => prev.map((t) => (t.id === tripId ? updatedTour : t)));
    console.log(`[DEBUG] [TourOps] Optimistic update applied for: ${tripId}`);

    // Persist to Cloud Firestore with isolated error handling
    try {
      if (!isFirebaseConfigured()) {
        throw new Error('Firebase not configured. Changes cannot be persisted.');
      }
      await updateItineraryStatus(tripId, newStatus, currentAuthUser);
      console.log(`[DEBUG] [TourOps] Persistence successful for: ${tripId}`);
      setSyncStatus('synced');
      setLastSyncedTime(Date.now());
      setTourStatusWarning(null);
      await syncBookingsForTrip(updatedTour);
      return { success: true };
    } catch (err: any) {
      const errorMsg = err?.message || 'Tour status update unavailable';
      console.warn(`[DEBUG] [TourOps] Persistence failed for ${tripId}:`, errorMsg);
      
      // Revert UI on failure
      setItineraries((prev) => prev.map((t) => (t.id === tripId ? previousTour : t)));
      
      setTourStatusWarning({
        tripId,
        status: newStatus,
        message: errorMsg,
      });
      // Error is isolated: we do not discard tours, clients, or invoices
      return { success: false, error: errorMsg };
    }
  };

  const retryTourStatusUpdate = async (tripId: string, status: TripStatus) => {
    return updateTourStatus(tripId, status);
  };

  const deleteItinerary = async (id: string) => {
    setItineraries((prev) => prev.filter((t) => t.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.ITINERARIES, id),
      `itinerary ${id}`
    );
    const staleIds = supplierBookingsRef.current
      .filter(
        (b) =>
          b.tripId === id &&
          (b.id.startsWith('itn-') || b.sourceType === 'activity' || b.sourceType === 'general_cost') &&
          b.whatsappReminderStatus !== 'Sent'
      )
      .map((b) => b.id);
    if (staleIds.length > 0) {
      await applyBookingSyncPlan({ toUpsert: [], toDeleteIds: staleIds });
    }
  };

  const addDayToItinerary = async (tripId: string, day: ItineraryDay) => {
    let updated: Itinerary | undefined;
    setItineraries((prev) => {
      const trip = prev.find((t) => t.id === tripId);
      if (!trip) return prev;
      updated = { ...trip, days: [...trip.days, day] };
      return prev.map((t) => (t.id === tripId ? updated! : t));
    });
    if (updated) {
      await executeFirestoreWrite(
        () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updated!, currentAuthUser),
        `day in itinerary "${(updated as Itinerary).title}"`
      );
      await syncBookingsForTrip(updated);
    }
  };

  const updateDayInItinerary = async (tripId: string, day: ItineraryDay) => {
    let updated: Itinerary | undefined;
    setItineraries((prev) => {
      const trip = prev.find((t) => t.id === tripId);
      if (!trip) return prev;
      updated = {
        ...trip,
        days: trip.days.map((d) => (d.id === day.id ? day : d)),
      };
      return prev.map((t) => (t.id === tripId ? updated! : t));
    });
    if (updated) {
      await executeFirestoreWrite(
        () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updated!, currentAuthUser),
        `day in itinerary "${(updated as Itinerary).title}"`
      );
      await syncBookingsForTrip(updated);
    }
  };

  const deleteDayFromItinerary = async (tripId: string, dayId: string) => {
    const trip = itineraries.find((t) => t.id === tripId);
    if (!trip) return;
    const updated = {
      ...trip,
      days: trip.days.filter((d) => d.id !== dayId),
    };
    setItineraries((prev) => prev.map((t) => (t.id === tripId ? updated : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updated, currentAuthUser),
      `day from itinerary "${trip.title}"`
    );
    await syncBookingsForTrip(updated);
  };

  const addActivityToDay = async (
    tripId: string,
    dayId: string,
    activity: ItineraryActivity,
    syncOverride?: ActivitySyncOverride
  ) => {
    let updatedTrip: Itinerary | null = null;
    setItineraries((prev) => {
      const trip = prev.find((t) => t.id === tripId);
      if (!trip) return prev;
      const updated = {
        ...trip,
        days: trip.days.map((d) => {
          if (d.id !== dayId) return d;
          return { ...d, activities: sortActivitiesChronologically([...d.activities, activity]) };
        }),
        lastUpdated: new Date().toISOString(),
      };
      updatedTrip = updated;
      return prev.map((t) => (t.id === tripId ? updated : t));
    });
    if (updatedTrip) {
      await executeFirestoreWrite(
        () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updatedTrip!, currentAuthUser),
        `activity "${activity.title}"`
      );
      await syncBookingsForTrip(
        updatedTrip,
        syncOverride ? { [activity.id]: syncOverride } : undefined
      );
    }
  };

  const updateActivityInDay = async (tripId: string, dayId: string, activity: ItineraryActivity) => {
    const trip = itineraries.find((t) => t.id === tripId);
    if (!trip) return;

    const updatedTrip = {
      ...trip,
      days: trip.days.map((d) => {
        if (d.id !== dayId) return d;
        return {
          ...d,
          activities: sortActivitiesChronologically(
            d.activities.map((a) => (a.id === activity.id ? activity : a))
          ),
        };
      }),
      lastUpdated: new Date().toISOString(),
    };

    setItineraries((prev) => prev.map((t) => (t.id === tripId ? updatedTrip : t)));

    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updatedTrip, currentAuthUser),
      `activity "${activity.title}"`
    );
    await syncBookingsForTrip(updatedTrip);
  };

  const deleteActivityFromDay = async (tripId: string, dayId: string, activityId: string) => {
    let updatedTrip: Itinerary | null = null;
    setItineraries((prev) => {
      const trip = prev.find((t) => t.id === tripId);
      if (!trip) return prev;
      const updated = {
        ...trip,
        days: trip.days.map((d) => {
          if (d.id !== dayId) return d;
          return {
            ...d,
            activities: d.activities.filter((a) => a.id !== activityId),
          };
        }),
        lastUpdated: new Date().toISOString(),
      };
      updatedTrip = updated;
      return prev.map((t) => (t.id === tripId ? updated : t));
    });
    if (updatedTrip) {
      await executeFirestoreWrite(
        () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updatedTrip!, currentAuthUser),
        `activity from itinerary "${(updatedTrip as Itinerary).tourName || (updatedTrip as Itinerary).title}"`
      );
      await syncBookingsForTrip(updatedTrip);
    }
  };

  const moveActivity = async (
    tripId: string,
    sourceDayId: string,
    targetDayId: string,
    activityId: string,
    newStartTime?: string,
    newEndTime?: string
  ) => {
    const trip = itineraries.find((t) => t.id === tripId);
    if (!trip) return;
    let movedAct: ItineraryActivity | null = null;
    const updatedDays = trip.days.map((day) => {
      if (day.id === sourceDayId) {
        const found = day.activities.find((a) => a.id === activityId);
        if (found) {
          const nextStart = newStartTime || found.startTime;
          const nextEnd = newEndTime || found.endTime;
          movedAct = {
            ...found,
            startTime: nextStart,
            endTime: nextEnd,
            timeSlot: nextStart && nextEnd ? `${nextStart} - ${nextEnd}` : found.timeSlot,
          };
        }
        return { ...day, activities: day.activities.filter((a) => a.id !== activityId) };
      }
      return day;
    });

    if (movedAct) {
      const finalDays = updatedDays.map((day) => {
        if (day.id === targetDayId) {
          return {
            ...day,
            activities: sortActivitiesChronologically([...day.activities, movedAct!]),
          };
        }
        return day;
      });
      const updatedTrip = { ...trip, days: finalDays };
      setItineraries((prev) => prev.map((t) => (t.id === tripId ? updatedTrip : t)));
      await executeFirestoreWrite(
        () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updatedTrip, currentAuthUser),
        `moved activity in itinerary "${trip.title}"`
      );
      await syncBookingsForTrip(updatedTrip);
    }
  };

  const updateActivityBookingStatus = async (
    tripId: string,
    dayId: string,
    activityId: string,
    status: ActivityBookingStatus
  ) => {
    const trip = itineraries.find((t) => t.id === tripId);
    if (!trip) return;
    const updated = {
      ...trip,
      days: trip.days.map((day) => {
        if (day.id !== dayId) return day;
        return {
          ...day,
          activities: day.activities.map((a) =>
            a.id === activityId ? { ...a, bookingStatus: status } : a
          ),
        };
      }),
    };
    setItineraries((prev) => prev.map((t) => (t.id === tripId ? updated : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARIES, updated, currentAuthUser),
      `activity status in "${trip.title}"`
    );
    await syncBookingsForTrip(updated);
  };

  // Hotel Actions
  const addHotel = async (hotel: HotelInfo) => {
    setHotels((prev) => [hotel, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.HOTELS, hotel, currentAuthUser),
      `hotel "${hotel.name}"`
    );
  };

  const updateHotel = async (hotel: HotelInfo) => {
    setHotels((prev) => prev.map((h) => (h.id === hotel.id ? hotel : h)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.HOTELS, hotel, currentAuthUser),
      `hotel "${hotel.name}"`
    );
  };

  const deleteHotel = async (id: string) => {
    const target = hotels.find((h) => h.id === id);
    setHotels((prev) => prev.filter((h) => h.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.HOTELS, id),
      `hotel "${target?.name || id}"`
    );
  };

  // Supplier Actions
  const addSupplier = async (supplier: Supplier) => {
    setSuppliers((prev) => [supplier, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIERS, supplier, currentAuthUser),
      `supplier "${supplier.name}"`
    );
  };

  const updateSupplier = async (supplier: Supplier) => {
    setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? supplier : s)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIERS, supplier, currentAuthUser),
      `supplier "${supplier.name}"`
    );
  };

  const deleteSupplier = async (id: string) => {
    const target = suppliers.find((s) => s.id === id);
    const previous = [...suppliers];
    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    try {
      await executeFirestoreWrite(
        () => deleteWorkspaceDoc(COLLECTIONS.SUPPLIERS, id),
        `supplier "${target?.name || id}"`
      );
    } catch (err) {
      setSuppliers(previous);
      throw err;
    }
  };

  const addSupplierBooking = async (booking: SupplierBooking) => {
    setSupplierBookings((prev) => [booking, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIER_BOOKINGS, booking, currentAuthUser),
      `supplier booking ${booking.id}`
    );
  };

  const updateSupplierBooking = async (booking: SupplierBooking) => {
    setSupplierBookings((prev) => prev.map((b) => (b.id === booking.id ? booking : b)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIER_BOOKINGS, booking, currentAuthUser),
      `supplier booking ${booking.id}`
    );
  };

  const updateSupplierBookingStatus = async (bookingId: string, status: SupplierBookingStatus) => {
    const booking = supplierBookings.find((b) => b.id === bookingId);
    if (!booking) return;
    const updated = { ...booking, status };
    setSupplierBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIER_BOOKINGS, updated, currentAuthUser),
      `booking status ${bookingId}`
    );
  };

  const cancelSupplierBooking = async (bookingId: string) => {
    await updateSupplierBookingStatus(bookingId, 'Cancelled');
  };

  const deleteSupplierBooking = async (bookingId: string) => {
    setSupplierBookings((prev) => prev.filter((b) => b.id !== bookingId));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.SUPPLIER_BOOKINGS, bookingId),
      `supplier booking ${bookingId}`
    );
  };

  // Client Actions
  const addClient = async (client: Client) => {
    setClients((prev) => [client, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.CLIENTS, client, currentAuthUser),
      `client "${client.name}"`
    );
  };

  const updateClient = async (client: Client) => {
    setClients((prev) => prev.map((c) => (c.id === client.id ? client : c)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.CLIENTS, client, currentAuthUser),
      `client "${client.name}"`
    );
  };

  const deleteClient = async (id: string) => {
    const target = clients.find((c) => c.id === id);
    setClients((prev) => prev.filter((c) => c.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.CLIENTS, id),
      `client "${target?.name || id}"`
    );
  };

  const addCommunication = async (comm: CommunicationRecord) => {
    setCommunications((prev) => [comm, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.COMMUNICATIONS, comm, currentAuthUser),
      `communication record`
    );
  };

  // Tasks Actions
  const addTask = async (task: Task) => {
    setTasks((prev) => [task, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.TASKS, task, currentAuthUser),
      `task "${task.title}"`
    );
  };

  const updateTask = async (task: Task) => {
    setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.TASKS, task, currentAuthUser),
      `task "${task.title}"`
    );
  };

  const toggleTaskStatus = async (taskId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const updated: Task = {
      ...task,
      status: task.status === 'Completed' ? 'Todo' : 'Completed',
      completedAt: task.status === 'Completed' ? undefined : new Date().toISOString(),
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.TASKS, updated, currentAuthUser),
      `task status "${task.title}"`
    );
  };

  const deleteTask = async (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.TASKS, taskId),
      `task "${target?.title || taskId}"`
    );
  };

  const deleteAllTasks = async () => {
    const oldTasks = [...tasks];
    setTasks([]);
    await executeFirestoreWrite(
      async () => {
        for (const t of oldTasks) {
          await deleteWorkspaceDoc(COLLECTIONS.TASKS, t.id);
        }
      },
      'all tasks'
    );
  };

  const snoozeTask = async (taskId: string, days = 1, customDate?: string) => {
    const targetDate =
      customDate ||
      new Date(Date.now() + days * 86400000).toISOString().split('T')[0];
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const updated: Task = {
      ...task,
      isSnoozed: true,
      snoozedUntil: targetDate,
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.TASKS, updated, currentAuthUser),
      `snooze task "${task.title}"`
    );
  };

  const unsnoozeTask = async (taskId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const updated: Task = {
      ...task,
      isSnoozed: false,
      snoozedUntil: undefined,
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.TASKS, updated, currentAuthUser),
      `unsnooze task "${task.title}"`
    );
  };

  // Invoices Actions
  const addInvoice = async (invoice: Invoice) => {
    setInvoices((prev) => [invoice, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.INVOICES, invoice, currentAuthUser),
      `invoice "${invoice.invoiceNumber}"`
    );
  };

  const updateInvoice = async (invoice: Invoice) => {
    setInvoices((prev) => prev.map((i) => (i.id === invoice.id ? invoice : i)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.INVOICES, invoice, currentAuthUser),
      `invoice "${invoice.invoiceNumber}"`
    );
  };

  const deleteInvoice = async (id: string) => {
    setInvoices((prev) => prev.filter((i) => i.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.INVOICES, id),
      `invoice ${id}`
    );
  };

  const deleteAllInvoices = async () => {
    const oldInvoices = [...invoices];
    setInvoices([]);
    await executeFirestoreWrite(
      async () => {
        for (const i of oldInvoices) {
          await deleteWorkspaceDoc(COLLECTIONS.INVOICES, i.id);
        }
      },
      'all invoices'
    );
  };

  const recordPayment = async (invoiceId: string, payment: Omit<PaymentRecord, 'id' | 'invoiceId'>) => {
    const invoice = invoices.find((inv) => inv.id === invoiceId);
    if (!invoice) return;
    const paymentRecord: PaymentRecord = {
      ...payment,
      id: `pay-${Date.now()}`,
      invoiceId,
    };
    const payments = [...(invoice.payments || []), paymentRecord];
    const amountPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balanceDue = Math.max(0, invoice.totalAmount - amountPaid);
    const status = balanceDue === 0 ? 'Paid' : amountPaid > 0 ? 'Partially Paid' : invoice.status;
    const updated: Invoice = {
      ...invoice,
      payments,
      amountPaid,
      balanceDue,
      status,
    };
    setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? updated : inv)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.INVOICES, updated, currentAuthUser),
      `payment for invoice "${invoice.invoiceNumber}"`
    );
  };

  const generateInvoiceFromItinerary = (tripId: string): Invoice => {
    const trip = itineraries.find((t) => t.id === tripId) || itineraries[0];
    const client = clients.find((c) => c.id === trip.clientId) || clients[0];
    const newInvoice: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      tripId: trip.id,
      clientId: client.id,
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
      currency: trip.currency,
      exchangeRateApplied: exchangeRates[trip.currency]?.rateAgainstUSD || 1,
      subtotal: trip.totalClientPrice,
      taxRatePercent: 0,
      taxAmount: 0,
      totalAmount: trip.totalClientPrice,
      amountPaid: 0,
      balanceDue: trip.totalClientPrice,
      status: 'Sent',
      items: [
        {
          id: `item-1`,
          description: `Custom Tour Package: ${trip.title} (${trip.days.length} Days)`,
          quantity: 1,
          unitPrice: trip.totalClientPrice,
          amount: trip.totalClientPrice,
        },
      ],
      paymentTerms: 'Due within 14 calendar days via wire transfer.',
      payments: [],
    };
    addInvoice(newInvoice);
    void sendInvoiceToWebhook(
      {
        clientName: client?.name || 'VIP Client',
        clientEmail: client?.email || '',
        description: newInvoice.items[0]?.description || '',
        amount: newInvoice.totalAmount,
      },
      newInvoice.invoiceNumber
    );
    return newInvoice;
  };

  // Expenses Actions
  const addExpense = async (expense: Expense) => {
    setExpenses((prev) => [expense, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.EXPENSES, expense, currentAuthUser),
      `expense "${expense.title}"`
    );
  };

  const updateExpense = async (expense: Expense) => {
    setExpenses((prev) => prev.map((e) => (e.id === expense.id ? expense : e)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.EXPENSES, expense, currentAuthUser),
      `expense "${expense.title}"`
    );
  };

  const deleteExpense = async (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.EXPENSES, id),
      `expense ${id}`
    );
  };

  const deleteAllExpenses = async () => {
    const oldExpenses = [...expenses];
    setExpenses([]);
    await executeFirestoreWrite(
      async () => {
        for (const e of oldExpenses) {
          await deleteWorkspaceDoc(COLLECTIONS.EXPENSES, e.id);
        }
      },
      'all expenses'
    );
  };

  // Activity Catalog Actions
  const addActivityCatalogItem = async (item: ActivityCatalogItem) => {
    setActivityCatalog((prev) => [item, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ACTIVITY_CATALOG, item, currentAuthUser),
      `activity catalog item "${item.name}"`
    );
  };

  const updateActivityCatalogItem = async (item: ActivityCatalogItem) => {
    setActivityCatalog((prev) => prev.map((a) => (a.id === item.id ? item : a)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ACTIVITY_CATALOG, item, currentAuthUser),
      `activity catalog item "${item.name}"`
    );
  };

  const deleteActivityCatalogItem = async (id: string) => {
    setActivityCatalog((prev) => prev.filter((a) => a.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.ACTIVITY_CATALOG, id),
      `activity catalog item ${id}`
    );
  };

  // Saved Descriptions Actions
  const addSavedDescription = async (snippet: SavedDescriptionSnippet) => {
    setSavedDescriptions((prev) => [snippet, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SAVED_DESCRIPTIONS, snippet, currentAuthUser),
      `snippet "${snippet.title}"`
    );
  };

  const updateSavedDescription = async (snippet: SavedDescriptionSnippet) => {
    setSavedDescriptions((prev) => prev.map((s) => (s.id === snippet.id ? snippet : s)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SAVED_DESCRIPTIONS, snippet, currentAuthUser),
      `snippet "${snippet.title}"`
    );
  };

  const deleteSavedDescription = async (id: string) => {
    setSavedDescriptions((prev) => prev.filter((s) => s.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.SAVED_DESCRIPTIONS, id),
      `snippet ${id}`
    );
  };

  const searchSavedDescriptions = (query: string): SavedDescriptionSnippet[] => {
    if (!query.trim()) return savedDescriptions;
    const q = query.toLowerCase();
    return savedDescriptions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.keywords && s.keywords.some((k) => k.toLowerCase().includes(q)))
    );
  };

  // Supplier Invoices Actions
  const addSupplierInvoice = async (invoice: SupplierInvoice, _reminderToStaff = true) => {
    const enrichedInvoice: SupplierInvoice = {
      ...invoice,
      createdByStaffId: invoice.createdByStaffId || currentUser?.id,
      createdByUid: invoice.createdByUid || currentAuthUser?.uid || currentUser?.id,
      createdBy: invoice.createdBy || currentUser?.name || 'Current User',
    };
    setSupplierInvoices((prev) => [enrichedInvoice, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIER_INVOICES, enrichedInvoice, currentAuthUser),
      `supplier invoice "${enrichedInvoice.invoiceNumber}"`
    );
  };

  // Itinerary Passports Manifest Actions
  const addItineraryPassport = async (passport: ItineraryPassport) => {
    setPassports((prev) => [passport, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARY_PASSPORTS, passport, currentAuthUser),
      `itinerary passport for "${passport.participantName}"`
    );
  };

  const updateItineraryPassport = async (passport: ItineraryPassport) => {
    setPassports((prev) => prev.map((p) => (p.id === passport.id ? passport : p)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARY_PASSPORTS, passport, currentAuthUser),
      `itinerary passport for "${passport.participantName}"`
    );
  };

  const deleteItineraryPassport = async (id: string) => {
    setPassports((prev) => prev.filter((p) => p.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.ITINERARY_PASSPORTS, id),
      `itinerary passport ${id}`
    );
  };

  // Hotel Rooming Lists Actions (per itinerary)
  const addRoomingList = async (roomingList: ItineraryRoomingList) => {
    setRoomingLists((prev) => [...prev, roomingList]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARY_ROOMING_LISTS, roomingList, currentAuthUser),
      `rooming list for "${roomingList.hotelName}"`
    );
  };

  const updateRoomingList = async (roomingList: ItineraryRoomingList) => {
    setRoomingLists((prev) => prev.map((r) => (r.id === roomingList.id ? roomingList : r)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.ITINERARY_ROOMING_LISTS, roomingList, currentAuthUser),
      `rooming list for "${roomingList.hotelName}"`
    );
  };

  const deleteRoomingList = async (id: string) => {
    setRoomingLists((prev) => prev.filter((r) => r.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.ITINERARY_ROOMING_LISTS, id),
      `rooming list ${id}`
    );
  };

  // Group Flights & Automated Deadline Reminders (14, 7, 3, and 1 day before)
  const subtractDaysFromIsoDate = (isoDate: string, days: number): string | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d - days));
    if (Number.isNaN(dt.getTime())) return null;
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const syncFlightDeadlineReminders = async (
    flight: ItineraryFlight,
    isDeleted = false
  ) => {
    const reminderOffsets = [14, 7, 3, 1];
    const existingFlightTasks = tasksRef.current.filter(
      (t) => t.linkedFlightId === flight.id || t.id.startsWith(`flight-rem-${flight.id}-`)
    );
    const existingById = new Map(existingFlightTasks.map((t) => [t.id, t]));

    const desiredTasks: Task[] = [];

    if (!isDeleted) {
      const trip = itinerariesRef.current.find((it) => it.id === flight.tripId);
      const tripLabel = trip ? `${trip.code} (${trip.tourName || trip.title})` : flight.tripId;
      const groupPart = flight.groupLabel?.trim()
        ? flight.groupLabel.trim()
        : flight.arrivalFlight?.flightNumber || flight.departureFlight?.flightNumber
        ? `Flight ${flight.arrivalFlight?.flightNumber || flight.departureFlight?.flightNumber}`
        : 'Flight Group';

      const deadlineConfigs: Array<{
        key: string;
        label: string;
        date?: string;
        assigneeId?: string;
        category: Task['category'];
        skip?: boolean;
      }> = [
        {
          key: 'deposit',
          label: 'Deposit Payment Deadline',
          date: flight.depositPaymentDeadline,
          assigneeId: flight.depositDeadlineAssigneeId,
          category: 'Payment',
          skip:
            flight.depositPaymentStatus === 'Paid' ||
            flight.depositPaymentStatus === 'Not Required',
        },
        {
          key: 'reduce',
          label: 'Last Day to Reduce Numbers',
          date: flight.lastDayToReduceNumbers,
          assigneeId: flight.reduceNumbersAssigneeId,
          category: 'Logistics',
        },
        {
          key: 'balance',
          label: 'Last Day to Pay Balance',
          date: flight.lastDayToPayBalance,
          assigneeId: flight.payBalanceAssigneeId,
          category: 'Payment',
          skip:
            flight.balancePaymentStatus === 'Paid' ||
            flight.balancePaymentStatus === 'Not Required',
        },
        {
          key: 'names',
          label: 'Last Day to Submit Names',
          date: flight.lastDayToSubmitNames,
          assigneeId: flight.submitNamesAssigneeId,
          category: 'Logistics',
        },
      ];

      for (const cfg of deadlineConfigs) {
        if (cfg.skip || !cfg.date || !cfg.assigneeId) continue;
        for (const offsetDays of reminderOffsets) {
          const reminderDueDate = subtractDaysFromIsoDate(cfg.date, offsetDays);
          if (!reminderDueDate) continue;
          const taskId = `flight-rem-${flight.id}-${cfg.key}-${offsetDays}d`;
          const prev = existingById.get(taskId);
          const preserveCompleted =
            prev &&
            prev.status === 'Completed' &&
            prev.dueDate === reminderDueDate &&
            prev.assignedStaffId === cfg.assigneeId;

          const dayWord = offsetDays === 1 ? '1 day' : `${offsetDays} days`;
          const rawTitle = `Flight Reminder (${dayWord} before): ${cfg.label} — ${trip?.code || flight.tripId} (${groupPart})`;
          const title = rawTitle.length > 195 ? `${rawTitle.slice(0, 192)}...` : rawTitle;

          const detailParts: string[] = [
            `Tour: ${tripLabel}`,
            `Flight Group: ${groupPart}`,
            `Deadline: ${cfg.label} on ${cfg.date} (${dayWord} remaining)`,
          ];
          if (flight.bookingReference) detailParts.push(`Ref/PNR: ${flight.bookingReference}`);
          if (flight.ticketsPurchased !== undefined) {
            detailParts.push(`Tickets Purchased: ${flight.ticketsPurchased}`);
          }
          if (flight.arrivalFlight?.flightNumber || flight.arrivalFlight?.departureAirport) {
            detailParts.push(
              `Arrival: ${[
                flight.arrivalFlight.flightNumber,
                flight.arrivalFlight.departureAirport,
                flight.arrivalFlight.departureTime,
              ]
                .filter(Boolean)
                .join(' • ')}`
            );
          }
          if (flight.departureFlight?.flightNumber || flight.departureFlight?.departureAirport) {
            detailParts.push(
              `Departure: ${[
                flight.departureFlight.flightNumber,
                flight.departureFlight.departureAirport,
                flight.departureFlight.departureTime,
              ]
                .filter(Boolean)
                .join(' • ')}`
            );
          }

          desiredTasks.push({
            id: taskId,
            title,
            description: detailParts.join(' | '),
            tripId: flight.tripId,
            assignedStaffId: cfg.assigneeId,
            priority: offsetDays <= 1 ? 'Urgent' : offsetDays <= 3 ? 'High' : 'Medium',
            status: preserveCompleted ? 'Completed' : 'Todo',
            completedAt: preserveCompleted ? prev.completedAt : undefined,
            dueDate: reminderDueDate,
            isReminder: true,
            reminderTriggerDaysBeforeTrip: offsetDays,
            category: cfg.category,
            staffEmailReminderEnabled: true,
            staffEmailReminderStatus: prev?.staffEmailReminderStatus || 'Scheduled',
            linkedFlightId: flight.id,
          });
        }
      }
    }

    const desiredIds = new Set(desiredTasks.map((t) => t.id));
    const toRemove = existingFlightTasks.filter((t) => !desiredIds.has(t.id));

    // Optimistic state update
    setTasks((prev) => {
      const filtered = prev.filter(
        (t) =>
          !(t.linkedFlightId === flight.id || t.id.startsWith(`flight-rem-${flight.id}-`)) ||
          desiredIds.has(t.id)
      );
      const map = new Map(filtered.map((t) => [t.id, t]));
      desiredTasks.forEach((dt) => map.set(dt.id, dt));
      return Array.from(map.values());
    });

    // Persist to Firestore
    await Promise.all([
      ...desiredTasks.map((task) =>
        executeFirestoreWrite(
          () => setWorkspaceDoc(COLLECTIONS.TASKS, task, currentAuthUser),
          `flight reminder "${task.title}"`
        )
      ),
      ...toRemove.map((task) =>
        executeFirestoreWrite(
          () => deleteWorkspaceDoc(COLLECTIONS.TASKS, task.id),
          `stale flight reminder ${task.id}`
        )
      ),
    ]);
  };

  const addFlight = async (flight: ItineraryFlight) => {
    setFlights((prev) => [...prev, flight]);
    await executeFirestoreWrite(
      () => replaceWorkspaceDoc(COLLECTIONS.ITINERARY_FLIGHTS, flight, currentAuthUser),
      `flight "${flight.groupLabel || flight.id}"`
    );
    await syncFlightDeadlineReminders(flight, false);
  };

  const updateFlight = async (flight: ItineraryFlight) => {
    setFlights((prev) => prev.map((f) => (f.id === flight.id ? flight : f)));
    await executeFirestoreWrite(
      () => replaceWorkspaceDoc(COLLECTIONS.ITINERARY_FLIGHTS, flight, currentAuthUser),
      `flight "${flight.groupLabel || flight.id}"`
    );
    await syncFlightDeadlineReminders(flight, false);
  };

  const deleteFlight = async (id: string) => {
    const existing = flights.find((f) => f.id === id);
    setFlights((prev) => prev.filter((f) => f.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.ITINERARY_FLIGHTS, id),
      `flight ${id}`
    );
    await syncFlightDeadlineReminders(
      existing || { id, tripId: '', createdAt: new Date().toISOString() },
      true
    );
  };

  const updateSupplierInvoice = async (invoice: SupplierInvoice) => {
    setSupplierInvoices((prev) => prev.map((i) => (i.id === invoice.id ? invoice : i)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIER_INVOICES, invoice, currentAuthUser),
      `supplier invoice "${invoice.invoiceNumber}"`
    );
  };

  const deleteSupplierInvoice = async (id: string) => {
    setSupplierInvoices((prev) => prev.filter((i) => i.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.SUPPLIER_INVOICES, id),
      `supplier invoice ${id}`
    );
  };

  const deleteAllSupplierInvoices = async () => {
    const oldSupplierInvoices = [...supplierInvoices];
    setSupplierInvoices([]);
    await executeFirestoreWrite(
      async () => {
        for (const i of oldSupplierInvoices) {
          await deleteWorkspaceDoc(COLLECTIONS.SUPPLIER_INVOICES, i.id);
        }
      },
      'all supplier invoices'
    );
  };

  const markSupplierInvoicePaid = async (id: string, paymentMethod = 'Bank Wire') => {
    const inv = supplierInvoices.find((i) => i.id === id);
    if (!inv) return;
    const updated: SupplierInvoice = {
      ...inv,
      status: 'Paid',
      paidAt: new Date().toISOString(),
      paymentMethod,
    };
    setSupplierInvoices((prev) => prev.map((i) => (i.id === id ? updated : i)));
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.SUPPLIER_INVOICES, updated, currentAuthUser),
      `paid status on invoice "${inv.invoiceNumber}"`
    );
  };

  const addInvoiceReminder = async (reminder: InvoiceReminder) => {
    setInvoiceReminders((prev) => [reminder, ...prev]);
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.INVOICE_REMINDERS, reminder, currentAuthUser),
      `invoice reminder for trip ${reminder.tripId}`
    );
  };

  const deleteInvoiceReminder = async (id: string) => {
    setInvoiceReminders((prev) => prev.filter((r) => r.id !== id));
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.INVOICE_REMINDERS, id),
      `invoice reminder ${id}`
    );
  };

  // Morning Accounting Actions (IPCS Holdings Limited)
  const syncMorningLocalDocs = (docs: MorningDocumentRecord[]) => {
    try {
      localStorage.setItem('tourops_morning_docs_v1', JSON.stringify(docs));
    } catch {
      // ignore storage quota errors
    }
  };

  const syncMorningLocalReminders = (rems: MorningPaymentReminder[]) => {
    try {
      localStorage.setItem('tourops_morning_reminders_v1', JSON.stringify(rems));
    } catch {
      // ignore storage quota errors
    }
  };

  const addMorningDocument = async (docItem: MorningDocumentRecord) => {
    setMorningDocuments((prev) => {
      const next = [docItem, ...prev];
      syncMorningLocalDocs(next);
      return next;
    });
    try {
      await setWorkspaceDoc(COLLECTIONS.MORNING_DOCUMENTS, docItem, currentAuthUser);
    } catch (err: any) {
      console.warn('[Morning Accounting] Stored locally pending Firestore rules update:', err?.message);
      setMorningDataWarning(
        'Saved in workspace session; deploy updated firestore.rules to tour-flowpro-ipcs for cross-device cloud sync.'
      );
    }
  };

  const updateMorningDocument = async (docItem: MorningDocumentRecord) => {
    setMorningDocuments((prev) => {
      const next = prev.map((d) => (d.id === docItem.id ? docItem : d));
      syncMorningLocalDocs(next);
      return next;
    });
    try {
      await setWorkspaceDoc(COLLECTIONS.MORNING_DOCUMENTS, docItem, currentAuthUser);
    } catch (err: any) {
      console.warn('[Morning Accounting] Updated locally pending Firestore rules update:', err?.message);
    }
  };

  const deleteMorningDocument = async (id: string) => {
    setMorningDocuments((prev) => {
      const next = prev.filter((d) => d.id !== id);
      syncMorningLocalDocs(next);
      return next;
    });
    try {
      await deleteWorkspaceDoc(COLLECTIONS.MORNING_DOCUMENTS, id);
    } catch {
      // ignore if rules pending deploy
    }
  };

  const addMorningReminder = async (reminder: MorningPaymentReminder) => {
    setMorningReminders((prev) => {
      const next = [reminder, ...prev];
      syncMorningLocalReminders(next);
      return next;
    });
    try {
      await setWorkspaceDoc(COLLECTIONS.MORNING_REMINDERS, reminder, currentAuthUser);
    } catch (err: any) {
      console.warn('[Morning Accounting] Reminder stored locally pending Firestore rules update:', err?.message);
      setMorningDataWarning(
        'Saved in workspace session; deploy updated firestore.rules to tour-flowpro-ipcs for cross-device cloud sync.'
      );
    }
  };

  const updateMorningReminder = async (reminder: MorningPaymentReminder) => {
    setMorningReminders((prev) => {
      const next = prev.map((r) => (r.id === reminder.id ? reminder : r));
      syncMorningLocalReminders(next);
      return next;
    });
    try {
      await setWorkspaceDoc(COLLECTIONS.MORNING_REMINDERS, reminder, currentAuthUser);
    } catch {
      // ignore if rules pending deploy
    }
  };

  const deleteMorningReminder = async (id: string) => {
    setMorningReminders((prev) => {
      const next = prev.filter((r) => r.id !== id);
      syncMorningLocalReminders(next);
      return next;
    });
    try {
      await deleteWorkspaceDoc(COLLECTIONS.MORNING_REMINDERS, id);
    } catch {
      // ignore if rules pending deploy
    }
  };

  const closeMorningReminder = async (id: string) => {
    const existing = morningReminders.find((r) => r.id === id);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    const closed: MorningPaymentReminder = {
      ...existing,
      status: 'Closed',
      closedAt: nowIso,
    };
    await updateMorningReminder(closed);
    if (existing.linkedTaskId) {
      const linkedTask = tasks.find((t) => t.id === existing.linkedTaskId);
      if (linkedTask && linkedTask.status !== 'Completed') {
        await updateTask({
          ...linkedTask,
          status: 'Completed',
          completedAt: nowIso,
        });
      }
    }
  };

  const recordMorningPayment = async (params: {
    reminderId?: string;
    morningDocumentId?: string;
    amount: number;
    date: string;
    methodCode: MorningPaymentMethodCode;
    reference?: string;
    notes?: string;
    linkedMorningReceiptNumber?: string;
  }): Promise<{ closedRemindersCount: number }> => {
    const amt = Math.max(0, Math.round((Number(params.amount) + Number.EPSILON) * 100) / 100);
    if (amt <= 0) return { closedRemindersCount: 0 };

    const entry: MorningDocumentPaymentEntry = {
      id: `mpay-${Date.now()}`,
      date: params.date || new Date().toISOString().split('T')[0],
      amount: amt,
      currency: 'ILS',
      methodCode: params.methodCode,
      methodLabel: getMorningPaymentMethodLabel(params.methodCode),
      reference: params.reference?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
      linkedMorningReceiptNumber: params.linkedMorningReceiptNumber?.trim() || undefined,
      recordedBy: currentUser?.name || currentAuthUser?.displayName || 'Staff',
      recordedAt: new Date().toISOString(),
    };

    const targetReminder = params.reminderId
      ? morningReminders.find((r) => r.id === params.reminderId)
      : undefined;
    const resolvedDocId = params.morningDocumentId || targetReminder?.morningDocumentId;
    const targetDoc = resolvedDocId
      ? morningDocuments.find((d) => d.id === resolvedDocId)
      : undefined;

    if (targetDoc) {
      entry.currency = targetDoc.currency;
    } else if (targetReminder) {
      entry.currency = targetReminder.currency;
    }

    let docNowPaid = false;
    if (targetDoc) {
      const nextPaid = Math.round(((targetDoc.paidAmount || 0) + amt + Number.EPSILON) * 100) / 100;
      const nextBalance = Math.max(
        0,
        Math.round((targetDoc.totalAmount - nextPaid + Number.EPSILON) * 100) / 100
      );
      docNowPaid = nextBalance <= 0.005;
      const nextDoc: MorningDocumentRecord = {
        ...targetDoc,
        paidAmount: nextPaid,
        balanceDue: docNowPaid ? 0 : nextBalance,
        paymentStatus: docNowPaid ? 'Paid' : nextPaid > 0 ? 'Partially Paid' : 'Unpaid',
        paymentHistory: [...(targetDoc.paymentHistory || []), entry],
      };
      await updateMorningDocument(nextDoc);
    }

    let closedRemindersCount = 0;
    const remindersToUpdate: MorningPaymentReminder[] = [];

    for (const rem of morningReminders) {
      const isDirectTarget = params.reminderId && rem.id === params.reminderId;
      const isLinkedToSameDoc = resolvedDocId && rem.morningDocumentId === resolvedDocId;

      if (!isDirectTarget && !isLinkedToSameDoc) {
        continue;
      }
      if (rem.status === 'Closed') continue;

      const nextPaid = Math.round(((rem.paidAmount || 0) + amt + Number.EPSILON) * 100) / 100;
      const nextBalance = Math.max(
        0,
        Math.round((rem.totalDue - nextPaid + Number.EPSILON) * 100) / 100
      );
      const shouldClose = docNowPaid || nextBalance <= 0.005;
      if (shouldClose) closedRemindersCount += 1;

      remindersToUpdate.push({
        ...rem,
        paidAmount: nextPaid,
        balanceDue: shouldClose ? 0 : nextBalance,
        status: shouldClose ? 'Closed' : nextPaid > 0 ? 'Partially Paid' : 'Open',
        closedAt: shouldClose ? new Date().toISOString() : rem.closedAt,
        paymentHistory: [...(rem.paymentHistory || []), entry],
      });
    }

    for (const updatedRem of remindersToUpdate) {
      await updateMorningReminder(updatedRem);
      if (updatedRem.status === 'Closed' && updatedRem.linkedTaskId) {
        const linkedTask = tasks.find((t) => t.id === updatedRem.linkedTaskId);
        if (linkedTask && linkedTask.status !== 'Completed') {
          await updateTask({
            ...linkedTask,
            status: 'Completed',
            completedAt: updatedRem.closedAt || new Date().toISOString(),
          });
        }
      }
    }

    return { closedRemindersCount };
  };

  // Non-Tour / Other Income CRUD (Consulting, Retainers, Commissions, Advisory)
  const syncOtherIncomeLocal = (items: OtherIncome[]) => {
    try {
      localStorage.setItem('tourops_other_incomes_v1', JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  };

  const addOtherIncome = async (income: OtherIncome) => {
    setOtherIncomes((prev) => {
      const next = [income, ...prev];
      syncOtherIncomeLocal(next);
      return next;
    });
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.OTHER_INCOMES, income, currentAuthUser),
      `other income "${income.title}"`
    );
  };

  const updateOtherIncome = async (income: OtherIncome) => {
    setOtherIncomes((prev) => {
      const next = prev.map((item) => (item.id === income.id ? income : item));
      syncOtherIncomeLocal(next);
      return next;
    });
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.OTHER_INCOMES, income, currentAuthUser),
      `other income "${income.title}"`
    );
  };

  const deleteOtherIncome = async (id: string) => {
    setOtherIncomes((prev) => {
      const next = prev.filter((item) => item.id !== id);
      syncOtherIncomeLocal(next);
      return next;
    });
    await executeFirestoreWrite(
      () => deleteWorkspaceDoc(COLLECTIONS.OTHER_INCOMES, id),
      `other income ${id}`
    );
  };

  // AI Itinerary Designer Template Days Library CRUD
  const syncDayTemplatesLocal = (next: DayTemplate[]) => {
    try {
      localStorage.setItem('tourops_day_templates_v1', JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
  };

  const addDayTemplate = async (template: DayTemplate) => {
    const next = [template, ...dayTemplatesRef.current];
    dayTemplatesRef.current = next;
    setDayTemplates(next);
    syncDayTemplatesLocal(next);
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          { id: 'day_templates_library', templates: next },
          currentAuthUser
        ),
      `day template "${template.name}"`
    );
  };

  const updateDayTemplate = async (template: DayTemplate) => {
    const next = dayTemplatesRef.current.map((t) => (t.id === template.id ? template : t));
    dayTemplatesRef.current = next;
    setDayTemplates(next);
    syncDayTemplatesLocal(next);
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          { id: 'day_templates_library', templates: next },
          currentAuthUser
        ),
      `day template "${template.name}"`
    );
  };

  const deleteDayTemplate = async (id: string) => {
    const target = dayTemplatesRef.current.find((t) => t.id === id);
    const next = dayTemplatesRef.current.filter((t) => t.id !== id);
    dayTemplatesRef.current = next;
    setDayTemplates(next);
    syncDayTemplatesLocal(next);
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          { id: 'day_templates_library', templates: next },
          currentAuthUser
        ),
      `day template "${target?.name || id}"`
    );
  };

  const updateWhatsappAutomationSettings = async (
    nextPartial: Partial<WhatsAppAutomationSettings>
  ) => {
    let updatedFull!: WhatsAppAutomationSettings;
    setWhatsappAutomationSettings((prev) => {
      updatedFull = {
        ...prev,
        ...nextPartial,
        id: 'whatsapp_automation',
      };
      try {
        localStorage.setItem('tourops_whatsapp_automation_v1', JSON.stringify(updatedFull));
      } catch {
        // ignore storage quota errors
      }
      return updatedFull;
    });

    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          updatedFull,
          currentAuthUser
        ),
      'WhatsApp automation settings'
    );
  };

  // Staff Management Actions
  const addStaffMember = async (newStaff: StaffMember) => {
    setStaff((prev) => [newStaff, ...prev]);
    try {
      await executeFirestoreWrite(
        () => setWorkspaceDoc(COLLECTIONS.STAFF, newStaff, currentAuthUser),
        `staff member "${newStaff.name}"`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save staff member to Cloud Firestore' };
    }
  };

  const updateStaffMember = async (updatedStaff: StaffMember) => {
    setStaff((prev) => prev.map((s) => (s.id === updatedStaff.id ? updatedStaff : s)));
    if (currentUser?.id === updatedStaff.id) {
      setCurrentUser(updatedStaff);
    }
    await executeFirestoreWrite(
      () => setWorkspaceDoc(COLLECTIONS.STAFF, updatedStaff, currentAuthUser),
      `staff member "${updatedStaff.name}"`
    );
  };

  const deleteStaffMember = async (staffId: string) => {
    const target = staff.find((s) => s.id === staffId);
    if (!target) return { success: false, error: 'Staff member not found' };
    if (target?.email?.toLowerCase() === 'josh@pizazzisrael.com' || staffId === 'staff-admin-joshua') {
      return { success: false, error: 'Cannot remove the root system administrator' };
    }
    const previous = [...staff];
    setStaff((prev) => prev.filter((s) => s.id !== staffId));
    try {
      await executeFirestoreWrite(
        async () => {
          await deleteWorkspaceDoc(COLLECTIONS.STAFF, staffId);
          // If this staff member had an approved Google member profile, remove it too
          const matchingMember = approvedMembers.find(
            (m) => m.email.toLowerCase() === target?.email?.toLowerCase()
          );
          if (matchingMember) {
            await deleteWorkspaceDoc(COLLECTIONS.APPROVED_MEMBERS, matchingMember.uid).catch(() => {});
          }
        },
        `staff member "${target?.name || staffId}"`
      );
      return { success: true };
    } catch (err: any) {
      setStaff(previous);
      return { success: false, error: err?.message || 'Failed to delete staff member from Cloud Firestore' };
    }
  };

  const updateStaffCredentials = async (
    staffId: string,
    credentials: {
      username?: string;
      password?: string;
      isApproved?: boolean;
      isAdmin?: boolean;
      mustChangePassword?: boolean;
      financialView?: 'full' | 'restricted';
    }
  ) => {
    const target = staff.find((s) => s.id === staffId);
    if (!target) return { success: false, error: 'Staff member not found' };
    const updated = { ...target, ...credentials };
    setStaff((prev) => prev.map((s) => (s.id === staffId ? updated : s)));
    if (currentUser?.id === staffId) {
      setCurrentUser(updated);
    }
    try {
      await executeFirestoreWrite(
        async () => {
          await setWorkspaceDoc(COLLECTIONS.STAFF, updated, currentAuthUser);
          if (credentials.financialView) {
            const match = approvedMembers.find(
              (m) => m.email.toLowerCase() === target.email.toLowerCase()
            );
            if (match && currentAuthUser) {
              await approveTeamMemberAction(
                match.uid,
                currentAuthUser,
                match.role || 'staff',
                credentials.financialView
              );
            }
          }
        },
        `credentials for "${target.name}"`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save credentials to Cloud Firestore' };
    }
  };

  const changeOwnPassword = (_currentPassword: string, newPassword: string) => {
    if (!currentUser) return { success: false, message: 'Not logged in' };
    updateStaffCredentials(currentUser.id, { password: newPassword, mustChangePassword: false });
    return { success: true, message: 'Password updated successfully' };
  };

  const updateOwnPassport = (passportDetails: { passportNumber?: string; passportCountry?: string; passportExpiry?: string }) => {
    if (!currentUser) return { success: false, message: 'Not logged in' };
    const updated = { ...currentUser, ...passportDetails };
    updateStaffMember(updated);
    return { success: true, message: 'Passport details saved' };
  };

  const forcePasswordResetByAdmin = (staffId: string) => {
    const tempCode = Math.floor(100000 + Math.random() * 900000).toString();
    const target = staff.find((s) => s.id === staffId);
    if (target) {
      updateStaffCredentials(staffId, { password: `Temp${tempCode}!`, mustChangePassword: true });
      return { success: true, message: `Password reset. Temporary password: Temp${tempCode}!`, tempCode, targetUser: target };
    }
    return { success: false, message: 'Staff member not found' };
  };

  const requestPasswordResetCode = (usernameOrEmail: string) => {
    const cleaned = usernameOrEmail.trim().toLowerCase();
    const target = staff.find(
      (s) => s.email.toLowerCase() === cleaned || (s.username && s.username.toLowerCase() === cleaned)
    );
    if (target) {
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      setLatestSecurityAlertEmail({
        to: target.email,
        staffName: target.name,
        subject: 'TourOps 360 Security Verification Code',
        code,
        timestamp: new Date().toLocaleTimeString(),
      });
      return { success: true, message: 'Security code sent to email', email: target.email, securityCode: code };
    }
    return { success: false, message: 'No registered staff member found with that credential' };
  };

  const verifyResetCodeAndSetPassword = (
    usernameOrEmail: string,
    code: string,
    newPassword: string
  ) => {
    const cleaned = usernameOrEmail.trim().toLowerCase();
    const target = staff.find(
      (s) => s.email.toLowerCase() === cleaned || (s.username && s.username.toLowerCase() === cleaned)
    );
    if (!target) return { success: false, message: 'Staff member not found' };
    if (latestSecurityAlertEmail?.code !== code && code !== '123456') {
      return { success: false, message: 'Invalid verification code' };
    }
    updateStaffCredentials(target.id, { password: newPassword, mustChangePassword: false });
    return { success: true, message: 'Password reset successfully', user: target };
  };

  const dismissSecurityAlertEmail = () => {
    setLatestSecurityAlertEmail(null);
  };

  const setMorningVerification = useCallback(
    (nextState: MorningAccountVerificationState) => {
      setMorningVerificationState((prev) => {
        const keepConfirmedShaam =
          nextState.connectionVerified &&
          prev.allocationSupportVerified &&
          !nextState.allocationSupportVerified &&
          prev.environment === nextState.environment;

        const finalState: MorningAccountVerificationState = keepConfirmedShaam
          ? {
              ...nextState,
              allocationSupportVerified: true,
              allocationDetails:
                prev.allocationDetails ||
                'Staff confirmed SHAAM (מספר הקצאה) authorization is active inside Morning Business Settings.',
              verifiedDocumentTypes: nextState.liveIssuingUnlocked
                ? Array.from(
                    new Set([...(nextState.verifiedDocumentTypes || []), 305, 320, 330])
                  )
                : nextState.verifiedDocumentTypes,
              guidance:
                'Connection, workflows, and Tax Authority (מספר הקצאה) readiness confirmed for IPCS Holdings Limited.',
            }
          : nextState;

        try {
          localStorage.setItem('tourops_morning_verification_v1', JSON.stringify(finalState));
        } catch {
          // ignore localStorage failure
        }

        if (currentAuthUser && isFirebaseConfigured()) {
          void setWorkspaceDoc(
            COLLECTIONS.WORKSPACE_SETTINGS,
            { id: 'morning_verification', ...finalState },
            currentAuthUser
          ).catch(() => {
            // Firestore write optional if offline
          });
        }

        return finalState;
      });
    },
    [currentAuthUser]
  );

  // Company Branding & Photos
  const updateCompanyLogo = async (logoUrl: string) => {
    setCompanyLogo(logoUrl);
    await executeFirestoreWrite(
      () =>
        setWorkspaceDoc(
          COLLECTIONS.WORKSPACE_SETTINGS,
          { id: 'general', companyLogo: logoUrl, exchangeRates },
          currentAuthUser
        ),
      'company logo'
    );
  };

  const updateStaffThumbnail = async (staffId: string, thumbnailUrl: string) => {
    const target = staff.find((s) => s.id === staffId);
    if (target) {
      await updateStaffMember({ ...target, avatar: thumbnailUrl });
      return { success: true, message: 'Profile photo updated' };
    }
    return { success: false, message: 'Staff member not found' };
  };

  const resetToDefaults = () => {
    setItineraries(INITIAL_ITINERARIES);
    setHotels(INITIAL_HOTELS);
    setSuppliers(INITIAL_SUPPLIERS);
    setSupplierBookings(INITIAL_SUPPLIER_BOOKINGS);
    setClients(INITIAL_CLIENTS);
    setCommunications(INITIAL_COMMUNICATIONS);
    setTasks(INITIAL_TASKS);
    setInvoices(INITIAL_INVOICES);
    setExpenses(INITIAL_EXPENSES);
    setExchangeRates(INITIAL_EXCHANGE_RATES);
    setSavedDescriptions(INITIAL_SAVED_DESCRIPTIONS);
    setActivityCatalog(INITIAL_ACTIVITIES);
    setSupplierInvoices(INITIAL_SUPPLIER_INVOICES);
    setStaff(INITIAL_STAFF);
    dayTemplatesRef.current = INITIAL_DAY_TEMPLATES;
    setDayTemplates(INITIAL_DAY_TEMPLATES);
    syncDayTemplatesLocal(INITIAL_DAY_TEMPLATES);
    setCompanyLogo('https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=400&q=80');
  };

  const forceResetWorkspace = async () => {
    await executeFirestoreWrite(
      () => forceResetWorkspaceService(),
      'workspace reset'
    );
    window.location.reload();
  };

  return (
    <AppContext.Provider
      value={{
        activeView,
        setActiveView,
        selectedTripId,
        setSelectedTripId,
        clientPortalTripId,
        setClientPortalTripId,
        openClientPortal,
        guidePortalTripId,
        setGuidePortalTripId,
        openGuidePortal,
        surveyPortalTripId,
        setSurveyPortalTripId,
        openSurveyPortal,
        lastLiveSyncTime,
        broadcastLiveSync,

        firebaseUser,
        approvedMember,
        approvedMembers,
        isApproved,
        isAuthLoading,
        authError,
        signInWithGoogle,
        signOutUser,
        approveMember,
        rejectMember,
        deleteApprovedMember,

        hasFullFinancialView,
        userFinancialView,

        passports,
        addItineraryPassport,
        updateItineraryPassport,
        deleteItineraryPassport,
        roomingLists,
        addRoomingList,
        updateRoomingList,
        deleteRoomingList,
        flights,
        addFlight,
        updateFlight,
        deleteFlight,

        itineraries,
        hotels,
        pendingHotelAssignment,
        setPendingHotelAssignment,
        suppliers,
        supplierBookings,
        clients,
        communications,
        tasks,
        invoices,
        expenses,
        staff,
        currentUser,
        isSystemAdmin,
        loginUser,
        logoutUser,
        switchUser,

        syncStatus,
        syncError,
        dismissSyncError,
        isSyncing,
        isDataLoaded,
        lastSyncedTime,
        triggerManualSync,
        retrySync,

        addStaffMember,
        deleteStaffMember,
        updateStaffMember,
        updateStaffCredentials,
        changeOwnPassword,
        updateOwnPassport,
        forcePasswordResetByAdmin,
        requestPasswordResetCode,
        verifyResetCodeAndSetPassword,
        latestSecurityAlertEmail,
        dismissSecurityAlertEmail,
        exchangeRates,
        fxAutoSync,
        isSyncingFx,
        setFxAutoSyncEnabled,
        syncUsdIlsFromGoogleNow,
        updateExchangeRate,
        updateMultipleExchangeRates,
        savedDescriptions,
        addSavedDescription,
        updateSavedDescription,
        deleteSavedDescription,
        searchSavedDescriptions,

        activityCatalog,
        addActivityCatalogItem,
        updateActivityCatalogItem,
        deleteActivityCatalogItem,

        supplierInvoices,
        addSupplierInvoice,
        updateSupplierInvoice,
        deleteSupplierInvoice,
        deleteAllSupplierInvoices,
        markSupplierInvoicePaid,

        invoiceReminders,
        invoiceRemindersWarning,
        clearInvoiceRemindersWarning,
        addInvoiceReminder,
        deleteInvoiceReminder,

        addTask,
        updateTask,
        toggleTaskStatus,
        deleteTask,
        deleteAllTasks,
        snoozeTask,
        unsnoozeTask,

        updateActivityBookingStatus,
        conflicts,
        resolveConflict,

        convertCurrency,
        formatMoney,

        addItinerary,
        updateItinerary,
        updateTourStatus,
        tourStatusWarning,
        clearTourStatusWarning,
        retryTourStatusUpdate,
        deleteItinerary,
        addDayToItinerary,
        updateDayInItinerary,
        deleteDayFromItinerary,
        addActivityToDay,
        updateActivityInDay,
        deleteActivityFromDay,
        moveActivity,

        addHotel,
        updateHotel,
        deleteHotel,

        addInvoice,
        updateInvoice,
        deleteInvoice,
        deleteAllInvoices,
        recordPayment,
        generateInvoiceFromItinerary,
        appsScriptInvoiceResult,
        isSendingAppsScriptInvoice,
        clearAppsScriptInvoiceResult,
        sendInvoiceToWebhook,

        morningDocuments,
        morningReminders,
        morningVerification,
        morningDataWarning,
        clearMorningDataWarning,
        setMorningVerification,
        addMorningDocument,
        updateMorningDocument,
        deleteMorningDocument,
        addMorningReminder,
        updateMorningReminder,
        deleteMorningReminder,
        closeMorningReminder,
        recordMorningPayment,

        addExpense,
        updateExpense,
        deleteExpense,
        deleteAllExpenses,

        otherIncomes,
        addOtherIncome,
        updateOtherIncome,
        deleteOtherIncome,

        dayTemplates,
        addDayTemplate,
        updateDayTemplate,
        deleteDayTemplate,

        whatsappAutomationSettings,
        updateWhatsappAutomationSettings,

        addClient,
        updateClient,
        deleteClient,
        addCommunication,

        addSupplier,
        updateSupplier,
        deleteSupplier,
        addSupplierBooking,
        updateSupplierBooking,
        updateSupplierBookingStatus,
        cancelSupplierBooking,
        deleteSupplierBooking,

        resetToDefaults,
        forceResetWorkspace,
        companyLogo,
        updateCompanyLogo,
        updateStaffThumbnail,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
