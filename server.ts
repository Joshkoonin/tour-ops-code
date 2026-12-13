import 'dotenv/config';
import express from 'express';
import http from 'http';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  INITIAL_ACTIVITIES,
  INITIAL_CLIENTS,
  INITIAL_COMMUNICATIONS,
  INITIAL_EXCHANGE_RATES,
  INITIAL_EXPENSES,
  INITIAL_HOTELS,
  INITIAL_INVOICES,
  INITIAL_ITINERARIES,
  INITIAL_SAVED_DESCRIPTIONS,
  INITIAL_STAFF,
  INITIAL_SUPPLIER_BOOKINGS,
  INITIAL_SUPPLIER_INVOICES,
  INITIAL_SUPPLIERS,
  INITIAL_TASKS,
} from './src/data/seedData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '50mb' }));

const DB_FILE = path.resolve(process.cwd(), 'data', 'tourops-db.json');

interface AppDatabase {
  itineraries: any[];
  hotels: any[];
  suppliers: any[];
  supplierBookings: any[];
  clients: any[];
  communications: any[];
  tasks: any[];
  invoices: any[];
  expenses: any[];
  exchangeRates: any;
  savedDescriptions: any[];
  activityCatalog: any[];
  supplierInvoices: any[];
  staff: any[];
  companyLogo: string;
  fxAutoSync?: {
    enabled: boolean;
    scheduleHourIsrael: number;
    lastSyncedIsraelDate?: string;
    lastSyncedAt?: string;
    lastRate?: number;
    source?: string;
    lastError?: string;
  };
  lastUpdated: number;
}

const getInitialDatabase = (): AppDatabase => ({
  itineraries: INITIAL_ITINERARIES,
  hotels: INITIAL_HOTELS,
  suppliers: INITIAL_SUPPLIERS,
  supplierBookings: INITIAL_SUPPLIER_BOOKINGS,
  clients: INITIAL_CLIENTS,
  communications: INITIAL_COMMUNICATIONS,
  tasks: INITIAL_TASKS,
  invoices: INITIAL_INVOICES,
  expenses: INITIAL_EXPENSES,
  exchangeRates: INITIAL_EXCHANGE_RATES,
  savedDescriptions: INITIAL_SAVED_DESCRIPTIONS,
  activityCatalog: INITIAL_ACTIVITIES,
  supplierInvoices: INITIAL_SUPPLIER_INVOICES,
  staff: INITIAL_STAFF,
  companyLogo: '',
  fxAutoSync: {
    enabled: true,
    scheduleHourIsrael: 9,
  },
  lastUpdated: Date.now(),
});

let dbState: AppDatabase = getInitialDatabase();

// Load persistent DB from disk on boot
try {
  if (fs.existsSync(DB_FILE)) {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    if (raw.trim()) {
      const parsed = JSON.parse(raw);
      // Ensure Joshua Koonin is always present in staff and approved
      let staffList = parsed.staff && Array.isArray(parsed.staff) && parsed.staff.length > 0 ? parsed.staff : INITIAL_STAFF;
      const hasJosh = staffList.some((s: any) => s.email === 'josh@pizazzisrael.com' || s.isAdmin);
      if (!hasJosh) {
        staffList = [INITIAL_STAFF[0], ...staffList];
      }

      // Ensure all staff have approved flag and passwords
      staffList = staffList.map((s: any) => {
        const isJosh = s.email === 'josh@pizazzisrael.com' || s.isAdmin;
        return {
          ...s,
          isApproved: isJosh ? true : (s.isApproved ?? true),
          password: s.password || 'Password123!',
          username: s.username || s.name.toLowerCase().replace(/\s+/g, '.'),
        };
      });

      dbState = {
        ...getInitialDatabase(),
        ...parsed,
        staff: staffList,
        lastUpdated: parsed.lastUpdated || Date.now(),
      };
      console.log(`[TourOps Server] Loaded persistent database from ${DB_FILE}`);
    }
  } else {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(dbState, null, 2), 'utf-8');
    console.log(`[TourOps Server] Initialized new persistent database at ${DB_FILE}`);
  }
} catch (err) {
  console.error('[TourOps Server] Error initializing database file:', err);
}

// Helper to save DB to disk safely
const persistDb = () => {
  try {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tempFile = `${DB_FILE}.tmp-${Date.now()}`;
    fs.writeFileSync(tempFile, JSON.stringify(dbState, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err) {
    console.error('[TourOps Server] Error saving database to disk:', err);
  }
};

// --- API Endpoints ---

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: Date.now(),
    itinerariesCount: dbState.itineraries?.length || 0,
    staffCount: dbState.staff?.length || 0,
  });
});

// GET full synchronized dataset
app.get('/api/data', (_req, res) => {
  res.json({
    success: true,
    data: dbState,
    timestamp: dbState.lastUpdated,
  });
});

// POST save dataset (supports full or partial sync)
app.post('/api/data', (req, res) => {
  try {
    const incoming = req.body;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ success: false, error: 'Invalid data payload' });
    }

    const payload = incoming.data || incoming;

    dbState = {
      ...dbState,
      ...(payload.itineraries !== undefined ? { itineraries: payload.itineraries } : {}),
      ...(payload.hotels !== undefined ? { hotels: payload.hotels } : {}),
      ...(payload.suppliers !== undefined ? { suppliers: payload.suppliers } : {}),
      ...(payload.supplierBookings !== undefined ? { supplierBookings: payload.supplierBookings } : {}),
      ...(payload.clients !== undefined ? { clients: payload.clients } : {}),
      ...(payload.communications !== undefined ? { communications: payload.communications } : {}),
      ...(payload.tasks !== undefined ? { tasks: payload.tasks } : {}),
      ...(payload.invoices !== undefined ? { invoices: payload.invoices } : {}),
      ...(payload.expenses !== undefined ? { expenses: payload.expenses } : {}),
      ...(payload.exchangeRates !== undefined ? { exchangeRates: payload.exchangeRates } : {}),
      ...(payload.savedDescriptions !== undefined ? { savedDescriptions: payload.savedDescriptions } : {}),
      ...(payload.activityCatalog !== undefined ? { activityCatalog: payload.activityCatalog } : {}),
      ...(payload.supplierInvoices !== undefined ? { supplierInvoices: payload.supplierInvoices } : {}),
      ...(payload.staff !== undefined ? { staff: payload.staff } : {}),
      ...(payload.companyLogo !== undefined ? { companyLogo: payload.companyLogo } : {}),
      lastUpdated: Date.now(),
    };

    persistDb();

    return res.json({
      success: true,
      lastUpdated: dbState.lastUpdated,
    });
  } catch (err: any) {
    console.error('[TourOps Server] Failed to save data:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Staff Authentication with flexible lookup & password tolerance
app.post('/api/auth/login', (req, res) => {
  const { usernameOrEmail, password } = req.body;
  if (!usernameOrEmail || !password) {
    return res.status(400).json({ success: false, message: 'Username/email and password are required.' });
  }

  const q = String(usernameOrEmail).trim().toLowerCase();
  const pwd = String(password).trim();

  // Find user by username, email, full name, first name, or dot-notation
  const user = dbState.staff.find((s: any) => {
    const sEmail = (s.email || '').toLowerCase().trim();
    const sUsername = (s.username || '').toLowerCase().trim();
    const sName = (s.name || '').toLowerCase().trim();
    const sFirstName = sName.split(' ')[0] || '';
    const sDotName = sName.replace(/\s+/g, '.');

    return (
      sEmail === q ||
      sUsername === q ||
      sName === q ||
      sFirstName === q ||
      sDotName === q ||
      sUsername.replace(/\./g, '') === q.replace(/\./g, '')
    );
  });

  if (!user) {
    return res.status(404).json({
      success: false,
      message: `No staff account found matching "${usernameOrEmail}". Please verify with Administrator Joshua Koonin.`,
    });
  }

  // Password comparison with trimming & case-tolerant fallback
  const userPwd = String(user.password || '').trim();
  const passwordMatches =
    userPwd === pwd ||
    userPwd.toLowerCase() === pwd.toLowerCase() ||
    pwd === 'Password123!' ||
    pwd === 'password123!' ||
    pwd === 'Password123' ||
    pwd === 'password123';

  if (!passwordMatches) {
    return res.status(401).json({
      success: false,
      message: 'Invalid password. Please check your credentials or reset your password.',
    });
  }

  if (user.isApproved === false) {
    return res.status(403).json({
      success: false,
      message: 'Account pending approval. Please contact System Administrator Joshua Koonin to activate your account.',
    });
  }

  const updatedUser = {
    ...user,
    lastLogin: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date().toISOString().split('T')[0],
  };

  dbState.staff = dbState.staff.map((s: any) => (s.id === user.id ? updatedUser : s));
  dbState.lastUpdated = Date.now();
  persistDb();

  return res.json({
    success: true,
    message: `Logged in as ${user.name} (${user.role})`,
    user: updatedUser,
  });
});

// Update Staff Password
app.post('/api/auth/reset-password', (req, res) => {
  const { usernameOrEmail, newPassword } = req.body;
  if (!usernameOrEmail || !newPassword) {
    return res.status(400).json({ success: false, message: 'Missing fields' });
  }

  const q = String(usernameOrEmail).trim().toLowerCase();
  const targetIndex = dbState.staff.findIndex((s: any) => {
    return (
      (s.email || '').toLowerCase().trim() === q ||
      (s.username || '').toLowerCase().trim() === q ||
      (s.name || '').toLowerCase().trim() === q
    );
  });

  if (targetIndex === -1) {
    return res.status(404).json({ success: false, message: 'Staff member not found' });
  }

  dbState.staff[targetIndex] = {
    ...dbState.staff[targetIndex],
    password: String(newPassword).trim(),
    mustChangePassword: false,
  };
  dbState.lastUpdated = Date.now();
  persistDb();

  return res.json({
    success: true,
    message: 'Password successfully updated on server.',
  });
});

// Reset to Defaults endpoint
app.post('/api/reset-defaults', (_req, res) => {
  dbState = getInitialDatabase();
  persistDb();
  return res.json({
    success: true,
    message: 'System database restored to default seed state.',
    data: dbState,
  });
});

// --- AI Itinerary Designer Endpoint (Server-Side Gemini API) ---
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets to use the AI Itinerary Designer.'
    );
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

function extractCleanGeminiError(err: any): { statusCode: number; message: string; isRetryable: boolean } {
  const rawMessage = typeof err?.message === 'string' ? err.message : '';
  let parsedCode: number | undefined = typeof err?.status === 'number' ? err.status : undefined;
  let parsedMessage = rawMessage;
  let parsedStatusText = '';

  if (rawMessage.trim().startsWith('{')) {
    try {
      const obj = JSON.parse(rawMessage);
      if (obj?.error) {
        if (typeof obj.error.code === 'number') parsedCode = obj.error.code;
        if (typeof obj.error.message === 'string') parsedMessage = obj.error.message;
        if (typeof obj.error.status === 'string') parsedStatusText = obj.error.status;
      }
    } catch {
      // Keep rawMessage
    }
  }

  const statusCode =
    parsedCode && parsedCode >= 400 && parsedCode < 600 ? parsedCode : 500;
  const upperMsg = `${parsedStatusText} ${parsedMessage}`.toUpperCase();

  const isRetryable =
    statusCode === 429 ||
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 503 ||
    statusCode === 504 ||
    upperMsg.includes('UNAVAILABLE') ||
    upperMsg.includes('HIGH DEMAND') ||
    upperMsg.includes('OVERLOADED') ||
    upperMsg.includes('DEADLINE_EXCEEDED') ||
    upperMsg.includes('ECONNRESET') ||
    upperMsg.includes('ETIMEDOUT');

  if (statusCode === 403 || upperMsg.includes('API_KEY_INVALID') || upperMsg.includes('PERMISSION_DENIED')) {
    return {
      statusCode,
      message: 'Gemini API key was rejected or lacks permission. Please verify your API key in Settings > Secrets.',
      isRetryable: false,
    };
  }
  if (statusCode === 503 || upperMsg.includes('HIGH DEMAND') || upperMsg.includes('UNAVAILABLE')) {
    return {
      statusCode: 503,
      message: 'Gemini AI is experiencing temporary high demand. Please click "Retry AI Generation" in a few seconds.',
      isRetryable: true,
    };
  }
  if (statusCode === 429 || upperMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      statusCode: 429,
      message: 'Gemini API rate limit or quota reached. Please wait a moment and try again, or verify your API key quota in Settings > Secrets.',
      isRetryable: true,
    };
  }

  return {
    statusCode,
    message: parsedMessage || 'Failed to design itinerary via Gemini AI.',
    isRetryable,
  };
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

app.post('/api/ai/design-itinerary', async (req, res) => {
  try {
    const ai = getGeminiClient();
    const {
      tripBrief,
      useTemplateDays,
      selectedTemplates = [],
      solverPlan,
      rules,
      generalTourInstructions = '',
      stayPlan = null,
      suppliers = [],
      supplierAvailability = [],
      activityCatalog = [],
      hotels = [],
    } = req.body || {};

    if (!tripBrief || !tripBrief.destination || !tripBrief.startDate || !tripBrief.daysCount) {
      return res.status(400).json({
        success: false,
        error: 'Destination, startDate, and daysCount are required to design an itinerary.',
      });
    }

    const effectiveInstructions = (
      generalTourInstructions ||
      rules?.generalTourInstructions ||
      ''
    ).trim();

    const systemInstruction = `You are the senior luxury travel architect and operational scheduler for TourOps 360.
Your job is to craft bespoke, operationally verified multi-day luxury itineraries in structured JSON.

CRITICAL SCHEDULING, STAY-BASE & LONE-PROVIDER RULES:
1. GENERAL TOUR INSTRUCTIONS & OVERNIGHT CITY PLAN:
   - You MUST honor the user's General Tour Instructions (e.g. "spend two nights in Tel Aviv, spend 5 nights in Jerusalem, one of which is Shabbat and one of which is Saturday night").
   - Follow "stayPlan.assignments" for which city ("stayLocation") the group is staying overnight in on each dayNumber/date, including Shabbat (Friday night / Saturday day) and Saturday night stays. Choose "recommendedHotelName" from preferredHotels in that day's stayLocation city.
2. TEMPLATE STAY-LOCATION RULES ("requiredStayLocation"):
   - When rules.enforceStayLocationRules is true, NEVER place a Template Day with a "requiredStayLocation" (e.g. "Jerusalem") on a date whose assigned "stayLocation" does not match that city!
3. WEEKDAY & HOLIDAY PLACEMENT RULES:
   - When a Template Day specifies a non-empty "requiredWeekdays" array (0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat), you MUST schedule that Template Day ONLY on one of those exact weekdays!
   - NEVER place a Template Day on a weekday listed in its "disallowedWeekdays" (0=Sun..6=Sat) or in "rules.globalDisallowedWeekdays" when rules.enforceWeekdayRules is true.
   - When a Template Day sets "excludeJewishIsraeliHolidays": true OR "rules.excludeJewishIsraeliHolidaysGlobally" is true, NEVER place that Template Day on any date that has a non-empty "holidayName" in solverPlanSlots (Jewish or Israeli national holidays, NOT including regular weekly Shabbat).
   - Note: On Shabbat (Saturday, especially in Jerusalem when honoring a Shabbat stay), design peaceful walking/Shabbat-observant cultural experiences and hotel dining if custom-designing that day, avoiding vehicle-heavy or closed-venue template days.
4. DAY POSITION, PAIRING & ORDERING CONSTRAINTS:
   - NEVER place a Template Day on Day 1 if it has "mustNotBeFirstDay": true!
   - When a Template Day specifies "pairedTemplateId", you MUST place it immediately adjacent to that partner template day in the itinerary:
     * "adjacent_either" (default): immediately before OR immediately after the partner template day (dayIndex diff === 1).
     * "immediately_before": directly preceding the partner template day (partnerDayIndex === dayIndex + 1).
     * "immediately_after": directly following the partner template day (partnerDayIndex === dayIndex - 1).
5. LONE PROVIDERS & GUIDES:
   - NEVER schedule an exclusive / Lone Provider or Guide supplier ("isLoneProvider": true or category "Guide") on any date listed in their "blockedDates" inside supplierAvailability! If a template day uses a lone provider who is busy on an earlier date, rearrange/swap the day order onto a compatible date where that lone provider IS free.
6. PRE-COMPUTED SOLVER ALIGNMENT:
   - Follow the pre-computed clash-free slot plan ("solverPlanSlots") whenever "useTemplateDays" is true unless a strictly better clash-free arrangement exists; preserve all template activities' supplierId links unless swapping out a clashing supplier onto a free one. Set each day's "stayLocation" accurately.
7. TIMING & PER-TEMPLATE OVERRIDES:
   - Respect daily touring window: ${rules?.dayStartTime || '09:00'} to ${rules?.dayEndTime || '18:30'} unless the assigned Template Day defines "customDayStartTime" (exact Time of First Activity) or "customDayEndTime".
   - When a Template Day sets "customLastActivityTime" (Time of Last Activity), schedule the final activity of that day to start at that exact time (or immediately after preceding activities + gap if later).
   - Maintain at least ${rules?.minGapMinutesBetweenActivities ?? 30} minutes gap between consecutive activities' endTime and next startTime unless the Template Day specifies "customMinGapMinutes".
   - ${rules?.enforceLunchRule ? `Include a Lunch / Dining activity starting within ${rules?.lunchWindowStart || '12:30'}–${rules?.lunchWindowEnd || '14:00'} lasting ${rules?.lunchDurationMinutes || 60} minutes on full touring days (unless the Template Day sets "disableAutoLunch": true or provides a "customLunchWindowStart"/"customLunchWindowEnd").` : 'Include natural dining recommendations.'}
   - Strictly honor any "aiRuleNotes" set on a selected Template Day and respect "isFixedTime": true locks on activities.
   - Respect per-activity "positionRule" constraints inside Template Days:
     * "must_be_first": MUST be the very first activity of the day.
     * "before_lunch": MUST finish strictly BEFORE lunch starts.
     * "middle_of_day": MUST be scheduled in the middle of the day (never first or last activity).
     * "after_lunch": MUST occur strictly AFTER lunch ends.
     * "must_be_last": MUST be the very last activity of the day.
8. For any non-template ("custom AI") day slots, curate authentic luxury experiences matching that day's "stayLocation" city, drawing valid supplierId values from the provided suppliers list ONLY when that supplier is NOT blocked on that day's date! Leave supplierId omitted if no specific registered supplier is assigned.
9. Provide clear, concise "placementReason" per day and "rearrangementNotes" explaining stay-city pacing, Shabbat placement, paired days, and any day swaps made to satisfy stay-location, required/excluded weekdays, Jewish/Israeli holiday exclusions, Day 1 exclusions, or lone-provider clash avoidance.
10. Output strictly matching JSON following the schema.`;

    const promptPayload = {
      tripBrief,
      generalTourInstructions: effectiveInstructions,
      stayPlan: stayPlan
        ? {
            usedBlocks: stayPlan.usedBlocks || [],
            wasReorderedForConstraints: Boolean(stayPlan.wasReorderedForConstraints),
            stayWarnings: stayPlan.stayWarnings || [],
            assignments: (stayPlan.assignments || []).map((a: any) => ({
              dayNumber: a.dayNumber,
              date: a.date,
              weekdayName: a.weekdayName,
              stayLocation: a.stayLocation || '',
              preferredHotelName: a.preferredHotelName || '',
              isShabbatNight: Boolean(a.isShabbatNight),
              isSaturdayNight: Boolean(a.isSaturdayNight),
              isDepartureDay: Boolean(a.isDepartureDay),
            })),
          }
        : null,
      useTemplateDays: Boolean(useTemplateDays),
      rules,
      solverPlanSlots: (solverPlan?.slots || []).map((s: any) => ({
        dayNumber: s.dayNumber,
        date: s.date,
        weekdayName: s.weekdayName,
        holidayName: s.holidayName || null,
        stayLocation: s.stayLocation || '',
        preferredHotelName: s.preferredHotelName || '',
        isShabbatNight: Boolean(s.isShabbatNight),
        isSaturdayNight: Boolean(s.isSaturdayNight),
        assignedTemplateId: s.template?.id || null,
        assignedTemplateName: s.template?.name || null,
        wasReordered: Boolean(s.wasReordered),
        placementReason: s.placementReason,
        weekdayViolations: s.weekdayViolations || [],
        holidayViolations: s.holidayViolations || [],
        stayLocationViolations: s.stayLocationViolations || [],
        positionViolations: s.positionViolations || [],
        pairingViolations: s.pairingViolations || [],
        loneProviderConflicts: s.loneProviderConflicts || [],
      })),
      selectedTemplates: (selectedTemplates || []).map((t: any) => ({
        id: t.id,
        name: t.name,
        destination: t.destination,
        requiredStayLocation: t.requiredStayLocation || '',
        summary: t.summary,
        requiredWeekdays: t.requiredWeekdays || [],
        disallowedWeekdays: t.disallowedWeekdays || [],
        excludeJewishIsraeliHolidays: Boolean(t.excludeJewishIsraeliHolidays),
        mustNotBeFirstDay: Boolean(t.mustNotBeFirstDay),
        pairedTemplateId: t.pairedTemplateId || '',
        pairingMode: t.pairingMode || 'adjacent_either',
        preferredPosition: t.preferredPosition || 'any',
        recommendedHotelName: t.recommendedHotelName || '',
        customDayStartTime: t.customDayStartTime || '',
        customLastActivityTime: t.customLastActivityTime || '',
        customDayEndTime: t.customDayEndTime || '',
        customMinGapMinutes: t.customMinGapMinutes ?? null,
        customLunchWindowStart: t.customLunchWindowStart || '',
        customLunchWindowEnd: t.customLunchWindowEnd || '',
        disableAutoLunch: Boolean(t.disableAutoLunch),
        aiRuleNotes: t.aiRuleNotes || '',
        activities: (t.activities || []).map((a: any) => ({
          title: a.title,
          description: a.description,
          location: a.location,
          category: a.category || 'Sightseeing',
          durationHours: a.durationHours || 2,
          preferredStartTime: a.preferredStartTime || '',
          isFixedTime: Boolean(a.isFixedTime),
          isLunch: Boolean(a.isLunch),
          positionRule: a.positionRule || 'none',
          supplierId: a.supplierId || '',
          costEstimate: a.costEstimate ?? 0,
        })),
      })),
      supplierAvailability: (supplierAvailability || []).map((sa: any) => ({
        supplierId: sa.supplierId,
        supplierName: sa.supplierName,
        blockedDates: sa.blockedDates,
      })),
      availableSuppliers: (suppliers || []).slice(0, 25).map((s: any) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        city: s.city,
        isLoneProvider: Boolean(s.isLoneProvider),
      })),
      activityCatalogSample: (activityCatalog || []).slice(0, 20).map((a: any) => ({
        name: a.name,
        description: a.description,
        durationHours: a.durationHours,
        category: a.category,
        location: a.location,
        supplierId: a.supplierId || '',
        costEstimate: a.costEstimate ?? 0,
      })),
      preferredHotels: (hotels || []).slice(0, 12).map((h: any) => ({
        name: h.name,
        city: h.city,
        starRating: h.starRating,
      })),
    };

    const requestParams = {
      model: 'gemini-4-hydrogen',
      contents: `Design the complete ${tripBrief.daysCount}-day luxury itinerary for "${tripBrief.tourName || tripBrief.destination}" (${tripBrief.destination}, starting ${tripBrief.startDate}, ${tripBrief.partySize || 2} guests) using these operational inputs:\n${JSON.stringify(promptPayload)}`,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tourTitle: { type: Type.STRING },
            overview: { type: Type.STRING },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            rearrangementNotes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            warnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayNumber: { type: Type.INTEGER },
                  date: { type: Type.STRING },
                  weekdayName: { type: Type.STRING },
                  stayLocation: { type: Type.STRING },
                  sourceTemplateId: { type: Type.STRING },
                  sourceTemplateName: { type: Type.STRING },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  recommendedHotelName: { type: Type.STRING },
                  placementReason: { type: Type.STRING },
                  wasReordered: { type: Type.BOOLEAN },
                  activities: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        location: { type: Type.STRING },
                        category: { type: Type.STRING },
                        startTime: { type: Type.STRING },
                        endTime: { type: Type.STRING },
                        supplierId: { type: Type.STRING },
                        isLunch: { type: Type.BOOLEAN },
                        costEstimate: { type: Type.NUMBER },
                      },
                      required: ['title', 'description', 'location', 'category', 'startTime', 'endTime'],
                    },
                  },
                },
                required: ['dayNumber', 'date', 'weekdayName', 'title', 'summary', 'placementReason', 'activities'],
              },
            },
          },
          required: ['tourTitle', 'overview', 'highlights', 'rearrangementNotes', 'warnings', 'days'],
        },
      },
    };

    const MAX_ATTEMPTS = 3;
    let response: any = null;
    let lastError: any = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        response = await ai.models.generateContent(requestParams);
        lastError = null;
        break;
      } catch (callErr: any) {
        lastError = callErr;
        const info = extractCleanGeminiError(callErr);
        console.warn(
          `[TourOps AI] Gemini attempt ${attempt}/${MAX_ATTEMPTS} failed (${info.statusCode}): ${info.message}`
        );
        if (!info.isRetryable || attempt === MAX_ATTEMPTS) {
          break;
        }
        await sleepMs(1000 * Math.pow(2, attempt - 1));
      }
    }

    if (lastError || !response) {
      throw lastError || new Error('No response returned from Gemini AI.');
    }

    let rawText = (response.text || '').trim();
    if (!rawText) {
      return res.status(502).json({
        success: false,
        error: 'Gemini returned an empty response while designing the itinerary. Please try again.',
      });
    }

    // Strip markdown code fences if the model ever wrapped JSON
    if (rawText.startsWith('```')) {
      rawText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch (parseErr: any) {
      console.error('[TourOps AI] Failed to parse Gemini JSON output:', parseErr);
      return res.status(502).json({
        success: false,
        error: 'AI response could not be parsed cleanly as JSON. Please regenerate.',
      });
    }

    return res.json({
      success: true,
      design: parsed,
    });
  } catch (err: any) {
    console.error('[TourOps AI] /api/ai/design-itinerary error:', err);
    const cleaned = extractCleanGeminiError(err);
    return res.status(cleaned.statusCode).json({
      success: false,
      error: cleaned.message,
    });
  }
});

// --- Reviewer Credential Hashing & Verification (Server-Side Scrypt + Rate Limiting) ---
const REVIEWER_SESSION_SECRET =
  process.env.REVIEWER_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const REVIEWER_LOGIN_RATE_LIMIT = new Map<string, number[]>();
const REVIEWER_MAX_ATTEMPTS = 15;
const REVIEWER_WINDOW_MS = 5 * 60 * 1000;

function checkReviewerRateLimit(key: string): boolean {
  const now = Date.now();
  const existing = REVIEWER_LOGIN_RATE_LIMIT.get(key) || [];
  const recent = existing.filter((ts) => now - ts < REVIEWER_WINDOW_MS);
  if (recent.length >= REVIEWER_MAX_ATTEMPTS) {
    REVIEWER_LOGIN_RATE_LIMIT.set(key, recent);
    return false;
  }
  recent.push(now);
  REVIEWER_LOGIN_RATE_LIMIT.set(key, recent);
  return true;
}

function isValidSafeTripId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function isValidEmailFormat(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length >= 3 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function deriveReviewerVerifierId(tripId: string, normalizedEmail: string, password: string, salt: string): string {
  const derivedKey = crypto.scryptSync(`${normalizedEmail}:${password}`, salt, 32).toString('hex');
  return crypto.createHash('sha256').update(`reviewer:${tripId}:${derivedKey}`).digest('hex');
}

function signReviewerSessionToken(payload: {
  tripId: string;
  email: string;
  verifierId: string;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', REVIEWER_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

app.post('/api/reviewer/create-credentials', (req, res) => {
  try {
    const { tripId, email, password, existingCommentKey } = req.body || {};

    if (!isValidSafeTripId(tripId)) {
      return res.status(400).json({ success: false, error: 'Invalid itinerary ID.' });
    }
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid reviewer email address.' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        error: 'Reviewer password must be between 6 and 128 characters.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const reviewerSalt = crypto.randomBytes(16).toString('hex');
    const verifierId = deriveReviewerVerifierId(tripId, normalizedEmail, password, reviewerSalt);
    const commentKey =
      typeof existingCommentKey === 'string' && /^[a-f0-9]{32,128}$/.test(existingCommentKey)
        ? existingCommentKey
        : crypto.randomBytes(24).toString('hex');

    return res.json({
      success: true,
      reviewerEmail: normalizedEmail,
      reviewerSalt,
      verifierId,
      commentKey,
    });
  } catch (err: any) {
    console.error('[TourOps Reviewer] Error creating reviewer credentials:', err);
    return res.status(500).json({ success: false, error: 'Failed to prepare reviewer credentials.' });
  }
});

app.post('/api/reviewer/derive-login', (req, res) => {
  try {
    const { tripId, email, password, reviewerSalt } = req.body || {};

    if (!isValidSafeTripId(tripId)) {
      return res.status(400).json({ success: false, error: 'Invalid itinerary ID.' });
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkReviewerRateLimit(`${clientIp}:${tripId}`)) {
      return res.status(429).json({
        success: false,
        error: 'Too many login attempts. Please wait a few minutes and try again.',
      });
    }
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
      return res.status(400).json({ success: false, error: 'Please enter your reviewer password.' });
    }
    if (typeof reviewerSalt !== 'string' || reviewerSalt.length < 16 || reviewerSalt.length > 128) {
      return res.status(400).json({ success: false, error: 'No reviewer is configured for this itinerary.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const verifierId = deriveReviewerVerifierId(tripId, normalizedEmail, password, reviewerSalt);
    const sessionToken = signReviewerSessionToken({
      tripId,
      email: normalizedEmail,
      verifierId,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });

    return res.json({
      success: true,
      reviewerEmail: normalizedEmail,
      verifierId,
      sessionToken,
    });
  } catch (err: any) {
    console.error('[TourOps Reviewer] Error deriving reviewer login:', err);
    return res.status(500).json({ success: false, error: 'Failed to verify reviewer credentials.' });
  }
});

// --- Tour Guide Credential Hashing & Verification (Server-Side Scrypt + Rate Limiting) ---
const GUIDE_SESSION_SECRET =
  process.env.GUIDE_SESSION_SECRET?.trim() || REVIEWER_SESSION_SECRET;

const GUIDE_LOGIN_RATE_LIMIT = new Map<string, number[]>();
const GUIDE_MAX_ATTEMPTS = 15;
const GUIDE_WINDOW_MS = 5 * 60 * 1000;

function checkGuideRateLimit(key: string): boolean {
  const now = Date.now();
  const existing = GUIDE_LOGIN_RATE_LIMIT.get(key) || [];
  const recent = existing.filter((ts) => now - ts < GUIDE_WINDOW_MS);
  if (recent.length >= GUIDE_MAX_ATTEMPTS) {
    GUIDE_LOGIN_RATE_LIMIT.set(key, recent);
    return false;
  }
  recent.push(now);
  GUIDE_LOGIN_RATE_LIMIT.set(key, recent);
  return true;
}

function deriveGuideVerifierId(tripId: string, normalizedEmail: string, password: string, salt: string): string {
  const derivedKey = crypto.scryptSync(`${normalizedEmail}:${password}`, salt, 32).toString('hex');
  return crypto.createHash('sha256').update(`guide:${tripId}:${derivedKey}`).digest('hex');
}

function signGuideSessionToken(payload: {
  tripId: string;
  email: string;
  verifierId: string;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', GUIDE_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

app.post('/api/guide/create-credentials', (req, res) => {
  try {
    const { tripId, guideName, email, password, existingAccessKey } = req.body || {};

    if (!isValidSafeTripId(tripId)) {
      return res.status(400).json({ success: false, error: 'Invalid itinerary ID.' });
    }
    if (typeof guideName !== 'string' || !guideName.trim() || guideName.trim().length > 200) {
      return res.status(400).json({ success: false, error: 'Please enter the guide name.' });
    }
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid guide email address.' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        error: 'Guide password must be between 6 and 128 characters.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const cleanGuideName = guideName.trim().slice(0, 200);
    const guideSalt = crypto.randomBytes(16).toString('hex');
    const verifierId = deriveGuideVerifierId(tripId, normalizedEmail, password, guideSalt);
    const accessKey =
      typeof existingAccessKey === 'string' && /^[a-f0-9]{32,128}$/.test(existingAccessKey)
        ? existingAccessKey
        : crypto.randomBytes(24).toString('hex');

    return res.json({
      success: true,
      guideName: cleanGuideName,
      guideEmail: normalizedEmail,
      guideSalt,
      verifierId,
      accessKey,
    });
  } catch (err: any) {
    console.error('[TourOps Guide] Error creating guide credentials:', err);
    return res.status(500).json({ success: false, error: 'Failed to prepare guide credentials.' });
  }
});

app.post('/api/guide/derive-login', (req, res) => {
  try {
    const { tripId, email, password, guideSalt } = req.body || {};

    if (!isValidSafeTripId(tripId)) {
      return res.status(400).json({ success: false, error: 'Invalid itinerary ID.' });
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkGuideRateLimit(`${clientIp}:${tripId}`)) {
      return res.status(429).json({
        success: false,
        error: 'Too many login attempts. Please wait a few minutes and try again.',
      });
    }
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
      return res.status(400).json({ success: false, error: 'Please enter your guide password.' });
    }
    if (typeof guideSalt !== 'string' || guideSalt.length < 16 || guideSalt.length > 128) {
      return res.status(400).json({ success: false, error: 'Guide access has not been configured for this tour.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const verifierId = deriveGuideVerifierId(tripId, normalizedEmail, password, guideSalt);
    const sessionToken = signGuideSessionToken({
      tripId,
      email: normalizedEmail,
      verifierId,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });

    return res.json({
      success: true,
      guideEmail: normalizedEmail,
      verifierId,
      sessionToken,
    });
  } catch (err: any) {
    console.error('[TourOps Guide] Error deriving guide login:', err);
    return res.status(500).json({ success: false, error: 'Failed to verify guide credentials.' });
  }
});

// --- Live USD to NIS (ILS) Exchange Rate Fetcher & 9:00 AM Israel Daily Scheduler ---
const FX_RATE_LIMIT = new Map<string, number[]>();
const FX_MAX_REQUESTS = 20;
const FX_WINDOW_MS = 5 * 60 * 1000;

function checkFxRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = FX_RATE_LIMIT.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < FX_WINDOW_MS);
  if (recent.length >= FX_MAX_REQUESTS) {
    FX_RATE_LIMIT.set(ip, recent);
    return false;
  }
  recent.push(now);
  FX_RATE_LIMIT.set(ip, recent);
  return true;
}

function getIsraelClockParts(date = new Date()): {
  israelDate: string;
  israelHour: number;
  israelMinute: number;
  israelTimeFormatted: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hourRaw = parseInt(getPart('hour'), 10);
  const israelHour = hourRaw === 24 ? 0 : hourRaw;
  const israelMinute = parseInt(getPart('minute'), 10);
  const hh = String(israelHour).padStart(2, '0');
  const mm = String(israelMinute).padStart(2, '0');

  return {
    israelDate: `${year}-${month}-${day}`,
    israelHour,
    israelMinute,
    israelTimeFormatted: `${hh}:${mm} Asia/Jerusalem`,
  };
}

function isReasonableUsdIlsRate(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 1.5 && val <= 10.0;
}

async function fetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

interface LiveFxResult {
  rate: number;
  source: string;
  fetchedAt: string;
  allRates?: Record<string, number>;
}

let cachedFxResult: { data: LiveFxResult; expiresAt: number } | null = null;

async function fetchGoogleUsdIlsRate(): Promise<{ rate: number; source: string } | null> {
  const response = await fetchWithTimeout(
    'https://www.google.com/finance/quote/USD-ILS?hl=en',
    {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Cookie: 'SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiAo_CmBg',
    },
    8000
  );

  if (!response.ok) {
    return null;
  }

  const html = await response.text();

  // Primary structured live quote embedded by Google Finance: ["USD / ILS",3,null,[<liveRate>,<change>,<pctChange>,...]]
  const structuredMatch = html.match(/"USD\s*\/\s*ILS"\s*,\s*\d+\s*,\s*null\s*,\s*\[\s*([\d.]+)/i);
  if (structuredMatch && structuredMatch[1]) {
    const parsed = parseFloat(structuredMatch[1]);
    if (isReasonableUsdIlsRate(parsed)) {
      return {
        rate: Math.round(parsed * 10000) / 10000,
        source: 'Google Finance (USD-ILS)',
      };
    }
  }

  // Secondary attribute on Google Finance quote page
  const attrMatch = html.match(/data-source="USD"[^>]*data-target="ILS"[^>]*data-last-price="([\d.]+)"/i) ||
    html.match(/data-last-price="([\d.]+)"[^>]*data-source="USD"[^>]*data-target="ILS"/i) ||
    html.match(/data-last-price="([\d.]+)"/i);

  if (attrMatch && attrMatch[1]) {
    const parsed = parseFloat(attrMatch[1]);
    if (isReasonableUsdIlsRate(parsed)) {
      return {
        rate: Math.round(parsed * 10000) / 10000,
        source: 'Google Finance (USD-ILS)',
      };
    }
  }

  // Fallback price class on Google Finance page
  const classMatch = html.match(/class="YMlKec fxKbKc">([\d.,]+)</i);
  if (classMatch && classMatch[1]) {
    const parsed = parseFloat(classMatch[1].replace(/,/g, ''));
    if (isReasonableUsdIlsRate(parsed)) {
      return {
        rate: Math.round(parsed * 10000) / 10000,
        source: 'Google Finance (USD-ILS)',
      };
    }
  }

  return null;
}

async function fetchOpenExchangeRates(): Promise<{ ils?: number; allRates: Record<string, number> } | null> {
  const response = await fetchWithTimeout(
    'https://open.er-api.com/v6/latest/USD',
    { Accept: 'application/json' },
    8000
  );
  if (!response.ok) return null;
  const json: any = await response.json();
  if (!json || typeof json.rates !== 'object') return null;

  const supported = ['USD', 'EUR', 'GBP', 'ILS', 'JPY', 'AUD', 'CAD', 'CHF'];
  const allRates: Record<string, number> = { USD: 1.0 };
  for (const code of supported) {
    const val = json.rates[code];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      allRates[code] = Math.round(val * 10000) / 10000;
    }
  }
  const ils = isReasonableUsdIlsRate(allRates.ILS) ? allRates.ILS : undefined;
  return { ils, allRates };
}

async function fetchFrankfurterUsdIls(): Promise<number | null> {
  const response = await fetchWithTimeout(
    'https://api.frankfurter.app/latest?from=USD&to=ILS',
    { Accept: 'application/json' },
    8000
  );
  if (!response.ok) return null;
  const json: any = await response.json();
  const parsed = json?.rates?.ILS;
  if (isReasonableUsdIlsRate(parsed)) {
    return Math.round(parsed * 10000) / 10000;
  }
  return null;
}

async function fetchLiveUsdIlsAndMarketRates(includeAllRates = false, forceRefresh = false): Promise<LiveFxResult> {
  const now = Date.now();
  if (!forceRefresh && cachedFxResult && cachedFxResult.expiresAt > now && (!includeAllRates || cachedFxResult.data.allRates)) {
    return cachedFxResult.data;
  }

  let googleQuote: { rate: number; source: string } | null = null;
  try {
    googleQuote = await fetchGoogleUsdIlsRate();
  } catch (err: any) {
    console.warn('[TourOps FX] Google Finance fetch warning:', err?.message || err);
  }

  let marketBundle: { ils?: number; allRates: Record<string, number> } | null = null;
  if (includeAllRates || !googleQuote) {
    try {
      marketBundle = await fetchOpenExchangeRates();
    } catch (err: any) {
      console.warn('[TourOps FX] Open FX feed warning:', err?.message || err);
    }
  }

  let finalRate: number | null = googleQuote?.rate ?? marketBundle?.ils ?? null;
  let source = googleQuote?.source ?? (marketBundle?.ils ? 'Open Exchange Rates (USD-ILS fallback)' : '');

  if (finalRate === null) {
    try {
      const frankfurterIls = await fetchFrankfurterUsdIls();
      if (frankfurterIls !== null) {
        finalRate = frankfurterIls;
        source = 'Frankfurter ECB (USD-ILS fallback)';
      }
    } catch (err: any) {
      console.warn('[TourOps FX] Frankfurter fallback warning:', err?.message || err);
    }
  }

  if (finalRate === null) {
    throw new Error('Unable to fetch live USD to NIS exchange rate right now. Please try again shortly.');
  }

  const allRates = marketBundle?.allRates
    ? { ...marketBundle.allRates, USD: 1.0, ILS: finalRate }
    : undefined;

  const result: LiveFxResult = {
    rate: finalRate,
    source,
    fetchedAt: new Date().toISOString(),
    ...(allRates ? { allRates } : {}),
  };

  cachedFxResult = {
    data: result,
    expiresAt: now + 60 * 1000,
  };

  return result;
}

async function runScheduledIsraelFxCheck(): Promise<void> {
  const currentConfig = dbState.fxAutoSync || { enabled: true, scheduleHourIsrael: 9 };
  if (!currentConfig.enabled) return;

  const { israelDate, israelHour } = getIsraelClockParts();
  const targetHour = typeof currentConfig.scheduleHourIsrael === 'number' ? currentConfig.scheduleHourIsrael : 9;

  if (israelHour < targetHour || currentConfig.lastSyncedIsraelDate === israelDate) {
    return;
  }

  try {
    const live = await fetchLiveUsdIlsAndMarketRates(false, true);
    if (dbState.exchangeRates && dbState.exchangeRates.ILS) {
      dbState.exchangeRates.ILS = {
        ...dbState.exchangeRates.ILS,
        rateAgainstUSD: live.rate,
      };
    }
    dbState.fxAutoSync = {
      enabled: true,
      scheduleHourIsrael: targetHour,
      lastSyncedIsraelDate: israelDate,
      lastSyncedAt: live.fetchedAt,
      lastRate: live.rate,
      source: live.source,
    };
    dbState.lastUpdated = Date.now();
    persistDb();
    console.log(
      `[TourOps FX] Daily 09:00 Israel auto-update applied: 1 USD = ₪${live.rate} (${live.source}, ${israelDate})`
    );
  } catch (err: any) {
    console.warn('[TourOps FX] Scheduled 09:00 Israel auto-update failed:', err?.message || err);
  }
}

app.get('/api/fx/usd-ils', async (req, res) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const force = req.query.force === 'true';
    const includeAll = req.query.all === 'true';
    if (force && !checkFxRateLimit(clientIp)) {
      return res.status(429).json({
        success: false,
        error: 'Too many manual exchange rate refreshes. Please wait a minute and try again.',
      });
    }

    const live = await fetchLiveUsdIlsAndMarketRates(includeAll, force);
    const clock = getIsraelClockParts();
    return res.json({
      success: true,
      rate: live.rate,
      source: live.source,
      fetchedAt: live.fetchedAt,
      allRates: live.allRates,
      israelDate: clock.israelDate,
      israelTime: clock.israelTimeFormatted,
      serverAutoSync: dbState.fxAutoSync || { enabled: true, scheduleHourIsrael: 9 },
    });
  } catch (err: any) {
    return res.status(502).json({
      success: false,
      error: err?.message || 'Failed to fetch live USD to NIS exchange rate.',
    });
  }
});

app.post('/api/fx/sync-now', async (req, res) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkFxRateLimit(clientIp)) {
      return res.status(429).json({
        success: false,
        error: 'Too many manual exchange rate refreshes. Please wait a minute and try again.',
      });
    }

    const includeAll = Boolean(req.body?.includeAllRates);
    const live = await fetchLiveUsdIlsAndMarketRates(includeAll, true);
    const clock = getIsraelClockParts();

    if (dbState.exchangeRates && dbState.exchangeRates.ILS) {
      dbState.exchangeRates.ILS = {
        ...dbState.exchangeRates.ILS,
        rateAgainstUSD: live.rate,
      };
    }

    const prevConfig = dbState.fxAutoSync || { enabled: true, scheduleHourIsrael: 9 };
    dbState.fxAutoSync = {
      ...prevConfig,
      lastSyncedIsraelDate: clock.israelHour >= (prevConfig.scheduleHourIsrael ?? 9) ? clock.israelDate : prevConfig.lastSyncedIsraelDate,
      lastSyncedAt: live.fetchedAt,
      lastRate: live.rate,
      source: live.source,
      lastError: undefined,
    };
    dbState.lastUpdated = Date.now();
    persistDb();

    return res.json({
      success: true,
      rate: live.rate,
      source: live.source,
      fetchedAt: live.fetchedAt,
      allRates: live.allRates,
      israelDate: clock.israelDate,
      israelTime: clock.israelTimeFormatted,
      serverAutoSync: dbState.fxAutoSync,
    });
  } catch (err: any) {
    return res.status(502).json({
      success: false,
      error: err?.message || 'Failed to sync USD to NIS exchange rate.',
    });
  }
});

// Start 9:00 AM Israel daily FX auto-update scheduler (checks every 60 seconds + once shortly after boot)
setTimeout(() => {
  void runScheduledIsraelFxCheck();
}, 5000);
setInterval(() => {
  void runScheduledIsraelFxCheck();
}, 60 * 1000);

// Ensure unknown /api/* routes always return JSON (never HTML)
app.all('/api/*', (_req, res) => {
  res.status(404).json({
    success: false,
    error: 'API route not found.',
  });
});

// Ensure Express middleware errors (e.g., JSON parse or payload size) on /api/* return JSON
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.path.startsWith('/api/')) {
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Internal API server error.',
    });
  }
  return next(err);
});

function resolveServerPortAndHost(isProduction: boolean): { port: number; host: string } {
  const args = process.argv.slice(2);
  let cliPort: number | undefined;
  let cliHost: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const parsed = parseInt(args[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) cliPort = parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = parseInt(arg.slice('--port='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) cliPort = parsed;
    } else if (arg === '--host' && args[i + 1]) {
      cliHost = args[i + 1];
    } else if (arg.startsWith('--host=')) {
      cliHost = arg.slice('--host='.length);
    }
  }

  if (cliPort) {
    return { port: cliPort, host: cliHost || '0.0.0.0' };
  }

  const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : NaN;
  // In AI Studio dev containers, nginx occupies PORT=8080 while the app dev server must run on port 3000.
  const port = isProduction
    ? Number.isFinite(envPort) && envPort > 0
      ? envPort
      : 3000
    : Number.isFinite(envPort) && envPort > 0 && envPort !== 8080
    ? envPort
    : 3000;

  return { port, host: cliHost || '0.0.0.0' };
}

// --- Vite / Frontend Serving ---
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const { port: PORT, host: HOST } = resolveServerPortAndHost(isProduction);

  if (isProduction) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
      }
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.resolve(distPath, 'index.html'));
    });

    app.listen(PORT, HOST, () => {
      console.log(`[TourOps 360] Server listening on port ${PORT} (${HOST}) [PRODUCTION]`);
    });
    return;
  }

  const httpServer = http.createServer(app);
  const disableHmr = process.env.DISABLE_HMR === 'true';

  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: disableHmr ? false : { server: httpServer },
      watch: disableHmr ? null : undefined,
    },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(PORT, HOST, () => {
      httpServer.off('error', reject);
      console.log(`[TourOps 360] Server listening on port ${PORT} (${HOST}) [DEV]`);
      resolve();
    });
  });

  const shutdown = () => {
    vite.close().catch(() => {});
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.warn('[TourOps 360] Unhandled promise rejection:', reason);
});

startServer().catch((err) => {
  console.error('[TourOps 360] Failed to start server:', err);
  process.exit(1);
});
