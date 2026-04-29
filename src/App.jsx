import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Check,
  Copy,
  Edit3,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
  MessageSquareText,
  PencilLine,
  Wand2,
} from 'lucide-react';

const STORAGE_KEY = 'grok_like_chat_ui_v2';

function escapeHtml(str) {
  return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
}

function renderInlineHtml(text) {
  return escapeHtml(text).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
}

function renderMessageContent(text, onCopyCode, copiedCodeId) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let inCode = false;
  let textBuffer = [];
  let codeBuffer = [];

  const flushText = () => {
    if (textBuffer.length) {
      blocks.push({ type: 'text', value: textBuffer.join('\n') });
      textBuffer = [];
    }
  };

  const flushCode = () => {
    if (codeBuffer.length) {
      blocks.push({ type: 'code', value: codeBuffer.join('\n') });
      codeBuffer = [];
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        flushCode();
        inCode = false;
      } else {
        flushText();
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      codeBuffer.push(line);
    } else {
      textBuffer.push(line);
    }
  }

  flushText();
  flushCode();

  return blocks.map((block, idx) => {
    const codeId = `code-${idx}`;
    if (block.type === 'code') {
      return (
          <div
              key={`code-${idx}`}
              className="my-3 overflow-hidden rounded-2xl border border-white/10 bg-black/40"
          >
            <div
                className="flex items-center justify-between border-b border-white/10 px-3 py-2 text-[11px] text-white/45">
              <span>code</span>
              <button
                  onClick={() => onCopyCode(block.value, codeId)}
                  className="rounded-lg px-2 py-1 transition hover:bg-white/10 hover:text-white"
              >
                {copiedCodeId === codeId ? (
                    <Check className="h-3 w-3 text-green-400" />
                ) : (
                    'Copy'
                )}
              </button>
            </div>
            <pre className="overflow-x-auto p-3 text-xs leading-6 text-white/90">
            <code>{block.value}</code>
          </pre>
          </div>
      );
    }

    return block.value.split('\n').map((line, lineIdx) => {
      const key = `text-${idx}-${lineIdx}`;

      if (!line.trim()) {
        return <div key={key} className="h-2" />;
      }

      if (/^### (.*)$/.test(line)) {
        return (
            <h3 key={key} className="mt-3 mb-1 text-lg font-semibold">
              {line.replace(/^### /, '')}
            </h3>
        );
      }

      if (/^\s*---\s*$/.test(line)) {
        return <hr key={key} className="my-3 border-white/10" />;
      }

      return (
          <div
              key={key}
              className="whitespace-pre-wrap break-words"
              dangerouslySetInnerHTML={{ __html: renderInlineHtml(line) }}
          />
      );
    });
  });
}

function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

function createId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now() + Math.random());
}

function formatTime(ts) {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

async function aiRequestWithRetry(fn, retries = 5, delay = 1000) {
  let lastError;

  for (let i = 0; i < retries; i++) {
    try {
      const res = await fn();

      // проверка ответа
      if (res?.message?.content) return res.message.content;
      if (typeof res === 'string') return res;

      throw new Error('Invalid AI response format');
    } catch (err) {
      lastError = err;

      console.log(`Попытка ${i + 1} не удалась`, err);

      // ждём перед следующей попыткой
      if (i < retries - 1) {
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }

  throw lastError;
}

function makeWelcomeChat(title = 'New chat') {
  const ts = Date.now();
  return {
    id: createId(),
    title,
    createdAt: ts,
    updatedAt: ts,
    messages: [
      {
        id: createId(),
        role: 'assistant',
        content: 'Привет. Это интерфейс в стиле Grok: чаты, удаление, редактирование, копирование и реальный вызов модели.',
        createdAt: ts,
        edited: false,
      },
    ],
  };
}

function seedChats() {
  const a = makeWelcomeChat('Шахматы');
  a.messages.push(
    {
      id: createId(),
      role: 'user',
      content: 'Как быстрее поднять рейтинг?',
      createdAt: Date.now() - 1000 * 60 * 10,
      edited: false,
    },
    {
      id: createId(),
      role: 'assistant',
      content: 'Тактика, разбор ошибок и рапид обычно дают лучший рост, чем бесконечный блиц без анализа.',
      createdAt: Date.now() - 1000 * 60 * 9,
      edited: false,
    }
  );

  const b = makeWelcomeChat('Проверка API');
  b.messages = [
    {
      id: createId(),
      role: 'assistant',
      content: 'Здесь можно подключить реальную модель через Puter.js и тестировать ответы без заглушек.',
      createdAt: Date.now() - 1000 * 60 * 20,
      edited: false,
    },
  ];
  return [b, a];
}

function loadChats() {
  if (typeof window === 'undefined') return seedChats();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedChats();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return seedChats();
    return parsed;
  } catch {
    return seedChats();
  }
}

function buildPrompt(messages) {
  const system = 'You are a helpful assistant inside a polished dark chat app. Be natural, clear, and not overly templated.';
  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');
  return `${system}\n\nConversation:\n${transcript}\n\nAssistant:`;
}

function fallbackReply(lastUserMessage) {
  const t = lastUserMessage.toLowerCase();
  if (t.includes('шахмат')) return 'По шахматам лучше всего работает связка: тактика каждый день, разбор своих партий и регулярный рапид.';
  if (t.includes('api')) return 'Для API лучше держать отдельный backend-слой, а фронт лишь отправляет запросы и показывает ответ.';
  if (t.includes('grok')) return 'Этот интерфейс живёт на тёмной теме, чёткой иерархии и быстрых действиях с чатами.';
  if (t.length < 18) return 'Понял. Можешь добавить больше деталей, и я отвечу точнее.';
  return `Ответ на: ${lastUserMessage.slice(0, 80)}${lastUserMessage.length > 80 ? '…' : ''}`;
}
async function askModel(messages) {
  return aiRequestWithRetry(() =>
      window.puter.ai.chat(
          messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          {
            model: 'x-ai/grok-4-1-fast',
            temperature: 0.9,
            max_tokens: 700,
          }
      )
  );
}
function MessageBubble({
                         msg,
                         onStartEdit,
                         onDelete,
                         onCopy,
                         copied,
                         onRegenerate,
                         isEditing,
                         editValue,
                         setEditValue,
                         onSaveEdit,
                         onCancelEdit,
                       }) {
  const user = msg.role === 'user';
  const handleCopy = (text) => {
    onCopy(text, msg.id);
  };
  const [copiedCodeId, setCopiedCodeId] = useState(null);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className={cx('group flex w-full gap-3', user ? 'justify-end' : 'justify-start')}
    >
      {!user && (
        <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white/80 shadow-lg shadow-black/10">
          <Bot className="h-5 w-5" />
        </div>
      )}

      <div
        className={cx(
          'max-w-[min(760px,88%)] rounded-3xl border px-4 py-3 shadow-xl shadow-black/10 backdrop-blur',
          user ? 'border-white/10 bg-white text-zinc-950' : 'border-white/10 bg-white/6 text-white'
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className={cx('text-[11px] font-medium uppercase tracking-[0.22em]', user ? 'text-zinc-500' : 'text-white/45')}>
            {user ? 'You' : 'Assistant'}
            {msg.edited ? (
              <span className="ml-2 rounded-full border border-current/20 px-2 py-[2px] text-[10px] normal-case tracking-normal opacity-70">
                edited
              </span>
            ) : null}
          </div>
          <div className={cx('text-[11px]', user ? 'text-zinc-500' : 'text-white/35')}>{formatTime(msg.createdAt)}</div>
        </div>

        {isEditing ? (
          <div className="space-y-3">
            <textarea
              autoFocus
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className={cx(
                'min-h-[120px] w-full resize-y rounded-2xl border px-3 py-3 text-sm outline-none transition',
                user
                  ? 'border-zinc-200 bg-zinc-50 text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-300'
                  : 'border-white/10 bg-white/5 text-white placeholder:text-white/35 focus:border-white/20'
              )}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={onCancelEdit}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/80 transition hover:bg-white/10"
              >
                <X className="h-4 w-4" />
                Cancel
              </button>
              <button
                onClick={() => onSaveEdit(msg.id)}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-medium text-zinc-950 transition hover:bg-zinc-100"
              >
                <Check className="h-4 w-4" />
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
                className={cx('whitespace-pre-wrap break-words text-sm leading-6', user ? 'text-zinc-900' : 'text-white/92')}>
              <div className={cx('text-sm leading-6', user ? 'text-zinc-900' : 'text-white/92')}>
                {renderMessageContent(
                    msg.content,
                    async (text, codeId) => {
                      try {
                        await navigator.clipboard.writeText(text); // ✅ ВАЖНО

                        setCopiedCodeId(codeId);

                        setTimeout(() => {
                          setCopiedCodeId(null);
                        }, 1500);
                      } catch (e) {
                        console.error('copy failed', e);
                      }
                    },
                    copiedCodeId
                )}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-1 opacity-0 transition group-hover:opacity-100">
              {!user && (
                  <button
                      onClick={() => onRegenerate(msg)}
                      className={cx(
                          'rounded-xl p-2 transition',
                          'text-white/45 hover:bg-white/10 hover:text-white'
                      )}
                      title="Regenerate"
                  >
                    <Wand2 className="h-4 w-4"/>
                  </button>
              )}
              <button
                  onClick={() => handleCopy(msg.content)}
                  className={cx(
                      'rounded-xl p-2 transition',
                      copied
                          ? 'bg-green-500/20 text-green-400'
                          : user
                              ? 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                              : 'text-white/45 hover:bg-white/10 hover:text-white'
                  )}
                  title="Copy"
              >
                {copied ? (
                    <span className="flex items-center gap-1 text-xs">
                      <Check className="h-4 w-4"/>
                      copied
                    </span>
                ) : (
                    <Copy className="h-4 w-4"/>
                )}
              </button>
              <button
                  onClick={() => onStartEdit(msg)}
                  className={cx('rounded-xl p-2 transition', user ? 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900' : 'text-white/45 hover:bg-white/10 hover:text-white')}
                  title="Edit"
              >
                <PencilLine className="h-4 w-4"/>
              </button>
              <button
                  onClick={() => onDelete(msg.id)}
                  className={cx('rounded-xl p-2 transition', user ? 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900' : 'text-white/45 hover:bg-white/10 hover:text-white')}
                  title="Delete"
              >
                <Trash2 className="h-4 w-4"/>
              </button>
            </div>
          </>
        )}
      </div>

      {user && (
          <div
              className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-white to-zinc-200 text-zinc-950 shadow-lg shadow-black/10">
            <span className="text-sm font-semibold">You</span>
          </div>
      )}
    </motion.div>
  );
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [chats, setChats] = useState(() => loadChats());
  const [activeChatId, setActiveChatId] = useState(null);
  const [search, setSearch] = useState('');
  const [input, setInput] = useState('');
  const textareaRef = useRef(null);
  const [isTyping, setIsTyping] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [apiReady, setApiReady] = useState(false);
  const [apiError, setApiError] = useState('');
  const endRef = useRef(null);
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
    }
  }, [chats]);

  useEffect(() => {
    if (!activeChatId && chats.length > 0) setActiveChatId(chats[0].id);
  }, [chats, activeChatId]);

  useEffect(() => {
    let alive = true;

    const loadPuter = async () => {
      try {
        if (typeof window !== 'undefined' && window.puter?.ai?.chat) {
          if (alive) setApiReady(true);
          return;
        }

        if (!document.querySelector('script[data-puter-sdk]')) {
          const script = document.createElement('script');
          script.src = 'https://js.puter.com/v2/';
          script.async = true;
          script.dataset.puterSdk = 'true';
          document.head.appendChild(script);
          await new Promise((resolve, reject) => {
            script.onload = resolve;
            script.onerror = reject;
          });
        }

        if (alive) setApiReady(Boolean(window.puter?.ai?.chat));
      } catch {
        if (alive) {
          setApiReady(false);
          setApiError('Puter.js не загрузился. Проверь интернет или подключение script в index.html.');
        }
      }
    };

    loadPuter();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chats, activeChatId, isTyping]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    const max = 260;

    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, max) + 'px';
    el.style.transition = 'height 0.1s ease';

    if (el.scrollHeight > max) {
      el.style.overflowY = 'auto';
    } else {
      el.style.overflowY = 'hidden';
    }
  }, [input]);

  const activeChat = useMemo(() => chats.find((c) => c.id === activeChatId) || null, [chats, activeChatId]);

  const visibleChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) => c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [chats, search]);

  function setChat(nextChat) {
    setChats((prev) => prev.map((c) => (c.id === nextChat.id ? nextChat : c)).sort((a, b) => b.updatedAt - a.updatedAt));
  }

  function createChat() {
    const chat = makeWelcomeChat();
    setChats((prev) => [chat, ...prev]);
    setActiveChatId(chat.id);
  }

  async function regenerateMessage(msg) {
    if (!activeChat || msg.role !== 'assistant') return;

    const index = activeChat.messages.findIndex((m) => m.id === msg.id);
    if (index <= 0) return;

    const newMessages = activeChat.messages.slice(0, index);

    const updatedChat = {
      ...activeChat,
      messages: newMessages,
      updatedAt: Date.now(),
    };

    setChat(updatedChat);
    setIsTyping(true);

    try {
      let assistantText = '';

      if (window.puter?.ai?.chat) {
        assistantText = await askModel(newMessages);
      }

      if (!assistantText) {
        const lastUser = newMessages[newMessages.length - 1];
        assistantText = fallbackReply(lastUser?.content || '');
      }

      const assistantMsg = {
        id: createId(),
        role: 'assistant',
        content: assistantText,
        createdAt: Date.now(),
        edited: false,
      };

      setChats((prev) =>
          prev.map((c) =>
              c.id === updatedChat.id
                  ? { ...c, messages: [...newMessages, assistantMsg], updatedAt: Date.now() }
                  : c
          )
      );
    } catch (err) {
      console.error('REGEN ERROR:', err);

      const assistantMsg = {
        id: createId(),
        role: 'assistant',
        content: `Ошибка регенерации:\n${err?.message || 'unknown error'}`,
        createdAt: Date.now(),
        edited: false,
      };

      setChats((prev) =>
          prev.map((c) =>
              c.id === updatedChat.id
                  ? { ...c, messages: [...newMessages, assistantMsg], updatedAt: Date.now() }
                  : c
          )
      );
    } finally {
      setIsTyping(false);
    }
  }

  function renameChat(chatId) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return;
    const next = window.prompt('Chat title', chat.title);
    if (!next) return;
    setChat({ ...chat, title: next.trim().slice(0, 60) || chat.title, updatedAt: Date.now() });
  }

  function deleteChat(chatId) {
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== chatId);
      if (activeChatId === chatId) setActiveChatId(next[0]?.id ?? null);
      return next.length ? next : [makeWelcomeChat()];
    });
  }

  function deleteMessage(messageId) {
    if (!activeChat) return;
    const messages = activeChat.messages.filter((m) => m.id !== messageId);
    setChat({ ...activeChat, messages: messages.length ? messages : makeWelcomeChat().messages, updatedAt: Date.now() });
  }

  function startEdit(msg) {
    setEditingMsgId(msg.id);
    setEditValue(msg.content);
  }

  async function saveEdit(messageId) {
    if (!activeChat) return;

    const index = activeChat.messages.findIndex((m) => m.id === messageId);
    if (index === -1) return;

    const newMessages = activeChat.messages.slice(0, index + 1);

    newMessages[index] = {
      ...newMessages[index],
      content: editValue.trim(),
      edited: true,
    };

    const updatedChat = {
      ...activeChat,
      messages: newMessages,
      updatedAt: Date.now(),
    };

    setChat(updatedChat);
    setEditingMsgId(null);
    setEditValue('');
    setIsTyping(true);

    try {
      let assistantText = '';

      if (window.puter?.ai?.chat) {
        assistantText = await askModel(newMessages);
      }

      if (!assistantText) {
        assistantText = fallbackReply(editValue);
      }

      const assistantMsg = {
        id: createId(),
        role: 'assistant',
        content: assistantText,
        createdAt: Date.now(),
        edited: false,
      };

      setChats((prev) =>
          prev.map((c) =>
              c.id === updatedChat.id
                  ? { ...c, messages: [...newMessages, assistantMsg], updatedAt: Date.now() }
                  : c
          )
      );
    } catch (err) {
      console.error('EDIT REGEN ERROR:', err);

      const assistantMsg = {
        id: createId(),
        role: 'assistant',
        content: `Ошибка регенерации:\n${err?.message || 'unknown error'}`,
        createdAt: Date.now(),
        edited: false,
      };

      setChats((prev) =>
          prev.map((c) =>
              c.id === updatedChat.id
                  ? { ...c, messages: [...newMessages, assistantMsg], updatedAt: Date.now() }
                  : c
          )
      );
    } finally {
      setIsTyping(false);
    }
  }

  function cancelEdit() {
    setEditingMsgId(null);
    setEditValue('');
  }

  async function copyText(text, id) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);

      setTimeout(() => {
        setCopiedId(null);
      }, 1500);
    } catch {
      // ignore
    }
  }

  async function sendMessage() {
    const text = input.trim();
    if (!text || !activeChat || isTyping) return;

    const userMsg = {
      id: createId(),
      role: 'user',
      content: text,
      createdAt: Date.now(),
      edited: false,
    };

    const nextMessages = [...activeChat.messages, userMsg];
    const nextTitle =
        activeChat.messages.length <= 1
            ? text.slice(0, 28) + (text.length > 28 ? '…' : '')
            : activeChat.title;

    const nextChat = {
      ...activeChat,
      title: nextTitle,
      updatedAt: Date.now(),
      messages: nextMessages,
    };

    setChat(nextChat);
    setInput('');
    setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.style.height = '56px'; // минималка
      }
    }, 0);
    setIsTyping(true);

    try {
      let assistantText = '';

      if (window.puter?.ai?.chat) {
        assistantText = await askModel(nextMessages);
      }

      if (!assistantText) {
        assistantText = fallbackReply(text);
      }

      const assistantMsg = {
        id: createId(),
        role: 'assistant',
        content: assistantText,
        createdAt: Date.now(),
        edited: false,
      };

      setChats((prev) =>
          prev
              .map((c) =>
                  c.id === nextChat.id
                      ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: Date.now() }
                      : c
              )
              .sort((a, b) => b.updatedAt - a.updatedAt)
      );
    } catch (err) {
      const assistantMsg = {
        id: createId(),
        role: 'assistant',
        content: `Ошибка ответа:\n${err?.message || 'unknown error'}`,
        createdAt: Date.now(),
        edited: false,
      };

      console.error('MODEL ERROR:', err);

      setChats((prev) =>
          prev
              .map((c) =>
                  c.id === nextChat.id
                      ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: Date.now() }
                      : c
              )
              .sort((a, b) => b.updatedAt - a.updatedAt)
      );
    } finally {
      setIsTyping(false);
    }
  }

  return (
    <div className="h-screen w-full overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.06),_transparent_34%),linear-gradient(180deg,#0b0b10_0%,#07070a_100%)] text-white">
      <div className="flex h-full w-full">
        <aside
          className={cx(
            'relative flex h-full shrink-0 flex-col border-r border-white/10 bg-white/[0.03] backdrop-blur-xl transition-all duration-300',
            sidebarOpen ? 'w-[320px]' : 'w-[84px]'
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-4">
            <div className={cx('flex items-center gap-3', !sidebarOpen && 'w-full justify-center')}>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-white to-zinc-300 text-zinc-950 shadow-lg shadow-black/20">
                <Sparkles className="h-5 w-5" />
              </div>
              {sidebarOpen && (
                <div>
                  <div className="text-sm font-semibold tracking-wide">Grok-style Chat</div>
                  <div className="text-xs text-white/45">Chats • Edit • Delete • Local</div>
                </div>
              )}
            </div>
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-white/80 transition hover:bg-white/10"
              title="Toggle sidebar"
            >
              {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
          </div>

          <div className={cx('border-b border-white/10 p-3', !sidebarOpen && 'p-2')}>
            <button
              onClick={createChat}
              className={cx(
                'flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-black/20 transition hover:bg-zinc-100',
                !sidebarOpen && 'px-0'
              )}
            >
              <Plus className="h-4 w-4" />
              {sidebarOpen && 'New chat'}
            </button>
          </div>

          <div className={cx('p-3', !sidebarOpen && 'p-2')}>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={sidebarOpen ? 'Search chats' : ''}
                className={cx(
                  'w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm text-white placeholder:text-white/30 outline-none transition focus:border-white/20',
                  sidebarOpen ? 'pl-10 pr-3' : 'pl-10 pr-2'
                )}
              />
            </div>
          </div>

          <div
              className="flex-1 min-w-0 rounded-3xl border border-white/10 bg-white/[0.04] p-3 shadow-2xl shadow-black/10">
            <AnimatePresence initial={false}>
              {visibleChats.map((chat) => {
                const active = chat.id === activeChatId;
                const last = chat.messages[chat.messages.length - 1];
                return (
                    <motion.div
                        key={chat.id}
                        layout
                        initial={{opacity: 0, y: 8}}
                        animate={{opacity: 1, y: 0}}
                        exit={{opacity: 0, y: -8}}
                        className={cx(
                            'group mb-2 rounded-2xl border transition',
                            active ? 'border-white/15 bg-white/10' : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.06]'
                        )}
                    >
                      <button
                          onClick={() => setActiveChatId(chat.id)}
                          className={cx('flex w-full items-start gap-3 px-3 py-3 text-left', !sidebarOpen && 'justify-center px-2')}
                      >
                        <div
                            className={cx('mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl', active ? 'bg-white text-zinc-950' : 'bg-white/5 text-white/70')}>
                          <MessageSquareText className="h-4 w-4"/>
                        </div>
                        {sidebarOpen && (
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-white">{chat.title}</div>
                              <div className="mt-1 truncate text-xs text-white/40">{last?.content ?? 'Empty chat'}</div>
                            </div>
                        )}
                      </button>

                      {sidebarOpen && (
                          <div className="flex items-center justify-between gap-2 px-3 pb-3">
                            <div className="text-[11px] text-white/30">{formatTime(chat.updatedAt)}</div>
                            <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                              <button
                                  onClick={() => renameChat(chat.id)}
                                  className="rounded-lg p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
                                  title="Rename"
                              >
                                <Edit3 className="h-3.5 w-3.5"/>
                              </button>
                              <button
                                  onClick={() => deleteChat(chat.id)}
                                  className="rounded-lg p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
                                  title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5"/>
                              </button>
                            </div>
                          </div>
                      )}
                    </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <header
              className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-4 backdrop-blur-xl">
            <div className="flex min-w-0 items-center gap-3">
              <button
                onClick={() => setSidebarOpen((v) => !v)}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-white/80 transition hover:bg-white/10 md:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="truncate text-lg font-semibold">{activeChat?.title ?? 'No chat selected'}</div>
                <div className="truncate text-xs text-white/40">Edit messages, delete chats, and keep everything locally.</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => activeChatId && deleteChat(activeChatId)}
                disabled={!activeChatId}
                className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Delete chat
              </button>
              <button
                onClick={createChat}
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950 shadow-lg shadow-black/20 transition hover:bg-zinc-100"
              >
                <Plus className="h-4 w-4" />
                New
              </button>
            </div>
          </header>

          <section className="flex-1 overflow-y-auto px-4 py-6 md:px-6">
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 pb-8">
              <div className="mb-2 flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-white/[0.04] px-4 py-3">
                <div>
                  <div className="text-sm font-semibold">Chat controls</div>
                  <div className="text-xs text-white/45">Delete, rename, copy, and edit messages inline.</div>
                </div>
                <div className="flex flex-col items-end gap-1 text-xs text-white/45">
                  <div className="flex items-center gap-2">
                    <Wand2 className="h-4 w-4" />
                    {apiReady ? 'Puter connected' : 'Puter loading...'}
                  </div>
                  {apiError ? <div className="text-amber-300">{apiError}</div> : null}
                </div>
              </div>

              <AnimatePresence>
                {activeChat?.messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    msg={msg}
                    onStartEdit={startEdit}
                    onDelete={deleteMessage}
                    onCopy={(text) => copyText(text, msg.id)}
                    copied={copiedId === msg.id}
                    isEditing={editingMsgId === msg.id}
                    editValue={editValue}
                    setEditValue={setEditValue}
                    onSaveEdit={saveEdit}
                    onCancelEdit={cancelEdit}
                    onRegenerate={regenerateMessage}
                  />
                ))}
              </AnimatePresence>

              {isTyping && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
                    <Bot className="h-5 w-5 text-white/70" />
                  </div>
                  <div className="rounded-3xl border border-white/10 bg-white/6 px-4 py-3 text-sm text-white/70">Typing…</div>
                </motion.div>
              )}

              <div ref={endRef} />
            </div>
          </section>

          <footer className="border-t border-white/10 bg-white/[0.02] px-4 py-4 backdrop-blur-xl md:px-6">
            <div className="mx-auto flex w-full max-w-5xl items-end gap-3 min-w-0">
              <div className="flex-1 rounded-3xl border border-white/10 bg-white/[0.04] p-3 shadow-2xl shadow-black/10">
                <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder="Message Grok-style chat..."
                    rows={1}
                    className="w-full min-h-[56px] max-h-[260px] overflow-y-auto resize-none bg-transparent text-sm text-white outline-none placeholder:text-white/35"
                />
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
                  <div className="flex items-center gap-2 text-xs text-white/45">
                    <Sparkles className="h-4 w-4"/>
                    Press Enter to send, Shift+Enter for newline
                  </div>
                  <button
                      onClick={sendMessage}
                      disabled={!input.trim() || !activeChat || isTyping}
                      className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send className="h-4 w-4"/>
                    Send
                  </button>
                </div>
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
