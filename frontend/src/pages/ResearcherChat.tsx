import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Ably from 'ably';
import { CheckCheck, Flag, Lightbulb, Plus, Send, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/auth/AuthContext';
import { Badge, Button, Card, Field, Input, PageHeader, Spinner, Textarea } from '@/components/ui';
import {
  createChatRoom,
  fetchChatMessages,
  fetchChatRooms,
  fetchChatStatus,
  mintChatToken,
  postChatMessage,
  toggleChatReaction,
  type ChatMessage,
  type ChatRoom,
} from '@/lib/api';
import { cn } from '@/lib/cn';

const REACTIONS = [
  { id: 'verify', label: 'Verified', icon: ShieldCheck, tone: 'text-emerald-700' },
  { id: 'insight', label: 'Insight', icon: Lightbulb, tone: 'text-amber-700' },
  { id: 'flag', label: 'Flag', icon: Flag, tone: 'text-red-700' },
  { id: 'ack', label: 'Ack', icon: CheckCheck, tone: 'text-sky-700' },
] as const;

type Connection = 'connecting' | 'live' | 'offline';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Keep one copy of a message when it arrives both over REST and over the socket. */
function mergeMessage(prev: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const idx = prev.findIndex((m) => m.id === incoming.id);
  if (idx === -1) return [...prev, incoming];
  const next = [...prev];
  next[idx] = incoming;
  return next;
}

export default function ResearcherChat() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [realtimeEnabled, setRealtimeEnabled] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newRoom, setNewRoom] = useState({ name: '', topic: '' });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const clientRef = useRef<Ably.Realtime | null>(null);

  const senderName = user?.full_name || user?.email || 'Researcher';

  // ---- load rooms once -------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchChatRooms(), fetchChatStatus()])
      .then(([r, status]) => {
        if (cancelled) return;
        setRooms(r.rooms);
        setRealtimeEnabled(Boolean(status.enabled && r.ably_enabled));
        setActiveRoom((cur) => cur ?? r.rooms[0]?.id ?? null);
        setLoadState('ready');
        if (!status.enabled) setConnection('offline');
      })
      .catch(() => {
        if (!cancelled) setLoadState('failed');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- history for the open room --------------------------------------
  useEffect(() => {
    if (!activeRoom) return;
    let cancelled = false;
    setMessagesLoading(true);
    fetchChatMessages(activeRoom)
      .then((r) => {
        if (!cancelled) setMessages(r.messages);
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not load this room’s history.');
      })
      .finally(() => {
        if (!cancelled) setMessagesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRoom]);

  // ---- realtime: one connection, re-subscribed per room ----------------
  useEffect(() => {
    if (!realtimeEnabled || !activeRoom) return;
    let cancelled = false;
    let channel: Ably.RealtimeChannel | null = null;

    async function connect() {
      try {
        // The backend signs a scoped token, so the Ably key stays server-side.
        const client =
          clientRef.current ??
          new Ably.Realtime({
            authCallback: (_params, callback) => {
              mintChatToken(user?.user_id)
                .then((token) => callback(null, token as unknown as Ably.TokenRequest))
                .catch((err: unknown) =>
                  callback(err instanceof Error ? err.message : 'Chat token request failed', null),
                );
            },
          });
        if (cancelled) return;
        clientRef.current = client;

        client.connection.on('connected', () => !cancelled && setConnection('live'));
        client.connection.on('disconnected', () => !cancelled && setConnection('connecting'));
        client.connection.on('failed', () => !cancelled && setConnection('offline'));

        const room = rooms.find((r) => r.id === activeRoom);
        if (!room) return;
        channel = client.channels.get(room.ably_channel);

        channel.subscribe('message', (ev) => {
          const incoming = ev.data as ChatMessage;
          if (incoming?.id) setMessages((prev) => mergeMessage(prev, incoming));
        });
        channel.subscribe('reaction', (ev) => {
          const patch = ev.data as { id: string; reactions: Record<string, string[]> };
          if (!patch?.id) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === patch.id ? { ...m, reactions: patch.reactions } : m)),
          );
        });
      } catch {
        if (!cancelled) setConnection('offline');
      }
    }
    void connect();

    return () => {
      cancelled = true;
      channel?.unsubscribe();
    };
  }, [realtimeEnabled, activeRoom, rooms, user?.user_id]);

  // Close the socket only when the page itself goes away.
  useEffect(
    () => () => {
      clientRef.current?.close();
      clientRef.current = null;
    },
    [],
  );

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const handleSend = useCallback(async () => {
    const content = draft.trim();
    if (!content || !activeRoom) return;
    setSending(true);
    try {
      const res = await postChatMessage(activeRoom, { content, sender_name: senderName });
      setDraft('');
      // Shown straight away; if the socket echoes it back, mergeMessage dedupes.
      setMessages((prev) => mergeMessage(prev, res.message));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  }, [draft, activeRoom, senderName]);

  async function handleReact(messageId: string, reaction: (typeof REACTIONS)[number]['id']) {
    if (!activeRoom) return;
    try {
      const res = await toggleChatReaction(activeRoom, messageId, reaction);
      setMessages((prev) => mergeMessage(prev, res.message));
    } catch {
      toast.error('Reaction could not be saved.');
    }
  }

  async function handleCreateRoom() {
    const name = newRoom.name.trim();
    if (name.length < 2) {
      toast.error('Give the room a name of at least two characters.');
      return;
    }
    setCreating(true);
    try {
      const room = await createChatRoom({ name, topic: newRoom.topic.trim() });
      setRooms((prev) => [...prev, room]);
      setActiveRoom(room.id);
      setNewRoom({ name: '', topic: '' });
      toast.success(`Created ${room.name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Room could not be created.');
    } finally {
      setCreating(false);
    }
  }

  const room = useMemo(() => rooms.find((r) => r.id === activeRoom) ?? null, [rooms, activeRoom]);

  if (loadState === 'loading') {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner label="Loading rooms…" />
      </div>
    );
  }

  if (loadState === 'failed') {
    return (
      <div>
        <PageHeader title="Researcher Chat" />
        <Card>
          <p className="px-5 py-10 text-center text-sm text-ink-soft">
            The backend is unreachable, so the rooms could not be loaded. Start it and reload.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Researcher Chat"
        subtitle="Coordinate findings across labs. Messages are persisted and broadcast to everyone in the room."
        actions={
          <Badge tone={connection === 'live' ? 'green' : connection === 'offline' ? 'amber' : 'gray'}>
            <span className="flex items-center gap-1.5">
              {connection === 'live' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {connection === 'live' ? 'Live' : connection === 'offline' ? 'History only' : 'Connecting…'}
            </span>
          </Badge>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        {/* ---------------- rooms ---------------- */}
        <div className="space-y-4">
          <Card title="Rooms">
            <div className="space-y-1 px-3 pb-4">
              {rooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setActiveRoom(r.id)}
                  className={cn(
                    'w-full rounded-2xl px-3 py-2.5 text-left transition',
                    r.id === activeRoom ? 'bg-ink-black text-white' : 'hover:bg-surface',
                  )}
                >
                  <span className="block truncate text-sm font-semibold">{r.name}</span>
                  <span
                    className={cn(
                      'mt-0.5 block truncate text-[11px]',
                      r.id === activeRoom ? 'text-white/60' : 'text-ink-soft',
                    )}
                  >
                    {r.last_message_preview ?? r.topic ?? 'No messages yet'}
                  </span>
                </button>
              ))}
              {rooms.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-ink-soft">No rooms yet.</p>
              )}
            </div>
          </Card>

          <Card title="New room">
            <div className="space-y-2.5 px-4 pb-4 sm:px-5 sm:pb-5">
              <Field label="Name">
                <Input
                  value={newRoom.name}
                  onChange={(e) => setNewRoom((p) => ({ ...p, name: e.target.value }))}
                  placeholder="H5N1 Spillover Watch"
                />
              </Field>
              <Field label="Topic">
                <Input
                  value={newRoom.topic}
                  onChange={(e) => setNewRoom((p) => ({ ...p, topic: e.target.value }))}
                  placeholder="Cross-lab triage"
                />
              </Field>
              <Button
                size="sm"
                onClick={handleCreateRoom}
                loading={creating}
                icon={<Plus className="h-4 w-4" />}
              >
                Create
              </Button>
            </div>
          </Card>
        </div>

        {/* ---------------- messages ---------------- */}
        <Card
          title={room?.name ?? 'Select a room'}
          actions={room?.topic ? <span className="text-xs text-ink-soft">{room.topic}</span> : null}
        >
          <div className="flex h-[32rem] flex-col">
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-5">
              {messagesLoading && (
                <div className="flex justify-center py-8">
                  <Spinner label="Loading messages…" />
                </div>
              )}
              {!messagesLoading && messages.length === 0 && (
                <p className="py-12 text-center text-sm text-ink-soft">
                  No messages in this room yet. Post the first finding.
                </p>
              )}
              {messages.map((m) => {
                const mine = m.sender_name === senderName;
                return (
                  <div key={m.id} className={cn('flex gap-2.5', mine && 'flex-row-reverse')}>
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">
                      {initials(m.sender_name)}
                    </span>
                    <div className={cn('min-w-0 max-w-[80%]', mine && 'items-end text-right')}>
                      <p className="text-[11px] text-ink-soft">
                        <span className="font-semibold text-ink">{m.sender_name}</span>
                        {m.sender_role ? ` · ${m.sender_role}` : ''} · {timeOf(m.created_at)}
                      </p>
                      <div
                        className={cn(
                          'mt-1 inline-block rounded-2xl px-3 py-2 text-sm',
                          m.message_type === 'finding'
                            ? 'border border-amber-200 bg-amber-50 text-amber-900'
                            : mine
                              ? 'bg-ink-black text-white'
                              : 'bg-surface text-ink',
                        )}
                      >
                        <span className="whitespace-pre-wrap break-words">{m.content}</span>
                      </div>
                      {m.attachment && (
                        <div className="mt-1 rounded-2xl border border-black/[0.06] bg-white p-2 text-left">
                          <p className="text-[11px] font-semibold text-ink">{m.attachment.title}</p>
                          {m.attachment.subtitle && (
                            <p className="text-[11px] text-ink-soft">{m.attachment.subtitle}</p>
                          )}
                        </div>
                      )}
                      <div className={cn('mt-1 flex flex-wrap gap-1', mine && 'justify-end')}>
                        {REACTIONS.map((r) => {
                          const count = m.reactions?.[r.id]?.length ?? 0;
                          const Icon = r.icon;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              title={r.label}
                              onClick={() => handleReact(m.id, r.id)}
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition',
                                count > 0 ? 'bg-surface text-ink' : 'text-ink-soft hover:bg-surface',
                              )}
                            >
                              <Icon className={cn('h-3 w-3', count > 0 && r.tone)} />
                              {count > 0 ? count : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-black/[0.05] p-3 sm:p-4">
              <div className="flex items-end gap-2">
                <Textarea
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Message ${room?.name ?? ''} — Enter to send, Shift+Enter for a new line`}
                  disabled={!activeRoom}
                />
                <Button
                  onClick={handleSend}
                  loading={sending}
                  disabled={!draft.trim() || !activeRoom}
                  icon={<Send className="h-4 w-4" />}
                >
                  Send
                </Button>
              </div>
              {connection === 'offline' && (
                <p className="mt-1.5 text-[11px] text-ink-soft">
                  Realtime is unavailable, so new messages from others will not appear until you
                  reopen the room. Sending still works and is persisted.
                </p>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
