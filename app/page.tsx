'use client';

import React, { useState } from 'react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';

interface FileItem {
  path: string;
  content: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  e2bResult?: any;
}

export default function ArenaAgent() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: "Hi! I'm your Arena AI Agent. I can code, install packages, scrape, full network sniff, run Python/JS, and build full projects." }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<FileItem[]>([
    { path: 'README.md', content: '# My Project\n\nBuilt with Arena AI Agent' }
  ]);
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [showFiles, setShowFiles] = useState(true);

  const sendMessage = async () => {
    if (!input.trim()) return;

    const userMessage: ChatMessage = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [...messages, userMessage], prompt: input, currentFiles: files })
      });

      const data = await res.json();
      let aiResponse = data.response || 'Got it!';

      const newMsg: ChatMessage = { role: 'assistant', content: aiResponse };

      if (data.files && Array.isArray(data.files)) {
        const newFiles = [...files];
        data.files.forEach((f: any) => {
          const idx = newFiles.findIndex(file => file.path === f.path);
          if (idx !== -1) newFiles[idx] = { path: f.path, content: f.content };
          else newFiles.push({ path: f.path, content: f.content });
        });
        setFiles(newFiles);
      }

      setMessages(prev => [...prev, newMsg]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Error connecting.' }]);
    }
    setLoading(false);
  };

  const runE2B = async (action: string, extra: any = {}) => {
    setLoading(true);
    try {
      const res = await fetch('/api/e2b', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra })
      });
      const data = await res.json();

      const resultMsg: ChatMessage = {
        role: 'assistant',
        content: `**E2B Result (${action})**`,
        e2bResult: data
      };
      setMessages(prev => [...prev, resultMsg]);
    } catch (err) {
      alert('E2B Error');
    }
    setLoading(false);
  };

  const installPackage = () => {
    const pkg = prompt('Package name to install:');
    if (pkg) runE2B('install', { command: pkg });
  };

  const exportProject = async () => {
    const zip = new JSZip();
    files.forEach(file => zip.file(file.path, file.content));
    const blob = await zip.generateAsync({ type: 'blob' });
    saveAs(blob, 'arena-project.zip');
  };

  return (
    <div className="flex h-screen bg-zinc-950 text-white font-sans overflow-hidden">
      {/* Sidebar */}
      {showFiles && (
        <div className="w-72 border-r border-white/10 flex flex-col">
          <div className="p-4 flex items-center justify-between border-b border-white/10">
            <div className="font-medium">Project Files</div>
            <button onClick={exportProject} className="text-xs px-3 py-1 bg-emerald-600 hover:bg-emerald-700 rounded">Export ZIP</button>
          </div>
          <div className="flex-1 overflow-auto p-2 text-sm">
            {files.map((file, idx) => (
              <div key={idx} onClick={() => setSelectedFile(file)} className={`px-3 py-2 rounded cursor-pointer hover:bg-white/5 ${selectedFile?.path === file.path ? 'bg-white/10' : ''}`}>
                {file.path}
              </div>
            ))}
          </div>
          <div className="p-4 border-t border-white/10 text-xs text-white/50">Virtual File System</div>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 flex flex-col">
        <nav className="flex items-center justify-between border-b border-white/10 px-6 py-3">
          <div className="flex items-center gap-3">
            <div className="h-7 w-7 bg-white rounded-full flex items-center justify-center"><span className="text-black text-sm font-bold">A</span></div>
            <span className="font-semibold">Arena AI Agent</span>
            <span className="text-xs px-2 py-0.5 bg-emerald-500/10 text-emerald-400 rounded">E2B + VFS + Puppeteer</span>
          </div>
          <div className="flex gap-2 text-sm flex-wrap">
            <button onClick={() => setShowFiles(!showFiles)} className="px-3 py-1 border border-white/20 rounded">Files</button>
            <button onClick={installPackage} className="px-3 py-1 border border-white/20 rounded">Install Package</button>
            <button onClick={() => runE2B('run_code', { command: 'node -e "console.log(\\'Hello from E2B\\')"'})} className="px-3 py-1 border border-white/20 rounded">Run JS</button>
            <button onClick={() => runE2B('run_code', { command: 'python3 -c "print(\\'Hello from Python\\')"'})} className="px-3 py-1 border border-white/20 rounded">Run Python</button>
            <button onClick={() => runE2B('list_files')} className="px-3 py-1 border border-white/20 rounded">List Files</button>
            <button 
              onClick={() => {
                const url = prompt('URL untuk Full Network Sniff:');
                if (url) runE2B('sniff', { command: url });
              }} 
              className="px-3 py-1 border border-white/20 rounded bg-red-600/80 hover:bg-red-600"
            >
              Full Sniff
            </button>
            <button onClick={() => { const url = prompt('URL (Axios):'); if (url) runE2B('scrape', { command: url }); }} className="px-3 py-1 border border-white/20 rounded bg-orange-600/80 hover:bg-orange-600">Scrape Axios</button>
            <button onClick={() => { const url = prompt('URL (Puppeteer):'); if (url) runE2B('scrape_puppeteer', { command: url }); }} className="px-3 py-1 border border-white/20 rounded bg-purple-600/80 hover:bg-purple-600">Scrape Puppeteer</button>
            <button onClick={exportProject} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 rounded">Export ZIP</button>
          </div>
        </nav>

        <div className="flex-1 overflow-auto p-8 max-w-3xl mx-auto w-full">
          <div className="space-y-6">
            {messages.map((msg, i) => (
              <div key={i} className={msg.role === 'user' ? 'text-right' : ''}>
                <div className={`inline-block max-w-[85%] rounded-3xl px-5 py-3 text-[15px] ${msg.role === 'user' ? 'bg-white text-black' : 'bg-zinc-900'}`}>
                  {msg.content}
                  {msg.e2bResult && (
                    <pre className="mt-3 p-3 bg-black/60 rounded text-xs overflow-auto max-h-60">
                      {JSON.stringify(msg.e2bResult, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            ))}
            {loading && <div className="text-white/50">Thinking / Running E2B...</div>}
          </div>
        </div>

        <div className="p-6 border-t border-white/10 max-w-3xl mx-auto w-full">
          <div className="relative">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendMessage()}
              placeholder="Build full app, scrape website, install package, run code..."
              className="w-full bg-zinc-900 border border-white/20 rounded-2xl px-6 py-4 text-lg placeholder:text-white/40 outline-none"
              disabled={loading}
            />
            <button onClick={sendMessage} disabled={loading || !input.trim()} className="absolute right-3 top-3 px-6 py-2 rounded-2xl bg-white text-black font-medium disabled:opacity-40">Send</button>
          </div>
          <p className="text-center text-[10px] text-white/40 mt-2">Powered by OpenRouter + E2B • Full autonomous agent like Arena.ai</p>
        </div>
      </div>

      {/* Editor */}
      {selectedFile && (
        <div className="w-96 border-l border-white/10 flex flex-col">
          <div className="p-4 border-b border-white/10 flex justify-between">
            <div className="font-mono text-sm truncate">{selectedFile.path}</div>
            <button onClick={() => setSelectedFile(null)}>✕</button>
          </div>
          <textarea
            value={selectedFile.content}
            onChange={e => {
              const newContent = e.target.value;
              setFiles(prev => prev.map(f => f.path === selectedFile.path ? { ...f, content: newContent } : f));
              setSelectedFile({ ...selectedFile, content: newContent });
            }}
            className="flex-1 bg-zinc-950 p-4 font-mono text-sm resize-none outline-none"
          />
        </div>
      )}
    </div>
  );
}
