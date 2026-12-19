import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash, Plus, LogOut, MessageSquare, Send, RefreshCw, Copy, Users,
  Settings2, Trash2, Pencil, X, Check, Compass, Search,
  Menu, Shield, Sparkles, ArrowRight, Server, MoreHorizontal, UserMinus, ShieldCheck
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabase';

const fallbackName = (user) => user?.user_metadata?.username || user?.email?.split('@')[0] || 'Пользователь';
const initials = (value = '?') => String(value).trim().slice(0, 2).toUpperCase() || '?';

function Avatar({ name, url, className = '', title }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <div className={`avatar ${className}`} title={title || name}>
      {url && !imageFailed ? <img src={url} alt="" onError={() => setImageFailed(true)} /> : initials(name)}
    </div>
  );
}

function Notice({ notice, onClose }) {
  if (!notice) return null;
  return <div className={`toast ${notice.kind || 'info'}`} role="status">
    <span>{notice.text}</span><button aria-label="Закрыть уведомление" onClick={onClose}><X size={15}/></button>
  </div>;
}

function Modal({ title, children, onClose }) {
  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <header className="modal-head"><div><span className="eyebrow">FIN4 WORKSPACE</span><h2>{title}</h2></div><button className="icon-btn" onClick={onClose} aria-label="Закрыть"><X size={18}/></button></header>
      {children}
    </section>
  </div>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [servers, setServers] = useState([]);
  const [channels, setChannels] = useState([]);
  const [categories, setCategories] = useState([]);
  const [draggedChannel, setDraggedChannel] = useState(null);
  const [draggedCategory, setDraggedCategory] = useState(null);
  const [editingCategory, setEditingCategory] = useState(null);
  const [transferTarget, setTransferTarget] = useState('');
  const [transferPassword, setTransferPassword] = useState('');
  const [permissionRows, setPermissionRows] = useState({ categories: [], channels: [] });
  const [permissionTarget, setPermissionTarget] = useState(null);
  const [permissionRoleId, setPermissionRoleId] = useState('');
  const [permissionDraft, setPermissionDraft] = useState({ send_messages: 'inherit', view_channel: 'inherit' });
  const [activeServer, setActiveServer] = useState(null);
  const [activeChannel, setActiveChannel] = useState(null);
  const [messages, setMessages] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [memberRoles, setMemberRoles] = useState({});
  const [modalCategory, setModalCategory] = useState('ТЕКСТОВЫЕ КАНАЛЫ');
  const [roleColor, setRoleColor] = useState('#8b80ff');
  const [rolePermissions, setRolePermissions] = useState({ manage_channels: false, manage_members: false, manage_messages: false, manage_roles: false, deny_send_messages: false, deny_view_channel: false });
  const [editingRole, setEditingRole] = useState(null);
  const [mentionQuery, setMentionQuery] = useState(null);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('fin4-theme') || 'midnight'; } catch { return 'midnight'; } });
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null);
  const [modalValue, setModalValue] = useState('');
  const [showMembers, setShowMembers] = useState(true);
  const [search, setSearch] = useState('');
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [serverAvatarFile, setServerAvatarFile] = useState(null);
  const [serverAvatarPreview, setServerAvatarPreview] = useState('');
  const bottomRef = useRef(null);
  const currentUser = session?.user;
  const displayName = profiles[currentUser?.id]?.username || fallbackName(currentUser);

  const flash = (text, kind = 'info') => {
    setNotice({ text, kind });
    window.clearTimeout(flash.timer);
    flash.timer = window.setTimeout(() => setNotice(null), 4200);
  };

  useEffect(() => {
    if (!isSupabaseConfigured) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) flash(error.message, 'error');
      setSession(data?.session ?? null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setServers([]); setChannels([]); setMessages([]); setMembers([]); setRoles([]); setMemberRoles({});
      setActiveServer(null); setActiveChannel(null); return;
    }
    initialize();
  }, [session?.user?.id]);

  async function initialize() {
    try {
      const user = session.user;
      const name = fallbackName(user).trim().slice(0, 32) || 'Пользователь';
      const { data: existing, error: readError } = await supabase.from('profiles').select('id,username,avatar_url').eq('id', user.id).maybeSingle();
      if (readError) throw readError;
      if (!existing) {
        const { error } = await supabase.from('profiles').insert({ id: user.id, username: name });
        if (error && error.code !== '23505') throw error;
      }
      setProfiles((previous) => ({ ...previous, [user.id]: existing || { id: user.id, username: name } }));
      await loadServers();
    } catch (error) { flash(error.message || 'Не удалось загрузить аккаунт.', 'error'); }
  }

  async function loadServers(preferredId = null) {
    const { data, error } = await supabase.from('servers').select('id,name,owner_id,invite_code,avatar_url,created_at').order('created_at', { ascending: true });
    if (error) throw error;
    const rows = data || [];
    setServers(rows);
    const next = rows.find((item) => item.id === preferredId) || rows.find((item) => item.id === activeServer?.id) || rows[0] || null;
    if (next) await selectServer(next, rows);
    else { setActiveServer(null); setActiveChannel(null); setChannels([]); setCategories([]); setMessages([]); setMembers([]); }
  }

  async function selectServer(server, serverRows) {
    setActiveServer(server); setActiveChannel(null); setMessages([]); setDraft(''); setRoles([]); setMemberRoles({});
    const [{ data, error }, { data: categoryRows, error: categoryError }] = await Promise.all([
      supabase.from('channels').select('id,server_id,name,category,category_id,position,created_at').eq('server_id', server.id).order('position').order('created_at'),
      supabase.from('server_categories').select('id,server_id,name,position').eq('server_id', server.id).order('position').order('created_at')
    ]);
    if (categoryError) throw categoryError;
    setCategories(categoryRows || []);
    if (error) { flash(error.message, 'error'); return; }
    setChannels(data || []);
    const [{ data: catPerms, error: catPermError }, { data: chanPerms, error: chanPermError }] = await Promise.all([
      supabase.from('category_role_permissions').select('*').eq('server_id', server.id),
      supabase.from('channel_role_permissions').select('*').eq('server_id', server.id)
    ]);
    if (catPermError) throw catPermError; if (chanPermError) throw chanPermError;
    setPermissionRows({ categories: catPerms || [], channels: chanPerms || [] });
    await loadMembers(server.id);
    if (data?.length) await selectChannel(data[0], server.id);
  }

  async function selectChannel(channel, serverId = activeServer?.id) {
    setActiveChannel(channel); setDraft('');
    const { data, error } = await supabase.from('messages').select('id,channel_id,sender_id,content,created_at').eq('channel_id', channel.id).order('created_at', { ascending: true }).limit(300);
    if (error) { flash(error.message, 'error'); return; }
    const rows = data || [];
    setMessages(rows);
    await attachProfiles(rows);
    if (serverId) await loadMembers(serverId);
  }

  async function attachProfiles(rows) {
    const ids = [...new Set(rows.map((message) => message.sender_id).filter(Boolean))];
    if (!ids.length) return;
    const { data, error } = await supabase.from('profiles').select('id,username,avatar_url').in('id', ids);
    if (error) return;
    setProfiles((previous) => ({ ...previous, ...Object.fromEntries((data || []).map((person) => [person.id, person])) }));
  }

  async function loadMembers(serverId) {
    if (!serverId) return;
    const { data, error } = await supabase.from('server_members').select('user_id').eq('server_id', serverId);
    if (error) { setMembers([]); return; }
    const ids = [...new Set((data || []).map((row) => row.user_id).filter(Boolean))];
    if (!ids.length) { setMembers([]); setRoles([]); setMemberRoles({}); return; }
    const { data: people, error: profileError } = await supabase.from('profiles').select('id,username,avatar_url').in('id', ids);
    if (profileError) { setMembers(ids.map((id) => ({ id, username: 'Участник' }))); return; }
    setMembers(people || []);
    setProfiles((previous) => ({ ...previous, ...Object.fromEntries((people || []).map((person) => [person.id, person])) }));
    const [{ data: roleRows }, { data: assignmentRows }] = await Promise.all([
      supabase.from('server_roles').select('id,server_id,name,color,permissions,created_at').eq('server_id', serverId).order('created_at'),
      supabase.from('server_member_roles').select('user_id,role_id').eq('server_id', serverId)
    ]);
    setRoles(roleRows || []);
    setMemberRoles(Object.fromEntries((assignmentRows || []).map((row) => [row.user_id, row.role_id])));
  }

  useEffect(() => {
    if (!activeServer || !session || !currentUser?.id) return;
    const channelIds = new Set(channels.map((item) => item.id));
    const subscription = supabase.channel(`fin4-server-mentions-${activeServer.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const row = payload.new;
        if (row.sender_id !== currentUser.id && channelIds.has(row.channel_id) && String(row.content || '').includes(`<@${currentUser.id}>`)) flash('Тебя упомянули на сервере.', 'info');
      }).subscribe();
    return () => { supabase.removeChannel(subscription); };
  }, [activeServer?.id, channels.map((item) => item.id).join(','), currentUser?.id]);

  useEffect(() => {
    if (!activeChannel || !session) return;
    const channelId = activeChannel.id;
    const subscription = supabase.channel(`fin4-messages-${channelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` }, async (payload) => {
        if (payload.eventType === 'INSERT') {
          const row = payload.new;
          setMessages((previous) => previous.some((item) => item.id === row.id) ? previous : [...previous, row]);
          await attachProfiles([row]);
        } else if (payload.eventType === 'UPDATE') {
          setMessages((previous) => previous.map((item) => item.id === payload.new.id ? payload.new : item));
        } else if (payload.eventType === 'DELETE') {
          setMessages((previous) => previous.filter((item) => item.id !== payload.old.id));
        }
      }).subscribe();
    return () => { supabase.removeChannel(subscription); };
  }, [activeChannel?.id, session?.user?.id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function submitAuth(event) {
    event.preventDefault(); setBusy(true);
    try {
      if (mode === 'signup') {
        if (username.trim().length < 2) throw new Error('Имя должно содержать минимум 2 символа.');
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { username: username.trim() } } });
        if (error) throw error;
        if (!data.session) flash('Аккаунт создан. Подтверди почту, затем войди.', 'success');
        else flash('Аккаунт создан!', 'success');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (error) { flash(error.message, 'error'); }
    finally { setBusy(false); }
  }

  function openModal(type, value = '') {
    setModal(type);
    setModalValue(type === 'editRole' ? (value?.name || '') : value);
    if (type === 'editProfile') setAvatarFile(null);
    if (type === 'createChannel') setModalCategory(categories[0]?.name || 'ТЕКСТОВЫЕ КАНАЛЫ');
    if (type === 'createCategory') setModalValue('');
    if (type === 'transferOwner') { setTransferTarget(''); setTransferPassword(''); }
    if (type === 'categoryPermissions' || type === 'channelPermissions') { setPermissionRoleId(roles[0]?.id || ''); setPermissionDraft({ send_messages: 'inherit', view_channel: 'inherit' }); }
    if (type === 'renameChannel') setModalCategory(activeChannel?.category || 'ТЕКСТОВЫЕ КАНАЛЫ');
    if (type === 'createRole') {
      setEditingRole(null);
      setRoleColor('#6f86ff');
      setRolePermissions({ manage_channels: false, manage_members: false, manage_messages: false, manage_roles: false, deny_send_messages: false, deny_view_channel: false });
    }
    if (type === 'editRole') {
      const role = value && typeof value === 'object' ? value : null;
      setEditingRole(role);
      setModalValue(role?.name || '');
      setRoleColor(role?.color || '#6f86ff');
      setRolePermissions({ manage_channels: false, manage_members: false, manage_messages: false, manage_roles: false, deny_send_messages: false, deny_view_channel: false, ...(role?.permissions || {}) });
    }
  }

  useEffect(() => {
    if (!avatarFile) { setAvatarPreview(''); return; }
    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [avatarFile]);
  useEffect(() => {
    if (!serverAvatarFile) { setServerAvatarPreview(''); return; }
    const previewUrl = URL.createObjectURL(serverAvatarFile);
    setServerAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [serverAvatarFile]);
  function closeModal() { if (!busy) { setModal(null); setTransferPassword(''); } }

  async function submitModal(event) {
    event.preventDefault();
    const value = modalValue.trim();
    if (!value && !['deleteServer', 'deleteChannel', 'transferOwner', 'categoryPermissions', 'channelPermissions'].includes(modal)) return;
    setBusy(true);
    try {
      if (modal === 'createServer') {
        const { data, error } = await supabase.from('servers')
          .insert({ name: value, owner_id: currentUser.id })
          .select('id,name,owner_id,invite_code,avatar_url,created_at')
          .single();
        if (error) throw error;
        const { data: defaultCategory, error: categoryError } = await supabase.from('server_categories').insert({ server_id: data.id, name: 'ОБЩЕЕ', position: 0 }).select('id').single();
        if (categoryError) { await supabase.from('servers').delete().eq('id', data.id); throw new Error(`Сервер создан, но категория не создалась: ${categoryError.message}`); }
        const { error: channelError } = await supabase.from('channels').insert({ server_id: data.id, name: 'общий', category: 'ОБЩЕЕ', category_id: defaultCategory.id, position: 0 });
        if (channelError) {
          await supabase.from('servers').delete().eq('id', data.id);
          throw new Error(`Сервер создан, но стартовый канал не создался: ${channelError.message}`);
        }
        setModal(null); await loadServers(data.id); flash('Сервер создан. Добро пожаловать!', 'success');
      } else if (modal === 'renameServer' || modal === 'serverSettings') {
        let serverAvatarUrl = activeServer.avatar_url || null;
        if (serverAvatarFile) {
          if (!serverAvatarFile.type.startsWith('image/')) throw new Error('Выбери файл изображения.');
          if (serverAvatarFile.size > 5 * 1024 * 1024) throw new Error('Размер изображения не должен превышать 5 МБ.');
          const ext = (serverAvatarFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const path = `servers/${activeServer.id}/${crypto.randomUUID()}.${ext}`;
          const { error: uploadError } = await supabase.storage.from('avatars').upload(path, serverAvatarFile, { cacheControl: '3600', upsert: false, contentType: serverAvatarFile.type });
          if (uploadError) throw new Error(uploadError.message.includes('new row violates row-level security') ? 'Нет разрешения на загрузку аватара сервера. Выполни supabase/server-profile-upgrade.sql в SQL Editor.' : uploadError.message);
          serverAvatarUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
        }
        const { data, error } = await supabase.from('servers').update({ name: value, avatar_url: serverAvatarUrl }).eq('id', activeServer.id).select('id,name,owner_id,invite_code,avatar_url,created_at').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Сервер не изменён. Проверь права владельца.');
        setServers((previous) => previous.map((item) => item.id === data.id ? data : item)); setActiveServer(data); setServerAvatarFile(null); setModal(null); flash('Настройки сервера сохранены.', 'success');
      } else if (modal === 'deleteServer') {
        const id = activeServer.id;
        const { data, error } = await supabase.from('servers').delete().eq('id', id).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('База не подтвердила удаление. Возможно, у тебя нет прав владельца.');
        const remaining = servers.filter((item) => item.id !== id);
        setServers(remaining); setActiveServer(null); setActiveChannel(null); setChannels([]); setCategories([]); setMessages([]); setMembers([]); setRoles([]); setMemberRoles({}); setModal(null);
        if (remaining.length) await selectServer(remaining[0], remaining);
        flash('Сервер действительно удалён.', 'success');
      } else if (modal === 'createChannel') {
        const clean = value.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 50) || 'новый-канал';
        const category = modalCategory.trim().slice(0, 40) || 'ТЕКСТОВЫЕ КАНАЛЫ';
        const targetCategory = categories.find((item) => item.name === category) || categories[0];
        const { data, error } = await supabase.from('channels').insert({ server_id: activeServer.id, name: clean, category, category_id: targetCategory?.id || null, position: channels.length }).select('id,server_id,name,category,category_id,position,created_at').single();
        if (error) throw error;
        setChannels((previous) => [...previous, data]); setModal(null); await selectChannel(data); flash('Канал создан.', 'success');
      } else if (modal === 'renameChannel') {
        const clean = value.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 50);
        if (!clean) throw new Error('Введи корректное название канала.');
        const category = modalCategory.trim().slice(0, 40) || 'ТЕКСТОВЫЕ КАНАЛЫ';
        const targetCategory = categories.find((item) => item.name === category) || categories[0];
        const { data, error } = await supabase.from('channels').update({ name: clean, category, category_id: targetCategory?.id || null }).eq('id', activeChannel.id).select('id,server_id,name,category,category_id,position,created_at').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Канал не изменён. Проверь права владельца.');
        setChannels((previous) => previous.map((item) => item.id === data.id ? data : item)); setActiveChannel(data); setModal(null); flash('Канал переименован.', 'success');
      } else if (modal === 'deleteChannel') {
        const id = activeChannel.id;
        const { data, error } = await supabase.from('channels').delete().eq('id', id).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Канал не удалён. Проверь права владельца.');
        const remaining = channels.filter((item) => item.id !== id);
        setChannels(remaining); setActiveChannel(null); setMessages([]); setModal(null);
        if (remaining.length) await selectChannel(remaining[0]);
        flash('Канал удалён.', 'success');
      } else if (modal === 'joinServer') {
        // Accept either a raw invite code or the full link copied from a server.
        const inviteMatch = value.match(/[?&]invite=([^&#]+)/i);
        let inviteCode = inviteMatch ? inviteMatch[1] : value;
        try { inviteCode = decodeURIComponent(inviteCode); } catch { /* keep the original value */ }
        inviteCode = inviteCode.replace(/\\s+/g, '').trim();
        if (!inviteCode) throw new Error('Вставь код или ссылку приглашения.');
        if (inviteCode.length !== 32) {
          throw new Error(`Код приглашения должен содержать 32 символа. Сейчас: ${inviteCode.length}. Проверь, что скопирован весь код.`);
        }
        const { data, error } = await supabase.rpc('join_server_by_invite', { invite_code_input: inviteCode });
        if (error) throw error;
        const joined = Array.isArray(data) ? data[0] : data;
        if (!joined?.id) throw new Error('Не удалось найти сервер по этому приглашению.');
        setModal(null); await loadServers(joined.id); flash('Ты вступил в сервер!', 'success');
      } else if (modal === 'categoryPermissions' || modal === 'channelPermissions') {
        if (!permissionRoleId) throw new Error('Сначала создай роль на сервере.');
        const table = modal === 'categoryPermissions' ? 'category_role_permissions' : 'channel_role_permissions';
        const idField = modal === 'categoryPermissions' ? 'category_id' : 'channel_id';
        const targetId = permissionTarget?.id;
        const allow = {}; const deny = {};
        Object.entries(permissionDraft).forEach(([key, value]) => { if (value === 'allow') allow[key] = true; if (value === 'deny') deny[key] = true; });
        const { error } = await supabase.from(table).upsert({ server_id: activeServer.id, [idField]: targetId, role_id: permissionRoleId, allow_permissions: allow, deny_permissions: deny }, { onConflict: `${idField},role_id` });
        if (error) throw error;
        const { data: catPerms, error: cErr } = await supabase.from('category_role_permissions').select('*').eq('server_id', activeServer.id);
        const { data: chanPerms, error: hErr } = await supabase.from('channel_role_permissions').select('*').eq('server_id', activeServer.id);
        if (cErr) throw cErr; if (hErr) throw hErr;
        setPermissionRows({ categories: catPerms || [], channels: chanPerms || [] }); setModal(null); await selectServer(activeServer); flash('Права сохранены.', 'success');
      } else if (modal === 'createCategory') {
        const { data, error } = await supabase.from('server_categories').insert({ server_id: activeServer.id, name: value.slice(0, 50), position: categories.length }).select('id,server_id,name,position').single();
        if (error) throw error;
        setCategories((previous) => [...previous, data]); setModal(null); flash('Категория создана.', 'success');
      } else if (modal === 'renameCategory') {
        const { data, error } = await supabase.from('server_categories').update({ name: value.slice(0, 50) }).eq('id', editingCategory.id).select('id,server_id,name,position').single();
        if (error) throw error;
        setCategories((previous) => previous.map((item) => item.id === data.id ? data : item));
        setChannels((previous) => previous.map((item) => item.category_id === data.id ? { ...item, category: data.name } : item));
        setModal(null); flash('Категория обновлена.', 'success');
      } else if (modal === 'transferOwner') {
        if (!transferTarget || !transferPassword) throw new Error('Выбери участника и введи пароль.');
        const { error: authError } = await supabase.auth.signInWithPassword({ email: currentUser.email, password: transferPassword });
        if (authError) throw new Error('Пароль не подтверждён. Проверь пароль текущего аккаунта.');
        const { error } = await supabase.rpc('fin4_transfer_server_owner', { target_server: activeServer.id, target_user: transferTarget });
        if (error) throw error;
        const updated = { ...activeServer, owner_id: transferTarget };
        setActiveServer(updated); setServers((previous) => previous.map((item) => item.id === updated.id ? updated : item));
        setModal(null); setTransferPassword(''); flash('Владелец сервера успешно изменён.', 'success');
      } else if (modal === 'createRole' || modal === 'editRole') {
        if (value.length < 2) throw new Error('Название роли должно содержать минимум 2 символа.');
        const payload = { name: value.slice(0, 32), color: roleColor, permissions: rolePermissions };
        const query = modal === 'editRole'
          ? supabase.from('server_roles').update(payload).eq('id', editingRole.id)
          : supabase.from('server_roles').insert({ server_id: activeServer.id, ...payload });
        const { data, error } = await query.select('id,server_id,name,color,permissions,created_at').single();
        if (error) throw error;
        setRoles((previous) => modal === 'editRole' ? previous.map((item) => item.id === data.id ? data : item) : [...previous, data]);
        setModal(null); setEditingRole(null);
        flash(modal === 'editRole' ? 'Роль обновлена.' : 'Роль создана.', 'success');
      } else if (modal === 'editProfile') {
        if (value.length < 2) throw new Error('Имя должно содержать минимум 2 символа.');
        let avatarUrl = profiles[currentUser.id]?.avatar_url || null;
        if (avatarFile) {
          if (!avatarFile.type.startsWith('image/')) throw new Error('Выбери файл изображения.');
          if (avatarFile.size > 5 * 1024 * 1024) throw new Error('Размер аватара не должен превышать 5 МБ.');
          const extension = (avatarFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const filePath = `${currentUser.id}/${crypto.randomUUID()}.${extension}`;
          const { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, avatarFile, {
            cacheControl: '3600', upsert: false, contentType: avatarFile.type
          });
          if (uploadError) throw new Error(uploadError.message.includes('Bucket not found') ? 'Хранилище avatars ещё не создано. Выполни supabase/avatar-storage.sql в SQL Editor.' : uploadError.message);
          const { data: publicData } = supabase.storage.from('avatars').getPublicUrl(filePath);
          avatarUrl = publicData.publicUrl;
        }
        const { error } = await supabase.from('profiles').update({ username: value.slice(0, 32), avatar_url: avatarUrl }).eq('id', currentUser.id);
        if (error) throw error;
        setProfiles((previous) => ({ ...previous, [currentUser.id]: { ...(previous[currentUser.id] || {}), id: currentUser.id, username: value.slice(0, 32), avatar_url: avatarUrl } }));
        setAvatarFile(null);
        flash('Профиль обновлён.', 'success'); setModal(null); await loadMembers(activeServer?.id);
      }
    } catch (error) { flash(error.message || 'Операция не выполнена.', 'error'); }
    finally { setBusy(false); }
  }

  const isOwner = activeServer?.owner_id === currentUser?.id;
  const myRole = roles.find((role) => role.id === memberRoles[currentUser?.id]);
  const canManageChannels = isOwner || myRole?.permissions?.manage_channels === true;
  const canManageMembers = isOwner || myRole?.permissions?.manage_members === true;
  const canManageRoles = isOwner || myRole?.permissions?.manage_roles === true;
  const canManageMessages = isOwner || myRole?.permissions?.manage_messages === true;
  const channelOverride = permissionRows.channels.find((row) => row.channel_id === activeChannel?.id && row.role_id === myRole?.id);
  const categoryOverride = permissionRows.categories.find((row) => row.category_id === activeChannel?.category_id && row.role_id === myRole?.id);
  const canSendMessages = isOwner || (channelOverride?.deny_permissions?.send_messages !== true && (channelOverride?.allow_permissions?.send_messages === true || (categoryOverride?.deny_permissions?.send_messages !== true && (categoryOverride?.allow_permissions?.send_messages === true || myRole?.permissions?.deny_send_messages !== true))));

  useEffect(() => {
    document.documentElement.dataset.fin4Theme = theme;
    try { localStorage.setItem('fin4-theme', theme); } catch {}
  }, [theme]);

  async function assignRole(userId, roleId) {
    const { error } = await supabase.rpc('fin4_set_member_role', { target_server: activeServer.id, target_user: userId, target_role: roleId || null });
    if (error) return flash(error.message, 'error');
    setMemberRoles((previous) => { const next = { ...previous }; if (roleId) next[userId] = roleId; else delete next[userId]; return next; });
    flash('Роль участника обновлена.', 'success');
  }

  async function kickMember(person) {
    if (!window.confirm(`Исключить ${person.username || 'участника'} из сервера?`)) return;
    const { error } = await supabase.rpc('fin4_kick_member', { target_server: activeServer.id, target_user: person.id });
    if (error) return flash(error.message, 'error');
    await loadMembers(activeServer.id);
    flash('Участник исключён.', 'success');
  }

  async function leaveServer() {
    if (!activeServer || !window.confirm(`Покинуть сервер «${activeServer.name}»?`)) return;
    const { error } = await supabase.rpc('fin4_leave_server', { target_server: activeServer.id });
    if (error) return flash(error.message, 'error');
    const remaining = servers.filter((item) => item.id !== activeServer.id);
    setServers(remaining); setActiveServer(null); setActiveChannel(null); setChannels([]); setCategories([]); setMessages([]); setMembers([]); setRoles([]); setMemberRoles({});
    if (remaining.length) await selectServer(remaining[0], remaining);
    flash('Ты покинул сервер.', 'success');
  }

  async function regenerateInvite() {
    if (!activeServer || !window.confirm('Старая ссылка-приглашение перестанет работать. Обновить приглашение?')) return;
    const { data, error } = await supabase.rpc('fin4_regenerate_invite', { target_server: activeServer.id });
    if (error) return flash(error.message, 'error');
    const updated = { ...activeServer, invite_code: data };
    setActiveServer(updated); setServers((previous) => previous.map((item) => item.id === updated.id ? updated : item));
    flash('Приглашение обновлено. Старая ссылка больше не действует.', 'success');
  }

  async function deleteRole(role) {
    if (!window.confirm(`Удалить роль «${role.name}»? Она будет снята со всех участников.`)) return;
    const { data, error } = await supabase.from('server_roles').delete().eq('id', role.id).select('id');
    if (error) return flash(error.message, 'error');
    if (!data?.length) return flash('Роль не удалена. Проверь права владельца.', 'error');
    setRoles((previous) => previous.filter((item) => item.id !== role.id));
    setMemberRoles((previous) => Object.fromEntries(Object.entries(previous).filter(([, id]) => id !== role.id)));
    flash('Роль удалена.', 'success');
  }

  function openPermissionEditor(type, target) {
    setPermissionTarget(target);
    const row = (type === 'categoryPermissions' ? permissionRows.categories : permissionRows.channels).find((item) => item[ type === 'categoryPermissions' ? 'category_id' : 'channel_id'] === target.id && item.role_id === (roles[0]?.id));
    const keys = ['send_messages', 'view_channel'];
    setPermissionRoleId(roles[0]?.id || '');
    setPermissionDraft(Object.fromEntries(keys.map((key) => [key, row?.deny_permissions?.[key] ? 'deny' : row?.allow_permissions?.[key] ? 'allow' : 'inherit'])));
    setModal(type);
  }

  async function moveChannel(channelId, categoryId, position = 0) {
    const { error } = await supabase.rpc('fin4_move_channel', { target_channel: channelId, target_category: categoryId || null, target_position: position });
    if (error) return flash(error.message, 'error');
    const { data: refreshed, error: refreshError } = await supabase.from('channels').select('id,server_id,name,category,category_id,position,created_at').eq('server_id', activeServer.id).order('position').order('created_at');
    if (refreshError) return flash(refreshError.message, 'error');
    setChannels(refreshed || []);
  }
  async function reorderCategory(categoryId, beforeId) {
    const next = [...categories]; const from = next.findIndex((item) => item.id === categoryId); const to = next.findIndex((item) => item.id === beforeId);
    if (from < 0 || to < 0 || from === to) return;
    const [item] = next.splice(from, 1); next.splice(to, 0, item); setCategories(next);
    for (let index = 0; index < next.length; index += 1) { const { error } = await supabase.from('server_categories').update({ position: index }).eq('id', next[index].id); if (error) { flash(error.message, 'error'); await selectServer(activeServer); return; } }
  }
  async function deleteCategory(category) {
    if (!window.confirm(`Удалить категорию «${category.name}»? Каналы останутся на сервере без категории.`)) return;
    const { error } = await supabase.from('server_categories').delete().eq('id', category.id);
    if (error) return flash(error.message, 'error');
    setCategories((previous) => previous.filter((item) => item.id !== category.id));
    setChannels((previous) => previous.map((item) => item.category_id === category.id ? { ...item, category_id: null } : item));
    flash('Категория удалена.', 'success');
  }

  async function sendMessage(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !activeChannel || busy) return;
    if (!canSendMessages) return flash('Твоя роль не разрешает отправлять сообщения в этом сервере.', 'error');
    setBusy(true); setDraft('');
    try {
      const { data, error } = await supabase.from('messages').insert({ channel_id: activeChannel.id, sender_id: currentUser.id, content }).select('id,channel_id,sender_id,content,created_at').single();
      if (error) throw error;
      setMessages((previous) => previous.some((item) => item.id === data.id) ? previous : [...previous, data]);
      setProfiles((previous) => ({ ...previous, [currentUser.id]: previous[currentUser.id] || { id: currentUser.id, username: displayName } }));
    } catch (error) { setDraft(content); flash(error.message, 'error'); }
    finally { setBusy(false); }
  }

  async function deleteMessage(message) {
    if (!window.confirm('Удалить это сообщение?')) return;
    let deletion = supabase.from('messages').delete().eq('id', message.id);
    if (!canManageMessages) deletion = deletion.eq('sender_id', currentUser.id);
    const { data, error } = await deletion.select('id');
    if (error) return flash(error.message, 'error');
    if (!data?.length) return flash('Сообщение не удалено. Проверь политику удаления.', 'error');
    setMessages((previous) => previous.filter((item) => item.id !== message.id));
    flash('Сообщение удалено.', 'success');
  }

  async function editMessage(message) {
    const next = window.prompt('Измени сообщение', message.content);
    if (next === null || !next.trim()) return;
    let update = supabase.from('messages').update({ content: next.trim() }).eq('id', message.id);
    if (!canManageMessages) update = update.eq('sender_id', currentUser.id);
    const { data, error } = await update.select('id,channel_id,sender_id,content,created_at').maybeSingle();
    if (error) return flash(error.message, 'error');
    if (!data) return flash('Сообщение не изменено. Проверь политику обновления.', 'error');
    setMessages((previous) => previous.map((item) => item.id === data.id ? data : item));
    flash('Сообщение обновлено.', 'success');
  }

  async function copyInvite() {
    if (!activeServer?.invite_code) return;
    const link = `${window.location.origin}/?invite=${activeServer.invite_code}`;
    try { await navigator.clipboard.writeText(link); flash('Ссылка-приглашение скопирована.', 'success'); }
    catch { flash(`Код приглашения: ${activeServer.invite_code}`, 'info'); }
  }

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('invite');
    if (code && session?.user) { openModal('joinServer', code); }
  }, [session?.user?.id]);

  const filteredMessages = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? messages.filter((message) => message.content.toLowerCase().includes(query)) : messages;
  }, [messages, search]);

  const modalTitles = { categoryPermissions: 'Права категории', channelPermissions: 'Права канала', createCategory: 'Создать категорию', renameCategory: 'Переименовать категорию', transferOwner: 'Передать владение сервером', siteSettings: 'Настройки FIN4', manageRoles: 'Роли сервера', createRole: 'Создать роль', editRole: 'Изменить роль', createServer: 'Создать сервер', renameServer: 'Переименовать сервер', serverSettings: 'Настройки сервера', deleteServer: 'Удалить сервер?', createChannel: 'Новый канал', renameChannel: 'Переименовать канал', deleteChannel: 'Удалить канал?', joinServer: 'Присоединиться к серверу', editProfile: 'Настроить профиль' };
  const modalPrompts = { createRole: 'Например, Модератор', createServer: 'Например, Моя команда', renameServer: 'Новое название сервера', serverSettings: 'Название сервера', createChannel: 'например, обсуждения', renameChannel: 'Новое название канала', joinServer: 'Вставь код или ссылку приглашения', editProfile: 'Твоё отображаемое имя' };
  const modalDestructive = modal === 'deleteServer' || modal === 'deleteChannel';

  if (!isSupabaseConfigured) return <div className="setup-screen"><div className="brand">fin4<span>.</span></div><h1>Подключи Supabase</h1><p>Создай файл <code>.env</code> в корне проекта и добавь URL проекта и Publishable key. Секретный ключ не используй.</p><pre>VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co{'\n'}VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY</pre></div>;
  if (loading) return <div className="loading-screen"><div className="brand">fin4<span>.</span></div><div className="loader"/><p>Поднимаем твои пространства…</p></div>;

  if (!session) return <main className="auth-page"><div className="auth-glow glow-one"/><div className="auth-glow glow-two"/><section className="auth-layout"><div className="auth-intro"><div className="brand">fin4<span>.</span></div><div className="eyebrow">YOUR SPACE. YOUR PEOPLE.</div><h1>Место, где<br/><span>сходятся свои.</span></h1><p>Создавай пространства, собирай людей и общайся без лишнего шума.</p><div className="auth-feature"><span><MessageSquare size={17}/></span> Общение в реальном времени</div><div className="auth-feature"><span><Shield size={17}/></span> Твои серверы и сообщества</div></div><form className="auth-card" onSubmit={submitAuth}><div className="auth-card-top"><span className="eyebrow">НАЧНИ ЗДЕСЬ</span><div className="auth-tabs"><button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Войти</button><button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>Регистрация</button></div></div><h2>{mode === 'login' ? 'С возвращением' : 'Создай аккаунт'}</h2><p className="muted">{mode === 'login' ? 'Продолжим с того места, где остановились.' : 'Пара деталей, и ты внутри.'}</p>{mode === 'signup' && <label>Имя пользователя<input value={username} onChange={(e) => setUsername(e.target.value)} minLength={2} maxLength={32} required placeholder="Например, neon"/></label>}<label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" autoComplete="email"/></label><label>Пароль<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required placeholder="Минимум 6 символов" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}/></label><button className="btn btn-primary btn-wide" disabled={busy}>{busy ? 'Секунду…' : mode === 'login' ? 'Войти в fin4' : 'Создать аккаунт'}<ArrowRight size={17}/></button><div className="auth-note">Продолжая, ты создаёшь своё пространство в fin4.</div></form></section><div className="auth-footer">fin4 © 2026 <span>Сделано для общения.</span></div><Notice notice={notice} onClose={() => setNotice(null)}/></main>;

  return <div className="app-shell">
    <header className="topbar"><div className="top-brand"><div className="brand-mark">f</div><span className="brand-word">fin4<span>.</span></span></div><div className="topbar-right"></div></header>
    <div className="workspace">
      <aside className="server-rail"><button className="home-mark" title="Главная" onClick={() => { setActiveServer(null); setActiveChannel(null); setChannels([]); setCategories([]); setMessages([]); }}><span>f</span></button><div className="rail-separator"/>{servers.map((server) => <button key={server.id} title={server.name} className={`server-icon ${activeServer?.id === server.id ? 'selected' : ''}`} onClick={() => { selectServer(server); setMobileSidebar(false); }}>{server.avatar_url ? <img src={server.avatar_url} alt=""/> : initials(server.name)}</button>)}<button className="rail-add" title="Создать сервер" onClick={() => openModal('createServer')}><Plus size={21}/></button><button className="rail-join" title="Вступить по приглашению" onClick={() => openModal('joinServer')}><Compass size={19}/></button></aside>
      <aside className={`channel-sidebar ${mobileSidebar ? 'mobile-open' : ''}`}><div className="server-heading"><div className="server-heading-copy"><strong>{activeServer?.name || 'Выбери сервер'}</strong></div>{activeServer && <div className="dropdown-wrap">{isOwner && <button className="icon-btn" title="Передать владение" onClick={() => openModal('transferOwner')}><Users size={16}/></button>}{isOwner && <button className="icon-btn" title="Настройки сервера" onClick={() => openModal('serverSettings', activeServer.name)}><Settings2 size={17}/></button>}{canManageRoles && <button className="icon-btn" title="Роли сервера" onClick={() => openModal('manageRoles')}><ShieldCheck size={17}/></button>}{isOwner && <button className="icon-btn danger-hover" title="Удалить сервер" onClick={() => openModal('deleteServer')}><Trash2 size={16}/></button>}</div>}</div>
        <div className="side-section-head"><span>КАНАЛЫ</span>{activeServer && canManageChannels && <div className="side-section-actions"><button className="mini-add" title="Создать категорию" onClick={() => openModal('createCategory')}><Plus size={15}/><span>Категория</span></button><button className="mini-add" title="Добавить канал" onClick={() => openModal('createChannel')}><Hash size={15}/></button></div>}</div><div className="channel-list">{categories.map((category) => <section className="channel-category" key={category.id} draggable={canManageChannels} onDragStart={(event) => { event.stopPropagation(); setDraggedCategory(category.id); setDraggedChannel(null); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggedCategory) reorderCategory(draggedCategory, category.id); if (draggedChannel) moveChannel(draggedChannel, category.id, channels.filter((item) => item.category_id === category.id).length); setDraggedCategory(null); setDraggedChannel(null); }}><div className="channel-category-title"><span>{category.name}</span>{canManageChannels && <><button title="Добавить канал" onClick={() => { openModal('createChannel'); setModalCategory(category.name); }}><Plus size={13}/></button><button title="Права категории" onClick={() => openPermissionEditor('categoryPermissions', category)}><Shield size={12}/></button><button title="Переименовать категорию" onClick={() => { setEditingCategory(category); openModal('renameCategory', category.name); }}><Pencil size={12}/></button><button title="Удалить категорию" onClick={() => deleteCategory(category)}><Trash2 size={12}/></button></>}</div>{channels.filter((item) => item.category_id === category.id || (!item.category_id && item.category === category.name)).sort((a,b) => (a.position || 0) - (b.position || 0)).map((channel) => <div key={channel.id} draggable={canManageChannels} onDragStart={(event) => { event.stopPropagation(); setDraggedChannel(channel.id); setDraggedCategory(null); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); if (draggedChannel) moveChannel(draggedChannel, category.id, channel.position || 0); setDraggedChannel(null); }} className={`channel-row ${activeChannel?.id === channel.id ? 'active' : ''}`}><button className="channel-item" onClick={() => { selectChannel(channel); setMobileSidebar(false); }}><Hash size={16}/><span>{channel.name}</span></button>{canManageChannels && <><button className="channel-more" title="Права канала" onClick={() => openPermissionEditor('channelPermissions', channel)}><Shield size={14}/></button><button className="channel-more" title="Настройки канала" onClick={() => { setActiveChannel(channel); openModal('renameChannel', channel.name); setModalCategory(category.name); }}><MoreHorizontal size={16}/></button></>}</div>)}</section>)}{channels.filter((item) => !item.category_id && !categories.some((cat) => cat.name === item.category)).length > 0 && <section className="channel-category" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggedChannel) moveChannel(draggedChannel, null, 0); setDraggedChannel(null); }}><div className="channel-category-title"><span>БЕЗ КАТЕГОРИИ</span></div>{channels.filter((item) => !item.category_id && !categories.some((cat) => cat.name === item.category)).map((channel) => <div key={channel.id} className="channel-row" draggable={canManageChannels} onDragStart={(event) => { event.stopPropagation(); setDraggedChannel(channel.id); setDraggedCategory(null); }}><button className="channel-item" onClick={() => selectChannel(channel)}><Hash size={16}/><span>{channel.name}</span></button></div>)}</section>}{!activeServer && <div className="side-empty"><Sparkles size={18}/><span>Создай сервер или вступи по приглашению, чтобы начать.</span></div>}{activeServer && !channels.length && <div className="side-empty"><Hash size={18}/><span>Каналов пока нет.</span><button onClick={() => openModal('createChannel')}>Создать первый</button></div>}</div>
        {activeServer && <div className="side-actions">{canManageChannels && <button className="side-action" onClick={() => openModal('createChannel')}><Plus size={15}/> Создать канал</button>}<button className="side-action" onClick={copyInvite}><Copy size={15}/> Скопировать приглашение</button>{isOwner && <button className="side-action" onClick={regenerateInvite}><RefreshCw size={15}/> Обновить приглашение</button>}{!isOwner && <button className="side-action side-action-danger" onClick={leaveServer}><LogOut size={15}/> Покинуть сервер</button>}</div>}
        <div className="user-panel"><Avatar name={displayName} url={profiles[currentUser.id]?.avatar_url} className="user-avatar" /><div className="user-info"><strong>{displayName}</strong></div><button className="icon-btn" title="Настройки FIN4" onClick={() => openModal('siteSettings')}><Settings2 size={17}/></button><button className="icon-btn" title="Профиль" onClick={() => openModal('editProfile', profiles[currentUser.id]?.username || displayName)}><Pencil size={16}/></button><button className="icon-btn" title="Выйти" onClick={() => supabase.auth.signOut()}><LogOut size={16}/></button></div>
      </aside>
      <main className="chat-panel"><header className="chat-header"><div className="chat-heading"><button className="mobile-menu icon-btn" onClick={() => setMobileSidebar(!mobileSidebar)}><Menu size={18}/></button><div className="channel-hash"><Hash size={20}/></div><div><h1>{activeChannel?.name || (activeServer ? 'Выбери канал' : 'Добро пожаловать')}</h1><p>{activeServer ? activeServer.name : 'Твоё пространство для общения'}</p></div></div><div className="chat-tools">{activeChannel && <label className="search-box"><Search size={16}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск в канале"/><kbd> / </kbd></label>}{activeServer && <button className={`icon-btn ${showMembers ? 'tool-active' : ''}`} title="Участники" onClick={() => setShowMembers(!showMembers)}><Users size={18}/></button>}{activeChannel && <button className="icon-btn" title="Обновить канал" onClick={() => selectChannel(activeChannel)}><RefreshCw size={17}/></button>}</div></header>
        <section className="messages" key={activeChannel?.id || 'welcome'}>{!activeServer && <div className="welcome-card"><div className="welcome-orb"><Sparkles size={26}/></div><h2>Твоя компания.<br/><span>Твои правила.</span></h2><p>Создай сервер для друзей, команды или целого сообщества. Здесь начинается общение.</p><div className="welcome-buttons"><button className="btn btn-primary" onClick={() => openModal('createServer')}><Plus size={17}/> Создать сервер</button><button className="btn btn-secondary" onClick={() => openModal('joinServer')}><Compass size={17}/> Вступить по коду</button></div></div>}{activeServer && !activeChannel && <div className="welcome-card"><div className="welcome-orb"><Hash size={25}/></div><h2>Добавим первый<br/><span>канал?</span></h2><p>Каналы помогают разделять темы и не превращать всё общение в один поток.</p><button className="btn btn-primary" onClick={() => openModal('createChannel')}><Plus size={17}/> Создать канал</button></div>}{activeChannel && filteredMessages.length === 0 && <div className="empty-chat"><div className="empty-chat-icon"><MessageSquare size={22}/></div><h3>{search ? 'Ничего не найдено' : `Начало #${activeChannel.name}`}</h3><p>{search ? 'Попробуй изменить поисковый запрос.' : 'Здесь пока тихо. Отправь первое сообщение!'}</p></div>}{filteredMessages.map((message) => { const person = profiles[message.sender_id]; const authorRole = roles.find((item) => item.id === memberRoles[message.sender_id]); const mine = message.sender_id === currentUser.id; return <article className="message" key={message.id}><Avatar name={person?.username || (mine ? displayName : 'У')} url={person?.avatar_url} className="message-avatar" /><div className="message-body"><div className="message-meta"><strong style={authorRole?.color ? { color: authorRole.color } : undefined}>{person?.username || (mine ? displayName : 'Участник')}</strong><time>{new Date(message.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time>{mine && <span className="you-tag">ВЫ</span>}</div><div className="message-text">{message.content.split(/(<@[0-9a-f-]{36}>)/gi).map((part, index) => { const match = part.match(/^<@([0-9a-f-]{36})>$/i); if (!match) return part; const mentioned = profiles[match[1]] || members.find((item) => item.id === match[1]); return <span className={`message-mention ${match[1] === currentUser.id ? 'mention-self' : ''}`} key={index}>@{mentioned?.username || 'участник'}</span>; })}</div></div>{(mine || canManageMessages) && <div className="message-actions"><button title="Изменить" onClick={() => editMessage(message)}><Pencil size={14}/></button><button title="Удалить" onClick={() => deleteMessage(message)}><Trash2 size={14}/></button></div>}</article>; })}<div ref={bottomRef}/></section>
        <form className="composer-wrap" onSubmit={sendMessage}><div className="composer"><div className="composer-prefix"><Hash size={17}/></div><input value={draft} onChange={(e) => { const next = e.target.value; setDraft(next); const match = next.match(/(?:^|\s)@([\wа-яё.-]{0,32})$/i); setMentionQuery(match ? match[1].toLowerCase() : null); }} disabled={!activeChannel || busy || !canSendMessages} placeholder={!canSendMessages ? 'Твоя роль не может писать в этом сервере' : activeChannel ? `Написать в #${activeChannel.name}` : 'Сначала выбери канал…'} maxLength={4000}/>{mentionQuery !== null && members.filter((person) => (person.username || '').toLowerCase().includes(mentionQuery)).slice(0,6).length > 0 && <div className="mention-suggestions">{members.filter((person) => (person.username || '').toLowerCase().includes(mentionQuery)).slice(0,6).map((person) => <button type="button" key={person.id} onClick={() => { setDraft((prev) => prev.replace(/@([\wа-яё.-]{0,32})$/i, `<@${person.id}> `)); setMentionQuery(null); }}><Avatar name={person.username || 'Участник'} url={person.avatar_url} className="mention-avatar"/><span>{person.username}</span></button>)}</div>}<span className="composer-hint">Enter ↵</span><button className="send-btn" disabled={!activeChannel || !draft.trim() || busy || !canSendMessages} title="Отправить"><Send size={17}/></button></div><div className="composer-caption">Общайся уважительно. fin4 только начинается.</div></form></main>
      {showMembers && activeServer && <aside className="members-sidebar"><div className="members-title"><span>УЧАСТНИКИ</span><b>{members.length}</b></div><div className="member-group-label">УЧАСТНИКИ · {members.length}</div>{members.map((person) => { const role = roles.find((item) => item.id === memberRoles[person.id]); return <div className="member member-managed" key={person.id}><Avatar name={person.username || 'Участник'} url={person.avatar_url} className="member-avatar" /><div className="member-details"><span>{person.username || 'Участник'}</span>{role?.name && <small style={{ color: role.color }}>{role.name}</small>}</div>{person.id !== activeServer.owner_id && (isOwner || canManageMembers || canManageRoles) && <>{canManageRoles && <select className="member-role-select" aria-label={`Роль для ${person.username}`} value={memberRoles[person.id] || ''} onChange={(event) => assignRole(person.id, event.target.value)}><option value="">Без роли</option>{roles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}{(isOwner || canManageMembers) && <button className="member-kick" title="Исключить участника" onClick={() => kickMember(person)}><UserMinus size={14}/></button>}</>}</div>; })}{!members.length && <p className="members-empty">Список участников пока пуст.</p>}</aside>}
    </div><Notice notice={notice} onClose={() => setNotice(null)}/>
    {modal && <Modal title={modalTitles[modal]} onClose={closeModal}>{modal === 'categoryPermissions' || modal === 'channelPermissions' ? <form onSubmit={submitModal}><p className="modal-description">Настройки применяются к выбранной роли. Запрет имеет приоритет над разрешением.</p><label className="modal-label">РОЛЬ<select value={permissionRoleId} onChange={(e) => { setPermissionRoleId(e.target.value); const id = e.target.value; const table = modal === 'categoryPermissions' ? permissionRows.categories : permissionRows.channels; const field = modal === 'categoryPermissions' ? 'category_id' : 'channel_id'; const row = table.find((item) => item[field] === permissionTarget?.id && item.role_id === id); setPermissionDraft({ send_messages: row?.deny_permissions?.send_messages ? 'deny' : row?.allow_permissions?.send_messages ? 'allow' : 'inherit', view_channel: row?.deny_permissions?.view_channel ? 'deny' : row?.allow_permissions?.view_channel ? 'allow' : 'inherit' }); }}><option value="">Выбери роль</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>{[['view_channel','Просматривать канал'],['send_messages','Отправлять сообщения']].map(([key,label]) => <label className="modal-label permission-select-row" key={key}>{label}<select value={permissionDraft[key]} onChange={(e) => setPermissionDraft((prev) => ({ ...prev, [key]: e.target.value }))}><option value="inherit">Наследовать</option><option value="allow">Разрешить</option><option value="deny">Запретить</option></select></label>)}<div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button className="btn btn-primary" disabled={busy || !permissionRoleId}>{busy ? 'Сохраняем…' : 'Сохранить права'}</button></div></form> : modal === 'createCategory' || modal === 'renameCategory' ? <form onSubmit={submitModal}><p className="modal-description">Категории помогают группировать каналы. Их можно перетаскивать мышью.</p><label className="modal-label">НАЗВАНИЕ КАТЕГОРИИ<input autoFocus value={modalValue} onChange={(e) => setModalValue(e.target.value)} maxLength={50} minLength={1} required placeholder="Например, ОБЩЕЕ"/></label><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button className="btn btn-primary" disabled={busy || !modalValue.trim()}>{busy ? 'Сохраняем…' : 'Сохранить'}<Check size={16}/></button></div></form> : modal === 'transferOwner' ? <form onSubmit={submitModal}><p className="modal-description">Передача необратимо сменит владельца сервера. Подтверди пароль текущего аккаунта.</p><label className="modal-label">НОВЫЙ ВЛАДЕЛЕЦ<select value={transferTarget} onChange={(e) => setTransferTarget(e.target.value)} required><option value="">Выбери участника</option>{members.filter((person) => person.id !== currentUser.id).map((person) => <option key={person.id} value={person.id}>{person.username || 'Участник'}</option>)}</select></label><label className="modal-label">ТВОЙ ПАРОЛЬ<input type="password" autoComplete="current-password" value={transferPassword} onChange={(e) => setTransferPassword(e.target.value)} required/></label><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button className="btn btn-primary" disabled={busy || !transferTarget || !transferPassword}>{busy ? 'Передаём…' : 'Подтвердить передачу'}</button></div></form> : modal === 'siteSettings' ? <div className="site-settings"><p className="modal-description">Настройки внешнего вида FIN4 сохраняются в этом браузере.</p><h3>Оформление</h3><div className="theme-options">{[['midnight','Тёмная'],['graphite','Графит'],['light','Светлая'],['violet','Фиолетовая']].map(([key,label]) => <button type="button" key={key} className={`theme-option ${theme === key ? 'selected' : ''}`} onClick={() => setTheme(key)}><span className={`theme-swatch ${key}`}/><strong>{label}</strong>{theme === key && <Check size={16}/>}</button>)}</div><div className="modal-actions"><button className="btn btn-secondary" onClick={closeModal}>Закрыть</button></div></div> : modal === 'manageRoles' ? <div className="roles-manager"><p className="modal-description">Создавай роли и выдавай им права на управление каналами или участниками. Назначать роли участникам может владелец сервера.</p>{roles.map((role) => <div className="role-row" key={role.id}><span className="role-color" style={{ background: role.color }}/><div className="role-row-info"><strong>{role.name}</strong><small>{[role.permissions?.manage_channels && 'Каналы', role.permissions?.manage_members && 'Участники', role.permissions?.manage_messages && 'Модерация сообщений', role.permissions?.manage_roles && 'Роли', role.permissions?.deny_send_messages && 'Без отправки сообщений', role.permissions?.deny_view_channel && 'Скрытые каналы'].filter(Boolean).join(' · ') || 'Без дополнительных прав'}</small></div><button className="icon-btn" title="Редактировать роль" onClick={() => openModal('editRole', role)}><Pencil size={15}/></button><button className="icon-btn danger-hover" title="Удалить роль" onClick={() => deleteRole(role)}><Trash2 size={15}/></button></div>)}{!roles.length && <p className="members-empty">Пока нет пользовательских ролей.</p>}<div className="modal-actions"><button className="btn btn-secondary" onClick={closeModal}>Закрыть</button><button className="btn btn-primary" onClick={() => openModal('createRole')}><Plus size={15}/> Создать роль</button></div></div> : (modal === 'createRole' || modal === 'editRole') ? <form onSubmit={submitModal} className="role-create-form"><p className="modal-description">Настрой название, цвет и доступные действия для этой роли.</p><label className="modal-label">НАЗВАНИЕ РОЛИ<input autoFocus value={modalValue} onChange={(e) => setModalValue(e.target.value)} maxLength={32} minLength={2} required placeholder="Например, Модератор"/></label><label className="modal-label role-color-label">ЦВЕТ РОЛИ<input type="color" value={roleColor} onChange={(e) => setRoleColor(e.target.value)}/></label><div className="permission-options">
          {[
            ['manage_channels','Создавать и редактировать каналы'],
            ['manage_members','Исключать участников'],
            ['manage_messages','Удалять сообщения других участников'],
            ['manage_roles','Создавать, редактировать и назначать роли'],
            ['deny_send_messages','Запретить отправку сообщений по умолчанию'],
            ['deny_view_channel','Запретить просмотр каналов по умолчанию']
          ].map(([key,label]) => <label key={key}><input type="checkbox" checked={rolePermissions[key] === true} onChange={(e) => setRolePermissions((prev) => ({ ...prev, [key]: e.target.checked }))}/> {label}</label>)}
        </div><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={() => { setEditingRole(null); openModal('manageRoles'); }}>Назад</button><button className="btn btn-primary" disabled={busy || modalValue.trim().length < 2}>{busy ? 'Сохраняем…' : modal === 'editRole' ? 'Сохранить изменения' : 'Создать роль'}<Check size={16}/></button></div></form> : modal === 'serverSettings' ? <form onSubmit={submitModal} className="profile-editor"><p className="modal-description">Измени название и изображение сервера.</p><div className="profile-avatar-editor"><Avatar name={activeServer?.name || 'Сервер'} url={serverAvatarPreview || activeServer?.avatar_url} className="profile-editor-avatar"/><div className="profile-avatar-actions"><strong>Изображение сервера</strong><span>PNG, JPG, GIF или WebP · до 5 МБ</span><label className="btn btn-secondary avatar-upload-button">{serverAvatarFile ? 'Выбрать другое' : 'Загрузить изображение'}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(event) => setServerAvatarFile(event.target.files?.[0] || null)} /></label></div></div><label className="modal-label">НАЗВАНИЕ СЕРВЕРА<input autoFocus value={modalValue} onChange={(e) => setModalValue(e.target.value)} maxLength={48} minLength={2} required/></label><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button className="btn btn-primary" disabled={busy || modalValue.trim().length < 2}>{busy ? 'Сохраняем…' : 'Сохранить'}<Check size={16}/></button></div></form> : modalDestructive ? <><p className="modal-description">{modal === 'deleteServer' ? `Сервер «${activeServer?.name}» и его каналы будут удалены. Это действие нельзя отменить.` : `Канал «${activeChannel?.name}» и его сообщения будут удалены. Это действие нельзя отменить.`}</p><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button type="button" className="btn btn-danger" disabled={busy} onClick={() => submitModal({ preventDefault() {} })}>{busy ? 'Удаляем…' : 'Да, удалить'}</button></div></> : modal === 'editProfile' ? <form onSubmit={submitModal} className="profile-editor"><p className="modal-description">Настрой, как тебя будут видеть другие участники FIN4.</p><div className="profile-avatar-editor"><Avatar name={modalValue || displayName} url={avatarPreview || profiles[currentUser.id]?.avatar_url} className="profile-editor-avatar"/><div className="profile-avatar-actions"><strong>Фотография профиля</strong><span>JPG, PNG, GIF или WebP · до 5 МБ</span><label className="btn btn-secondary avatar-upload-button">{avatarFile ? 'Выбрать другое фото' : 'Загрузить фото'}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(event) => setAvatarFile(event.target.files?.[0] || null)} /></label></div></div><label className="modal-label">ИМЯ ПОЛЬЗОВАТЕЛЯ<input autoFocus value={modalValue} onChange={(e) => setModalValue(e.target.value)} placeholder="Твоё имя" maxLength={32} minLength={2} required/></label><div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button className="btn btn-primary" disabled={busy || modalValue.trim().length < 2}>{busy ? 'Сохраняем…' : 'Сохранить профиль'}<Check size={16}/></button></div></form> : <form onSubmit={submitModal}><p className="modal-description">{modal === 'joinServer' ? 'Введи код приглашения, который тебе отправили.' : 'Настрой своё пространство так, как удобно.'}</p><label className="modal-label">{modal === 'joinServer' ? 'КОД ИЛИ ССЫЛКА ПРИГЛАШЕНИЯ' : 'НАЗВАНИЕ'}<input autoFocus value={modalValue} onChange={(e) => setModalValue(e.target.value)} placeholder={modalPrompts[modal]} maxLength={256} autoCapitalize="off" autoCorrect="off" spellCheck={false} required/></label>{modal === 'joinServer' && <div className="invite-length">{(modalValue.match(/[?&]invite=([^&#]+)/i)?.[1] || modalValue).replace(/\\s+/g, '').length} / 32 символа</div>}{(modal === 'createChannel' || modal === 'renameChannel') && <label className="modal-label">КАТЕГОРИЯ<select value={modalCategory} onChange={(e) => setModalCategory(e.target.value)}>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}{!categories.length && <option value="ТЕКСТОВЫЕ КАНАЛЫ">ТЕКСТОВЫЕ КАНАЛЫ</option>}</select></label>}<div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeModal}>Отмена</button><button className="btn btn-primary" disabled={busy || !modalValue.trim()}>{busy ? 'Сохраняем…' : 'Продолжить'}<Check size={16}/></button></div></form>}{modal === 'renameChannel' && canManageChannels && <div className="modal-extra"><button className="text-danger" onClick={() => openModal('deleteChannel')}> <Trash2 size={14}/> Удалить канал</button></div>}</Modal>}
  </div>;
}
