'use client';

import React, { useRef, useState } from 'react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import {
  useChatSessions,
  makeTitle,
  type FileItem,
  type Attachment,
  type ChatMessage,
} from './chat-store';

function PaperclipIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20.5 11.5-8.9 8.9a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg>;
}
function ArrowIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>;
}
function FileIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6" /></svg>;
}
function PlusIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
}
function ChatBubbleIcon() {
  return <svg className="msg" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>;
}
function TrashIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
}

export default function ArenaAgent() {
  const { sessions, activeId, activeSession, updateSession, updateActive, createNew, switchTo, remove } = useChatSessions();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // Derived view of the active room.
  const activeMessages = activeSession?.messages ?? [];
  const activeFiles = activeSession?.files ?? [];
  // Most-recently-used ordering for the sidebar history list.
  const sortedSessions = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);

  // Switching / creating / deleting a room closes the editor so each room's
  // view stays isolated (kept here instead of a reset-effect).
  const handleSwitch = (id: string) => { switchTo(id); setSelectedFile(null); };
  const handleRemove = (id: string) => { remove(id); setSelectedFile(null); };

  const chooseFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.target.files || []);
    setAttachments(prev => [...prev, ...chosen.map(file => ({
      id: `${file.name}-${file.lastModified}-${Math.random()}`,
      name: file.name, type: file.type || 'application/octet-stream', size: file.size,
      preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined
    }))]);
    event.target.value = '';
  };
  const removeAttachment = (id: string) => setAttachments(prev => prev.filter(file => file.id !== id));

  const handleNewChat = () => {
    createNew();
    setInput('');
    setAttachments([]);
    setSelectedFile(null);
    composer.current?.focus();
  };

  const sendMessage = async () => {
    if ((!input.trim() && !attachments.length) || loading || !activeSession) return;
    // Capture the room so a later chat switch can't drop the reply in the wrong room.
    const chatId = activeSession.id;
    const prompt = input.trim();
    const sentAttachments = attachments;
    const userMessage: ChatMessage = { role: 'user', content: prompt, attachments: sentAttachments };
    const historyForApi = [...activeSession.messages, userMessage];
    const filesForApi = activeSession.files;
    const isFirstMessage = activeSession.messages.length === 0;

    updateSession(chatId, s => ({
      ...s,
      messages: [...s.messages, userMessage],
      title: isFirstMessage ? makeTitle(prompt) : s.title,
    }));
    setInput(''); setAttachments([]); setLoading(true);
    try {
      const res = await fetch('/api/agent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: historyForApi, prompt,
          attachments: sentAttachments.map(({ name, type, size }) => ({ name, type, size })),
          currentFiles: filesForApi
        })
      });
      const data = await res.json();
      const newMsg: ChatMessage = { role: 'assistant', content: data.response || 'Got it!' };
      updateSession(chatId, s => {
        let nextFiles = s.files;
        if (data.files && Array.isArray(data.files)) {
          const next = [...s.files];
          data.files.forEach((f: FileItem) => {
            const i = next.findIndex(file => file.path === f.path);
            if (i >= 0) next[i] = f;
            else next.push(f);
          });
          nextFiles = next;
        }
        return { ...s, files: nextFiles, messages: [...s.messages, newMsg] };
      });
    } catch {
      updateSession(chatId, s => ({ ...s, messages: [...s.messages, { role: 'assistant', content: 'Error connecting.' }] }));
    } finally {
      setLoading(false);
    }
  };

  const runE2B = async (action: string, extra: Record<string, string> = {}) => {
    if (!activeSession) return;
    const chatId = activeSession.id;
    setLoading(true);
    try {
      const res = await fetch('/api/e2b', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
      const data = await res.json();
      updateSession(chatId, s => ({ ...s, messages: [...s.messages, { role: 'assistant', content: `E2B Result (${action})`, e2bResult: JSON.stringify(data, null, 2) }] }));
    } catch { alert('E2B Error'); } finally { setLoading(false); }
  };
  const installPackage = () => { const pkg = prompt('Package name to install:'); if (pkg) runE2B('install', { command: pkg }); };
  const exportProject = async () => { const zip = new JSZip(); activeFiles.forEach(file => zip.file(file.path, file.content)); saveAs(await zip.generateAsync({ type: 'blob' }), 'arena-project.zip'); };

  return <div className="arena-shell">
    {showSidebar && <aside className="sidebar">
      <div className="sidebar-head"><div className="brand-mark">A</div><strong>Arena AI</strong><button className="icon-button" onClick={() => setShowSidebar(false)} aria-label="Close panel">×</button></div>
      <div className="sidebar-scroll">
        <button className="new-chat-button" onClick={handleNewChat}><PlusIcon /> <span>New chat</span></button>
        <div className="section-label">CHATS {sessions.length > 0 ? <span className="count">{sessions.length}</span> : null}</div>
        <div className="chat-list">
          {sortedSessions.map(s => (
            <div key={s.id} className={`chat-row${s.id === activeId ? ' active' : ''}`} onClick={() => handleSwitch(s.id)} role="button" tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSwitch(s.id); } }}>
              <ChatBubbleIcon />
              <span className="chat-title" title={s.title}>{s.title}</span>
              <button className="chat-delete" onClick={e => { e.stopPropagation(); handleRemove(s.id); }} aria-label="Delete chat" title="Delete chat"><TrashIcon /></button>
            </div>
          ))}
        </div>
        <div className="section-label">CURRENT FILES <button onClick={exportProject} title="Export ZIP">＋</button></div>
        <div className="file-list">{activeFiles.map((file, idx) => <button key={idx} onClick={() => setSelectedFile(file)} className={`file-row ${selectedFile?.path === file.path ? 'active' : ''}`}><FileIcon />{file.path}</button>)}</div>
      </div>
      <div className="sidebar-bottom"><span>Virtual File System</span><button onClick={exportProject}>Export ZIP</button></div>
    </aside>}
    <main className="main-panel">
      <header className="topbar"><div className="topbar-title">Arena AI <span>/ Agent</span></div><div className="topbar-actions"><button onClick={() => setShowSidebar(!showSidebar)}>{showSidebar ? 'Hide panel' : 'Chats'}</button><button className="new-chat-top" onClick={handleNewChat} title="Start a new chat"><PlusIcon /> New chat</button><button onClick={installPackage}>Install package</button><button onClick={() => runE2B('run_code', { command: `node -e "console.log('Hello from E2B')"` })}>Run code</button><button className="more-button">•••</button></div></header>
      <section className="chat-area"><div className="conversation">
        {activeMessages.length === 0 && <div className="welcome"><div className="welcome-mark">✦</div><h1>What can I help you build?</h1><p>Ask me to write code, work with files, run commands, or explore the web.</p></div>}
        {activeMessages.map((msg, i) => <div key={i} className={`message-line ${msg.role}`}><div className={`message-bubble ${msg.role}`}>{msg.content}{msg.attachments?.length ? <div className="message-attachments">{msg.attachments.map(file => <div className="attachment-chip" key={file.id}>{file.preview ? <img src={file.preview} alt="" /> : <FileIcon />}<span>{file.name}</span></div>)}</div> : null}{msg.e2bResult && <pre>{JSON.stringify(msg.e2bResult, null, 2)}</pre>}</div></div>)}
        {loading && <div className="thinking"><span /><span /><span /> Agent is working</div>}
      </div></section>
      <div className="composer-wrap"><div className="composer">
        {attachments.length > 0 && <div className="pending-files">{attachments.map(file => <div className="pending-file" key={file.id}>{file.preview ? <img src={file.preview} alt="" /> : <FileIcon />}<span title={file.name}>{file.name}</span><button onClick={() => removeAttachment(file.id)} aria-label={`Remove ${file.name}`}>×</button></div>)}</div>}
        <textarea ref={composer} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder="Message Arena AI Agent..." disabled={loading} rows={1} />
        <div className="composer-tools"><input ref={fileInput} type="file" multiple hidden onChange={chooseFiles} /><button className="tool-button" onClick={() => fileInput.current?.click()} aria-label="Attach files" title="Attach files"><PaperclipIcon /></button><span className="tool-hint">Attach files · Enter to send · Shift + Enter for new line</span><button className="send-button" onClick={sendMessage} disabled={loading || (!input.trim() && !attachments.length)} aria-label="Send message" title="Send message"><ArrowIcon /></button></div>
      </div><p className="disclaimer">Arena AI Agent can make mistakes. Check important work before using it.</p></div>
    </main>
    {selectedFile && <aside className="editor"><div className="editor-head"><span>{selectedFile.path}</span><button onClick={() => setSelectedFile(null)}>×</button></div><textarea value={selectedFile.content} onChange={e => { const content = e.target.value; const path = selectedFile.path; updateActive(s => ({ ...s, files: s.files.map(f => f.path === path ? { ...f, content } : f) })); setSelectedFile({ ...selectedFile, content }); }} /></aside>}
  </div>;
}
