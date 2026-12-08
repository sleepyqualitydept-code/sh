import { supabase } from '../lib/supabase.ts';

export interface SleepeeNotification {
  id: string;
  notification_type: 'production_order' | 'service_case' | 'replacement' | 'print_job' | 'warranty_activation';
  title: string;
  body: string;
  action_path: string;
  source_table: string;
  source_record_id: string;
  event_key: string;
  read_at: string | null;
  created_at: string;
}

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized.');
  return supabase;
};

export const notificationsApi = {
  async getRecent(limit = 30): Promise<SleepeeNotification[]> {
    const { data, error } = await getClient()
      .from('sleepee_notifications')
      .select('id,notification_type,title,body,action_path,source_table,source_record_id,event_key,read_at,created_at')
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 100));
    if (error) throw error;
    return (data || []) as SleepeeNotification[];
  },

  async markRead(id: string): Promise<void> {
    if (!id) throw new Error('Notification ID is required.');
    const { error } = await getClient().rpc('sleepee_v111_mark_notification_read', {
      p_notification_id: id
    });
    if (error) throw error;
  },

  async markAllRead(): Promise<number> {
    const { data, error } = await getClient().rpc('sleepee_v111_mark_all_notifications_read');
    if (error) throw error;
    return Number(data || 0);
  }
};
