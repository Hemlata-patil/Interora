import React, { useState, useEffect, useRef } from 'react';
import { PageHeader, Card, Badge, Button } from '@/components';
import { User, Clock, Send, RotateCw, MessageSquare, GraduationCap, Briefcase, Building2, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  getCurrentUserBackend,
  fetchStudentConversationsBackend,
  fetchStudentChatMentorsBackend,
  fetchChatMessagesBackend,
  sendChatMessageBackend,
  createChatConversationBackend,
  type ChatConversationRecord,
  type ChatMessageRecord,
  type StudentChatMentorOption,
} from '@/services/api/backendService';
import { resolveMediaUrl } from '@/utils/mediaUrl';

type MentorTab = 'faculty' | 'industry';

export const StudentChat: React.FC = () => {
  const [selectedMentorTab, setSelectedMentorTab] = useState<MentorTab>('faculty');
  const [facultyMentor, setFacultyMentor] = useState<StudentChatMentorOption | null>(null);
  const [industryMentor, setIndustryMentor] = useState<StudentChatMentorOption | null>(null);
  const [conversations, setConversations] = useState<ChatConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const activeMentor = selectedMentorTab === 'faculty' ? facultyMentor : industryMentor;

  // Load user session, mentor contacts (Faculty & Industry), and conversations on mount
  const loadChatData = async () => {
    setLoading(true);
    try {
      const [user, mentors, convs] = await Promise.all([
        getCurrentUserBackend(),
        fetchStudentChatMentorsBackend(),
        fetchStudentConversationsBackend(),
      ]);

      if (user) {
        setCurrentUserId(user.id);
      }

      setFacultyMentor(mentors.facultyMentor);
      setIndustryMentor(mentors.industryMentor);
      setConversations(convs);

      // Pick default mentor tab: prefer faculty if available, else industry if available
      let initialTab: MentorTab = 'faculty';
      if (!mentors.facultyMentor && mentors.industryMentor) {
        initialTab = 'industry';
      }
      setSelectedMentorTab(initialTab);

      const initialMentor = initialTab === 'faculty' ? mentors.facultyMentor : mentors.industryMentor;
      if (initialMentor?.conversationId) {
        setActiveConvId(initialMentor.conversationId);
      } else if (initialMentor) {
        const match = convs.find((c) => c.participantId === initialMentor.userId);
        setActiveConvId(match?.id || null);
      } else {
        setActiveConvId(null);
      }
    } catch (err) {
      console.warn('[StudentChat] Failed to load initial chat data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChatData();
  }, []);

  // Switch active conversation automatically when user toggles Faculty Mentor <-> Industry Mentor
  const handleSelectMentorTab = (tab: MentorTab) => {
    setSelectedMentorTab(tab);
    setSendError(null);
    const targetMentor = tab === 'faculty' ? facultyMentor : industryMentor;
    if (!targetMentor) {
      setActiveConvId(null);
      setMessages([]);
      return;
    }
    const matchingConv =
      targetMentor.conversationId ||
      conversations.find((c) => c.participantId === targetMentor.userId)?.id ||
      null;
    setActiveConvId(matchingConv);
    if (!matchingConv) {
      setMessages([]);
    }
  };

  // Fetch messages for active conversation
  const loadMessages = async (convId?: string) => {
    const targetId = convId || activeConvId;
    if (!targetId) return;

    setRefreshing(true);
    try {
      const msgs = await fetchChatMessagesBackend(targetId);
      setMessages(msgs);
    } catch (err) {
      console.warn('[StudentChat] Failed to load messages:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }

    loadMessages(activeConvId);

    const handleFocus = () => {
      loadMessages(activeConvId);
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [activeConvId]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || sending) return;
    if (!activeConvId && !activeMentor?.userId) return;

    setSendError(null);
    const msgText = newMessage.trim();
    setNewMessage('');
    setSending(true);

    try {
      if (activeConvId) {
        const res = await sendChatMessageBackend(activeConvId, msgText);
        if (res.success && res.data) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === res.data!.id)) return prev;
            return [...prev, res.data!];
          });
        } else {
          setSendError(res.error || 'Failed to send message.');
        }
      } else if (activeMentor?.userId) {
        const res = await createChatConversationBackend([activeMentor.userId], msgText);
        if (res.success && res.data) {
          const newConvId = res.data.id;
          setActiveConvId(newConvId);

          if (selectedMentorTab === 'faculty') {
            setFacultyMentor((prev) =>
              prev ? { ...prev, conversationId: newConvId, lastMessage: msgText } : prev
            );
          } else {
            setIndustryMentor((prev) =>
              prev ? { ...prev, conversationId: newConvId, lastMessage: msgText } : prev
            );
          }

          const convs = await fetchStudentConversationsBackend();
          setConversations(convs);

          if (res.data.messages) {
            setMessages(
              res.data.messages.map((m: any) => ({
                id: m.id,
                conversationId: m.conversationId,
                senderId: m.senderId,
                message: m.message,
                createdAt:
                  typeof m.createdAt === 'string'
                    ? m.createdAt
                    : new Date(m.createdAt).toISOString(),
                senderName: m.sender?.fullName || 'Me',
              }))
            );
          }
        } else {
          setSendError(res.error || 'Failed to start conversation.');
        }
      }
    } finally {
      setSending(false);
    }
  };

  const displayMentorAvatar = resolveMediaUrl(activeMentor?.avatarUrl);

  return (
    <div className="space-y-6 pb-20 lg:pb-16">
      <PageHeader
        title="Mentor & Faculty Chat"
        description="Choose who you want to message — your college Faculty Mentor or your company Industry Mentor."
      />

      {/* 2-Option Selector Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleSelectMentorTab('faculty')}
          className={`flex items-center justify-between p-4 rounded-xl border text-left transition-all cursor-pointer ${
            selectedMentorTab === 'faculty'
              ? 'bg-indigo-50/80 border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                selectedMentorTab === 'faculty'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Faculty Mentor</span>
                {facultyMentor ? (
                  <Badge variant="emerald">Assigned</Badge>
                ) : (
                  <Badge variant="neutral">Not Assigned</Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {facultyMentor
                  ? `${facultyMentor.fullName}${facultyMentor.organization ? ` • ${facultyMentor.organization}` : ''}`
                  : 'College academic mentor & coordinator'}
              </p>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSelectMentorTab('industry')}
          className={`flex items-center justify-between p-4 rounded-xl border text-left transition-all cursor-pointer ${
            selectedMentorTab === 'industry'
              ? 'bg-indigo-50/80 border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                selectedMentorTab === 'industry'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Industry Mentor</span>
                {industryMentor ? (
                  <Badge variant="emerald">Assigned</Badge>
                ) : (
                  <Badge variant="neutral">Not Assigned</Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {industryMentor
                  ? `${industryMentor.fullName}${industryMentor.organization ? ` • ${industryMentor.organization}` : ''}`
                  : 'Company supervisor (assigned after enrollment)'}
              </p>
            </div>
          </div>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-[580px]">
        {/* Mentor Info Panel */}
        <div className="lg:col-span-1 space-y-4 flex flex-col h-full">
          <Card className="flex-1 flex flex-col overflow-hidden">
            {activeMentor ? (
              <div className="flex flex-col items-center text-center p-4">
                <div className="w-16 h-16 bg-indigo-100 text-indigo-700 rounded-full flex items-center justify-center mb-3 overflow-hidden border border-indigo-200">
                  {displayMentorAvatar ? (
                    <img
                      src={displayMentorAvatar}
                      alt={activeMentor.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : selectedMentorTab === 'faculty' ? (
                    <GraduationCap className="w-7 h-7" />
                  ) : (
                    <Briefcase className="w-7 h-7" />
                  )}
                </div>
                <Badge variant="indigo" className="mb-2">
                  {selectedMentorTab === 'faculty' ? 'Faculty Mentor' : 'Industry Mentor'}
                </Badge>
                <h3 className="text-base font-bold text-slate-900 leading-tight">
                  {activeMentor.fullName}
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  {activeMentor.roleTitle}
                </p>
                {activeMentor.organization && (
                  <p className="text-[11px] text-indigo-600 font-medium mt-1 inline-flex items-center gap-1">
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span>{activeMentor.organization}</span>
                  </p>
                )}

                <div className="w-full text-left space-y-2 mt-4 pt-3 border-t border-slate-100">
                  <div>
                    <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">
                      Backend Sync
                    </p>
                    <Badge variant="neutral" className="text-xs bg-slate-100 text-slate-700 border-slate-200">
                      <Clock className="w-3 h-3 mr-1 text-slate-500" />
                      PostgreSQL Focus Sync
                    </Badge>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Messages sync on focus or manual refresh.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-5 flex-1 text-slate-500">
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3 text-slate-400">
                  {selectedMentorTab === 'faculty' ? (
                    <GraduationCap className="w-6 h-6" />
                  ) : (
                    <Briefcase className="w-6 h-6" />
                  )}
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  {selectedMentorTab === 'faculty'
                    ? 'No Faculty Mentor Assigned'
                    : 'No Industry Mentor Assigned'}
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {selectedMentorTab === 'faculty'
                    ? 'Your HOD will assign a faculty mentor to your account soon.'
                    : 'Apply and enroll in an internship to unlock direct chat with your company mentor.'}
                </p>
              </div>
            )}
          </Card>
        </div>

        {/* Chat Area */}
        <div className="lg:col-span-3 flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden h-full">
          {/* Chat Header */}
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 overflow-hidden">
                {displayMentorAvatar ? (
                  <img
                    src={displayMentorAvatar}
                    alt={activeMentor?.fullName || 'Mentor'}
                    className="w-full h-full object-cover"
                  />
                ) : selectedMentorTab === 'faculty' ? (
                  <GraduationCap className="w-5 h-5" />
                ) : (
                  <Briefcase className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeMentor
                    ? activeMentor.fullName
                    : selectedMentorTab === 'faculty'
                    ? 'Faculty Mentor'
                    : 'Industry Mentor'}
                </h3>
                <div className="flex items-center text-xs text-slate-500 font-medium">
                  <span>
                    {activeMentor
                      ? `${activeMentor.roleTitle}${activeMentor.organization ? ` • ${activeMentor.organization}` : ''}`
                      : 'Not currently assigned'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadMessages()}
                disabled={refreshing || !activeConvId}
                title="Refresh messages"
              >
                <RotateCw className={`w-3.5 h-3.5 mr-1 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
            {loading && messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 text-sm">
                <RotateCw className="w-6 h-6 animate-spin mb-2 text-indigo-600" />
                <p>Loading conversation...</p>
              </div>
            ) : !activeMentor ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 text-center p-8">
                <Compass className="w-12 h-12 text-slate-300 mb-3" />
                <p className="text-sm font-semibold text-slate-700">
                  {selectedMentorTab === 'faculty'
                    ? 'Faculty Mentor not assigned yet'
                    : 'Industry Mentor not assigned yet'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  {selectedMentorTab === 'faculty'
                    ? 'Once your department assigns a faculty supervisor, you can start chatting directly here.'
                    : 'Once you are enrolled in an active internship, your company Industry Mentor will appear here.'}
                </p>
                {selectedMentorTab === 'industry' && (
                  <Link to="/student/internships" className="mt-4">
                    <Button variant="primary" size="sm">
                      Browse Internships
                    </Button>
                  </Link>
                )}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 text-center p-8">
                <MessageSquare className="w-12 h-12 text-slate-300 mb-3" />
                <p className="text-sm font-medium text-slate-600">
                  Start chatting with {activeMentor.fullName}
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Send a message below to connect directly with your{' '}
                  {selectedMentorTab === 'faculty' ? 'Faculty Mentor' : 'Industry Mentor'}.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isStudent = msg.senderId === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isStudent ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`flex max-w-[75%] ${isStudent ? 'flex-row-reverse' : 'flex-row'} items-end gap-2`}>
                      <div className="w-8 h-8 rounded-full bg-slate-200 flex-shrink-0 flex items-center justify-center overflow-hidden">
                        {isStudent ? (
                          <div className="w-full h-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">ME</div>
                        ) : displayMentorAvatar ? (
                          <img src={displayMentorAvatar} alt={activeMentor.fullName} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-4 h-4 text-slate-500" />
                        )}
                      </div>

                      <div className={`flex flex-col ${isStudent ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`px-4 py-2.5 rounded-2xl shadow-sm ${
                            isStudent
                              ? 'bg-indigo-600 text-white rounded-br-sm'
                              : 'bg-white border border-slate-100 text-slate-800 rounded-bl-sm'
                          }`}
                        >
                          <p className="text-sm whitespace-pre-wrap">{msg.message}</p>
                        </div>
                        <div className="flex items-center space-x-1 mt-1 text-[11px] text-slate-400 font-medium">
                          <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="p-4 pr-4 sm:pr-20 lg:pr-4 bg-white border-t border-slate-100 shrink-0">
            {sendError && (
              <p className="text-xs text-rose-500 mb-2 font-medium">{sendError}</p>
            )}
            <form onSubmit={handleSendMessage} className="flex items-end gap-3">
              <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all">
                <textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  disabled={!activeMentor && !activeConvId}
                  placeholder={
                    activeMentor
                      ? `Message ${activeMentor.fullName} (${selectedMentorTab === 'faculty' ? 'Faculty Mentor' : 'Industry Mentor'})...`
                      : `No ${selectedMentorTab === 'faculty' ? 'Faculty' : 'Industry'} Mentor assigned yet...`
                  }
                  className="w-full bg-transparent border-none focus:outline-none resize-none text-sm text-slate-700 placeholder:text-slate-400 disabled:opacity-60"
                  rows={2}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                />
              </div>
              <Button
                type="submit"
                disabled={sending || !newMessage.trim() || (!activeConvId && !activeMentor?.userId)}
                className="h-12 w-12 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
              >
                <Send className="w-5 h-5" />
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
