/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Public, read-only warranty lookup. This page intentionally uses only the
 * public_verify_warranty RPC contract and never requests customer PII.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award, Barcode, BedDouble, CalendarDays, Check, CheckCircle2,
  CircleHelp, FileCheck2, Globe2, Headphones, Leaf, LoaderCircle, QrCode,
  Search, ShieldCheck, X, XCircle, AlertCircle, ScanLine, Upload, Mic, MicOff,
  PackageCheck, LayoutDashboard
} from 'lucide-react';
import type { Language } from '../utils/translations.ts';
import { useNavigate } from 'react-router-dom';
import { publicPortalApi, type PublicWarrantyResult } from '../api/publicPortalApi.ts';
import heroImage from '../assets/images/premium_mattress_hero_1791210719773.jpg';

interface PublicPortalViewProps {
  lang: Language;
  onLanguageChange?: (lang: Language) => void;
}

type DetectorResult = { rawValue?: string; format?: string };
type SpeechRecognitionAlternativeLike = { transcript: string };
type SpeechRecognitionEventLike = { results: ArrayLike<ArrayLike<SpeechRecognitionAlternativeLike>> };
type SpeechRecognitionErrorEventLike = { error?: string };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function localizedDate(value: string | null, lang: Language): string {
  if (!value) return '—';
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(parsed);
}

function resolveScannedValue(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    const params = ['serial', 'serial_number', 'sn', 'code'];
    for (const key of params) {
      const found = url.searchParams.get(key);
      if (found?.trim()) return found.trim();
    }
    const lastSegment = url.pathname.split('/').filter(Boolean).pop();
    return lastSegment || value;
  } catch {
    return value;
  }
}

function statusPresentation(status: PublicWarrantyResult['warranty_status'], lang: Language) {
  if (status === 'active') return {
    title: lang === 'ar' ? 'الضمان مفعل وسارٍ' : 'Warranty active',
    subtitle: lang === 'ar' ? 'تم العثور على المنتج وسجل ضمانه ساري' : 'Product found with a valid warranty record',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
    iconClass: 'text-emerald-600'
  };
  if (status === 'expired') return {
    title: lang === 'ar' ? 'انتهت مدة الضمان' : 'Warranty expired',
    subtitle: lang === 'ar' ? 'تم العثور على المنتج، لكن مدة الضمان المسجلة انتهت' : 'Product found, but the recorded warranty period has ended',
    className: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: AlertCircle,
    iconClass: 'text-rose-600'
  };
  return {
    title: lang === 'ar' ? 'المنتج مسجل ولم يتم تفعيل الضمان' : 'Product registered — warranty not activated',
    subtitle: lang === 'ar' ? 'الرقم التسلسلي موجود ولا يظهر سجل تفعيل ضمان' : 'The serial exists, but no warranty activation is recorded',
    className: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: CircleHelp,
    iconClass: 'text-amber-600'
  };
}

export default function PublicPortalView({ lang, onLanguageChange }: PublicPortalViewProps) {
  const ar = lang === 'ar';
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<PublicWarrantyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const voiceRef = useRef<SpeechRecognitionLike | null>(null);

  const verify = useCallback(async (rawValue: string) => {
    const serial = resolveScannedValue(rawValue);
    if (!serial) return;
    setQuery(serial);
    setHasSearched(true);
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const verified = await publicPortalApi.verifyWarranty(serial);
      if (mountedRef.current) setResult(verified);
    } catch (cause) {
      console.error('[PUBLIC WARRANTY VERIFY]', cause);
      if (mountedRef.current) {
        setError(ar
          ? 'خدمة التحقق غير متاحة حاليًا. تحقق من الاتصال وحاول مرة أخرى.'
          : 'The verification service is temporarily unavailable. Check the connection and try again.');
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [ar]);

  const stopCamera = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const stopVoiceSearch = useCallback(() => {
    const recognition = voiceRef.current;
    voiceRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try { recognition.stop(); } catch { /* The recognizer may already be stopped. */ }
    }
    setVoiceListening(false);
  }, []);

  const startVoiceSearch = useCallback(() => {
    setVoiceError('');
    const speechWindow = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRecognitionApi = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionApi) {
      setVoiceError(ar
        ? 'البحث الصوتي غير مدعوم في هذا المتصفح. استخدم الإدخال اليدوي أو مسح الرمز.'
        : 'Voice input is not supported by this browser. Use manual entry or scan the code.');
      return;
    }

    stopVoiceSearch();
    try {
      const recognition = new SpeechRecognitionApi();
      recognition.lang = ar ? 'ar-EG' : 'en-US';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setQuery(transcript.replace(/\s+/g, ' '));
          setVoiceError(ar
            ? 'تم تحويل الكلام إلى نص. راجع الرقم ثم اضغط «بحث وتحديث البيانات».'
            : 'Speech converted to text. Review the serial, then select Search.');
        } else {
          setVoiceError(ar ? 'لم يتم التقاط رقم واضح. أعد المحاولة أو اكتب الرقم.' : 'No clear serial was captured. Try again or enter it manually.');
        }
      };
      recognition.onerror = (event) => {
        const message = event.error === 'not-allowed'
          ? (ar ? 'لم يتم السماح باستخدام الميكروفون.' : 'Microphone permission was denied.')
          : event.error === 'no-speech'
            ? (ar ? 'لم يتم التقاط كلام. حاول مرة أخرى.' : 'No speech was detected. Try again.')
            : (ar ? 'تعذر إكمال الإدخال الصوتي. استخدم الإدخال اليدوي.' : 'Voice input failed. Use manual entry.');
        setVoiceError(message);
      };
      recognition.onend = () => {
        setVoiceListening(false);
        if (voiceRef.current === recognition) voiceRef.current = null;
      };
      voiceRef.current = recognition;
      setVoiceListening(true);
      recognition.start();
    } catch (cause) {
      console.warn('[PUBLIC WARRANTY VOICE INPUT]', cause);
      voiceRef.current = null;
      setVoiceListening(false);
      setVoiceError(ar ? 'تعذر بدء الميكروفون. أدخل الرقم يدويًا.' : 'Could not start microphone input. Enter the serial manually.');
    }
  }, [ar, stopVoiceSearch]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
      const recognition = voiceRef.current;
      voiceRef.current = null;
      if (recognition) { try { recognition.stop(); } catch { /* Already stopped. */ } }
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!scannerOpen) {
      stopCamera();
      return;
    }
    let active = true;
    let detector: any = null;
    let scanning = false;

    const bootScanner = async () => {
      const Detector = (window as any).BarcodeDetector;
      if (!Detector) {
        setScannerError(ar
          ? 'المتصفح الحالي لا يوفر قارئ QR/Barcode مدمجًا. استخدم قارئًا متصلًا بلوحة المفاتيح أو اكتب الرقم يدويًا.'
          : 'This browser does not expose a built-in QR/barcode detector. Use a keyboard scanner or enter the serial manually.');
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setScannerError(ar ? 'الوصول إلى الكاميرا غير متاح في هذا المتصفح.' : 'Camera access is unavailable in this browser.');
        return;
      }
      try {
        const formats = ['qr_code', 'code_128', 'code_39', 'code_93', 'codabar', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'];
        detector = new Detector({ formats });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (!active) {
          stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        const scanFrame = async () => {
          if (!active || !streamRef.current) return;
          if (video.readyState >= 2 && !scanning) {
            scanning = true;
            try {
              const values: DetectorResult[] = await detector.detect(video);
              const scanned = values.find((item) => item.rawValue?.trim())?.rawValue;
              if (scanned) {
                active = false;
                setScannerOpen(false);
                stopCamera();
                await verify(scanned);
                return;
              }
            } catch {
              // A frame can be undecodable; continue scanning without treating it as a failure.
            } finally {
              scanning = false;
            }
          }
          frameRef.current = requestAnimationFrame(scanFrame);
        };
        frameRef.current = requestAnimationFrame(scanFrame);
      } catch (cause) {
        console.warn('[PUBLIC WARRANTY SCANNER]', cause);
        setScannerError(ar
          ? 'تعذر فتح الكاميرا. اسمح بالوصول إليها أو استخدم الإدخال اليدوي.'
          : 'The camera could not be opened. Allow camera access or use manual entry.');
      }
    };

    void bootScanner();
    return () => {
      active = false;
      stopCamera();
    };
  }, [scannerOpen, ar, stopCamera, verify]);

  const handleImageScan = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(ar ? 'الملف المختار ليس صورة.' : 'The selected file is not an image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(ar ? 'حجم الصورة يتجاوز 10 ميجابايت. اختر صورة أصغر.' : 'The image exceeds 10 MB. Choose a smaller image.');
      return;
    }
    const Detector = (window as any).BarcodeDetector;
    if (!Detector || typeof createImageBitmap !== 'function') {
      setError(ar ? 'فحص صورة QR/Barcode غير مدعوم في هذا المتصفح. أدخل الرقم يدويًا.' : 'QR/barcode image scanning is not supported in this browser. Enter the serial manually.');
      return;
    }
    try {
      const detector = new Detector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const bitmap = await createImageBitmap(file);
      let detected: DetectorResult[];
      try {
        detected = await detector.detect(bitmap);
      } finally {
        bitmap.close();
      }
      const raw = detected.find((item) => item.rawValue?.trim())?.rawValue;
      if (!raw) {
        setError(ar ? 'لم يتم العثور على QR أو باركود واضح داخل الصورة.' : 'No readable QR code or barcode was found in the image.');
        return;
      }
      await verify(raw);
    } catch (cause) {
      console.error('[PUBLIC WARRANTY IMAGE SCAN]', cause);
      setError(ar ? 'تعذر فحص الصورة. جرّب صورة أوضح أو أدخل الرقم يدويًا.' : 'The image could not be scanned. Try a clearer image or enter the serial manually.');
    }
  };

  const detailItems = result ? [
    { label: ar ? 'الرقم التسلسلي' : 'Serial number', value: result.serial_number, icon: Barcode, mono: true },
    { label: ar ? 'العلامة التجارية' : 'Brand', value: ar ? result.brand_name_ar : result.brand_name_en, icon: PackageCheck },
    { label: ar ? 'الموديل' : 'Model', value: ar ? result.model_name_ar : result.model_name_en, icon: BedDouble },
    { label: ar ? 'الفئة' : 'Category', value: ar ? result.category_name_ar : result.category_name_en, icon: FileCheck2 },
    { label: ar ? 'مدة الضمان' : 'Warranty duration', value: result.warranty_duration_years ? (ar ? `${result.warranty_duration_years} سنوات` : `${result.warranty_duration_years} years`) : '—', icon: ShieldCheck },
    { label: ar ? 'تاريخ الفاتورة / بدء الضمان المسجل' : 'Recorded invoice / warranty start date', value: localizedDate(result.warranty_start, lang), icon: CalendarDays },
    { label: ar ? 'تاريخ انتهاء الضمان' : 'Warranty end date', value: localizedDate(result.warranty_end, lang), icon: CalendarDays }
  ] : [];
  const presentation = result ? statusPresentation(result.warranty_status, lang) : null;
  const StatusIcon = presentation?.icon;

  return <div className="min-h-screen w-full bg-[#f3f4f6] text-slate-900" dir={ar ? 'rtl' : 'ltr'}>
    <div className="mx-auto max-w-[1500px] px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
      <header className="mb-5 flex flex-col gap-4 rounded-2xl border border-white bg-white/95 px-5 py-4 shadow-[0_8px_30px_rgba(15,23,42,0.06)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#c51c2a]"><BedDouble className="h-8 w-8" strokeWidth={2.2} /></div>
          <div>
            <div className="text-3xl font-black tracking-tight text-[#c51c2a]">Sleepee</div>
            <div className="text-[10px] font-semibold tracking-[0.18em] text-slate-500">SLEEP BETTER · LIVE BRIGHTER</div>
          </div>
        </div>
        <div className="flex-1 text-center sm:px-5">
          <h1 className="text-xl font-black text-slate-900 sm:text-2xl">{ar ? 'بوابة تفعيل الضمان الإلكتروني' : 'Electronic Warranty Verification Portal'}</h1>
          <p className="mt-1 text-sm text-slate-500">{ar ? 'تحقق من بيانات منتجك وحالة الضمان باستخدام الرقم التسلسلي' : 'Verify your product and warranty status using its serial number'}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
          <a href="tel:19707" className="hidden items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:text-[#c51c2a] md:flex"><Headphones className="h-4 w-4 text-[#c51c2a]" />19707</a>
          <button type="button" onClick={() => navigate('/')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-[#a31825]"><LayoutDashboard className="h-4 w-4" />{ar ? 'العودة إلى الإدارة' : 'Back to administration'}</button>
          <button type="button" onClick={() => onLanguageChange?.(ar ? 'en' : 'ar')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"><Globe2 className="h-4 w-4" />{ar ? 'English' : 'العربية'}</button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-red-100 bg-gradient-to-l from-red-50 to-white px-5 py-4">
              <div className="flex items-center gap-3"><div className="rounded-xl bg-red-100 p-2 text-[#be1e2d]"><PackageCheck className="h-5 w-5" /></div><h2 className="text-lg font-black text-[#7f1722]">{ar ? 'بيانات المنتج' : 'Product details'}</h2></div>
              {result && <span className="rounded-lg bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-600">{ar ? 'نتيجة التحقق' : 'Verified result'}</span>}
            </div>
            {loading ? <div className="grid min-h-[300px] place-items-center p-8 text-sm text-slate-500"><div className="flex items-center gap-3"><LoaderCircle className="h-5 w-5 animate-spin text-[#c51c2a]" />{ar ? 'جارٍ التحقق من بيانات الضمان...' : 'Checking warranty records...'}</div></div>
              : error ? <div className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0" /><p>{error}</p></div>
              : result ? <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
                {detailItems.map(({label,value,icon:Icon,mono}) => <div key={label} className="min-h-[92px] rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-4">
                  <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-semibold text-slate-500">{label}</span><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-50 text-[#c51c2a]"><Icon className="h-4 w-4" /></span></div>
                  <div className={`mt-2 break-words text-sm font-extrabold text-slate-900 ${mono ? 'font-mono tracking-wide' : ''}`} dir={mono ? 'ltr' : undefined}>{value || '—'}</div>
                </div>)}
              </div>
              : <div className="flex min-h-[300px] flex-col items-center justify-center px-6 py-12 text-center">
                <div className="mb-4 grid h-20 w-20 place-items-center rounded-[28px] bg-red-50 text-[#c51c2a]"><ShieldCheck className="h-11 w-11" /></div>
                <h3 className="text-lg font-black text-slate-800">{ar ? 'بيانات المنتج ستظهر هنا' : 'Product details will appear here'}</h3>
                <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{ar ? 'أدخل الرقم التسلسلي الموجود على بطاقة الضمان، أو امسح رمز QR/الباركود، لعرض حالة الضمان والبيانات المتاحة للمنتج.' : 'Enter the serial number printed on the warranty card, or scan its QR code/barcode to view the warranty status and available product details.'}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2 text-[11px] font-bold text-slate-500"><span className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2"><Barcode className="h-3.5 w-3.5" />{ar ? 'رقم تسلسلي' : 'Serial'}</span><span className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2"><QrCode className="h-3.5 w-3.5" />QR</span><span className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2"><ScanLine className="h-3.5 w-3.5" />Barcode</span></div>
              </div>}
          </div>

          {result && presentation && StatusIcon && <div className={`rounded-2xl border p-5 shadow-sm ${presentation.className}`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4"><div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm"><StatusIcon className={`h-10 w-10 ${presentation.iconClass}`} /></div><div><h3 className="text-xl font-black">{presentation.title}</h3><p className="mt-1 text-xs opacity-80">{presentation.subtitle}</p></div></div>
              <div className="flex items-center gap-2 rounded-xl bg-white/70 px-4 py-3 text-xs font-bold"><Check className="h-4 w-4" />{ar ? 'شكرًا لاختيارك Sleepee' : 'Thank you for choosing Sleepee'}</div>
            </div>
          </div>}

          {hasSearched && !loading && !error && !result && <div className="rounded-2xl border border-rose-200 bg-white p-7 text-center shadow-sm">
            <XCircle className="mx-auto h-12 w-12 text-rose-500" />
            <h3 className="mt-3 text-base font-black text-slate-900">{ar ? 'لم يتم العثور على الرقم التسلسلي' : 'Serial number not found'}</h3>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">{ar ? 'راجع الرقم المطبوع على بطاقة الضمان وتأكد من إدخاله دون مسافات إضافية. إذا استمرت المشكلة، تواصل مع خدمة العملاء.' : 'Check the serial printed on the warranty card and make sure it is entered correctly. Contact customer service if the issue continues.'}</p>
          </div>}
        </section>

        <aside className="space-y-5 lg:col-span-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center gap-3"><div className="rounded-xl bg-red-50 p-2.5 text-[#c51c2a]"><Search className="h-6 w-6" /></div><div><h2 className="text-lg font-black text-[#7f1722]">{ar ? 'البحث عن المنتج' : 'Find your product'}</h2><p className="mt-1 text-xs text-slate-500">{ar ? 'أدخل الرقم التسلسلي الموجود على بطاقة الضمان' : 'Enter the serial number shown on your warranty card'}</p></div></div>
            <form onSubmit={(event) => { event.preventDefault(); void verify(query); }} className="space-y-3">
              <div className="relative"><Barcode className={`absolute top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400 ${ar ? 'right-4' : 'left-4'}`} /><input value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" spellCheck={false} aria-label={ar ? 'الرقم التسلسلي' : 'Serial number'} placeholder={ar ? 'مثال: SLP-2024-78432' : 'Example: SLP-2024-78432'} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-12 py-4 text-sm font-semibold text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#c51c2a] focus:bg-white focus:ring-4 focus:ring-red-100" dir="ltr" />{query && <button type="button" onClick={() => setQuery('')} aria-label={ar ? 'مسح' : 'Clear'} className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 ${ar ? 'left-3' : 'right-3'}`}><X className="h-4 w-4" /></button>}</div>
              <button type="submit" disabled={loading || !query.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#c51c2a] to-[#e0202f] px-5 py-4 text-sm font-black text-white shadow-lg shadow-red-200 transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"><Search className="h-5 w-5" />{ar ? 'بحث وتحديث البيانات' : 'Search and refresh details'}</button>
            </form>
            <div className="my-5 flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />{ar ? 'أو امسح الرمز' : 'or scan the code'}<span className="h-px flex-1 bg-slate-200" /></div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => { setScannerError(''); setScannerOpen(true); }} className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-3 text-xs font-bold text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-[#a31825]"><QrCode className="h-4 w-4" />{ar ? 'مسح QR / Barcode بالكاميرا' : 'Scan with camera'}</button>
              <button type="button" onClick={() => uploadRef.current?.click()} className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-3 text-xs font-bold text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-[#a31825]"><Upload className="h-4 w-4" />{ar ? 'رفع صورة الرمز' : 'Upload code image'}</button>
              <button type="button" onClick={voiceListening ? stopVoiceSearch : startVoiceSearch} disabled={loading} className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition ${voiceListening ? 'border-red-300 bg-red-50 text-[#a31825]' : 'border-slate-300 text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-[#a31825]'}`}>
                {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {voiceListening ? (ar ? 'إيقاف الإدخال الصوتي' : 'Stop voice input') : (ar ? 'إدخال الرقم بالصوت' : 'Enter serial by voice')}
              </button>
              <input ref={uploadRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => void handleImageScan(event)} />
            </div>
            {voiceError && <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">{voiceError}</p>}
            <p className="mt-4 text-[10px] leading-5 text-slate-400">{ar ? 'يقتصر التحقق العام على بيانات المنتج وحالة الضمان. لا تظهر بيانات العميل أو الهاتف أو الفاتورة. الإدخال الصوتي يستخدم خدمة التعرف التي يوفرها المتصفح وقد يخضع لمعالجة مزود المتصفح؛ لا يرسل تطبيق Sleepee التسجيل الصوتي إلى خادم الضمان.' : 'Public verification is limited to product details and warranty status. Customer identity, phone and invoice details are never displayed. Voice input uses the browser speech-recognition service and may be processed under the browser provider’s terms; Sleepee does not send audio recordings to its warranty server.'}</p>
          </section>

          <section className="relative min-h-[300px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm">
            <img src={heroImage} alt={ar ? 'مرتبة Sleepee في غرفة نوم' : 'Sleepee mattress in a bedroom'} className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/65 to-transparent" />
            <div className="relative flex min-h-[300px] flex-col justify-between p-6">
              <div className="max-w-[65%]"><div className="text-2xl font-black leading-tight text-slate-900">{ar ? <>نوم أفضل<br />لحياة أفضل</> : <>Sleep Better<br />Live Brighter</>}</div><div className="mt-3 h-1 w-16 rounded-full bg-[#c51c2a]" /></div>
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/70 bg-white/90 p-3 backdrop-blur-sm">
                <div className="text-center"><Award className="mx-auto h-6 w-6 text-[#c51c2a]" /><span className="mt-1 block text-[10px] font-bold text-slate-700">{ar ? 'جودة عالية' : 'Quality'}</span></div>
                <div className="border-x border-slate-200 text-center"><ShieldCheck className="mx-auto h-6 w-6 text-[#c51c2a]" /><span className="mt-1 block text-[10px] font-bold text-slate-700">{ar ? 'ضمان موثوق' : 'Warranty'}</span></div>
                <div className="text-center"><Leaf className="mx-auto h-6 w-6 text-[#c51c2a]" /><span className="mt-1 block text-[10px] font-bold text-slate-700">{ar ? 'راحة تدوم' : 'Comfort'}</span></div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-red-100 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-full bg-red-50 text-[#c51c2a]"><Headphones className="h-5 w-5" /></div><div className="min-w-0 flex-1"><h3 className="text-sm font-black text-slate-800">{ar ? 'مركز خدمة العملاء' : 'Customer care'}</h3><p className="mt-1 text-xs text-slate-500">{ar ? 'للاستفسارات أو المساعدة في التحقق من الضمان' : 'For warranty questions or verification support'}</p></div><a href="tel:19707" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-black text-[#c51c2a]">19707</a></div>
          </section>
        </aside>
      </div>

      <footer className="mt-5 flex flex-col gap-3 rounded-2xl border border-white bg-white/90 px-5 py-4 text-[11px] text-slate-500 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="font-semibold">© {new Date().getFullYear()} Sleepee. {ar ? 'جميع الحقوق محفوظة للشركة العربية لصناعة مراتب السوست والإسفنج.' : 'All rights reserved.'}</div>
        <div className="flex flex-wrap items-center gap-4"><a href="mailto:Online@sleephigh.com" className="hover:text-[#c51c2a]">{ar ? 'الدعم الفني' : 'Technical support'}</a><a href="https://sleephigh.com/ar" target="_blank" rel="noreferrer" className="hover:text-[#c51c2a]">sleephigh.com</a><span>{ar ? 'سياسة الخصوصية' : 'Privacy policy'}</span></div>
      </footer>
    </div>

    {scannerOpen && <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/75 p-4" role="dialog" aria-modal="true" aria-label={ar ? 'قارئ QR والباركود' : 'QR and barcode scanner'}>
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><div className="flex items-center gap-2 font-black text-slate-900"><ScanLine className="h-5 w-5 text-[#c51c2a]" />{ar ? 'مسح رمز QR أو Barcode' : 'Scan QR or barcode'}</div><button type="button" onClick={() => setScannerOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={ar ? 'إغلاق' : 'Close'}><X className="h-5 w-5" /></button></div>
        <div className="space-y-3 p-5"><div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950"><video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-cover" /><div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-red-400 shadow-[0_0_0_999px_rgba(0,0,0,0.16)]" /><div className="absolute bottom-3 left-3 right-3 rounded-lg bg-black/55 px-3 py-2 text-center text-xs font-semibold text-white">{ar ? 'وجّه الكاميرا نحو رمز QR أو الباركود' : 'Point the camera at a QR code or barcode'}</div></div>{scannerError && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{scannerError}</div>}<p className="text-xs text-slate-500">{ar ? 'يتم تحليل الرمز داخل المتصفح فقط؛ لا يتم رفع صورة الكاميرا إلى الخادم.' : 'The code is decoded locally in the browser; camera frames are not uploaded.'}</p></div>
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3"><button type="button" onClick={() => setScannerOpen(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700">{ar ? 'إغلاق' : 'Close'}</button></div>
      </div>
    </div>}
  </div>;
}
