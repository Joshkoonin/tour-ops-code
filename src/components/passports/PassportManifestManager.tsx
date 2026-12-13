import React, { useState, useMemo } from 'react';
import {
  Users,
  Plus,
  Search,
  Printer,
  Calendar,
  AlertCircle,
  Copy,
  Check,
  Trash2,
  Edit3,
  ShieldCheck,
  Compass,
  MapPin,
  ArrowRight,
  Utensils,
  HeartPulse,
  Sparkles,
  FileText,
  ChevronRight,
  Filter,
  X,
  Save,
  UserPlus,
  Building2,
  BedDouble,
  Shield,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ItineraryPassport, ItineraryRoomingList, RoomingListRoom } from '../../types';

const POPULAR_NATIONALITIES = [
  'American',
  'British',
  'French',
  'Israeli',
  'German',
  'Swiss',
  'Canadian',
  'Australian',
  'Italian',
  'Spanish',
];

const DIETARY_QUICK_CHIPS = [
  'Kosher',
  'Glatt Kosher',
  'Vegetarian',
  'Vegan',
  'Gluten-Free',
  'Dairy-Free',
  'Pescatarian',
  'Halal',
];

const RELIGIOUS_QUICK_CHIPS = [
  'Shomer Shabbat',
  'Shabbat Elevator Needed',
  'Manual Room Key (No Keycard)',
  'Daily Minyan Needed',
  'Walking Distance to Synagogue',
  'Kosher Meals Only',
];

const MEDICAL_QUICK_CHIPS = [
  'Severe Nut Allergy',
  'Shellfish Allergy',
  'EpiPen Carried',
  'Mobility Assistance',
  'CPAP Machine',
  'Diabetic',
  'Medication Refrigeration Needed',
];

const ROOM_TYPE_OPTIONS = [
  'King',
  'Twin (2 Beds)',
  'Double',
  'Single',
  'Triple',
  'Quad',
  'Suite',
  'Connecting Rooms',
  'Accessible Room',
];

type ParticipantFilterCategory =
  | 'all'
  | 'dietary'
  | 'medical'
  | 'religious'
  | 'insurance'
  | 'passport'
  | 'missing_passport'
  | 'notes';

const hasText = (val?: string) => Boolean(val && val.trim().length > 0);

const appendChipValue = (current: string, chip: string): string => {
  const existingParts = current
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (existingParts.some((p) => p.toLowerCase() === chip.toLowerCase())) {
    return existingParts
      .filter((p) => p.toLowerCase() !== chip.toLowerCase())
      .join(', ');
  }
  return [...existingParts, chip].join(', ');
};

export const PassportManifestManager: React.FC = () => {
  const {
    itineraries,
    clients,
    hotels,
    passports,
    addItineraryPassport,
    updateItineraryPassport,
    deleteItineraryPassport,
    roomingLists,
    addRoomingList,
    updateRoomingList,
    deleteRoomingList,
    currentUser,
    firebaseUser,
  } = useApp();

  // Selected Itinerary State - Prompts user to choose an itinerary first
  const [selectedTripId, setSelectedTripId] = useState<string>('');

  const selectedTrip = useMemo(() => {
    return itineraries.find((t) => t.id === selectedTripId) || null;
  }, [itineraries, selectedTripId]);

  const tripClient = useMemo(() => {
    if (!selectedTrip?.clientId) return null;
    return clients.find((c) => c.id === selectedTrip.clientId) || null;
  }, [clients, selectedTrip]);

  // Participants for current trip
  const tripParticipants = useMemo(() => {
    if (!selectedTripId) return [];
    return passports
      .filter((p) => p.tripId === selectedTripId)
      .sort((a, b) => a.participantName.localeCompare(b.participantName));
  }, [passports, selectedTripId]);

  // Rooming lists for current trip
  const tripRoomingLists = useMemo(() => {
    if (!selectedTripId) return [];
    return roomingLists
      .filter((r) => r.tripId === selectedTripId)
      .sort((a, b) => (a.checkIn || '').localeCompare(b.checkIn || '') || a.hotelName.localeCompare(b.hotelName));
  }, [roomingLists, selectedTripId]);

  // Suggested hotel names from itinerary days & hotel directory
  const tripSuggestedHotels = useMemo(() => {
    if (!selectedTrip) return [];
    const seen = new Set<string>();
    const results: { name: string; checkIn?: string; checkOut?: string }[] = [];
    selectedTrip.days.forEach((day) => {
      if (day.hotelId) {
        const hotel = hotels.find((h) => h.id === day.hotelId);
        const hName = hotel?.name || day.hotelId;
        if (hName && !seen.has(hName.toLowerCase())) {
          seen.add(hName.toLowerCase());
          results.push({ name: hName, checkIn: day.date });
        }
      }
    });
    hotels.forEach((h) => {
      if (h.name && !seen.has(h.name.toLowerCase())) {
        seen.add(h.name.toLowerCase());
        results.push({ name: h.name });
      }
    });
    return results.slice(0, 12);
  }, [selectedTrip, hotels]);

  // Section focus tab ('all' shows both Participants and Rooming Lists)
  const [sectionTab, setSectionTab] = useState<'all' | 'participants' | 'rooming'>('all');

  // Quick Add by Name State
  const [quickAddName, setQuickAddName] = useState('');
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [quickAddFeedback, setQuickAddFeedback] = useState<string | null>(null);

  // Filter & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<ParticipantFilterCategory>('all');

  const categoryCounts = useMemo(() => {
    return {
      all: tripParticipants.length,
      dietary: tripParticipants.filter((p) => hasText(p.dietaryRequirements)).length,
      medical: tripParticipants.filter((p) => hasText(p.allergiesMedical)).length,
      religious: tripParticipants.filter((p) => hasText(p.religiousObservance)).length,
      insurance: tripParticipants.filter((p) => hasText(p.insurancePolicyNumber)).length,
      passport: tripParticipants.filter((p) => hasText(p.passportNumber)).length,
      missing_passport: tripParticipants.filter((p) => !hasText(p.passportNumber)).length,
      notes: tripParticipants.filter((p) => hasText(p.notes)).length,
    };
  }, [tripParticipants]);

  const filteredParticipants = useMemo(() => {
    let list = tripParticipants;

    switch (activeFilter) {
      case 'dietary':
        list = list.filter((p) => hasText(p.dietaryRequirements));
        break;
      case 'medical':
        list = list.filter((p) => hasText(p.allergiesMedical));
        break;
      case 'religious':
        list = list.filter((p) => hasText(p.religiousObservance));
        break;
      case 'insurance':
        list = list.filter((p) => hasText(p.insurancePolicyNumber));
        break;
      case 'passport':
        list = list.filter((p) => hasText(p.passportNumber));
        break;
      case 'missing_passport':
        list = list.filter((p) => !hasText(p.passportNumber));
        break;
      case 'notes':
        list = list.filter((p) => hasText(p.notes));
        break;
      case 'all':
      default:
        break;
    }

    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(
      (p) =>
        p.participantName.toLowerCase().includes(q) ||
        (p.passportNumber || '').toLowerCase().includes(q) ||
        (p.insurancePolicyNumber || '').toLowerCase().includes(q) ||
        (p.nationality || '').toLowerCase().includes(q) ||
        (p.dietaryRequirements || '').toLowerCase().includes(q) ||
        (p.religiousObservance || '').toLowerCase().includes(q) ||
        (p.allergiesMedical || '').toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
    );
  }, [tripParticipants, activeFilter, searchQuery]);

  // Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingParticipant, setEditingParticipant] = useState<ItineraryPassport | null>(null);
  const [deletingParticipantId, setDeletingParticipantId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Full Participant Profile Form State
  const [formParticipantName, setFormParticipantName] = useState('');
  const [formNationality, setFormNationality] = useState('');
  const [formPassportNumber, setFormPassportNumber] = useState('');
  const [formDateOfIssue, setFormDateOfIssue] = useState('');
  const [formDateOfExpiry, setFormDateOfExpiry] = useState('');
  const [formInsurancePolicyNumber, setFormInsurancePolicyNumber] = useState('');
  const [formDietaryRequirements, setFormDietaryRequirements] = useState('');
  const [formReligiousObservance, setFormReligiousObservance] = useState('');
  const [formAllergiesMedical, setFormAllergiesMedical] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Hotel Rooming List Modal State
  const [isRoomingModalOpen, setIsRoomingModalOpen] = useState(false);
  const [editingRoomingList, setEditingRoomingList] = useState<ItineraryRoomingList | null>(null);
  const [deletingRoomingListId, setDeletingRoomingListId] = useState<string | null>(null);
  const [copiedRoomingId, setCopiedRoomingId] = useState<string | null>(null);
  const [roomingHotelName, setRoomingHotelName] = useState('');
  const [roomingCheckIn, setRoomingCheckIn] = useState('');
  const [roomingCheckOut, setRoomingCheckOut] = useState('');
  const [roomingHotelNotes, setRoomingHotelNotes] = useState('');
  const [roomingRooms, setRoomingRooms] = useState<RoomingListRoom[]>([]);
  const [customGuestDrafts, setCustomGuestDrafts] = useState<Record<string, string>>({});
  const [roomingFormError, setRoomingFormError] = useState<string | null>(null);
  const [isSavingRooming, setIsSavingRooming] = useState(false);

  const createEmptyRoom = (index: number): RoomingListRoom => ({
    id: `room-${Date.now()}-${Math.floor(Math.random() * 10000)}-${index}`,
    roomLabel: `Room ${index + 1}`,
    roomType: 'King',
    occupantNames: [],
    notes: '',
  });

  const handleOpenAddRoomingModal = () => {
    setEditingRoomingList(null);
    setRoomingHotelName('');
    setRoomingCheckIn(selectedTrip?.startDate || '');
    setRoomingCheckOut('');
    setRoomingHotelNotes('');
    setRoomingRooms([createEmptyRoom(0)]);
    setCustomGuestDrafts({});
    setRoomingFormError(null);
    setIsRoomingModalOpen(true);
  };

  const handleOpenEditRoomingModal = (rl: ItineraryRoomingList) => {
    setEditingRoomingList(rl);
    setRoomingHotelName(rl.hotelName || '');
    setRoomingCheckIn(rl.checkIn || '');
    setRoomingCheckOut(rl.checkOut || '');
    setRoomingHotelNotes(rl.notes || '');
    setRoomingRooms(
      rl.rooms && rl.rooms.length > 0
        ? rl.rooms.map((r) => ({
            ...r,
            occupantNames: [...(r.occupantNames || [])],
          }))
        : [createEmptyRoom(0)]
    );
    setCustomGuestDrafts({});
    setRoomingFormError(null);
    setIsRoomingModalOpen(true);
  };

  const handleCloseRoomingModal = () => {
    setIsRoomingModalOpen(false);
    setEditingRoomingList(null);
    setRoomingFormError(null);
  };

  const handleAddRoomRow = () => {
    setRoomingRooms((prev) => [...prev, createEmptyRoom(prev.length)]);
  };

  const handleRemoveRoomRow = (roomId: string) => {
    setRoomingRooms((prev) => prev.filter((r) => r.id !== roomId));
  };

  const handleUpdateRoomField = (
    roomId: string,
    field: keyof Pick<RoomingListRoom, 'roomLabel' | 'roomType' | 'notes'>,
    value: string
  ) => {
    setRoomingRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, [field]: value } : r))
    );
  };

  const handleToggleRoomOccupant = (roomId: string, participantName: string) => {
    setRoomingRooms((prev) =>
      prev.map((r) => {
        if (r.id !== roomId) return r;
        const exists = r.occupantNames.some(
          (n) => n.toLowerCase() === participantName.toLowerCase()
        );
        return {
          ...r,
          occupantNames: exists
            ? r.occupantNames.filter((n) => n.toLowerCase() !== participantName.toLowerCase())
            : [...r.occupantNames, participantName],
        };
      })
    );
  };

  const handleAddCustomGuestToRoom = (roomId: string) => {
    const raw = (customGuestDrafts[roomId] || '').trim();
    if (!raw) return;
    setRoomingRooms((prev) =>
      prev.map((r) => {
        if (r.id !== roomId) return r;
        if (r.occupantNames.some((n) => n.toLowerCase() === raw.toLowerCase())) return r;
        return { ...r, occupantNames: [...r.occupantNames, raw.slice(0, 150)] };
      })
    );
    setCustomGuestDrafts((prev) => ({ ...prev, [roomId]: '' }));
  };

  const handleSaveRoomingList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTripId) {
      setRoomingFormError('Please select a tour first.');
      return;
    }
    if (!roomingHotelName.trim()) {
      setRoomingFormError('Hotel name is required.');
      return;
    }

    setIsSavingRooming(true);
    setRoomingFormError(null);

    const editorName = (currentUser?.name || firebaseUser?.email || 'Operations Agent').slice(0, 200);
    const sanitizedRooms: RoomingListRoom[] = roomingRooms
      .filter((r) => r.roomLabel.trim() || r.occupantNames.length > 0 || (r.notes || '').trim())
      .map((r, idx) => ({
        id: r.id,
        roomLabel: (r.roomLabel.trim() || `Room ${idx + 1}`).slice(0, 100),
        roomType: r.roomType?.trim() ? r.roomType.trim().slice(0, 100) : undefined,
        occupantNames: r.occupantNames.map((n) => n.trim().slice(0, 150)).filter(Boolean),
        notes: r.notes?.trim() ? r.notes.trim().slice(0, 500) : undefined,
      }));

    try {
      const now = new Date().toISOString();
      if (editingRoomingList) {
        const updated: ItineraryRoomingList = {
          ...editingRoomingList,
          hotelName: roomingHotelName.trim().slice(0, 200),
          checkIn: roomingCheckIn ? roomingCheckIn.slice(0, 32) : undefined,
          checkOut: roomingCheckOut ? roomingCheckOut.slice(0, 32) : undefined,
          notes: roomingHotelNotes.trim() ? roomingHotelNotes.trim().slice(0, 2000) : undefined,
          rooms: sanitizedRooms,
          updatedAt: now,
          lastEditedBy: editorName,
        };
        await updateRoomingList(updated);
      } else {
        const created: ItineraryRoomingList = {
          id: `rooming-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          tripId: selectedTripId,
          hotelName: roomingHotelName.trim().slice(0, 200),
          checkIn: roomingCheckIn ? roomingCheckIn.slice(0, 32) : undefined,
          checkOut: roomingCheckOut ? roomingCheckOut.slice(0, 32) : undefined,
          notes: roomingHotelNotes.trim() ? roomingHotelNotes.trim().slice(0, 2000) : undefined,
          rooms: sanitizedRooms,
          createdAt: now,
          updatedAt: now,
          lastEditedBy: editorName,
        };
        await addRoomingList(created);
      }
      handleCloseRoomingModal();
    } catch (err: any) {
      setRoomingFormError(err?.message || 'Failed to save hotel rooming list.');
    } finally {
      setIsSavingRooming(false);
    }
  };

  const handleDeleteRoomingList = async (id: string) => {
    try {
      await deleteRoomingList(id);
      setDeletingRoomingListId(null);
    } catch (err) {
      console.error('Failed to delete rooming list:', err);
    }
  };

  const handleCopyRoomingList = (rl: ItineraryRoomingList) => {
    const lines = [`Hotel Rooming List: ${rl.hotelName}`];
    if (rl.checkIn || rl.checkOut) {
      lines.push(`Dates: ${rl.checkIn || 'TBD'} to ${rl.checkOut || 'TBD'}`);
    }
    if (hasText(rl.notes)) lines.push(`Hotel Notes: ${rl.notes}`);
    lines.push('');
    rl.rooms.forEach((room) => {
      const typePart = room.roomType ? ` (${room.roomType})` : '';
      const guests = room.occupantNames.length > 0 ? room.occupantNames.join(', ') : 'Unassigned';
      const notePart = room.notes ? ` — Note: ${room.notes}` : '';
      lines.push(`• ${room.roomLabel}${typePart}: ${guests}${notePart}`);
    });
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedRoomingId(rl.id);
    setTimeout(() => setCopiedRoomingId(null), 2000);
  };

  const resetForm = () => {
    setFormParticipantName('');
    setFormNationality(tripClient?.nationality || '');
    setFormPassportNumber('');
    setFormDateOfIssue('');
    setFormDateOfExpiry('');
    setFormInsurancePolicyNumber('');
    setFormDietaryRequirements('');
    setFormReligiousObservance('');
    setFormAllergiesMedical('');
    setFormNotes('');
    setFormError(null);
  };

  const handleOpenAddModal = () => {
    resetForm();
    setEditingParticipant(null);
    setIsAddModalOpen(true);
  };

  const handleOpenParticipantModal = (participant: ItineraryPassport) => {
    setIsAddModalOpen(false);
    setEditingParticipant(participant);
    setFormParticipantName(participant.participantName || '');
    setFormNationality(participant.nationality || '');
    setFormPassportNumber(participant.passportNumber || '');
    setFormDateOfIssue(participant.dateOfIssue || '');
    setFormDateOfExpiry(participant.dateOfExpiry || '');
    setFormInsurancePolicyNumber(participant.insurancePolicyNumber || '');
    setFormDietaryRequirements(participant.dietaryRequirements || '');
    setFormReligiousObservance(participant.religiousObservance || '');
    setFormAllergiesMedical(participant.allergiesMedical || '');
    setFormNotes(participant.notes || '');
    setFormError(null);
  };

  const handleCloseModal = () => {
    setIsAddModalOpen(false);
    setEditingParticipant(null);
    setFormError(null);
  };

  const handleQuickAddByName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickAddName.trim();
    if (!selectedTripId || !trimmed) return;

    setIsQuickAdding(true);
    const editorName = currentUser?.name || firebaseUser?.email || 'Operations Agent';

    try {
      const newParticipant: ItineraryPassport = {
        id: `pass-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        tripId: selectedTripId,
        participantName: trimmed.slice(0, 200),
        nationality: tripClient?.nationality ? tripClient.nationality.slice(0, 100) : undefined,
        createdAt: new Date().toISOString(),
        lastEditedBy: editorName.slice(0, 200),
      };
      await addItineraryPassport(newParticipant);
      setQuickAddName('');
      setQuickAddFeedback(`Added "${trimmed}" — click their name anytime to add passport, dietary, medical, or Shabbat details.`);
      setTimeout(() => setQuickAddFeedback(null), 4000);
    } catch (err: any) {
      setQuickAddFeedback(err?.message || 'Failed to add participant.');
    } finally {
      setIsQuickAdding(false);
    }
  };

  const handleCopyParticipantInfo = (p: ItineraryPassport) => {
    const lines = [`Participant: ${p.participantName}`];
    if (hasText(p.nationality)) lines.push(`Nationality: ${p.nationality}`);
    if (hasText(p.passportNumber)) lines.push(`Passport #: ${p.passportNumber}`);
    if (hasText(p.dateOfIssue)) lines.push(`Issue: ${p.dateOfIssue}`);
    if (hasText(p.dateOfExpiry)) lines.push(`Expiry: ${p.dateOfExpiry}`);
    if (hasText(p.insurancePolicyNumber)) lines.push(`Insurance Policy #: ${p.insurancePolicyNumber}`);
    if (hasText(p.dietaryRequirements)) lines.push(`Dietary: ${p.dietaryRequirements}`);
    if (hasText(p.religiousObservance)) lines.push(`Shabbat / Religious: ${p.religiousObservance}`);
    if (hasText(p.allergiesMedical)) lines.push(`Allergies & Medical: ${p.allergiesMedical}`);
    if (hasText(p.notes)) lines.push(`Notes: ${p.notes}`);
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedId(p.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getValidityStatus = (expiryDateStr?: string) => {
    if (!expiryDateStr) {
      return { label: 'No Expiry Date', color: 'bg-slate-100 text-slate-600 border-slate-200' };
    }
    const expiry = new Date(expiryDateStr);
    const now = new Date();
    const sixMonthsFromNow = new Date();
    sixMonthsFromNow.setMonth(now.getMonth() + 6);

    if (expiry < now) {
      return { label: 'Expired', color: 'bg-red-100 text-red-800 border-red-200' };
    }
    if (expiry < sixMonthsFromNow) {
      return { label: 'Expires < 6 Months', color: 'bg-amber-100 text-amber-900 border-amber-300' };
    }
    return { label: 'Valid (> 6 Months)', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTripId) {
      setFormError('Please select an itinerary first.');
      return;
    }
    if (!formParticipantName.trim()) {
      setFormError('Participant Name is required.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    const editorName = (currentUser?.name || firebaseUser?.email || 'Operations Agent').slice(0, 200);

    const payloadFields = {
      participantName: formParticipantName.trim().slice(0, 200),
      nationality: formNationality.trim() ? formNationality.trim().slice(0, 100) : undefined,
      passportNumber: formPassportNumber.trim()
        ? formPassportNumber.trim().toUpperCase().slice(0, 100)
        : undefined,
      dateOfIssue: formDateOfIssue ? formDateOfIssue.slice(0, 32) : undefined,
      dateOfExpiry: formDateOfExpiry ? formDateOfExpiry.slice(0, 32) : undefined,
      insurancePolicyNumber: formInsurancePolicyNumber.trim()
        ? formInsurancePolicyNumber.trim().slice(0, 150)
        : undefined,
      dietaryRequirements: formDietaryRequirements.trim()
        ? formDietaryRequirements.trim().slice(0, 2000)
        : undefined,
      religiousObservance: formReligiousObservance.trim()
        ? formReligiousObservance.trim().slice(0, 2000)
        : undefined,
      allergiesMedical: formAllergiesMedical.trim()
        ? formAllergiesMedical.trim().slice(0, 2000)
        : undefined,
      notes: formNotes.trim() ? formNotes.trim().slice(0, 2000) : undefined,
      lastEditedBy: editorName,
    };

    try {
      if (editingParticipant) {
        const updated: ItineraryPassport = {
          ...editingParticipant,
          ...payloadFields,
        };
        await updateItineraryPassport(updated);
        setEditingParticipant(null);
      } else {
        const newParticipant: ItineraryPassport = {
          id: `pass-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          tripId: selectedTripId,
          ...payloadFields,
          createdAt: new Date().toISOString(),
        };
        await addItineraryPassport(newParticipant);
        setIsAddModalOpen(false);
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save participant information. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteItineraryPassport(id);
      setDeletingParticipantId(null);
      if (editingParticipant?.id === id) {
        setEditingParticipant(null);
      }
    } catch (err: any) {
      console.error('Failed to delete participant record:', err);
    }
  };

  const filterOptions: {
    id: ParticipantFilterCategory;
    label: string;
    count: number;
    activeClass: string;
  }[] = [
    {
      id: 'all',
      label: 'All Participants',
      count: categoryCounts.all,
      activeClass: 'bg-slate-900 text-white border-slate-900',
    },
    {
      id: 'dietary',
      label: 'Dietary Requirements',
      count: categoryCounts.dietary,
      activeClass: 'bg-amber-500 text-slate-950 border-amber-600',
    },
    {
      id: 'medical',
      label: 'Allergies & Medical',
      count: categoryCounts.medical,
      activeClass: 'bg-rose-600 text-white border-rose-700',
    },
    {
      id: 'religious',
      label: 'Shabbat & Religious',
      count: categoryCounts.religious,
      activeClass: 'bg-indigo-600 text-white border-indigo-700',
    },
    {
      id: 'insurance',
      label: 'Insurance Policy',
      count: categoryCounts.insurance,
      activeClass: 'bg-sky-600 text-white border-sky-700',
    },
    {
      id: 'passport',
      label: 'Passport Recorded',
      count: categoryCounts.passport,
      activeClass: 'bg-emerald-600 text-white border-emerald-700',
    },
    {
      id: 'missing_passport',
      label: 'Missing Passport',
      count: categoryCounts.missing_passport,
      activeClass: 'bg-orange-500 text-white border-orange-600',
    },
    {
      id: 'notes',
      label: 'Other Notes',
      count: categoryCounts.notes,
      activeClass: 'bg-slate-700 text-white border-slate-800',
    },
  ];

  const activeFilterLabel =
    filterOptions.find((f) => f.id === activeFilter)?.label || 'All Participants';

  return (
    <div className="p-6 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-800">
              Participant Information
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Passports, Insurance, Rooming Lists, Dietary, Shabbat, Medical &amp; Notes
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
            Tour Participant Information
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            List participants by name, click any name to manage passports, insurance policy numbers, dietary needs, Shabbat/religious observance, medical notes, and optional hotel rooming lists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!selectedTrip || (filteredParticipants.length === 0 && tripRoomingLists.length === 0)}
            className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs rounded-xl border border-slate-200 shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
            title="Print or save PDF of the current participant list"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print List</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddRoomingModal}
            disabled={!selectedTrip}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Add Hotel Rooming List</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddModal}
            disabled={!selectedTrip}
            className="px-4 py-2 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-md flex items-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4 text-amber-400" />
            <span>Add Participant (Full Details)</span>
          </button>
        </div>
      </div>

      {/* Step 1: Itinerary Selection */}
      {!selectedTrip ? (
        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 border border-amber-300 rounded-full text-xs font-extrabold text-amber-900 mb-2">
              <Compass className="w-3.5 h-3.5 text-amber-600" />
              <span>Step 1: Select Tour Itinerary</span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Select a Tour to Manage Participant Information
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Choose a tour below to list participants by name, log passports, dietary requirements, Shabbat/religious observance, allergies &amp; medical notes, and filter by requirement.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {itineraries.length === 0 ? (
              <div className="col-span-full py-10 text-center text-slate-400">
                No itineraries registered yet. Create an itinerary first.
              </div>
            ) : (
              itineraries.map((trip) => {
                const tripRecs = passports.filter((p) => p.tripId === trip.id);
                const tripHotelsRooming = roomingLists.filter((r) => r.tripId === trip.id);
                const dietaryCnt = tripRecs.filter((p) => hasText(p.dietaryRequirements)).length;
                const medicalCnt = tripRecs.filter((p) => hasText(p.allergiesMedical)).length;
                const religiousCnt = tripRecs.filter((p) => hasText(p.religiousObservance)).length;
                const insuranceCnt = tripRecs.filter((p) => hasText(p.insurancePolicyNumber)).length;

                return (
                  <div
                    key={trip.id}
                    onClick={() => {
                      setSelectedTripId(trip.id);
                      setActiveFilter('all');
                      setSearchQuery('');
                      setSectionTab('all');
                    }}
                    className="p-5 rounded-2xl border border-slate-200 hover:border-amber-500 hover:shadow-md transition-all cursor-pointer bg-slate-50/50 hover:bg-white group flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-xs font-bold text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded-md">
                          {trip.code}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600">
                          {tripRecs.length} / {trip.partySize} Listed
                        </span>
                      </div>
                      <h3 className="font-extrabold text-sm text-slate-900 group-hover:text-amber-800 transition-colors">
                        {trip.title}
                      </h3>
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        <span>{trip.destination}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>
                          {trip.startDate} &bull; {trip.days.length} Days ({trip.partySize} Guests)
                        </span>
                      </div>

                      {(dietaryCnt > 0 || medicalCnt > 0 || religiousCnt > 0 || insuranceCnt > 0 || tripHotelsRooming.length > 0) && (
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {dietaryCnt > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                              {dietaryCnt} Dietary
                            </span>
                          )}
                          {medicalCnt > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              {medicalCnt} Medical/Allergy
                            </span>
                          )}
                          {religiousCnt > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                              {religiousCnt} Shabbat/Religious
                            </span>
                          )}
                          {insuranceCnt > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">
                              {insuranceCnt} Insured
                            </span>
                          )}
                          {tripHotelsRooming.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                              {tripHotelsRooming.length} Hotel Rooming {tripHotelsRooming.length === 1 ? 'List' : 'Lists'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="mt-4 w-full py-2 bg-slate-900 group-hover:bg-amber-500 group-hover:text-slate-950 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Open Participant Information</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Tour Header + Quick Add Participant by Name */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 font-black flex items-center justify-center shadow-xs shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-slate-900 text-amber-300 px-2 py-0.5 rounded-md">
                      {selectedTrip.code}
                    </span>
                    <h2 className="text-base font-extrabold text-slate-900">
                      {selectedTrip.title}
                    </h2>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                    <span>{selectedTrip.destination}</span>
                    <span>&bull;</span>
                    <span>
                      {selectedTrip.startDate} &mdash; {selectedTrip.endDate}
                    </span>
                    <span>&bull;</span>
                    <span>Party: {selectedTrip.partySize} Guests</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTripId('')}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-xl font-bold transition-colors cursor-pointer"
                >
                  Switch Tour Itinerary
                </button>
                <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900 border border-amber-200">
                  {tripParticipants.length} of {selectedTrip.partySize} Participants Listed
                </span>
              </div>
            </div>

            {/* Quick Add Participant by Name Bar */}
            <form
              onSubmit={handleQuickAddByName}
              className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
            >
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Quick Add Participant by Name
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Add names now, then click any name below to fill in details
                  </div>
                </div>
              </div>

              <div className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Enter participant full name (e.g. Sarah Cohen)..."
                  value={quickAddName}
                  onChange={(e) => setQuickAddName(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl font-semibold text-slate-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none"
                />
                <button
                  type="submit"
                  disabled={isQuickAdding || !quickAddName.trim()}
                  className="px-4 py-2 bg-slate-900 hover:bg-black disabled:opacity-40 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isQuickAdding ? 'Adding...' : 'Add Name'}</span>
                </button>
              </div>
            </form>

            {quickAddFeedback && (
              <div className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center justify-between">
                <span>{quickAddFeedback}</span>
                <button
                  type="button"
                  onClick={() => setQuickAddFeedback(null)}
                  className="text-emerald-600 hover:text-emerald-900 ml-2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Section View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSectionTab('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    sectionTab === 'all'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Sections
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('participants')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    sectionTab === 'participants'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Participants ({tripParticipants.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('rooming')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    sectionTab === 'rooming'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Hotel Rooming Lists ({tripRoomingLists.length})</span>
                </button>
              </div>

              <span className="text-[11px] text-slate-500">
                All participant details and rooming lists are automatically visible to the assigned tour guide.
              </span>
            </div>
          </div>

          {/* Main Participant List + Requirement Filters */}
          {(sectionTab === 'all' || sectionTab === 'participants') && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-5">
            {/* Filter Controls Header */}
            <div className="space-y-3 pb-4 border-b border-slate-100">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center space-x-2">
                  <Filter className="w-4 h-4 text-amber-600" />
                  <h2 className="text-base font-extrabold text-slate-900">
                    Participants &bull; {activeFilterLabel}
                  </h2>
                  <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                    Showing {filteredParticipants.length} of {tripParticipants.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search name, dietary, medical, Shabbat, passport..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-8 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-amber-400 outline-none w-72"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenAddModal}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Full Profile</span>
                  </button>
                </div>
              </div>

              {/* Category Filter Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {filterOptions.map((opt) => {
                  const isActive = activeFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setActiveFilter(opt.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                        isActive
                          ? opt.activeClass + ' shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-extrabold ${
                          isActive ? 'bg-white/20 text-current' : 'bg-white text-slate-600 border border-slate-200'
                        }`}
                      >
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Participant Rows */}
            {filteredParticipants.length === 0 ? (
              <div className="py-12 px-4 text-center border-2 border-dashed border-slate-200 rounded-2xl space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                  <Users className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-slate-800">
                  {tripParticipants.length === 0
                    ? 'No participants listed for this tour yet'
                    : `No participants match "${activeFilterLabel}"${searchQuery ? ` and "${searchQuery}"` : ''}`}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {tripParticipants.length === 0
                    ? 'Use the Quick Add Name bar above to list each participant, then click any name to add passport, dietary, Shabbat/religious observance, and medical details.'
                    : 'Try switching the filter back to "All Participants" or clearing your search.'}
                </p>
                {tripParticipants.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilter('all');
                      setSearchQuery('');
                    }}
                    className="mt-1 px-4 py-2 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Show All Participants
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {filteredParticipants.map((p, idx) => {
                  const hasPassport = hasText(p.passportNumber);
                  const hasInsurance = hasText(p.insurancePolicyNumber);
                  const hasDietary = hasText(p.dietaryRequirements);
                  const hasReligious = hasText(p.religiousObservance);
                  const hasMedical = hasText(p.allergiesMedical);
                  const hasNotes = hasText(p.notes);
                  const validity = getValidityStatus(p.dateOfExpiry);

                  return (
                    <div
                      key={p.id}
                      className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col gap-3"
                    >
                      {/* Top Row: Index + Clickable Name + Quick Summary Badges + Actions */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-500 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenParticipantModal(p)}
                            className="group text-left flex items-center gap-1.5 min-w-0 cursor-pointer"
                            title="Click to open and edit participant information"
                          >
                            <span className="text-sm font-extrabold text-slate-900 group-hover:text-amber-700 underline decoration-slate-300 group-hover:decoration-amber-500 underline-offset-4 transition-colors truncate">
                              {p.participantName}
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                          </button>

                          {hasText(p.nationality) && (
                            <span className="px-2 py-0.5 bg-slate-100 rounded-lg text-slate-700 text-[11px] font-semibold shrink-0">
                              {p.nationality}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenParticipantModal(p)}
                            className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-amber-100 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit Info</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyParticipantInfo(p)}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="Copy participant summary"
                          >
                            {copiedId === p.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingParticipantId(p.id)}
                            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Remove participant"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Details Grid: Displays Passport, Dietary, Religious, Medical, and Notes directly on the main page */}
                      <div className="pl-9 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {/* Passport Card */}
                        {(activeFilter === 'all' ||
                          activeFilter === 'passport' ||
                          activeFilter === 'missing_passport' ||
                          hasPassport) && (
                          <div
                            onClick={() => handleOpenParticipantModal(p)}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              hasPassport
                                ? 'bg-emerald-50/50 border-emerald-200/80 hover:border-emerald-300'
                                : 'bg-slate-50 border-dashed border-slate-200 hover:border-amber-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                Passport
                              </span>
                              {hasPassport && (
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold border ${validity.color}`}
                                >
                                  {validity.label}
                                </span>
                              )}
                            </div>
                            {hasPassport ? (
                              <div className="space-y-0.5">
                                <div className="font-mono font-extrabold text-slate-900">
                                  {p.passportNumber}
                                </div>
                                {(p.dateOfIssue || p.dateOfExpiry) && (
                                  <div className="text-[11px] text-slate-600 font-mono">
                                    {p.dateOfIssue ? `Iss: ${p.dateOfIssue}` : ''}
                                    {p.dateOfIssue && p.dateOfExpiry ? ' • ' : ''}
                                    {p.dateOfExpiry ? `Exp: ${p.dateOfExpiry}` : ''}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400 italic">
                                Click name to add passport details
                              </div>
                            )}
                          </div>
                        )}

                        {/* Insurance Policy Number Card (Optional) */}
                        {hasInsurance && (
                          <div
                            onClick={() => handleOpenParticipantModal(p)}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              activeFilter === 'insurance'
                                ? 'bg-sky-100/80 border-sky-400 ring-1 ring-sky-300'
                                : 'bg-sky-50/70 border-sky-200 hover:border-sky-300'
                            }`}
                          >
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-800 flex items-center gap-1 mb-1">
                              <Shield className="w-3 h-3" />
                              Insurance Policy #
                            </div>
                            <div className="font-mono font-extrabold text-sky-950 break-all">
                              {p.insurancePolicyNumber}
                            </div>
                          </div>
                        )}

                        {/* Dietary Requirements Card */}
                        {hasDietary && (
                          <div
                            onClick={() => handleOpenParticipantModal(p)}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              activeFilter === 'dietary'
                                ? 'bg-amber-100/80 border-amber-400 ring-1 ring-amber-300'
                                : 'bg-amber-50/70 border-amber-200 hover:border-amber-300'
                            }`}
                          >
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 flex items-center gap-1 mb-1">
                              <Utensils className="w-3 h-3" />
                              Dietary Requirements
                            </div>
                            <div className="text-slate-900 font-semibold whitespace-pre-wrap">
                              {p.dietaryRequirements}
                            </div>
                          </div>
                        )}

                        {/* Allergies & Medical Card */}
                        {hasMedical && (
                          <div
                            onClick={() => handleOpenParticipantModal(p)}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              activeFilter === 'medical'
                                ? 'bg-rose-100/80 border-rose-400 ring-1 ring-rose-300'
                                : 'bg-rose-50/70 border-rose-200 hover:border-rose-300'
                            }`}
                          >
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-800 flex items-center gap-1 mb-1">
                              <HeartPulse className="w-3 h-3" />
                              Allergies &amp; Medical
                            </div>
                            <div className="text-rose-950 font-semibold whitespace-pre-wrap">
                              {p.allergiesMedical}
                            </div>
                          </div>
                        )}

                        {/* Shabbat & Religious Observance Card */}
                        {hasReligious && (
                          <div
                            onClick={() => handleOpenParticipantModal(p)}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              activeFilter === 'religious'
                                ? 'bg-indigo-100/80 border-indigo-400 ring-1 ring-indigo-300'
                                : 'bg-indigo-50/70 border-indigo-200 hover:border-indigo-300'
                            }`}
                          >
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1 mb-1">
                              <Sparkles className="w-3 h-3" />
                              Shabbat &amp; Religious Observance
                            </div>
                            <div className="text-indigo-950 font-semibold whitespace-pre-wrap">
                              {p.religiousObservance}
                            </div>
                          </div>
                        )}

                        {/* Other Notes Card */}
                        {hasNotes && (
                          <div
                            onClick={() => handleOpenParticipantModal(p)}
                            className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                              activeFilter === 'notes'
                                ? 'bg-slate-200/80 border-slate-400 ring-1 ring-slate-300'
                                : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1 mb-1">
                              <FileText className="w-3 h-3" />
                              Other Notes
                            </div>
                            <div className="text-slate-800 font-medium whitespace-pre-wrap">
                              {p.notes}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* Hotel Rooming Lists Section (Optional — Add as many hotels as needed) */}
          {(sectionTab === 'all' || sectionTab === 'rooming') && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    <h2 className="text-base font-extrabold text-slate-900">
                      Hotel Rooming Lists
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      Optional
                    </span>
                    <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-100">
                      {tripRoomingLists.length} {tripRoomingLists.length === 1 ? 'Hotel' : 'Hotels'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Add rooming lists for as many hotels as needed for this tour. Assign participants to rooms, specify room types, and note special requests.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenAddRoomingModal}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Hotel Rooming List</span>
                </button>
              </div>

              {tripRoomingLists.length === 0 ? (
                <div className="py-10 px-4 text-center border-2 border-dashed border-slate-200 rounded-2xl space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                    <BedDouble className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">
                    No hotel rooming lists added yet (Optional)
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Create a rooming list for each hotel on this tour to organize rooms, bed configurations, and guest assignments.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenAddRoomingModal}
                    className="mt-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add First Hotel Rooming List</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {tripRoomingLists.map((rl) => {
                    const totalGuestsAssigned = rl.rooms.reduce(
                      (sum, room) => sum + (room.occupantNames?.length || 0),
                      0
                    );
                    return (
                      <div
                        key={rl.id}
                        className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50/40"
                      >
                        {/* Hotel Rooming Header */}
                        <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start sm:items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div>
                              <h3 className="text-sm font-extrabold text-slate-900">
                                {rl.hotelName}
                              </h3>
                              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                                {(rl.checkIn || rl.checkOut) && (
                                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                                    <Calendar className="w-3 h-3 text-indigo-500" />
                                    {rl.checkIn || 'TBD'} &mdash; {rl.checkOut || 'TBD'}
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-bold text-[10px]">
                                  {rl.rooms.length} {rl.rooms.length === 1 ? 'Room' : 'Rooms'}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[10px]">
                                  {totalGuestsAssigned} {totalGuestsAssigned === 1 ? 'Guest' : 'Guests'} Assigned
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditRoomingModal(rl)}
                              className="px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:text-indigo-950 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit Rooms</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyRoomingList(rl)}
                              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                              title="Copy hotel rooming list"
                            >
                              {copiedRoomingId === rl.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRoomingListId(rl.id)}
                              className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Delete hotel rooming list"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {hasText(rl.notes) && (
                          <div className="px-5 py-2.5 bg-indigo-50/50 border-b border-indigo-100 text-xs text-indigo-950">
                            <span className="font-extrabold uppercase text-[10px] tracking-wider text-indigo-700 mr-2">
                              Hotel Notes:
                            </span>
                            <span className="whitespace-pre-wrap">{rl.notes}</span>
                          </div>
                        )}

                        {/* Rooms Grid */}
                        <div className="p-4">
                          {rl.rooms.length === 0 ? (
                            <p className="text-xs text-slate-400 italic text-center py-4">
                              No rooms added yet. Click &ldquo;Edit Rooms&rdquo; to assign guests.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                              {rl.rooms.map((room) => (
                                <div
                                  key={room.id}
                                  className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-2 shadow-2xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                                      <BedDouble className="w-3.5 h-3.5 text-indigo-600" />
                                      {room.roomLabel}
                                    </span>
                                    {room.roomType && (
                                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                                        {room.roomType}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap gap-1.5">
                                    {room.occupantNames.length > 0 ? (
                                      room.occupantNames.map((guest, gIdx) => (
                                        <span
                                          key={`${room.id}-g-${gIdx}`}
                                          className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-xs font-semibold"
                                        >
                                          {guest}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[11px] text-slate-400 italic">
                                        No guests assigned
                                      </span>
                                    )}
                                  </div>

                                  {hasText(room.notes) && (
                                    <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                                      {room.notes}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Participant Information Detail Modal (Opens when clicking participant's name or Add Full Profile) */}
      {(isAddModalOpen || editingParticipant) && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl w-[96vw] max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Sticky Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {editingParticipant
                      ? `Participant Information: ${editingParticipant.participantName}`
                      : 'Add Participant Information'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedTrip ? `Tour: ${selectedTrip.code} — ${selectedTrip.title}` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitModal}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
                {formError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {/* Left Column: Identity & Passport Details */}
                  <div className="space-y-4">
                    {/* Participant Name */}
                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase">
                        Participant Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        placeholder="e.g. Sarah Cohen"
                        value={formParticipantName}
                        onChange={(e) => setFormParticipantName(e.target.value)}
                        className="w-full mt-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
                      />
                    </div>

                    {/* Passport Details Box */}
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-600" />
                          <span>Passport Information</span>
                        </span>
                        {formDateOfExpiry && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              getValidityStatus(formDateOfExpiry).color
                            }`}
                          >
                            {getValidityStatus(formDateOfExpiry).label}
                          </span>
                        )}
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 uppercase">
                          Nationality
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          placeholder="e.g. American, British, Israeli"
                          value={formNationality}
                          onChange={(e) => setFormNationality(e.target.value)}
                          className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-medium text-slate-900 focus:border-amber-500 outline-none"
                        />
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {POPULAR_NATIONALITIES.slice(0, 6).map((nat) => (
                            <button
                              key={nat}
                              type="button"
                              onClick={() => setFormNationality(nat)}
                              className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                                formNationality.toLowerCase() === nat.toLowerCase()
                                  ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {nat}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 uppercase">
                          Passport Number
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          placeholder="e.g. GB-90812499"
                          value={formPassportNumber}
                          onChange={(e) => setFormPassportNumber(e.target.value.toUpperCase())}
                          className="w-full mt-1 px-3 py-2 text-xs font-mono font-bold uppercase bg-white border border-slate-300 rounded-xl text-slate-900 focus:border-amber-500 outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 uppercase">
                            Date of Issue
                          </label>
                          <input
                            type="date"
                            value={formDateOfIssue}
                            onChange={(e) => setFormDateOfIssue(e.target.value)}
                            className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-amber-500 outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 uppercase">
                            Date of Expiry
                          </label>
                          <input
                            type="date"
                            value={formDateOfExpiry}
                            onChange={(e) => setFormDateOfExpiry(e.target.value)}
                            className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:border-amber-500 outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Travel Insurance Policy Number (Optional) */}
                    <div className="p-4 bg-sky-50/70 rounded-2xl border border-sky-200 space-y-2">
                      <label className="text-xs font-extrabold uppercase tracking-wider text-sky-900 flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5">
                          <Shield className="w-4 h-4 text-sky-600" />
                          <span>Insurance Policy Number</span>
                        </span>
                        <span className="text-[10px] font-semibold text-sky-700 normal-case">
                          Optional
                        </span>
                      </label>
                      <input
                        type="text"
                        maxLength={150}
                        placeholder="e.g. POL-883421-IL (Travel / Medical Insurance Policy #)"
                        value={formInsurancePolicyNumber}
                        onChange={(e) => setFormInsurancePolicyNumber(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs font-mono font-bold bg-white border border-sky-300 rounded-xl text-slate-900 focus:border-sky-500 outline-none"
                      />
                    </div>

                    {/* Other Notes */}
                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-500" />
                        <span>Other Notes</span>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2000}
                        placeholder="Rooming preferences, VIP arrival notes, visa details, special occasions..."
                        value={formNotes}
                        onChange={(e) => setFormNotes(e.target.value)}
                        className="w-full mt-1 px-3.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:bg-white focus:border-amber-500 outline-none leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Right Column: Dietary, Shabbat/Religious Observance, Allergies & Medical */}
                  <div className="space-y-4">
                    {/* Dietary Requirements */}
                    <div className="p-4 bg-amber-50/70 rounded-2xl border border-amber-200 space-y-2.5">
                      <label className="text-xs font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                        <Utensils className="w-4 h-4 text-amber-700" />
                        <span>Dietary Requirements</span>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2000}
                        placeholder="e.g. Strictly Glatt Kosher, Vegetarian, Gluten-Free (celiac)..."
                        value={formDietaryRequirements}
                        onChange={(e) => setFormDietaryRequirements(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-xl text-slate-900 focus:border-amber-500 outline-none leading-relaxed"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {DIETARY_QUICK_CHIPS.map((chip) => {
                          const isSelected = formDietaryRequirements
                            .toLowerCase()
                            .includes(chip.toLowerCase());
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                setFormDietaryRequirements((prev) => appendChipValue(prev, chip))
                              }
                              className={`text-[10px] px-2 py-0.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-500 text-slate-950 border-amber-600'
                                  : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}
                              {chip}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Shabbat or Other Religious Observance */}
                    <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200 space-y-2.5">
                      <label className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span>Shabbat &amp; Other Religious Observance</span>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2000}
                        placeholder="e.g. Shomer Shabbat, requires manual hotel room key, lower floor, daily Shacharit minyan..."
                        value={formReligiousObservance}
                        onChange={(e) => setFormReligiousObservance(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-indigo-300 rounded-xl text-slate-900 focus:border-indigo-500 outline-none leading-relaxed"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {RELIGIOUS_QUICK_CHIPS.map((chip) => {
                          const isSelected = formReligiousObservance
                            .toLowerCase()
                            .includes(chip.toLowerCase());
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                setFormReligiousObservance((prev) => appendChipValue(prev, chip))
                              }
                              className={`text-[10px] px-2 py-0.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-indigo-600 text-white border-indigo-700'
                                  : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}
                              {chip}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Allergies & Medical Information */}
                    <div className="p-4 bg-rose-50/70 rounded-2xl border border-rose-200 space-y-2.5">
                      <label className="text-xs font-extrabold uppercase tracking-wider text-rose-900 flex items-center gap-1.5">
                        <HeartPulse className="w-4 h-4 text-rose-600" />
                        <span>Allergies &amp; Medical Information</span>
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2000}
                        placeholder="e.g. Severe peanut allergy (carries EpiPen), knee issue (limited stairs), insulin fridge needed..."
                        value={formAllergiesMedical}
                        onChange={(e) => setFormAllergiesMedical(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-rose-300 rounded-xl text-slate-900 focus:border-rose-500 outline-none leading-relaxed"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {MEDICAL_QUICK_CHIPS.map((chip) => {
                          const isSelected = formAllergiesMedical
                            .toLowerCase()
                            .includes(chip.toLowerCase());
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                setFormAllergiesMedical((prev) => appendChipValue(prev, chip))
                              }
                              className={`text-[10px] px-2 py-0.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-rose-600 text-white border-rose-700'
                                  : 'bg-white text-rose-900 border-rose-200 hover:bg-rose-100'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}
                              {chip}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div>
                  {editingParticipant && (
                    <button
                      type="button"
                      onClick={() => setDeletingParticipantId(editingParticipant.id)}
                      className="px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Participant</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-200/70 rounded-xl font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {isSubmitting
                        ? 'Saving...'
                        : editingParticipant
                        ? 'Save Participant Information'
                        : 'Add Participant'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Participant) */}
      {deletingParticipantId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto font-bold">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-slate-900">Remove Participant?</h3>
              <p className="text-xs text-slate-500">
                Are you sure you want to delete this participant record and all saved passport, insurance, dietary, religious, and medical notes?
              </p>
            </div>
            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingParticipantId(null)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-xl font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deletingParticipantId)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hotel Rooming List Add / Edit Modal */}
      {isRoomingModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl w-[96vw] max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {editingRoomingList
                      ? `Edit Rooming List: ${editingRoomingList.hotelName}`
                      : 'Add Hotel Rooming List (Optional)'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedTrip ? `Tour: ${selectedTrip.code} — ${selectedTrip.title}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseRoomingModal}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveRoomingList}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
                {roomingFormError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{roomingFormError}</span>
                  </div>
                )}

                {/* Hotel Metadata */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3.5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="md:col-span-1">
                      <label className="text-[11px] font-bold text-slate-700 uppercase">
                        Hotel Name *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        placeholder="e.g. King David Hotel Jerusalem"
                        value={roomingHotelName}
                        onChange={(e) => setRoomingHotelName(e.target.value)}
                        className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-900 focus:border-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 uppercase">
                        Check-In Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={roomingCheckIn}
                        onChange={(e) => setRoomingCheckIn(e.target.value)}
                        className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 uppercase">
                        Check-Out Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={roomingCheckOut}
                        onChange={(e) => setRoomingCheckOut(e.target.value)}
                        className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono text-slate-900 focus:border-indigo-500 outline-none"
                      />
                    </div>
                  </div>

                  {tripSuggestedHotels.length > 0 && (
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Quick-pick hotel:
                      </span>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {tripSuggestedHotels.map((sh) => (
                          <button
                            key={sh.name}
                            type="button"
                            onClick={() => {
                              setRoomingHotelName(sh.name);
                              if (sh.checkIn && !roomingCheckIn) setRoomingCheckIn(sh.checkIn);
                            }}
                            className={`text-[10px] px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                              roomingHotelName.toLowerCase() === sh.name.toLowerCase()
                                ? 'bg-indigo-600 text-white border-indigo-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                            }`}
                          >
                            {sh.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">
                      Hotel-Level Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      placeholder="e.g. Request all rooms on same floor, manual Shabbat keys for Rooms 1–3, early check-in requested..."
                      value={roomingHotelNotes}
                      onChange={(e) => setRoomingHotelNotes(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 focus:border-indigo-500 outline-none"
                    />
                  </div>
                </div>

                {/* Rooms List Builder */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <BedDouble className="w-4 h-4 text-indigo-600" />
                      <span>Rooms ({roomingRooms.length})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddRoomRow}
                      className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Room</span>
                    </button>
                  </div>

                  {roomingRooms.map((room, rIdx) => {
                    // Track names assigned to OTHER rooms in this same hotel
                    const assignedElsewhere = new Set(
                      roomingRooms
                        .filter((other) => other.id !== room.id)
                        .flatMap((other) => other.occupantNames.map((n) => n.toLowerCase()))
                    );

                    return (
                      <div
                        key={room.id}
                        className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3 shadow-2xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                          <div className="sm:col-span-4">
                            <label className="text-[10px] font-bold text-slate-500 uppercase">
                              Room Label / Number
                            </label>
                            <input
                              type="text"
                              maxLength={100}
                              placeholder={`Room ${rIdx + 1}`}
                              value={room.roomLabel}
                              onChange={(e) =>
                                handleUpdateRoomField(room.id, 'roomLabel', e.target.value)
                              }
                              className="w-full mt-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
                            />
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[10px] font-bold text-slate-500 uppercase">
                              Room Type
                            </label>
                            <select
                              value={room.roomType || 'King'}
                              onChange={(e) =>
                                handleUpdateRoomField(room.id, 'roomType', e.target.value)
                              }
                              className="w-full mt-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
                            >
                              {ROOM_TYPE_OPTIONS.map((rt) => (
                                <option key={rt} value={rt}>
                                  {rt}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 uppercase">
                              Room Notes (Optional)
                            </label>
                            <input
                              type="text"
                              maxLength={500}
                              placeholder="e.g. Manual key, crib..."
                              value={room.notes || ''}
                              onChange={(e) =>
                                handleUpdateRoomField(room.id, 'notes', e.target.value)
                              }
                              className="w-full mt-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:bg-white focus:border-indigo-500 outline-none"
                            />
                          </div>

                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemoveRoomRow(room.id)}
                              disabled={roomingRooms.length <= 1}
                              className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl disabled:opacity-30 cursor-pointer"
                              title="Remove room"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Assigned Guests */}
                        <div className="space-y-2 pt-1 border-t border-slate-100">
                          <div className="text-[10px] font-bold text-slate-500 uppercase">
                            Assigned Guests ({room.occupantNames.length})
                          </div>

                          {/* Selected Guests Chips */}
                          {room.occupantNames.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {room.occupantNames.map((guestName) => (
                                <span
                                  key={guestName}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold"
                                >
                                  <span>{guestName}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleRoomOccupant(room.id, guestName)}
                                    className="text-amber-800 hover:text-rose-700 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Quick-select from Trip Participants */}
                          {tripParticipants.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {tripParticipants.map((p) => {
                                const isInThisRoom = room.occupantNames.some(
                                  (n) => n.toLowerCase() === p.participantName.toLowerCase()
                                );
                                const isInAnotherRoom = assignedElsewhere.has(
                                  p.participantName.toLowerCase()
                                );
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() =>
                                      handleToggleRoomOccupant(room.id, p.participantName)
                                    }
                                    className={`text-[11px] px-2 py-0.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                      isInThisRoom
                                        ? 'bg-indigo-600 text-white border-indigo-700'
                                        : isInAnotherRoom
                                        ? 'bg-slate-100 text-slate-400 border-slate-200 line-through hover:bg-slate-200'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                                    }`}
                                    title={
                                      isInAnotherRoom
                                        ? 'Already assigned to another room in this hotel'
                                        : 'Click to toggle assignment'
                                    }
                                  >
                                    {isInThisRoom ? '✓ ' : '+ '}
                                    {p.participantName}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Add custom guest name not yet in roster */}
                          <div className="flex items-center gap-2 max-w-sm">
                            <input
                              type="text"
                              placeholder="Or type guest name and click Add..."
                              value={customGuestDrafts[room.id] || ''}
                              onChange={(e) =>
                                setCustomGuestDrafts((prev) => ({
                                  ...prev,
                                  [room.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddCustomGuestToRoom(room.id);
                                }
                              }}
                              className="flex-1 px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-indigo-400"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddCustomGuestToRoom(room.id)}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-black text-white text-[11px] font-bold rounded-lg cursor-pointer"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseRoomingModal}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-200/70 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingRooming}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSavingRooming
                      ? 'Saving...'
                      : editingRoomingList
                      ? 'Save Hotel Rooming List'
                      : 'Add Hotel Rooming List'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Rooming List) */}
      {deletingRoomingListId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto font-bold">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-slate-900">Delete Hotel Rooming List?</h3>
              <p className="text-xs text-slate-500">
                This will remove this hotel&apos;s room assignments from the tour. Participant profiles will not be deleted.
              </p>
            </div>
            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingRoomingListId(null)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-xl font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteRoomingList(deletingRoomingListId)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
