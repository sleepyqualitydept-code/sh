import { supabase } from '../lib/supabase.ts';

const SERVICE_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;
const SERVICE_ATTACHMENT_ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

const validateAttachment = (caseId: string, file: File) => {
  if (!caseId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(caseId)) {
    throw new Error('A valid service case ID is required.');
  }
  if (!(file instanceof File) || file.size <= 0) throw new Error('Choose a non-empty attachment file.');
  if (file.size > SERVICE_ATTACHMENT_MAX_BYTES) throw new Error('Attachment exceeds the 15 MB limit.');
  if (!SERVICE_ATTACHMENT_ALLOWED_TYPES.has(file.type)) throw new Error('Only PDF, JPEG, PNG and WebP attachments are accepted.');
};

const getClient = () => {
  if (!supabase) throw new Error('Supabase client is not initialized.');
  return supabase;
};

export const serviceAttachmentsApi = {
  async getForCase(caseId: string) {
    const { data, error } = await getClient().from('service_attachments').select('*').eq('service_case_id', caseId).order('uploaded_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async upload(caseId: string, file: File) {
    validateAttachment(caseId, file);
    const client = getClient();
    const { data: authData } = await client.auth.getUser();
    const userId = authData.user?.id;
    if (!userId) throw new Error('Authentication required.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${caseId}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await client.storage.from('service').upload(path, file, { upsert: false });
    if (uploadError) throw uploadError;
    const { data, error } = await client.from('service_attachments').insert([{
      service_case_id: caseId,
      file_path: path,
      uploaded_by: userId
    }]).select().single();
    if (error) {
      await client.storage.from('service').remove([path]);
      throw error;
    }
    return data;
  },

  async createSignedUrl(caseId: string, filePath: string, expiresIn = 300) {
    if (!Number.isInteger(expiresIn) || expiresIn < 30 || expiresIn > 600) {
      throw new Error('Signed URL expiry must be between 30 and 600 seconds.');
    }
    if (!caseId || !filePath || !filePath.startsWith(`${caseId}/`)) {
      throw new Error('Attachment path does not belong to the requested service case.');
    }
    const { data, error } = await getClient().storage.from('service').createSignedUrl(filePath, expiresIn);
    if (error) throw error;
    if (!data?.signedUrl) throw new Error('A temporary attachment URL could not be created.');
    return data.signedUrl;
  }
};
