import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash, Plus, LogOut, MessageSquare, Send, RefreshCw, Copy, Users,
  Settings, Trash2, Pencil, Search, X, Menu, Check, UserRound, Link2,
  ChevronDown, Shield, Radio
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabase';

function Notice({ children, kind = 'info' }) {
  if (!children) return null;
  return <div className={`notice ${kind}`} role="status">{children}</div>;
}

const displayName = user =>
  user?.user_metadata?.username || user?.email?.split('@')[0] || 'Участник';

const initials = value => (value || 'u').trim().slice(0, 2).toUpperCase();

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeKind, setNoticeKind] = useState('info');
  const [servers, setServers] = useState([]);
  const [channels, setChannels] = useState([]);
  const [activeServer, setActiveServer] = useState(null);
  const [activeChannel, setActiveChannel] = useState(null);
  const [messages, setMessages] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState([]);
  const [showMembers, setShowMembers] = useState(true);
  const [search, setSearch] = useState('');
  const [editingMessage, setEditingMessage] = useState(null);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const bottomRef = useRef(null);
  const currentUser = session?.user;

  const flash = (message, kind = 'info') => {
    setNotice(message);
    setNoticeKind(kind);
    window.clearTimeout(flash.timer);
    flash.timer = window.setTimeout(() => setNotice(''), 4500);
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
      setServers([]); setChannels([]); setMessages([]); setMembers([]);
      setActiveServer(null); setActiveChannel(null);
      return;
    }
    initializeProfileAndServers();
  }, [session?.user?.id]);

  async function initializeProfileAndServers() {
    try {
      const user = session.user;
      const name = displayName(user).trim();
      const { error } = await supabase.from('profiles').upsert(
        { id: user.id, username: name }, { onConflict: 'id', ignoreDuplicates: true }
      );
      if (error) throw error;
      await loadServers();
    } catch (e) { flash(e.message, 'error'); }
  }

  async function loadServers(preferredId = null) {
    const { data, error } = await supabase.from('servers')
      .select('id,name,owner_id,invite_code,created_at').order('created_at', { ascending: true });
    if (error) throw error;
    const rows = data || [];
    setServers(rows);
    const next = rows.find(s => s.id === preferredId)
      || rows.find(s => s.id === activeServer?.id) || rows[0] || null;
    if (next) await selectServer(next);
    else {
      setActiveServer(null); setActiveChannel(null); setChannels([]); setMessages([]); setMembers([]);
    }
  }

  async function selectServer(server) {
    setActiveServer(server); setActiveChannel(null); setMessages([]); setChannels([]); setMembers([]);
    setMobileSidebar(false);
    const { data, error } = await supabase.from('channels').select('*')
      .eq('server_id', server.id).order('created_at', { ascending: true });
    if (error) { flash(error.message, 'error'); return; }
    setChannels(data || []);
    await loadMembers(server.id);
    if (data?.length) await selectChannel(data[0], server.id);
  }

  async function selectChannel(channel, serverId = activeServer?.id) {
    setActiveChannel(channel); setEditingMessage(null); setMobileSidebar(false);
    const { data, error } = await supabase.from('messages').select('*')
      .eq('channel_id', channel.id).order('created_at', { ascending: true }).limit(300);
    if (error) { flash(error.message, 'error'); return; }
    await attachProfiles(data || []);
    setMessages(data || []);
    if (serverId) await loadMembers(serverId);
  }

  async function loadMembers(serverId) {
    if (!serverId) return;
    const { data, error } = await supabase.from('server_members')
      .select('user_id').eq('server_id', serverId);
    if (error) { setMembers([]); return; }
    const ids = [...new Set((data || []).map(x => x.user_id))];
    if (!ids.length) { setMembers([]); return; }
    const { data: people, error: profileError } = await supabase.from('profiles')
      .select('id,username').in('id', ids);
    if (profileError) return;
    const list = people || [];
    setMembers(list);
    setProfiles(prev => ({ ...prev, ...Object.fromEntries(list.map(p => [p.id, p.username])) }));
  }

  async function attachProfiles(rows) {
    const ids = [...new Set(rows.map(m => m.user_id).filter(Boolean))];
    if (!ids.length) return;
    const { data } = await supabase.from('profiles').select('id,username').in('id', ids);
    if (data) setProfiles(prev => ({ ...prev, ...Object.fromEntries(data.map(p => [p.id, p.username])) }));
  }

  useEffect(() => {
    if (!activeChannel || !session) return;
    const channelId = activeChannel.id;
    const channel = supabase.channel(`fin4-messages-${channelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` }, payload => {
        if (payload.eventType === 'INSERT') {
          attachProfiles([payload.new]);
          setMessages(prev => prev.some(m => m.id === payload.new.id) ? prev : [...prev, payload.new]);
        } else if (payload.eventType === 'UPDATE') {
          setMessages(prev => prev.map(m => m.id === payload.new.id ? payload.new : m));
        } else if (payload.eventType === 'DELETE') {
          setMessages(prev => prev.filter(m => m.id !== payload.old.id));
        }
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeChannel?.id, session?.user?.id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function submitAuth(e) {
    e.preventDefault(); setBusy(true); setNotice('');
    try {
      if (mode === 'signup') {
        if (username.trim().length < 2) throw new Error('Имя должно быть не короче двух символов.');
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { username: username.trim() } }
        });
        if (error) throw error;
        if (!data.session) flash('Аккаунт создан. Подтверди почту, затем войди.', 'success');
        else flash('Аккаунт создан!', 'success');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (e) { flash(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function createServer() {
    const name = window.prompt('Название нового сервера');
    if (!name?.trim() || !currentUser) return;
    setBusy(true);
    try {
      // Не запрашиваем SELECT в том же INSERT: это разделяет проверку INSERT и чтение по RLS.
      const { error } = await supabase.from('servers').insert({ name: name.trim(), owner_id: currentUser.id });
      if (error) throw error;
      const { data, error: readError } = await supabase.from('servers')
        .select('id,name,owner_id,invite_code,created_at').eq('owner_id', currentUser.id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (readError) throw readError;
      if (!data) throw new Error('Сервер создан, но не отображается. Проверь SELECT-политику servers.');
      const { error: channelError } = await supabase.from('channels')
        .insert({ server_id: data.id, name: 'общий' });
      if (channelError) throw channelError;
      await loadServers(data.id);
      flash('Сервер создан. Добро пожаловать!', 'success');
    } catch (e) { flash(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function renameServer() {
    if (!activeServer || activeServer.owner_id !== currentUser?.id) return;
    const name = window.prompt('Новое название сервера', activeServer.name);
    if (!name?.trim() || name.trim() === activeServer.name) return;
    const { error } = await supabase.from('servers').update({ name: name.trim() }).eq('id', activeServer.id);
    if (error) return flash(error.message, 'error');
    await loadServers(activeServer.id); flash('Название сервера изменено.', 'success');
  }

  async function deleteServer() {
    if (!activeServer || activeServer.owner_id !== currentUser?.id) return;
    if (!window.confirm(`Удалить сервер «${activeServer.name}» вместе со всеми каналами и сообщениями?`)) return;
    const id = activeServer.id;
    const { error } = await supabase.from('servers').delete().eq('id', id);
    if (error) return flash(error.message, 'error');
    setShowServerMenu(false); await loadServers(); flash('Сервер удалён.', 'success');
  }

  async function createChannel() {
    if (!activeServer) return flash('Сначала выбери сервер.');
    const name = window.prompt('Название канала');
    if (!name?.trim()) return;
    const clean = name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
    const { data, error } = await supabase.from('channels')
      .insert({ server_id: activeServer.id, name: clean || 'новый-канал' }).select().single();
    if (error) return flash(error.message, 'error');
    setChannels(prev => [...prev, data]); await selectChannel(data);
    flash('Канал создан.', 'success');
  }

  async function renameChannel(channel) {
    const name = window.prompt('Новое название канала', channel.name);
    if (!name?.trim() || name.trim() === channel.name) return;
    const clean = name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
    const { data, error } = await supabase.from('channels').update({ name: clean || channel.name })
      .eq('id', channel.id).select().single();
    if (error) return flash(error.message, 'error');
    setChannels(prev => prev.map(c => c.id === channel.id ? data : c));
    if (activeChannel?.id === channel.id) setActiveChannel(data);
    flash('Канал переименован.', 'success');
  }

  async function deleteChannel(channel) {
    if (!window.confirm(`Удалить канал #${channel.name} и все его сообщения?`)) return;
    const { error } = await supabase.from('channels').delete().eq('id', channel.id);
    if (error) return flash(error.message, 'error');
    const next = channels.filter(c => c.id !== channel.id);
    setChannels(next);
    if (activeChannel?.id === channel.id) {
      setActiveChannel(null); setMessages([]);
      if (next[0]) await selectChannel(next[0]);
    }
    flash('Канал удалён.', 'success');
  }

  async function sendMessage(e) {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !activeChannel || busy) return;
    setBusy(true); setDraft('');
    try {
      const { data, error } = await supabase.from('messages').insert({
        channel_id: activeChannel.id, user_id: currentUser.id, content
      }).select().single();
      if (error) throw error;
      setMessages(prev => prev.some(m => m.id === data.id) ? prev : [...prev, data]);
      setProfiles(prev => ({ ...prev, [currentUser.id]: displayName(currentUser) }));
    } catch (e) { setDraft(content); flash(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function saveMessage(messageId, content) {
    const { data, error } = await supabase.from('messages').update({ content }).eq('id', messageId).select().single();
    if (error) return flash(error.message, 'error');
    setMessages(prev => prev.map(m => m.id === messageId ? data : m));
    setEditingMessage(null); flash('Сообщение изменено.', 'success');
  }

  async function deleteMessage(message) {
    if (!window.confirm('Удалить это сообщение?')) return;
    const { error } = await supabase.from('messages').delete().eq('id', message.id);
    if (error) return flash(error.message, 'error');
    setMessages(prev => prev.filter(m => m.id !== message.id));
  }

  async function joinServer() {
    const code = window.prompt('Вставь код приглашения');
    if (!code?.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('join_server_by_invite', { invite_code_input: code.trim() });
      if (error) throw error;
      const joined = Array.isArray(data) ? data[0] : data;
      if (!joined?.id) throw new Error('Приглашение не найдено или недействительно.');
      await loadServers(joined.id); flash(`Ты присоединился к «${joined.name}»!`, 'success');
    } catch (e) { flash(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function copyInvite() {
    if (!activeServer?.invite_code) return;
    try {
      await navigator.clipboard.writeText(activeServer.invite_code);
      flash('Код приглашения скопирован.', 'success');
    } catch { flash(`Код приглашения: ${activeServer.invite_code}`, 'info'); }
  }

  async function editProfile() {
    const name = window.prompt('Как тебя показывать в fin4?', displayName(currentUser));
    if (!name?.trim() || name.trim().length < 2) return;
    const { error } = await supabase.from('profiles').upsert({ id: currentUser.id, username: name.trim() });
    if (error) return flash(error.message, 'error');
    const { error: authError } = await supabase.auth.updateUser({ data: { username: name.trim() } });
    if (authError) return flash(authError.message, 'error');
    setProfiles(prev => ({ ...prev, [currentUser.id]: name.trim() }));
    if (activeServer) await loadMembers(activeServer.id);
    flash('Профиль обновлён.', 'success');
  }

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? messages.filter(m => (m.content || '').toLowerCase().includes(q)) : messages;
  }, [messages, search]);

  if (!isSupabaseConfigured) return <div className="setup-screen">
    <div className="brand">fin4<span>.</span></div><h1>Подключи Supabase</h1>
    <p>Создай файл <code>.env</code> в корне проекта. Нужен только Project URL и Publishable key. Secret key не вставляй.</p>
    <pre>VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co{'\n'}VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY</pre>
  </div>;
  if (loading) return <div className="loading"><div className="brand">fin4<span>.</span></div><p>Загружаем твои пространства…</p></div>;

  if (!session) return <main className="auth-page">
    <div className="auth-brand"><div className="brand">fin4<span>.</span></div><p>Твоя связь. Твои пространства.</p></div>
    <form className="auth-card" onSubmit={submitAuth}>
      <div className="eyebrow">WELCOME TO FIN4</div>
      <h1>{mode === 'login' ? 'С возвращением!' : 'Создать аккаунт'}</h1>
      <p className="muted">{mode === 'login' ? 'Продолжай общение там, где остановился.' : 'Зарегистрируйся и создай своё пространство.'}</p>
      {mode === 'signup' && <label>ИМЯ ПОЛЬЗОВАТЕЛЯ<input value={username} onChange={e => setUsername(e.target.value)} minLength={2} required placeholder="Например, neon" /></label>}
      <label>EMAIL<input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@example.com" /></label>
      <label>ПАРОЛЬ<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={6} required placeholder="Минимум 6 символов" /></label>
      <button className="primary full" disabled={busy}>{busy ? 'Подожди…' : mode === 'login' ? 'Войти в fin4' : 'Зарегистрироваться'}</button>
      <button type="button" className="link-button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
        {mode === 'login' ? 'Нет аккаунта? Зарегистрироваться' : 'Уже есть аккаунт? Войти'}
      </button>
      <Notice kind={noticeKind}>{notice}</Notice>
    </form>
    <div className="auth-foot">fin4 · твой уголок в сети</div>
  </main>;

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand small">fin4<span>.</span></div>
      <div className="top-right"><span className="online-dot"/><span className="top-username">{displayName(currentUser)}</span>
        <button className="icon-btn" title="Редактировать профиль" onClick={editProfile}><Settings size={17}/></button>
        <button className="icon-btn" title="Выйти" onClick={() => supabase.auth.signOut()}><LogOut size={17}/></button>
      </div>
    </header>
    <div className="workspace">
      <aside className="server-rail">
        <button className="home-mark" title="Обновить список" onClick={() => loadServers()}>f</button><div className="rail-divider"/>
        {servers.map(server => <button key={server.id} title={server.name} className={`server-icon ${activeServer?.id === server.id ? 'selected' : ''}`} onClick={() => selectServer(server)}>{initials(server.name)}</button>)}
        <button className="add-server" title="Создать сервер" onClick={createServer}><Plus size={23}/></button>
        <button className="join-server" title="Присоединиться по приглашению" onClick={joinServer}><Link2 size={19}/></button>
      </aside>
      <aside className={`channel-sidebar ${mobileSidebar ? 'mobile-open' : ''}`}>
        <div className="server-heading">
          <span>{activeServer?.name || 'Твои серверы'}</span>
          {activeServer && <button className="icon-btn" title="Настройки сервера" onClick={() => setShowServerMenu(v => !v)}><ChevronDown size={17}/></button>}
          {!activeServer && <button className="icon-btn" onClick={createServer}><Plus size={17}/></button>}
        </div>
        {showServerMenu && activeServer && <div className="server-menu">
          {activeServer.owner_id === currentUser.id && <><button onClick={renameServer}><Pencil size={14}/> Переименовать сервер</button><button className="danger-text" onClick={deleteServer}><Trash2 size={14}/> Удалить сервер</button></>}
          <button onClick={copyInvite}><Copy size={14}/> Скопировать приглашение</button>
          <button onClick={() => setShowServerMenu(false)}><X size={14}/> Закрыть</button>
        </div>}
        <div className="section-label">ТЕКСТОВЫЕ КАНАЛЫ</div>
        <div className="channel-list">
          {channels.map(channel => <div className={`channel-row ${activeChannel?.id === channel.id ? 'active' : ''}`} key={channel.id}>
            <button className="channel-item" onClick={() => selectChannel(channel)}><Hash size={16}/>{channel.name}</button>
            {activeServer?.owner_id === currentUser.id && <div className="channel-tools">
              <button title="Переименовать" onClick={() => renameChannel(channel)}><Pencil size={13}/></button>
              <button title="Удалить" onClick={() => deleteChannel(channel)}><Trash2 size={13}/></button>
            </div>}
          </div>)}
          {!activeServer && <div className="empty-side">Создай сервер или присоединись по приглашению.</div>}
          {activeServer && !channels.length && <div className="empty-side">Пока нет каналов.</div>}
        </div>
        <button className="add-channel" onClick={createChannel} disabled={!activeServer}><Plus size={15}/> Создать канал</button>
        {activeServer && <button className="invite-button" onClick={copyInvite}><Copy size={14}/> Скопировать код приглашения</button>}
        <div className="profile-strip"><div className="avatar">{initials(displayName(currentUser))}</div><div className="profile-meta"><b>{displayName(currentUser)}</b><span>В сети</span></div><button className="icon-btn" onClick={() => setShowMembers(!showMembers)} title="Участники"><Users size={16}/></button></div>
      </aside>
      <main className="chat-panel">
        <div className="chat-header">
          <button className="icon-btn mobile-menu" onClick={() => setMobileSidebar(v => !v)}><Menu size={18}/></button>
          <div className="chat-title"><Hash size={20}/><b>{activeChannel?.name || 'Выбери канал'}</b></div>
          <div className="chat-actions">
            {activeChannel && <div className="search-box"><Search size={15}/><input aria-label="Поиск по сообщениям" placeholder="Поиск в канале" value={search} onChange={e => setSearch(e.target.value)}/>{search && <button onClick={() => setSearch('')}><X size={13}/></button>}</div>}
            <button className="icon-btn" onClick={() => activeChannel ? selectChannel(activeChannel) : loadServers()} title="Обновить"><RefreshCw size={16}/></button>
            <button className="icon-btn" onClick={() => setShowMembers(v => !v)} title="Участники"><Users size={16}/></button>
          </div>
        </div>
        <div className="messages">
          {!activeServer && <div className="welcome"><div className="welcome-icon"><MessageSquare size={28}/></div><h2>Добро пожаловать в fin4</h2><p>Создай сервер или присоединись к существующему по приглашению.</p><div className="welcome-actions"><button className="primary" onClick={createServer}><Plus size={16}/> Создать сервер</button><button className="secondary" onClick={joinServer}><Link2 size={16}/> Войти по коду</button></div></div>}
          {activeServer && !activeChannel && <div className="welcome"><div className="welcome-icon"><Hash size={27}/></div><h2>Каналов пока нет</h2><p>Создай первый текстовый канал.</p><button className="primary" onClick={createChannel}><Plus size={16}/> Создать канал</button></div>}
          {filteredMessages.map(m => <article className="message" key={m.id}>
            <div className="avatar message-avatar">{initials(profiles[m.user_id] || (m.user_id === currentUser.id ? displayName(currentUser) : 'u'))}</div>
            <div className="message-body">
              <div className="message-meta"><b>{profiles[m.user_id] || (m.user_id === currentUser.id ? displayName(currentUser) : 'Участник')}</b><time>{new Date(m.created_at).toLocaleString()}</time>
                {m.user_id === currentUser.id && <div className="message-tools"><button title="Изменить" onClick={() => setEditingMessage(m)}><Pencil size={13}/></button><button title="Удалить" onClick={() => deleteMessage(m)}><Trash2 size={13}/></button></div>}
              </div>
              {editingMessage?.id === m.id ? <form className="edit-message" onSubmit={e => { e.preventDefault(); const value = e.currentTarget.elements.content.value.trim(); if (value) saveMessage(m.id, value); }}>
                <textarea name="content" defaultValue={m.content} maxLength={4000} autoFocus/>
                <div><button className="primary small-btn"><Check size={14}/> Сохранить</button><button type="button" className="secondary small-btn" onClick={() => setEditingMessage(null)}>Отмена</button></div>
              </form> : <div className="message-text">{m.content}</div>}
            </div>
          </article>)}
          {activeChannel && filteredMessages.length === 0 && <div className="welcome compact"><h2>{search ? 'Ничего не найдено' : `Начало канала #${activeChannel.name}`}</h2><p>{search ? 'Попробуй другой запрос.' : 'Здесь пока тихо. Отправь первое сообщение.'}</p></div>}
          <div ref={bottomRef}/>
        </div>
        <form className="composer" onSubmit={sendMessage}>
          <input value={draft} onChange={e => setDraft(e.target.value)} disabled={!activeChannel} placeholder={activeChannel ? `Написать в #${activeChannel.name}` : 'Сначала выбери канал…'} maxLength={4000}/>
          <button className="send-btn" disabled={!activeChannel || !draft.trim() || busy}><Send size={18}/></button>
        </form>
      </main>
      {showMembers && <aside className="members-sidebar"><div className="members-title"><span>УЧАСТНИКИ</span><b>{members.length}</b></div>
        {members.map(person => <div className="member" key={person.id}><div className="avatar">{initials(person.username)}</div><span>{person.username || 'Участник'}</span>{person.id === activeServer?.owner_id && <Shield size={13} className="owner-mark"/>}</div>)}
        {activeServer && !members.length && <div className="empty-side">Список участников недоступен.</div>}
      </aside>}
    </div>
    <div className="toast-wrap"><Notice kind={noticeKind}>{notice}</Notice></div>
  </div>;
}
