import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCheck, ExternalLink, RefreshCw } from 'lucide-react';
import { Language } from '../utils/translations.ts';
import { notificationsApi, SleepeeNotification } from '../api/notificationsApi.ts';
import { supabase } from '../lib/supabase.ts';

interface NotificationsBellProps {
  userId: string | null;
  lang: Language;
}

function notificationTitle(item: SleepeeNotification, lang: Language): string {
  if (lang !== 'ar') return item.title;
  const labels: Record<SleepeeNotification['notification_type'], string> = {
    production_order: 'تحديث في أمر إنتاج',
    service_case: 'تحديث في حالة خدمة',
    replacement: 'تحديث في طلب استبدال',
    print_job: 'تحديث مهمة طباعة',
    warranty_activation: 'تسجيل تفعيل ضمان'
  };
  return labels[item.notification_type] || item.title;
}

function timeLabel(timestamp: string, lang: Language): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    dateStyle: 'short', timeStyle: 'short'
  }).format(date);
}

export default function NotificationsBell({ userId, lang }: NotificationsBellProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SleepeeNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const unreadCount = useMemo(() => items.filter((item) => !item.read_at).length, [items]);

  const refresh = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setError('');
      return;
    }
    if (!supabase) {
      setItems([]);
      setError(lang === 'ar' ? 'اتصال Supabase غير مهيأ لهذا المستخدم.' : 'Supabase is not configured for this workspace.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      setItems(await notificationsApi.getRecent(30));
    } catch (cause) {
      console.warn('[NOTIFICATIONS] Could not load the in-app notification center.', cause);
      setError(lang === 'ar'
        ? 'مركز الإشعارات غير متاح. تأكد من نشر Migration 017 وسياسات RLS.'
        : 'Notifications are unavailable. Confirm Migration 017 and its RLS policies are deployed.');
    } finally {
      setLoading(false);
    }
  }, [userId, lang]);

  useEffect(() => {
    void refresh();
    const client = supabase;
    if (!userId || !client) return;
    const channel = client
      .channel(`sleepee-notifications-${userId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'sleepee_notifications',
        filter: `recipient_user_id=eq.${userId}`
      }, () => { void refresh(); })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [userId, refresh]);

  const markRead = async (item: SleepeeNotification) => {
    if (item.read_at) return;
    setWorkingId(item.id);
    try {
      await notificationsApi.markRead(item.id);
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row));
    } catch (cause) {
      console.error('[NOTIFICATIONS] Mark-read failed.', cause);
      setError(lang === 'ar' ? 'تعذر تحديث حالة الإشعار.' : 'Could not mark notification as read.');
    } finally {
      setWorkingId(null);
    }
  };

  const openItem = async (item: SleepeeNotification) => {
    await markRead(item);
    setOpen(false);
    if (item.action_path.startsWith('/') && !item.action_path.startsWith('//')) navigate(item.action_path);
  };

  const markAllRead = async () => {
    setWorkingId('all');
    try {
      await notificationsApi.markAllRead();
      const now = new Date().toISOString();
      setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at || now })));
    } catch (cause) {
      console.error('[NOTIFICATIONS] Mark-all-read failed.', cause);
      setError(lang === 'ar' ? 'تعذر تعليم الإشعارات كمقروءة.' : 'Could not mark notifications as read.');
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
        aria-expanded={open}
        onClick={() => { setOpen((value) => !value); if (!open) void refresh(); }}
        className="relative p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl text-slate-600 dark:text-slate-300 transition-colors"
      >
        {unreadCount > 0 ? <BellRing className="w-4 h-4 text-emerald-600" /> : <Bell className="w-4 h-4" />}
        {unreadCount > 0 && <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold leading-4">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {open && (
        <>
          <button aria-label={lang === 'ar' ? 'إغلاق الإشعارات' : 'Close notifications'} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <section className={`absolute ${lang === 'ar' ? 'left-0' : 'right-0'} top-12 z-50 w-[min(24rem,calc(100vw-2rem))] max-h-[70vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900`}>
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 p-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{lang === 'ar' ? 'الإشعارات الداخلية' : 'In-app notifications'}</h3>
                <p className="text-[10px] text-slate-400">{lang === 'ar' ? `${unreadCount} غير مقروء` : `${unreadCount} unread`}</p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800" title={lang === 'ar' ? 'تحديث' : 'Refresh'}><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /></button>
                <button type="button" onClick={() => void markAllRead()} disabled={unreadCount === 0 || !!workingId} className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 dark:hover:bg-emerald-950" title={lang === 'ar' ? 'تعليم الكل كمقروء' : 'Mark all read'}><CheckCheck className="h-4 w-4" /></button>
              </div>
            </header>
            {error && <div role="alert" className="m-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">{error}</div>}
            <div className="max-h-[55vh] overflow-y-auto p-2">
              {loading && items.length === 0 ? <div className="p-8 text-center text-xs text-slate-400">{lang === 'ar' ? 'جارٍ تحميل الإشعارات...' : 'Loading notifications...'}</div> : null}
              {!loading && items.length === 0 && !error ? <div className="p-8 text-center text-xs text-slate-400">{lang === 'ar' ? 'لا توجد إشعارات حتى الآن.' : 'No notifications yet.'}</div> : null}
              {items.map((item) => (
                <button key={item.id} type="button" onClick={() => void openItem(item)} disabled={workingId === item.id} className={`mb-1 flex w-full items-start gap-3 rounded-xl border p-3 text-start transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${item.read_at ? 'border-transparent bg-white dark:bg-slate-900' : 'border-emerald-100 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/20'}`}>
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${item.read_at ? 'bg-slate-300' : 'bg-emerald-500'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">{notificationTitle(item, lang)}</span>
                    {item.body && <span className="mt-1 block break-words text-[11px] text-slate-500 dark:text-slate-400">{item.body}</span>}
                    <span className="mt-1 block text-[9px] text-slate-400">{timeLabel(item.created_at, lang)}</span>
                  </span>
                  <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
