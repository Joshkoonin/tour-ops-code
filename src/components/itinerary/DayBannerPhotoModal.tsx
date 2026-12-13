import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  Link2,
  Sparkles,
  Check,
  Loader2,
  Trash2,
  Camera,
  AlertCircle,
  Image as ImageIcon,
  Type,
  EyeOff,
} from 'lucide-react';
import { ItineraryDay } from '../../types';
import { compressImageToWebBanner, TRAVEL_HERO_PRESETS } from '../../utils/imageUtils';
import {
  formatBannerDayDate,
  formatBannerDayTag,
  getCustomDayTitle,
} from '../../utils/mealPlanUtils';

interface DayBannerPhotoModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: ItineraryDay | null;
  onSave: (updatedDay: ItineraryDay) => Promise<void> | void;
}

const isSafeImageUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const DayBannerPhotoModal: React.FC<DayBannerPhotoModalProps> = ({
  isOpen,
  onClose,
  day,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<'upload' | 'url' | 'presets'>('upload');
  const [bannerImage, setBannerImage] = useState('');
  const [bannerLabel, setBannerLabel] = useState('');
  const [dayTitle, setDayTitle] = useState('');
  const [showBannerOverlay, setShowBannerOverlay] = useState<boolean>(true);
  const [urlInput, setUrlInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && day) {
      const currentImg = day.bannerImage || '';
      setBannerImage(currentImg);
      setUrlInput(currentImg.startsWith('data:') ? '' : currentImg);
      setBannerLabel(day.bannerLabel || '');
      setDayTitle(getCustomDayTitle(day.title));
      setShowBannerOverlay(day.showBannerOverlay !== false);
      setError(null);
      setIsProcessing(false);
      setIsSaving(false);
    }
  }, [isOpen, day]);

  if (!isOpen || !day) return null;

  const handleFileProcess = async (file: File) => {
    setError(null);
    setIsProcessing(true);
    try {
      // Compact landscape banner compression (~40-75KB) so multi-day itineraries stay safely under Firestore's 1MB doc limit
      const compressed = await compressImageToWebBanner(file, 1280, 480, 0.72);
      setBannerImage(compressed);
    } catch (err: any) {
      setError(err?.message || 'Failed to process image file.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setBannerImage('');
      setError(null);
      return;
    }
    if (!isSafeImageUrl(trimmed)) {
      setError('Please enter a valid http:// or https:// image URL.');
      return;
    }
    setError(null);
    setBannerImage(trimmed);
  };

  const handleSave = async () => {
    const finalImage =
      activeTab === 'url' && urlInput.trim() ? urlInput.trim() : bannerImage.trim();

    if (finalImage && !isSafeImageUrl(finalImage)) {
      setError('Please provide a valid image URL or upload a photo.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSave({
        ...day,
        title: dayTitle.trim(),
        bannerImage: finalImage || undefined,
        bannerLabel: bannerLabel.trim() || undefined,
        showBannerOverlay,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save day banner. Please try a smaller image.');
    } finally {
      setIsSaving(false);
    }
  };

  const displayLabel = formatBannerDayTag(day.dayNumber, bannerLabel);
  const displayDate = formatBannerDayDate(day.date);
  const displayTitle = getCustomDayTitle(dayTitle);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold">
                Day {day.dayNumber} Live-Link Small Banner
              </h3>
              <p className="text-[11px] text-slate-400">
                Displayed above Day {day.dayNumber} (between days) on live links
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Live Preview matching the Live Link small day banner */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Live Link Banner Preview
              </span>
              {bannerImage && (
                <button
                  type="button"
                  onClick={() => {
                    setBannerImage('');
                    setUrlInput('');
                    setError(null);
                  }}
                  className="text-[11px] font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove Banner</span>
                </button>
              )}
            </div>

            {bannerImage ? (
              showBannerOverlay ? (
                <div className="relative h-40 sm:h-48 w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-sm">
                  <img
                    src={bannerImage}
                    alt={displayTitle || `Day ${day.dayNumber}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5 sm:bottom-5 sm:left-6 sm:right-6">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-3 py-0.5 rounded-full bg-[#B58932] text-white text-[10px] font-bold uppercase tracking-[0.14em] shadow-xs">
                        {displayLabel}
                      </span>
                      {displayDate && (
                        <span className="text-white/95 font-serif-display italic text-xs tracking-[0.1em] uppercase drop-shadow-xs">
                          {displayDate}
                        </span>
                      )}
                    </div>
                    {displayTitle && (
                      <div className="mt-1.5 text-xl sm:text-2xl font-extrabold font-serif-display text-white tracking-tight drop-shadow-sm">
                        {displayTitle}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="relative w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-sm">
                  <img
                    src={bannerImage}
                    alt={displayTitle || `Day ${day.dayNumber}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-56 object-cover block"
                  />
                </div>
              )
            ) : (
              <div className="h-32 w-full rounded-2xl border-2 border-dashed border-slate-200 bg-[#FAF8F3] flex flex-col items-center justify-center text-center px-6">
                <ImageIcon className="w-6 h-6 text-slate-400 mb-1.5" />
                <p className="text-xs font-bold text-slate-700">
                  No banner set before Day {day.dayNumber}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload a photo, paste a URL, or choose a preset below to place a small banner before this day.
                </p>
              </div>
            )}
          </div>

          {/* Explicit Choice: Overlay Day & Date on Banner or Not */}
          <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/90 space-y-2.5">
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Overlay day, date &amp; title on this banner?
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Choose whether the live link should place the gold day badge, date, and title over the photo, or display the banner image on its own.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowBannerOverlay(true)}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                  showBannerOverlay
                    ? 'bg-white border-amber-500 ring-2 ring-amber-500/20 shadow-2xs'
                    : 'bg-white/70 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    showBannerOverlay
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900">
                    Yes &mdash; Overlay Day &amp; Date
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Shows <span className="font-bold text-amber-800">{displayLabel}</span>, date &amp; title over the banner photo.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowBannerOverlay(false)}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                  !showBannerOverlay
                    ? 'bg-white border-slate-900 ring-2 ring-slate-900/15 shadow-2xs'
                    : 'bg-white/70 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    !showBannerOverlay
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900">
                    No &mdash; Banner Image Only
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Clean banner image with no overlaid text (ideal if your banner already has text).
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Banner Title & Badge Tag (only relevant when overlay is enabled) */}
          {showBannerOverlay && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Gold Badge Label
                </label>
                <input
                  type="text"
                  maxLength={28}
                  placeholder={`DAY ${String(day.dayNumber).padStart(2, '0')} (or e.g. ARRIVAL)`}
                  value={bannerLabel}
                  onChange={(e) => setBannerLabel(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none font-semibold text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Day Heading on Banner (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Optional — leave blank for no title"
                  value={dayTitle}
                  onChange={(e) => setDayTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none font-bold text-slate-900"
                />
              </div>
            </div>
          )}

          {/* Photo Source Tabs */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'upload'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('url')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'url'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Image URL</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('presets')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'presets'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Presets</span>
              </button>
            </div>

            {activeTab === 'upload' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-amber-500 bg-amber-50'
                    : 'border-slate-300 bg-slate-50 hover:border-amber-400 hover:bg-amber-50/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {isProcessing ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Loader2 className="w-6 h-6 text-amber-600 animate-spin" />
                    <span className="text-xs font-bold text-slate-700">
                      Optimizing banner photo...
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-slate-800">
                      Click to choose a photo or drag &amp; drop here
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Landscape photos work best (auto-compressed for fast live-link loading)
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'url' && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:border-amber-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyUrl}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer shrink-0"
                  >
                    Preview
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Paste any direct web image link (JPG, PNG, or WebP).
                </p>
              </div>
            )}

            {activeTab === 'presets' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {TRAVEL_HERO_PRESETS.map((preset) => {
                  const isSelected = bannerImage === preset.url;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setBannerImage(preset.url);
                        setUrlInput(preset.url);
                        setError(null);
                      }}
                      className={`group relative rounded-xl overflow-hidden border-2 text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-500 ring-2 ring-amber-500/30'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-20 object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="p-1.5 bg-white">
                        <div className="text-[10px] font-bold text-slate-800 truncate">
                          {preset.title}
                        </div>
                      </div>
                      {isSelected && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-sm">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            Optional &bull; Updates live links immediately
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isProcessing || isSaving}
              onClick={handleSave}
              className="px-5 py-2 bg-slate-900 hover:bg-black disabled:opacity-50 text-white text-xs font-extrabold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Day Banner</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
