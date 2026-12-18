import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as AblyNS from 'ably';
import {
  Activity,
  BadgeCheck,
  Box,
  Check,
  CornerDownRight,
  Dna,
  Flag,
  FlaskConical,
  Hash,
  Lightbulb,
  MessageSquare,
  Paperclip,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  ThumbsUp,
  UserCog,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthContext';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
} from '@/components/ui';
import {
  createChatRoom,
  errorMessage,
  fetchChatMessages,
  fetchChatRooms,
  fetchChatStatus,
  fetchSequenceJobs,
  fetchSimulationRuns,
  mintAblyChatToken,
  sendChatMessage,
  toggleChatReaction,
} from '@/lib/api';
import { cn } from '@/lib/cn';
import { num, shortDate } from '@/lib/format';
import type {
  ChatAttachment,
  ChatMessage,
  ChatOnlineMember,
  ChatReactionKey,
  ChatRoom,
} from '@/lib/types';

const Ably = ((AblyNS as unknown as { default?: typeof AblyNS }).default ?? AblyNS) as typeof AblyNS;

const PROFILE_STORAGE_KEY = 'pathoscope_chat_identity_v1';

const ROLE_OPTIONS = [
  'Virologist',
  'Structural Biologist',
  'Epidemiologist',
  'Computational Biologist',
  'AMR Specialist',
  'Immunologist',
];

const REACTION_META: {
  key: ChatReactionKey;
  label: string;
  icon: typeof Check;
  activeClass: string;
}[] = [
  { key: 'verify', label: 'Verify', icon: Check, activeClass: 'border-emerald-300 bg-emerald-50 text-emerald-700' },
  { key: 'flag', label: 'Flag', icon: Flag, activeClass: 'border-red-300 bg-red-50 text-red-700' },
  { key: 'insight', label: 'Insight', icon: Lightbulb, activeClass: 'border-amber-300 bg-amber-50 text-amber-800' },
  { key: 'ack', label: 'Ack', icon: ThumbsUp, activeClass: 'border-brand-300 bg-brand-50 text-brand-700' },
];

interface LocalProfile {
  id: string;
  name: string;
  role: string;
  org: string;
}

function loadOrCreateSessionProfile(): LocalProfile {
  try {
    const raw = sessionStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalProfile>;
      if (parsed.id && parsed.name) {
        return {
          id: parsed.id,
          name: parsed.name,
          role: parsed.role || 'Virologist',
          org: parsed.org || 'PATHOSCOPE Lab',
        };
      }
    }
  } catch {
    /* ignore storage parse errors */
  }
  const suffix = Math.random().toString(16).slice(2, 6).toUpperCase();
  const created: LocalProfile = {
    id: `researcher-${Math.random().toString(36).slice(2, 10)}`,
    name: `Dr. Researcher ${suffix}`,
    role: 'Virologist',
    org: 'PATHOSCOPE Lab',
  };
  try {
    sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(created));
  } catch {
    /* ignore quota errors */
  }
  return created;
}

function saveSessionProfile(profile: LocalProfile): void {
  try {
    sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    /* ignore quota errors */
  }
}

function attachmentIcon(kind: ChatAttachment['kind']) {
  if (kind === 'fasta_job') return Dna;
  if (kind === 'simulation_run') return FlaskConical;
  if (kind === 'pdb_target') return Box;
  return Activity;
}

function mergeMessages(prev: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const m of prev) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export default function ResearcherChat() {
  const qc = useQueryClient();
  const { user, configured: authConfigured } = useAuth();

  const [localProfile, setLocalProfile] = useState<LocalProfile>(() => loadOrCreateSessionProfile());
  const identity = useMemo(
    () => ({
      id: user?.user_id || localProfile.id,
      name: user?.full_name || user?.email || localProfile.name,
      role: localProfile.role || user?.role || 'Virologist',
      org: localProfile.org || 'PATHOSCOPE Lab',
      verified: Boolean(user),
    }),
    [user, localProfile],
  );

  const [activeRoomId, setActiveRoomId] = useState('general-surveillance');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [onlineMembers, setOnlineMembers] = useState<ChatOnlineMember[]>([]);
  const [typingByClient, setTypingByClient] = useState<Record<string, { name: string; expiresAt: number }>>({});
  const [connectionState, setConnectionState] = useState<string>('initializing');
  const [draft, setDraft] = useState('');
  const [messageType, setMessageType] = useState<'text' | 'finding'>('text');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editName, setEditName] = useState(localProfile.name);
  const [editRole, setEditRole] = useState(localProfile.role);
  const [editOrg, setEditOrg] = useState(localProfile.org);

  const [newRoomModalOpen, setNewRoomModalOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomTopic, setNewRoomTopic] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');

  const [attachModalOpen, setAttachModalOpen] = useState(false);

  const realtimeRef = useRef<AblyNS.Realtime | null>(null);
  const activeChannelRef = useRef<AblyNS.RealtimeChannel | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const feedEndRef = useRef<HTMLDivElement>(null);

  const chatStatus = useQuery({ queryKey: ['chat-status'], queryFn: fetchChatStatus });
  const roomsQuery = useQuery({ queryKey: ['chat-rooms'], queryFn: fetchChatRooms });
  const messagesQuery = useQuery({
    queryKey: ['chat-messages', activeRoomId],
    queryFn: () => fetchChatMessages(activeRoomId, 100),
  });

  const seqJobsQuery = useQuery({
    queryKey: ['chat-attach-jobs'],
    queryFn: () => fetchSequenceJobs(8),
    enabled: attachModalOpen,
  });
  const simRunsQuery = useQuery({
    queryKey: ['chat-attach-sims'],
    queryFn: () => fetchSimulationRuns(8),
    enabled: attachModalOpen,
  });

  const rooms: ChatRoom[] = useMemo(() => roomsQuery.data?.rooms ?? [], [roomsQuery.data]);
  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? messagesQuery.data?.room ?? null,
    [rooms, activeRoomId, messagesQuery.data],
  );

  // Sync persisted history into live message buffer when room changes or query refreshes
  useEffect(() => {
    setMessages([]);
    setReplyTo(null);
  }, [activeRoomId]);

  useEffect(() => {
    const data = messagesQuery.data;
    if (data && data.room.id === activeRoomId) {
      setMessages((prev) => mergeMessages(prev, data.messages));
    }
  }, [messagesQuery.data, activeRoomId]);

  // Auto-scroll when new messages arrive
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeRoomId]);

  // Prune expired typing indicators every second
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingByClient((prev) => {
        const next: Record<string, { name: string; expiresAt: number }> = {};
        let changed = false;
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) {
            next[k] = v;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Initialize Ably Realtime client scoped by backend TokenRequest
  useEffect(() => {
    const status = chatStatus.data;
    if (!status) return;
    if (!status.enabled) {
      setConnectionState('disabled');
      return;
    }

    let disposed = false;
    setConnectionState('connecting');

    const realtime = new Ably.Realtime({
      clientId: identity.id,
      authCallback: (_params, callback) => {
        mintAblyChatToken({ client_id: identity.id, display_name: identity.name })
          .then((tokenReq) => {
            if (!disposed) {
              callback(null, tokenReq as unknown as AblyNS.TokenRequest);
            }
          })
          .catch((err) => {
            if (!disposed) {
              callback(errorMessage(err), null);
            }
          });
      },
    });

    realtimeRef.current = realtime;

    const onConnectionChange = (change: AblyNS.ConnectionStateChange) => {
      if (!disposed) {
        setConnectionState(change.current);
      }
    };
    realtime.connection.on(onConnectionChange);

    const lobbyChannel = realtime.channels.get(`${status.channel_prefix}:__lobby__`);
    void lobbyChannel
      .subscribe('room_created', () => {
        if (!disposed) {
          void qc.invalidateQueries({ queryKey: ['chat-rooms'] });
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      realtime.connection.off(onConnectionChange);
      try {
        lobbyChannel.unsubscribe();
      } catch {
        /* ignore cleanup errors */
      }
      try {
        realtime.close();
      } catch {
        /* ignore close errors */
      }
      if (realtimeRef.current === realtime) {
        realtimeRef.current = null;
      }
    };
  }, [chatStatus.data, identity.id, identity.name, qc]);

  // Attach active room channel: subscribe to messages, reactions, typing, and presence
  useEffect(() => {
    const realtime = realtimeRef.current;
    const prefix = chatStatus.data?.channel_prefix;
    if (!realtime || !prefix || !chatStatus.data?.enabled) {
      setOnlineMembers([]);
      return;
    }

    let disposed = false;
    const channelName = `${prefix}:${activeRoomId}`;
    const channel = realtime.channels.get(channelName);
    activeChannelRef.current = channel;

    const syncPresence = async () => {
      try {
        const members = await channel.presence.get();
        if (disposed) return;
        const map = new Map<string, ChatOnlineMember>();
        for (const m of members) {
          const data = (m.data ?? {}) as Partial<ChatOnlineMember>;
          map.set(m.clientId, {
            clientId: m.clientId,
            name: data.name || m.clientId,
            role: data.role || 'Researcher',
            org: data.org ?? null,
            verified: Boolean(data.verified),
          });
        }
        setOnlineMembers(Array.from(map.values()));
      } catch {
        /* ignore transient presence fetch errors */
      }
    };

    const onMessage = (msg: AblyNS.InboundMessage) => {
      if (disposed || !msg.data) return;
      const incoming = msg.data as ChatMessage;
      setMessages((prev) => mergeMessages(prev, [incoming]));
      setTypingByClient((prev) => {
        if (!prev[incoming.sender_id]) return prev;
        const copy = { ...prev };
        delete copy[incoming.sender_id];
        return copy;
      });
      void qc.invalidateQueries({ queryKey: ['chat-rooms'] });
    };

    const onReaction = (msg: AblyNS.InboundMessage) => {
      if (disposed || !msg.data) return;
      const payload = msg.data as { id: string; reactions: ChatMessage['reactions'] };
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.id ? { ...m, reactions: payload.reactions } : m)),
      );
    };

    const onTyping = (msg: AblyNS.InboundMessage) => {
      if (disposed || !msg.data) return;
      const payload = msg.data as { sender_id?: string; sender_name?: string };
      const sid = payload.sender_id || msg.clientId;
      if (!sid || sid === identity.id) return;
      setTypingByClient((prev) => ({
        ...prev,
        [sid]: {
          name: payload.sender_name || 'Researcher',
          expiresAt: Date.now() + 3200,
        },
      }));
    };

    const onPresenceEvent = (_pm: AblyNS.PresenceMessage) => {
      void syncPresence();
    };

    void (async () => {
      try {
        await channel.subscribe('message', onMessage);
        await channel.subscribe('reaction', onReaction);
        await channel.subscribe('typing', onTyping);
        await channel.presence.subscribe(onPresenceEvent);
        await channel.presence.enter({
          name: identity.name,
          role: identity.role,
          org: identity.org,
          verified: identity.verified,
        });
        await syncPresence();
      } catch {
        /* connection may close during unmount/StrictMode cleanup */
      }
    })();

    return () => {
      disposed = true;
      if (activeChannelRef.current === channel) {
        activeChannelRef.current = null;
      }
      try {
        channel.unsubscribe('message', onMessage);
        channel.unsubscribe('reaction', onReaction);
        channel.unsubscribe('typing', onTyping);
        channel.presence.unsubscribe(onPresenceEvent);
        if (channel.state === 'attached') {
          void channel.presence.leave().catch(() => {});
        }
      } catch {
        /* ignore cleanup errors */
      }
    };
  }, [
    activeRoomId,
    chatStatus.data,
    connectionState,
    identity.id,
    identity.name,
    identity.org,
    identity.role,
    identity.verified,
    qc,
  ]);

  const sendMut = useMutation({
    mutationFn: (payload: {
      content: string;
      message_type: 'text' | 'finding';
      reply_to_id: string | null;
      attachment: ChatAttachment | null;
    }) =>
      sendChatMessage(activeRoomId, {
        content: payload.content,
        message_type: payload.message_type,
        sender_id: identity.id,
        sender_name: identity.name,
        sender_role: identity.role,
        sender_org: identity.org,
        reply_to_id: payload.reply_to_id,
        attachment: payload.attachment,
      }),
    onSuccess: (res) => {
      setMessages((prev) => mergeMessages(prev, [res.message]));
      setDraft('');
      setReplyTo(null);
      setAttachment(null);
      setMessageType('text');
      void qc.invalidateQueries({ queryKey: ['chat-rooms'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const reactionMut = useMutation({
    mutationFn: ({ messageId, reaction }: { messageId: string; reaction: ChatReactionKey }) =>
      toggleChatReaction(activeRoomId, messageId, reaction, identity.id),
    onSuccess: (res) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === res.message.id ? res.message : m)),
      );
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const createRoomMut = useMutation({
    mutationFn: () =>
      createChatRoom({
        name: newRoomName.trim(),
        topic: newRoomTopic.trim(),
        description: newRoomDesc.trim(),
        created_by: identity.name,
      }),
    onSuccess: (created) => {
      toast.success(`Channel #${created.id} created`);
      setNewRoomModalOpen(false);
      setNewRoomName('');
      setNewRoomTopic('');
      setNewRoomDesc('');
      setActiveRoomId(created.id);
      void qc.invalidateQueries({ queryKey: ['chat-rooms'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const emitTyping = useCallback(() => {
    const ch = activeChannelRef.current;
    if (!ch || ch.state !== 'attached') return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1800) return;
    lastTypingSentRef.current = now;
    void ch.publish('typing', { sender_id: identity.id, sender_name: identity.name }).catch(() => {});
  }, [identity.id, identity.name]);

  const handleSend = () => {
    const text = draft.trim();
    if (!text || sendMut.isPending) return;
    sendMut.mutate({
      content: text,
      message_type: messageType,
      reply_to_id: replyTo?.id ?? null,
      attachment,
    });
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSaveProfile = () => {
    const updated: LocalProfile = {
      id: localProfile.id,
      name: editName.trim() || localProfile.name,
      role: editRole.trim() || 'Virologist',
      org: editOrg.trim() || 'PATHOSCOPE Lab',
    };
    setLocalProfile(updated);
    saveSessionProfile(updated);
    setProfileModalOpen(false);
    toast.success(`Active identity updated to ${updated.name}`);
  };

  const msgById = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const activeTypers = Object.values(typingByClient);

  const isConnected = connectionState === 'connected';

  return (
    <>
      <PageHeader
        title="Researcher Collaboration Hub"
        subtitle="Real-time multi-researcher channels over Ably WebSockets with live presence, peer reactions, and shared FASTA/ODE findings."
        actions={
          <>
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-ink shadow-soft">
              {isConnected ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span>
                {isConnected
                  ? `Ably Live · ${onlineMembers.length} online`
                  : connectionState === 'disabled'
                    ? 'Ably Key Missing'
                    : `Ably: ${connectionState}`}
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              icon={<UserCog className="h-3.5 w-3.5" />}
              onClick={() => {
                setEditName(localProfile.name);
                setEditRole(localProfile.role);
                setEditOrg(localProfile.org);
                setProfileModalOpen(true);
              }}
            >
              {identity.name}
            </Button>
          </>
        }
      />

      {chatStatus.error && (
        <div className="mb-4">
          <ErrorState message={errorMessage(chatStatus.error)} onRetry={() => chatStatus.refetch()} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Rail: Channels + Presence + Identity */}
        <div className="space-y-4 lg:col-span-4 xl:col-span-3">
          <Card
            title={
              <span className="inline-flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-brand-600" />
                Research Channels
              </span>
            }
            actions={
              <Button size="sm" variant="outline" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setNewRoomModalOpen(true)}>
                New
              </Button>
            }
          >
            {roomsQuery.isLoading ? (
              <Spinner label="Loading channels…" />
            ) : (
              <div className="space-y-1.5">
                {rooms.map((room) => {
                  const active = room.id === activeRoomId;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setActiveRoomId(room.id)}
                      className={cn(
                        'w-full rounded-2xl border p-3 text-left transition',
                        active
                          ? 'border-brand-600 bg-brand-600 text-white shadow-soft'
                          : 'border-black/[0.05] bg-surface text-ink hover:bg-white',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
                          <Hash className="h-3.5 w-3.5 shrink-0 opacity-80" />
                          <span className="truncate">{room.name}</span>
                        </span>
                        {(room.message_count ?? 0) > 0 && (
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                              active ? 'bg-white/20 text-white' : 'bg-white text-ink-soft',
                            )}
                          >
                            {room.message_count}
                          </span>
                        )}
                      </div>
                      <p className={cn('mt-1 truncate text-[11px]', active ? 'text-white/80' : 'text-ink-soft')}>
                        {room.last_message_preview
                          ? `${room.last_sender_name}: ${room.last_message_preview}`
                          : room.topic || room.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <Card
            title={
              <span className="inline-flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-600" />
                Active in Channel
              </span>
            }
            actions={<Badge tone={isConnected ? 'green' : 'gray'}>{onlineMembers.length} live</Badge>}
          >
            {onlineMembers.length === 0 ? (
              <p className="text-xs text-ink-soft">
                {isConnected ? 'Waiting for channel presence sync…' : 'Connect Ably to view online researchers.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {onlineMembers.map((m) => (
                  <div key={m.clientId} className="flex items-center gap-2.5 rounded-2xl bg-surface p-2.5">
                    <div className="relative shrink-0">
                      <Avatar name={m.name} size="sm" />
                      <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-semibold text-ink">{m.name}</p>
                        {m.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-brand-600" />}
                        {m.clientId === identity.id && <Badge tone="teal">You</Badge>}
                      </div>
                      <p className="truncate text-[11px] text-ink-soft">
                        {m.role}
                        {m.org ? ` · ${m.org}` : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 rounded-2xl border border-black/[0.05] bg-surface-2 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">Your Session Identity</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditName(localProfile.name);
                    setEditRole(localProfile.role);
                    setEditOrg(localProfile.org);
                    setProfileModalOpen(true);
                  }}
                  className="font-semibold text-brand-600 hover:underline"
                >
                  Edit
                </button>
              </div>
              <p className="mt-1 text-ink-soft">
                {identity.name} · {identity.role}
              </p>
              {!user && authConfigured && (
                <Link to="/sign-in" className="mt-1.5 inline-block font-semibold text-brand-600 hover:underline">
                  Sign in with Supabase for verified badge →
                </Link>
              )}
            </div>
          </Card>
        </div>

        {/* Right Main Panel: Messages & Composer */}
        <div className="lg:col-span-8 xl:col-span-9">
          <Card className="flex h-[calc(100vh-12.5rem)] min-h-[540px] flex-col overflow-hidden p-0">
            {/* Channel Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Hash className="h-4 w-4 text-brand-600" />
                  <h2 className="truncate text-base font-semibold text-ink">
                    {activeRoom?.name || activeRoomId}
                  </h2>
                  <Badge tone={isConnected ? 'green' : 'amber'}>
                    <Radio className="mr-1 h-3 w-3" />
                    {isConnected ? 'Real-Time' : connectionState}
                  </Badge>
                </div>
                <p className="mt-0.5 truncate text-xs text-ink-soft">
                  {activeRoom?.description || activeRoom?.topic || 'Pathoscope cross-lab channel'}
                </p>
              </div>
              {activeRoom?.ably_channel && (
                <span className="hidden rounded-full bg-surface px-3 py-1 font-mono text-[11px] text-ink-soft sm:inline-block">
                  {activeRoom.ably_channel}
                </span>
              )}
            </div>

            {/* Scrollable Messages Area */}
            <div className="flex-1 space-y-4 overflow-y-auto bg-surface/60 px-4 py-4 sm:px-6">
              {messagesQuery.isLoading && messages.length === 0 ? (
                <Spinner label="Loading channel history…" />
              ) : messages.length === 0 ? (
                <div className="mx-auto my-8 max-w-lg rounded-3xl border border-dashed border-black/10 bg-white p-6 text-center">
                  <MessageSquare className="mx-auto h-8 w-8 text-brand-600" />
                  <h3 className="mt-3 text-base font-semibold text-ink">
                    Start collaborating in #{activeRoom?.name || activeRoomId}
                  </h3>
                  <p className="mt-1 text-xs text-ink-soft">
                    Share FASTA threat calls, compare 5-organ ODE trajectories, or escalate conserved target findings to colleagues in real time.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {[
                      'Just ran the 7-isolate blind FASTA check — reviewing Spike RBD escape calls.',
                      'Comparing Lung vs Nasal AUC under 1.2/hr mAb neutralization.',
                      '6M0J HR1 motif (961-975) looks intact across latest VOC isolates.',
                    ].map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => setDraft(starter)}
                        className="rounded-full bg-surface px-3 py-1.5 text-[11px] font-medium text-ink transition hover:bg-brand-50 hover:text-brand-700"
                      >
                        “{starter}”
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => {
                  const isSelf = m.sender_id === identity.id;
                  const parentMsg = m.reply_to_id ? msgById.get(m.reply_to_id) : undefined;
                  const AttIcon = m.attachment ? attachmentIcon(m.attachment.kind) : null;

                  return (
                    <div
                      key={m.id}
                      className={cn('flex gap-3', isSelf ? 'flex-row-reverse' : 'flex-row')}
                    >
                      <Avatar name={m.sender_name} size="sm" />
                      <div className={cn('max-w-[85%] space-y-1.5 sm:max-w-[72%]', isSelf && 'items-end text-right')}>
                        <div
                          className={cn(
                            'flex flex-wrap items-center gap-1.5 text-[11px]',
                            isSelf ? 'justify-end' : 'justify-start',
                          )}
                        >
                          <span className="font-semibold text-ink">{m.sender_name}</span>
                          {m.verified_auth && (
                            <span title="Verified Supabase Auth session" className="inline-flex items-center gap-0.5 text-brand-600">
                              <BadgeCheck className="h-3.5 w-3.5" />
                            </span>
                          )}
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-ink-soft shadow-sm">
                            {m.sender_role}
                          </span>
                          {m.message_type === 'finding' && (
                            <Badge tone="red">
                              <ShieldAlert className="mr-1 h-3 w-3" /> Finding
                            </Badge>
                          )}
                          <span className="text-ink/45">{shortDate(m.created_at)}</span>
                        </div>

                        <div
                          className={cn(
                            'rounded-3xl px-4 py-3 text-left text-sm shadow-soft',
                            m.message_type === 'finding'
                              ? 'border border-red-200 bg-red-50/90 text-ink'
                              : isSelf
                                ? 'bg-brand-600 text-white'
                                : 'border border-black/[0.05] bg-white text-ink',
                          )}
                        >
                          {parentMsg && (
                            <div
                              className={cn(
                                'mb-2 rounded-2xl border-l-2 px-3 py-1.5 text-xs',
                                isSelf && m.message_type !== 'finding'
                                  ? 'border-white/50 bg-white/15 text-white/90'
                                  : 'border-brand-500 bg-surface text-ink-soft',
                              )}
                            >
                              <p className="font-semibold">{parentMsg.sender_name}</p>
                              <p className="line-clamp-2">{parentMsg.content}</p>
                            </div>
                          )}

                          <div
                            className={cn(
                              'prose prose-sm max-w-none break-words [&_p]:my-0',
                              isSelf && m.message_type !== 'finding' && 'prose-invert text-white [&_code]:bg-white/20 [&_code]:text-white',
                            )}
                          >
                            <Markdown remarkPlugins={[remarkGfm]}>{m.content}</Markdown>
                          </div>

                          {m.attachment && AttIcon && (
                            <div
                              className={cn(
                                'mt-2.5 rounded-2xl border p-3 text-xs',
                                isSelf && m.message_type !== 'finding'
                                  ? 'border-white/20 bg-white/10 text-white'
                                  : 'border-black/[0.07] bg-surface text-ink',
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={cn(
                                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                                      isSelf && m.message_type !== 'finding' ? 'bg-white/20' : 'bg-brand-50 text-brand-600',
                                    )}
                                  >
                                    <AttIcon className="h-3.5 w-3.5" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold">{m.attachment.title}</p>
                                    {m.attachment.subtitle && (
                                      <p
                                        className={cn(
                                          'truncate text-[11px]',
                                          isSelf && m.message_type !== 'finding' ? 'text-white/75' : 'text-ink-soft',
                                        )}
                                      >
                                        {m.attachment.subtitle}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {m.attachment.route && (
                                  <Link
                                    to={m.attachment.route}
                                    className={cn(
                                      'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition',
                                      isSelf && m.message_type !== 'finding'
                                        ? 'bg-white text-brand-700 hover:bg-brand-50'
                                        : 'bg-brand-600 text-white hover:bg-brand-700',
                                    )}
                                  >
                                    Open Lab
                                  </Link>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Reactions + Reply */}
                        <div className={cn('flex flex-wrap items-center gap-1.5', isSelf ? 'justify-end' : 'justify-start')}>
                          {REACTION_META.map((rx) => {
                            const users = m.reactions?.[rx.key] ?? [];
                            const active = users.includes(identity.id);
                            const RxIcon = rx.icon;
                            return (
                              <button
                                key={rx.key}
                                type="button"
                                onClick={() => reactionMut.mutate({ messageId: m.id, reaction: rx.key })}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition',
                                  active
                                    ? rx.activeClass
                                    : 'border-black/[0.06] bg-white text-ink-soft hover:border-black/15 hover:text-ink',
                                )}
                                title={rx.label}
                              >
                                <RxIcon className="h-3 w-3" />
                                <span>{rx.label}</span>
                                {users.length > 0 && <span className="font-semibold">{users.length}</span>}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            className="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-white px-2 py-0.5 text-[11px] font-medium text-ink-soft transition hover:border-black/15 hover:text-ink"
                          >
                            <CornerDownRight className="h-3 w-3" /> Reply
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={feedEndRef} />
            </div>

            {/* Typing Indicator */}
            <div className="min-h-[24px] border-t border-black/[0.04] bg-white px-5 py-1 text-[11px] text-ink-soft">
              {activeTypers.length > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium text-brand-600">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-600" />
                  {activeTypers.map((t) => t.name).join(', ')} {activeTypers.length === 1 ? 'is' : 'are'} typing…
                </span>
              )}
            </div>

            {/* Composer */}
            <div className="border-t border-black/[0.06] bg-white p-4">
              {(replyTo || attachment) && (
                <div className="mb-2.5 flex flex-wrap gap-2">
                  {replyTo && (
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs">
                      <CornerDownRight className="h-3.5 w-3.5 text-brand-600" />
                      <span className="truncate">
                        Replying to <strong>{replyTo.sender_name}</strong>: {replyTo.content.slice(0, 48)}
                      </span>
                      <button type="button" onClick={() => setReplyTo(null)} aria-label="Clear reply">
                        <X className="h-3.5 w-3.5 text-ink-soft hover:text-ink" />
                      </button>
                    </div>
                  )}
                  {attachment && (
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs text-brand-800">
                      <Paperclip className="h-3.5 w-3.5" />
                      <span className="truncate font-semibold">{attachment.title}</span>
                      <button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMessageType('text')}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-semibold transition',
                      messageType === 'text' ? 'bg-ink-black text-white' : 'bg-surface text-ink-soft hover:text-ink',
                    )}
                  >
                    Chat Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageType('finding')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition',
                      messageType === 'finding' ? 'bg-red-600 text-white' : 'bg-surface text-ink-soft hover:text-red-700',
                    )}
                  >
                    <ShieldAlert className="h-3 w-3" /> Escalate Finding
                  </button>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  icon={<Paperclip className="h-3.5 w-3.5" />}
                  onClick={() => setAttachModalOpen(true)}
                >
                  Attach Lab Run
                </Button>
              </div>

              <div className="flex items-end gap-2.5">
                <Textarea
                  rows={2}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    emitTyping();
                  }}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={`Message #${activeRoom?.name || activeRoomId}… (Enter to send, Shift+Enter for new line)`}
                  className="min-h-[52px] resize-none py-2.5"
                />
                <Button
                  onClick={handleSend}
                  loading={sendMut.isPending}
                  disabled={!draft.trim()}
                  icon={<Send className="h-4 w-4" />}
                  className="shrink-0"
                >
                  Send
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Edit Researcher Profile Modal */}
      <Modal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        title="Researcher Chat Identity"
        footer={
          <>
            <Button variant="outline" onClick={() => setProfileModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveProfile}>Save Identity</Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-ink-soft">
            {user
              ? 'Your user ID and display name come from your authenticated Supabase session. You can update your active lab specialty and affiliation below.'
              : 'Configure your researcher display name and role for this browser tab. Open a second tab to test live multi-researcher collaboration.'}
          </p>
          {!user && (
            <Field label="Display Name" required>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Dr. Ananya Sharma" />
            </Field>
          )}
          <Field label="Specialty / Role">
            <Select value={editRole} onChange={(e) => setEditRole(e.target.value)}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Lab / Institution">
            <Input value={editOrg} onChange={(e) => setEditOrg(e.target.value)} placeholder="Vyomara Pathogen Surveillance" />
          </Field>
        </div>
      </Modal>

      {/* Create New Channel Modal */}
      <Modal
        open={newRoomModalOpen}
        onClose={() => setNewRoomModalOpen(false)}
        title="Create Research Channel"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewRoomModalOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createRoomMut.isPending}
              disabled={newRoomName.trim().length < 2}
              onClick={() => createRoomMut.mutate()}
            >
              Create Channel
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Channel Name" required hint="Automatically slugified into an Ably room channel">
            <Input
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="Omicron XBB Escape Review"
            />
          </Field>
          <Field label="Focus Topic">
            <Input
              value={newRoomTopic}
              onChange={(e) => setNewRoomTopic(e.target.value)}
              placeholder="SARS-CoV-2 Spike · RBD 484/501"
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={3}
              value={newRoomDesc}
              onChange={(e) => setNewRoomDesc(e.target.value)}
              placeholder="Coordinate isolate scoring, neutralization curves, and conserved target checks."
            />
          </Field>
        </div>
      </Modal>

      {/* Attach Lab Artifact Modal */}
      <Modal
        open={attachModalOpen}
        onClose={() => setAttachModalOpen(false)}
        title="Attach PATHOSCOPE Run or Target"
        size="lg"
      >
        <div className="space-y-5 text-sm">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Recent FASTA Sequence Jobs
            </p>
            <div className="space-y-2">
              {(seqJobsQuery.data ?? []).slice(0, 4).map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    setAttachment({
                      kind: 'fasta_job',
                      ref_id: job.id,
                      title: `FASTA Job: ${job.filename}`,
                      subtitle: `${job.threat_count} threat(s) · ${job.decoy_count} decoy(s) · ${job.non_viable_count} non-viable`,
                      metrics: {
                        threats: job.threat_count,
                        decoys: job.decoy_count,
                        records: job.record_count,
                      },
                      route: '/app/sequences',
                    });
                    setAttachModalOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-black/[0.06] bg-surface p-3 text-left transition hover:border-brand-500 hover:bg-brand-50/50"
                >
                  <div>
                    <p className="font-semibold text-ink">{job.filename}</p>
                    <p className="text-xs text-ink-soft">
                      {shortDate(job.created_at)} · {job.record_count} records
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <Badge tone="red">{job.threat_count} threat</Badge>
                    <Badge tone="green">{job.decoy_count} decoy</Badge>
                  </div>
                </button>
              ))}
              {(seqJobsQuery.data?.length ?? 0) === 0 && (
                <p className="text-xs text-ink-soft">No FASTA jobs saved yet.</p>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Recent 5-Organ ODE Simulations
            </p>
            <div className="space-y-2">
              {(simRunsQuery.data ?? []).slice(0, 4).map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => {
                    setAttachment({
                      kind: 'simulation_run',
                      ref_id: run.id,
                      title: `ODE Run: ${run.pathogen_profile}`,
                      subtitle: `Dominant: ${run.dominant_organ.toUpperCase()} · Systemic AUC: ${num(run.total_systemic_auc, 2)}`,
                      metrics: {
                        dominant_organ: run.dominant_organ,
                        total_systemic_auc: run.total_systemic_auc,
                      },
                      route: '/app/simulation',
                    });
                    setAttachModalOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-black/[0.06] bg-surface p-3 text-left transition hover:border-brand-500 hover:bg-brand-50/50"
                >
                  <div>
                    <p className="font-semibold text-ink">{run.pathogen_profile}</p>
                    <p className="text-xs text-ink-soft">{shortDate(run.created_at)}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Badge tone="teal">{run.dominant_organ.toUpperCase()}</Badge>
                    <Badge tone="blue">AUC {num(run.total_systemic_auc, 1)}</Badge>
                  </div>
                </button>
              ))}
              {(simRunsQuery.data?.length ?? 0) === 0 && (
                <p className="text-xs text-ink-soft">No ODE simulations saved yet.</p>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              3D Structural Targets
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                {
                  ref_id: '6M0J',
                  title: 'PDB 6M0J · Spike RBD-ACE2',
                  subtitle: '194 RBD residues · DiffDock target pocket',
                },
                {
                  ref_id: '6VXX',
                  title: 'PDB 6VXX · Full Spike Trimer',
                  subtitle: 'HR1 / S2 Linker / FP conserved epitopes',
                },
              ].map((pdb) => (
                <button
                  key={pdb.ref_id}
                  type="button"
                  onClick={() => {
                    setAttachment({
                      kind: 'pdb_target',
                      ref_id: pdb.ref_id,
                      title: pdb.title,
                      subtitle: pdb.subtitle,
                      route: '/app/targets',
                    });
                    setAttachModalOpen(false);
                  }}
                  className="rounded-2xl border border-black/[0.06] bg-surface p-3 text-left transition hover:border-brand-500 hover:bg-brand-50/50"
                >
                  <p className="font-semibold text-ink">{pdb.title}</p>
                  <p className="text-xs text-ink-soft">{pdb.subtitle}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
