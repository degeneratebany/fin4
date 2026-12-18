import React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash, Plus, LogOut, MessageSquare, Server, Send, RefreshCw,
  Copy, Check, Users, Radio, Settings, Compass
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabase';

function Notice({ children, kind = 'info' }) {
  if (!children) return null;
  return <div className={`notice ${kind}`} role="status">{children}</div>;
}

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
  const bottomRef = useRef(null);
  const currentUser = session?.user;

  const flash = (message, kind = 'info') => {
    setNotice(message);
    setNoticeKind(kind);
    window.clearTimeout(flash.timer);
    flash.timer = window.setTimeout(() => setNotice(''), 5000);
  };

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    let alive = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) flash(error.message, 'error');
      setSession(data?.session ?? null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session?.user) initializeProfileAndServers();
    else {
      setServers([]); setChannels([]); setMessages([]);
      setActiveServer(null); setActiveChannel(null);
    }
  }, [session?.user?.id]);

  async function initializeProfileAndServers() {
    try {
      const user = session.user;
      const name = (user.user_metadata?.username || user.email?.split('@')[0] || 'user').trim();
      const { error: profileError } = await supabase.from('profiles').upsert(
        { id: user.id, username: name }, { onConflict: 'id', ignoreDuplicates: true }
      );
      if (profileError) throw profileError;
      await loadServers();
    } catch (e) { flash(e.message, 'error'); }
  }

  async function loadServers(preferredId = null) {
    const { data, error } = await supabase.from('servers')
      .select('id,name,owner_id,invite_code,created_at').order('created_at');
    if (error) throw error;
    setServers(data || []);
    const next = (data || []).find(s => s.id === preferredId)
      || (data || []).find(s => s.id === activeServer?.id)
      || (data || [])[0] || null;
    if (next) await selectServer(next);
    else {
      setActiveServer(null); setActiveChannel(null); setChannels([]); setMessages([]);
    }
  }

  async function selectServer(server) {
    setActiveServer(server);
    setActiveChannel(null);
    setMessages([]);
    const { data, error } = await supabase.from('channels').select('*')
      .eq('server_id', server.id).order('created_at');
    if (error) { flash(error.message, 'error'); return; }
    setChannels(data || []);
    if (data?.length) await selectChannel(data[0]);
  }

  async function selectChannel(channel) {
    setActiveChannel(channel);
    const { data, error } = await supabase.from('messages').select('*')
      .eq('channel_id', channel.id).order('created_at', { ascending: true }).limit(200);
    if (error) { flash(error.message, 'error'); return; }
    await attachProfiles(data || []);
    setMessages(data || []);
    await loadMembers();
  }

  async function attachProfiles(rows) {
    const ids = [...new Set(rows.map(m => m.user_id).filter(Boolean))];
    if (!ids.length) return;
    const { data, error } = await supabase.from('profiles').select('id,username').in('id', ids);
    if (error) return;
    setProfiles(prev => ({ ...prev, ...Object.fromEntries((data || []).map(p => [p.id, p.username])) }));
  }

  async function loadMembers() {
    if (!activeServer) return;
    const { data, error } = await supabase.from('server_members')
      .select('user_id').eq('server_id', activeServer.id);
    if (error) return;
    const ids = (data || []).map(x => x.user_id);
    if (!ids.length) { setMembers([]); return; }
    const { data: people } = await supabase.from('profiles').select('id,username').in('id', ids);
    setMembers(people || []);
  }

  useEffect(() => {
    if (!activeChannel || !session) return;
    const channelId = activeChannel.id;
    const channel = supabase.channel(`fin4-messages-${channelId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `channel_id=eq.${channelId}`
      }, async payload => {
        const row = payload.new;
        await attachProfiles([row]);
        setMessages(prev => prev.some(m => m.id === row.id) ? prev : [...prev, row]);
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeChannel?.id, session?.user?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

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
        if (!data.session) flash('Аккаунт создан. Проверь почту и подтверди адрес, затем войди.', 'success');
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
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from('servers')
        .insert({ name: name.trim(), owner_id: currentUser.id })
        .select().single();
      if (error) throw error;
      const { data: channel, error: channelError } = await supabase.from('channels')
        .insert({ server_id: data.id, name: 'общий' }).select().single();
      if (channelError) throw channelError;
      await loadServers(data.id);
      flash('Сервер создан. Ты уже его владелец!', 'success');
    } catch (e) { flash(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function createChannel() {
    if (!activeServer) return flash('Сначала выбери сервер.');
    const name = window.prompt('Название канала');
    if (!name?.trim()) return;
    try {
      const clean = name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
      const { data, error } = await supabase.from('channels')
        .insert({ server_id: activeServer.id, name: clean || 'новый-канал' }).select().single();
      if (error) throw error;
      setChannels(prev => [...prev, data]);
      await selectChannel(data);
      flash('Канал создан.', 'success');
    } catch (e) { flash(e.message, 'error'); }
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
      setProfiles(prev => ({ ...prev, [currentUser.id]: prev[currentUser.id] || currentUser.user_metadata?.username || currentUser.email.split('@')[0] }));
    } catch (e) { setDraft(content); flash(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function copyInvite() {
    if (!activeServer?.invite_code) return;
    const link = `${window.location.origin}/?invite=${activeServer.invite_code}`;
    try { await navigator.clipboard.writeText(link); flash('Ссылка скопирована. Вступление по ней пока не подключено.', 'success'); }
    catch { flash(`Код приглашения: ${activeServer.invite_code}`); }
  }

  if (!isSupabaseConfigured) return <div className="setup-screen">
    <div className="brand">fin4<span>.</span></div>
    <h1>Нужно подключить Supabase</h1>
    <p>Создай файл <code>.env</code> в корне проекта и добавь туда Project URL и Publishable key. Секретный ключ сюда не вставляй.</p>
    <pre>VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co{'\n'}VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY</pre>
  </div>;

  if (loading) return <div className="loading">Загружаем fin4…</div>;

  if (!session) return <main className="auth-page">
    <div className="auth-brand"><div className="brand">fin4<span>.</span></div><p>Твоя связь. Твои пространства.</p></div>
    <form className="auth-card" onSubmit={submitAuth}>
      <h1>{mode === 'login' ? 'С возвращением!' : 'Создать аккаунт'}</h1>
      <p className="muted">{mode === 'login' ? 'Рады снова тебя видеть.' : 'Зарегистрируйся, чтобы начать общаться.'}</p>
      {mode === 'signup' && <label>ИМЯ ПОЛЬЗОВАТЕЛЯ<input value={username} onChange={e => setUsername(e.target.value)} minLength={2} required placeholder="Например, neon" /></label>}
      <label>EMAIL<input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@example.com" /></label>
      <label>ПАРОЛЬ<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={6} required placeholder="Минимум 6 символов" /></label>
      <button className="primary full" disabled={busy}>{busy ? 'Подожди…' : mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
      <button type="button" className="link-button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
        {mode === 'login' ? 'Нет аккаунта? Зарегистрироваться' : 'Уже есть аккаунт? Войти'}
      </button>
      <Notice kind={noticeKind}>{notice}</Notice>
    </form>
    <div className="auth-foot">fin4 · ранняя версия</div>
  </main>;

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand small">fin4<span>.</span></div>
      <div className="top-right"><span className="online-dot"></span><span>{currentUser.user_metadata?.username || currentUser.email}</span><button className="icon-btn" title="Выйти" onClick={() => supabase.auth.signOut()}><LogOut size={17}/></button></div>
    </header>
    <div className="workspace">
      <aside className="server-rail">
        <div className="home-mark">f</div><div className="rail-divider"></div>
        {servers.map(server => <button key={server.id} title={server.name} className={`server-icon ${activeServer?.id === server.id ? 'selected' : ''}`} onClick={() => selectServer(server)}>{server.name.slice(0,2).toUpperCase()}</button>)}
        <button className="add-server" title="Создать сервер" onClick={createServer}><Plus size={23}/></button>
      </aside>
      <aside className="channel-sidebar">
        <div className="server-heading"><span>{activeServer?.name || 'Твои серверы'}</span><button className="icon-btn" onClick={createServer}><Plus size={17}/></button></div>
        <div className="section-label">ТЕКСТОВЫЕ КАНАЛЫ</div>
        <div className="channel-list">
          {channels.map(channel => <button key={channel.id} className={`channel-item ${activeChannel?.id === channel.id ? 'active' : ''}`} onClick={() => selectChannel(channel)}><Hash size={17}/>{channel.name}</button>)}
          {!activeServer && <div className="empty-side">Создай сервер, чтобы начать.</div>}
        </div>
        <button className="add-channel" onClick={createChannel} disabled={!activeServer}><Plus size={15}/> Создать канал</button>
        {activeServer && <button className="invite-button" onClick={copyInvite}><Copy size={14}/> Скопировать код приглашения</button>}
        <div className="profile-strip"><div className="avatar">{(currentUser.user_metadata?.username || currentUser.email)[0].toUpperCase()}</div><div className="profile-meta"><b>{currentUser.user_metadata?.username || currentUser.email.split('@')[0]}</b><span>В сети</span></div><button className="icon-btn" onClick={() => setShowMembers(!showMembers)} title="Участники"><Users size={16}/></button></div>
      </aside>
      <main className="chat-panel">
        <div className="chat-header"><div className="chat-title"><Hash size={20}/><b>{activeChannel?.name || 'Выбери канал'}</b></div><div className="chat-actions"><span className="muted">fin4 community</span><button className="icon-btn" onClick={() => activeChannel && selectChannel(activeChannel)} title="Обновить"><RefreshCw size={16}/></button></div></div>
        <div className="messages">
          {!activeServer && <div className="welcome"><div className="welcome-icon"><MessageSquare size={28}/></div><h2>Добро пожаловать в fin4</h2><p>Создай сервер, чтобы собрать своё сообщество.</p><button className="primary" onClick={createServer}><Plus size={16}/> Создать сервер</button></div>}
          {activeServer && !activeChannel && <div className="welcome"><h2>Каналов пока нет</h2><p>Создай первый текстовый канал.</p><button className="primary" onClick={createChannel}><Plus size={16}/> Создать канал</button></div>}
          {messages.map(m => <article className="message" key={m.id}><div className="avatar message-avatar">{(profiles[m.user_id] || 'u')[0].toUpperCase()}</div><div className="message-body"><div className="message-meta"><b>{profiles[m.user_id] || (m.user_id === currentUser.id ? currentUser.user_metadata?.username || currentUser.email.split('@')[0] : 'Участник')}</b><time>{new Date(m.created_at).toLocaleString()}</time></div><div className="message-text">{m.content}</div></div></article>)}
          {activeChannel && messages.length === 0 && <div className="welcome compact"><h2>Начало канала #{activeChannel.name}</h2><p>Здесь пока тихо. Отправь первое сообщение.</p></div>}
          <div ref={bottomRef}/>
        </div>
        <form className="composer" onSubmit={sendMessage}>
          <input value={draft} onChange={e => setDraft(e.target.value)} disabled={!activeChannel} placeholder={activeChannel ? `Написать в #${activeChannel.name}` : 'Сначала выбери канал…'} maxLength={4000}/>
          <button className="send-btn" disabled={!activeChannel || !draft.trim() || busy}><Send size={18}/></button>
        </form>
      </main>
      {showMembers && <aside className="members-sidebar"><div className="section-label">УЧАСТНИКИ · {members.length}</div>{members.map(person => <div className="member" key={person.id}><div className="avatar">{(person.username || 'u')[0].toUpperCase()}</div><span>{person.username}</span><i/></div>)}</aside>}
    </div>
    <div className="toast-wrap"><Notice kind={noticeKind}>{notice}</Notice></div>
  </div>;
}
