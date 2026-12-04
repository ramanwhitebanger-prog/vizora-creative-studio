import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import {
  CreditTransaction,
  EnquiryRecord,
  EnquiryStatus,
  GenerationHistoryItem,
  MediaFileRecord,
  NotificationItem,
  OrderRecord,
  OrderStatus,
  PaymentTransaction,
  PlanId,
  Project,
  Role,
  SharedMediaItem,
  SupportTicket,
  User,
} from '../types';
import { DEFAULT_AVATARS } from './constants';
import {
  deleteMediaFromSupabaseStorage,
  getSupabaseClient,
  uploadMediaToSupabaseStorage,
  VizoraStorageFolder,
} from './supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(val?: string | null): boolean {
  return Boolean(val && UUID_REGEX.test(val));
}

/**
 * Resolve authenticated user's profile, DB role, wallet credits, and active subscription from Supabase.
 * Role is always verified from `user_roles` in Supabase — never trusted from client storage.
 */
export async function fetchSessionUserProfileAndRole(
  authUser: SupabaseAuthUser
): Promise<{ user: User; dbRole: 'customer' | 'admin' | 'super_admin'; error?: string }> {
  const client = getSupabaseClient();
  const fallbackName =
    (authUser.user_metadata?.full_name as string) ||
    (authUser.user_metadata?.name as string) ||
    authUser.email?.split('@')[0] ||
    'Creator';

  const baseUser: User = {
    id: authUser.id,
    name: fallbackName,
    email: authUser.email || '',
    role: 'customer',
    avatarUrl: (authUser.user_metadata?.avatar_url as string) || DEFAULT_AVATARS.raman,
    createdAt: authUser.created_at || new Date().toISOString(),
    subscriptionPlanId: 'free',
    subscriptionStatus: 'active',
    subscriptionExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    aiCreditsBalance: 20,
    storageUsedMB: 0,
    phone: (authUser.user_metadata?.phone as string) || undefined,
    status: 'active',
    emailVerified: Boolean(authUser.email_confirmed_at),
    favouriteTools: ['ai_script_writer', 'ai_auto_captions'],
    lastLoginAt: new Date().toISOString(),
  };

  if (!client) {
    return { user: baseUser, dbRole: 'customer', error: 'Supabase not configured.' };
  }

  try {
    // Ensure profile row exists if trigger hasn't fired or pre-existing auth user
    const { data: profile } = await client
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!profile && authUser.email) {
      await client
        .from('profiles')
        .upsert({
          id: authUser.id,
          name: fallbackName,
          email: authUser.email,
          avatar_url: baseUser.avatarUrl,
          email_verified: Boolean(authUser.email_confirmed_at),
          last_login_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();
    } else if (profile) {
      // Update last_login_at quietly
      void client
        .from('profiles')
        .update({
          email_verified: Boolean(authUser.email_confirmed_at),
          last_login_at: new Date().toISOString(),
        })
        .eq('id', authUser.id);
    }

    const [{ data: roleRow }, { data: walletRow }, { data: subRow }] = await Promise.all([
      client.from('user_roles').select('role').eq('user_id', authUser.id).maybeSingle(),
      client.from('credit_wallets').select('*').eq('user_id', authUser.id).maybeSingle(),
      client
        .from('subscriptions')
        .select('*')
        .eq('user_id', authUser.id)
        .eq('status', 'active')
        .order('expires_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const rawRole = (roleRow?.role as 'customer' | 'admin' | 'super_admin' | undefined) || 'customer';
    const appRole: Role = rawRole === 'admin' || rawRole === 'super_admin' ? 'admin' : 'customer';

    const resolved: User = {
      ...baseUser,
      name: profile?.name || baseUser.name,
      email: profile?.email || baseUser.email,
      role: appRole,
      avatarUrl: profile?.avatar_url || baseUser.avatarUrl,
      phone: profile?.phone || baseUser.phone,
      status: (profile?.status as 'active' | 'suspended') || 'active',
      emailVerified: Boolean(profile?.email_verified ?? authUser.email_confirmed_at),
      storageUsedMB: Number(profile?.storage_used_mb ?? 0),
      favouriteTools: Array.isArray(profile?.favourite_tools)
        ? profile.favourite_tools
        : baseUser.favouriteTools,
      aiCreditsBalance:
        typeof walletRow?.balance === 'number' ? walletRow.balance : baseUser.aiCreditsBalance,
      subscriptionPlanId: (subRow?.plan_id as PlanId) || 'free',
      subscriptionStatus: (subRow?.status as User['subscriptionStatus']) || 'active',
      subscriptionExpiry: subRow?.expires_at || baseUser.subscriptionExpiry,
      createdAt: profile?.created_at || baseUser.createdAt,
      lastLoginAt: new Date().toISOString(),
    };

    return { user: resolved, dbRole: rawRole };
  } catch (err: any) {
    return { user: baseUser, dbRole: 'customer', error: err?.message || 'Profile sync error' };
  }
}

export async function updateSupabaseProfile(
  userId: string,
  updates: { name?: string; phone?: string; avatarUrl?: string; favouriteTools?: string[] }
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(userId)) {
    return { ok: false, error: 'Supabase user session required.' };
  }

  const profilePatch: Record<string, unknown> = {};
  if (typeof updates.name === 'string') profilePatch.name = updates.name.trim();
  if (typeof updates.phone === 'string') profilePatch.phone = updates.phone.trim();
  if (typeof updates.avatarUrl === 'string') profilePatch.avatar_url = updates.avatarUrl;
  if (Array.isArray(updates.favouriteTools)) profilePatch.favourite_tools = updates.favouriteTools;

  const { error } = await client.from('profiles').update(profilePatch).eq('id', userId);
  if (error) {
    return { ok: false, error: error.message };
  }

  await client.auth
    .updateUser({
      data: {
        ...(updates.name ? { full_name: updates.name.trim() } : {}),
        ...(updates.phone !== undefined ? { phone: updates.phone.trim() } : {}),
        ...(updates.avatarUrl ? { avatar_url: updates.avatarUrl } : {}),
      },
    })
    .catch(() => {});

  return { ok: true };
}

export async function fetchUserWorkspaceFromSupabase(userId: string): Promise<{
  projects: Project[];
  orders: OrderRecord[];
  payments: PaymentTransaction[];
  enquiries: EnquiryRecord[];
  mediaFiles: MediaFileRecord[];
  mediaLibrary: SharedMediaItem[];
  history: GenerationHistoryItem[];
  creditTransactions: CreditTransaction[];
  notifications: NotificationItem[];
  tickets: SupportTicket[];
} | null> {
  const client = getSupabaseClient();
  if (!client || !isUuid(userId)) return null;

  try {
    const [
      projRes,
      ordRes,
      payRes,
      enqRes,
      mfRes,
      mlRes,
      histRes,
      txnRes,
      notifRes,
      tktRes,
    ] = await Promise.all([
      client.from('projects').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
      client.from('orders').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('payments').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('enquiries').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('media_files').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client.from('media_library').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      client
        .from('generation_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      client
        .from('credit_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      client
        .from('notifications')
        .select('*')
        .or(`user_id.is.null,user_id.eq.${userId}`)
        .order('created_at', { ascending: false }),
      client
        .from('support_tickets')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
    ]);

    const projects: Project[] = (projRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      title: row.title,
      type: row.type,
      thumbnailUrl: row.thumbnail_url || undefined,
      storagePath: row.storage_path || undefined,
      sizeMB: Number(row.size_mb || 0),
      isDraft: Boolean(row.is_draft),
      isTemplate: Boolean(row.is_template),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      data: row.data || {},
    }));

    const orders: OrderRecord[] = (ordRes.data || []).map(mapOrderRow);
    const payments: PaymentTransaction[] = (payRes.data || []).map(mapPaymentRow);
    const enquiries: EnquiryRecord[] = (enqRes.data || []).map(mapEnquiryRow);
    const mediaFiles: MediaFileRecord[] = (mfRes.data || []).map(mapMediaFileRow);

    const mediaLibrary: SharedMediaItem[] = (mlRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      title: row.title,
      mediaType: row.media_type,
      sourceStudio: row.source_studio || 'upload',
      fileFormat: row.file_format || 'png',
      url: row.file_url,
      thumbnailUrl: row.thumbnail_url || undefined,
      storagePath: row.storage_path || undefined,
      sizeMB: Number(row.size_mb || 0.2),
      width: row.width || undefined,
      height: row.height || undefined,
      durationSec: row.duration_sec || undefined,
      tags: Array.isArray(row.tags) ? row.tags : [],
      metadata: row.metadata || {},
      createdAt: row.created_at,
    }));

    const history: GenerationHistoryItem[] = (histRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      projectId: row.project_id || undefined,
      projectName: row.project_name,
      projectType: row.project_type,
      toolId: row.tool_id,
      toolName: row.tool_name,
      prompt: row.prompt || '',
      previewUrl: row.preview_url || undefined,
      outputText: row.output_text || undefined,
      status: row.status,
      errorMessage: row.error_message || undefined,
      usedCredits: Number(row.used_credits || 0),
      createdAt: row.created_at,
      sourceData: row.metadata || undefined,
    }));

    const creditTransactions: CreditTransaction[] = (txnRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      toolName: row.tool_name,
      amount: Number(row.amount || 0),
      type: row.type,
      timestamp: row.created_at,
      balanceAfter: Number(row.balance_after || 0),
      description: row.description,
    }));

    const notifications: NotificationItem[] = (notifRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      title: row.title,
      message: row.message,
      kind: row.kind,
      isRead: Boolean(row.is_read),
      createdAt: row.created_at,
    }));

    const tickets: SupportTicket[] = (tktRes.data || []).map(mapTicketRow);

    return {
      projects,
      orders,
      payments,
      enquiries,
      mediaFiles,
      mediaLibrary,
      history,
      creditTransactions,
      notifications,
      tickets,
    };
  } catch (err) {
    console.warn('Supabase workspace fetch warning:', err);
    return null;
  }
}

export async function deleteProjectFromSupabase(projectId: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(projectId)) return { ok: true };
  const { error } = await client.from('projects').delete().eq('id', projectId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function uploadAndRegisterMediaFile(params: {
  userId: string;
  file: Blob;
  fileName: string;
  folder: VizoraStorageFolder;
  fileType: MediaFileRecord['fileType'];
  projectId?: string;
}): Promise<{ record?: MediaFileRecord; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(params.userId)) {
    return { error: 'Authenticated Supabase session required for cloud Storage.' };
  }

  const uploaded = await uploadMediaToSupabaseStorage(
    params.userId,
    params.file,
    params.fileName,
    params.folder
  );
  if (!uploaded) {
    return { error: 'Failed to upload file to Supabase Storage bucket.' };
  }

  const { data, error } = await client
    .from('media_files')
    .insert({
      user_id: params.userId,
      project_id: isUuid(params.projectId) ? params.projectId : null,
      file_name: params.fileName,
      file_type: params.fileType,
      mime_type: params.file.type || 'application/octet-stream',
      file_size_bytes: params.file.size || 0,
      storage_bucket: uploaded.bucket,
      storage_path: uploaded.path,
      public_url: uploaded.url,
    })
    .select()
    .single();

  if (error) {
    return { error: error.message };
  }

  return { record: mapMediaFileRow(data) };
}

export async function deleteMediaFileFromSupabase(
  id: string,
  storagePath?: string,
  storageBucket?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase not configured.' };

  if (storagePath) {
    await deleteMediaFromSupabaseStorage(storagePath, storageBucket).catch(() => {});
  }

  if (isUuid(id)) {
    const { error } = await client.from('media_files').delete().eq('id', id);
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function submitEnquiryToSupabase(payload: {
  enquiryCode: string;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  service: string;
  subject: string;
  message: string;
}): Promise<{ enquiry?: EnquiryRecord; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Supabase is not configured.' };
  }

  const { data, error } = await client
    .from('enquiries')
    .insert({
      enquiry_code: payload.enquiryCode,
      user_id: isUuid(payload.userId) ? payload.userId : null,
      name: payload.name.trim(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      service: payload.service.trim(),
      subject: payload.subject.trim(),
      message: payload.message.trim(),
      status: 'new',
    })
    .select()
    .single();

  if (error) {
    return { error: error.message };
  }

  return { enquiry: mapEnquiryRow(data) };
}

export async function recordOrderAndPaymentInSupabase(payload: {
  orderNumber: string;
  receiptId: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  serviceName: string;
  planId: string;
  planName: string;
  durationMonths: number;
  creditsAdded: number;
  amountINR: number;
  paymentMethod: 'razorpay' | 'upi';
  transactionRef: string;
  merchantUpiId?: string;
}): Promise<{ ok: boolean; order?: OrderRecord; payment?: PaymentTransaction; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(payload.userId)) {
    return { ok: false, error: 'Authenticated Supabase session not active.' };
  }

  const expiresAt = new Date(
    Date.now() + Math.max(1, payload.durationMonths) * 30 * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: orderData, error: orderErr } = await client
    .from('orders')
    .insert({
      order_number: payload.orderNumber,
      user_id: payload.userId,
      customer_name: payload.customerName,
      customer_email: payload.customerEmail,
      service_name: payload.serviceName,
      plan_id: payload.planId,
      amount_inr: payload.amountINR,
      payment_method: payload.paymentMethod,
      status: 'completed',
      transaction_ref: payload.transactionRef,
      notes: `Plan ${payload.planName} activated`,
    })
    .select()
    .single();

  if (orderErr) {
    return { ok: false, error: orderErr.message };
  }

  const { data: payData, error: payErr } = await client
    .from('payments')
    .insert({
      user_id: payload.userId,
      user_email: payload.customerEmail,
      order_id: payload.orderNumber,
      receipt_id: payload.receiptId,
      plan_id: payload.planId,
      plan_name: payload.planName,
      amount_inr: payload.amountINR,
      payment_method: payload.paymentMethod,
      status: 'verified',
      transaction_ref: payload.transactionRef,
      merchant_upi_id: payload.merchantUpiId,
      notes: `${payload.serviceName} (${payload.durationMonths} months)`,
    })
    .select()
    .single();

  if (payErr) {
    return { ok: false, error: payErr.message };
  }

  await client.from('subscriptions').insert({
    user_id: payload.userId,
    plan_id: payload.planId,
    plan_name: payload.planName,
    status: 'active',
    expires_at: expiresAt,
  });

  return {
    ok: true,
    order: mapOrderRow(orderData),
    payment: mapPaymentRow(payData),
  };
}

export async function markNotificationReadInSupabase(notificationId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !isUuid(notificationId)) return;
  await client.from('notifications').update({ is_read: true }).eq('id', notificationId);
}

// ==========================================
// Admin Supabase Operations (RLS Protected by public.is_admin(auth.uid()))
// ==========================================
export async function verifySupabaseAdminSession(): Promise<{
  isAdmin: boolean;
  role: 'customer' | 'admin' | 'super_admin';
  email?: string;
  userId?: string;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { isAdmin: false, role: 'customer', error: 'Supabase client is not configured.' };
  }
  const { data: sessionData, error: sessionErr } = await client.auth.getSession();
  if (sessionErr || !sessionData.session?.user) {
    return { isAdmin: false, role: 'customer', error: 'No active Supabase session.' };
  }

  const uid = sessionData.session.user.id;
  const { data: roleRow, error: roleErr } = await client
    .from('user_roles')
    .select('role')
    .eq('user_id', uid)
    .maybeSingle();

  if (roleErr) {
    return { isAdmin: false, role: 'customer', error: roleErr.message };
  }

  const role = (roleRow?.role as 'customer' | 'admin' | 'super_admin') || 'customer';
  if (role !== 'admin' && role !== 'super_admin') {
    return {
      isAdmin: false,
      role,
      email: sessionData.session.user.email || undefined,
      userId: uid,
      error: 'Customer accounts are not authorized for admin access.',
    };
  }

  return {
    isAdmin: true,
    role,
    email: sessionData.session.user.email || undefined,
    userId: uid,
  };
}

export async function fetchAdminDashboardFromSupabase(): Promise<{
  users: User[];
  orders: OrderRecord[];
  enquiries: EnquiryRecord[];
  payments: PaymentTransaction[];
  projects: Project[];
  mediaFiles: MediaFileRecord[];
  tickets: SupportTicket[];
  history: GenerationHistoryItem[];
  notifications: NotificationItem[];
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) return null;

  // Verify admin role in DB before loading admin overview
  const { data: roleRow } = await client
    .from('user_roles')
    .select('role')
    .eq('user_id', sessionData.session.user.id)
    .maybeSingle();

  if (!roleRow || (roleRow.role !== 'admin' && roleRow.role !== 'super_admin')) {
    return null;
  }

  const [
    profRes,
    rolesRes,
    walletRes,
    subRes,
    ordRes,
    enqRes,
    payRes,
    projRes,
    mfRes,
    tktRes,
    histRes,
    notifRes,
  ] = await Promise.all([
    client.from('profiles').select('*').order('created_at', { ascending: false }),
    client.from('user_roles').select('*'),
    client.from('credit_wallets').select('*'),
    client.from('subscriptions').select('*').order('created_at', { ascending: false }),
    client.from('orders').select('*').order('created_at', { ascending: false }),
    client.from('enquiries').select('*').order('created_at', { ascending: false }),
    client.from('payments').select('*').order('created_at', { ascending: false }),
    client.from('projects').select('*').order('updated_at', { ascending: false }),
    client.from('media_files').select('*').order('created_at', { ascending: false }),
    client.from('support_tickets').select('*').order('created_at', { ascending: false }),
    client.from('generation_history').select('*').order('created_at', { ascending: false }).limit(200),
    client.from('notifications').select('*').order('created_at', { ascending: false }),
  ]);

  const roleMap = new Map<string, string>();
  (rolesRes.data || []).forEach((r: any) => roleMap.set(r.user_id, r.role));
  const walletMap = new Map<string, number>();
  (walletRes.data || []).forEach((w: any) => walletMap.set(w.user_id, Number(w.balance || 0)));
  const subMap = new Map<string, any>();
  (subRes.data || []).forEach((s: any) => {
    if (!subMap.has(s.user_id)) subMap.set(s.user_id, s);
  });

  const users: User[] = (profRes.data || []).map((p: any) => {
    const dbRole = roleMap.get(p.id) || 'customer';
    const sub = subMap.get(p.id);
    return {
      id: p.id,
      name: p.name,
      email: p.email,
      role: dbRole === 'admin' || dbRole === 'super_admin' ? 'admin' : 'customer',
      avatarUrl: p.avatar_url || DEFAULT_AVATARS.raman,
      createdAt: p.created_at,
      subscriptionPlanId: (sub?.plan_id as PlanId) || 'free',
      subscriptionStatus: sub?.status || 'active',
      subscriptionExpiry: sub?.expires_at || p.created_at,
      aiCreditsBalance: walletMap.get(p.id) ?? 20,
      storageUsedMB: Number(p.storage_used_mb || 0),
      phone: p.phone || undefined,
      status: p.status || 'active',
      emailVerified: Boolean(p.email_verified),
      lastLoginAt: p.last_login_at || undefined,
    };
  });

  return {
    users,
    orders: (ordRes.data || []).map(mapOrderRow),
    enquiries: (enqRes.data || []).map(mapEnquiryRow),
    payments: (payRes.data || []).map(mapPaymentRow),
    projects: (projRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      title: row.title,
      type: row.type,
      thumbnailUrl: row.thumbnail_url || undefined,
      storagePath: row.storage_path || undefined,
      sizeMB: Number(row.size_mb || 0),
      isDraft: Boolean(row.is_draft),
      isTemplate: Boolean(row.is_template),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      data: row.data || {},
    })),
    mediaFiles: (mfRes.data || []).map(mapMediaFileRow),
    tickets: (tktRes.data || []).map(mapTicketRow),
    history: (histRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      projectId: row.project_id || undefined,
      projectName: row.project_name,
      projectType: row.project_type,
      toolId: row.tool_id,
      toolName: row.tool_name,
      prompt: row.prompt || '',
      previewUrl: row.preview_url || undefined,
      outputText: row.output_text || undefined,
      status: row.status,
      errorMessage: row.error_message || undefined,
      usedCredits: Number(row.used_credits || 0),
      createdAt: row.created_at,
    })),
    notifications: (notifRes.data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      title: row.title,
      message: row.message,
      kind: row.kind,
      isRead: Boolean(row.is_read),
      createdAt: row.created_at,
    })),
  };
}

export async function updateOrderInSupabase(
  orderId: string,
  status: OrderStatus,
  notes?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(orderId)) return { ok: true };
  const { error } = await client
    .from('orders')
    .update({ status, ...(notes !== undefined ? { notes } : {}) })
    .eq('id', orderId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function deleteOrderInSupabase(orderId: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(orderId)) return { ok: true };
  const { error } = await client.from('orders').delete().eq('id', orderId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateEnquiryInSupabase(
  enquiryId: string,
  status: EnquiryStatus,
  adminNotes?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(enquiryId)) return { ok: true };
  const { error } = await client
    .from('enquiries')
    .update({ status, ...(adminNotes !== undefined ? { admin_notes: adminNotes } : {}) })
    .eq('id', enquiryId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function deleteEnquiryInSupabase(enquiryId: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !isUuid(enquiryId)) return { ok: true };
  const { error } = await client.from('enquiries').delete().eq('id', enquiryId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ==========================================
// Row Mappers
// ==========================================
function mapOrderRow(row: any): OrderRecord {
  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id || '',
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    serviceName: row.service_name,
    planId: row.plan_id || undefined,
    amountINR: Number(row.amount_inr || 0),
    paymentMethod: row.payment_method || 'razorpay',
    status: row.status || 'pending',
    transactionRef: row.transaction_ref || undefined,
    notes: row.notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}

function mapEnquiryRow(row: any): EnquiryRecord {
  return {
    id: row.id,
    enquiryCode: row.enquiry_code,
    userId: row.user_id || undefined,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    service: row.service || row.subject || 'General Inquiry',
    subject: row.subject || row.service || 'General Inquiry',
    message: row.message,
    status: row.status || 'new',
    adminNotes: row.admin_notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}

function mapMediaFileRow(row: any): MediaFileRecord {
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id || undefined,
    fileName: row.file_name,
    fileType: row.file_type || 'upload',
    mimeType: row.mime_type || 'application/octet-stream',
    fileSizeBytes: Number(row.file_size_bytes || 0),
    storageBucket: row.storage_bucket || 'vizora-media',
    storagePath: row.storage_path,
    publicUrl: row.public_url,
    createdAt: row.created_at,
  };
}

function mapPaymentRow(row: any): PaymentTransaction {
  return {
    id: row.id,
    orderId: row.order_id,
    receiptId: row.receipt_id,
    userId: row.user_id,
    userEmail: row.user_email,
    planId: row.plan_id,
    planName: row.plan_name,
    amountINR: Number(row.amount_inr || 0),
    paymentMethod: row.payment_method,
    status: row.status,
    transactionRef: row.transaction_ref,
    timestamp: row.created_at,
    merchantUpiId: row.merchant_upi_id || undefined,
    notes: row.notes || undefined,
  };
}

function mapTicketRow(row: any): SupportTicket {
  return {
    id: row.id,
    userId: row.user_id || undefined,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    subject: row.subject,
    message: row.message,
    status: row.status,
    priority: row.priority || 'normal',
    adminReply: row.admin_reply || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}
