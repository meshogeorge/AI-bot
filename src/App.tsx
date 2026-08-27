/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, ChangeEvent, MouseEvent } from 'react';
import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { motion, AnimatePresence } from "motion/react";
import { 
  Bot, 
  Send, 
  Trash2, 
  Loader2, 
  Settings2,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Image as ImageIcon,
  X,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Square,
  ShieldCheck,
  LogOut,
  User,
  Plus,
  MessageSquare,
  Clock,
  Sparkles
} from "lucide-react";
import { 
  getStoredUser, 
  setStoredUser, 
  AppUser, 
  ChatConversation, 
  ChatMessage, 
  subscribeToUserConversations, 
  subscribeToConversationMessages, 
  createConversation, 
  saveMessage, 
  deleteConversation,
  seedAdminIfNotExist
} from './lib/firebase';
import { AuthModal } from './components/AuthModal';
import { AdminDashboard } from './components/AdminDashboard';

// Initialize Gemini API
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  image?: string;
  timestamp: number;
}

export default function App() {
  // Authentication State
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);

  // Conversations & Messages State
  const [userConversations, setUserConversations] = useState<ChatConversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  
  // UI & Chat States
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStreamingEnabled, setIsStreamingEnabled] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  
  // Voice states
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [currentSpeakingId, setCurrentSpeakingId] = useState<string | null>(null);
  const [speechSupported, setSpeechSupported] = useState(true);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);

  // Initialize Auth & Admin Seed on mount
  useEffect(() => {
    seedAdminIfNotExist();
    const stored = getStoredUser();
    if (stored) {
      setCurrentUser(stored);
    }
    setAuthInitialized(true);
  }, []);

  // Subscribe to user's conversation history in Firestore
  useEffect(() => {
    if (!currentUser) {
      setUserConversations([]);
      return;
    }

    const unsub = subscribeToUserConversations(currentUser.id, (convs) => {
      setUserConversations(convs);
    });

    return () => unsub();
  }, [currentUser]);

  // Subscribe to messages of selected conversation
  useEffect(() => {
    if (!currentConversationId) {
      return;
    }

    const unsub = subscribeToConversationMessages(currentConversationId, (firestoreMsgs) => {
      const mapped: Message[] = firestoreMsgs.map(m => ({
        id: m.id || m.timestamp.toString(),
        role: m.role,
        text: m.text,
        image: m.image || undefined,
        timestamp: m.timestamp
      }));
      setMessages(mapped);
    });

    return () => unsub();
  }, [currentConversationId]);

  // Responsive device resize handler
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobile(mobile);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Speech Recognition setup
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'ar-EG';

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(transcript);
      };

      recognition.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    } else {
      setSpeechSupported(false);
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const speakText = (text: string, msgId?: string) => {
    if (!('speechSynthesis' in window)) return;
    
    window.speechSynthesis.cancel();
    
    const cleanText = text
      .replace(/[*_~`#>-]/g, ' ')
      .replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) return;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const isArabic = /[\u0600-\u06FF]/.test(cleanText);
    utterance.lang = isArabic ? 'ar-EG' : 'en-US';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    if (isArabic) {
      const arVoice = voices.find(v => v.lang.toLowerCase().startsWith('ar'));
      if (arVoice) utterance.voice = arVoice;
    } else {
      const enVoice = voices.find(v => v.lang.toLowerCase().startsWith('en') && (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Samantha')));
      if (enVoice) utterance.voice = enVoice;
    }

    utterance.onstart = () => {
      setIsSpeaking(true);
      if (msgId) setCurrentSpeakingId(msgId);
    };

    utterance.onend = () => {
      setIsSpeaking(false);
      setCurrentSpeakingId(null);
    };

    utterance.onerror = () => {
      setIsSpeaking(false);
      setCurrentSpeakingId(null);
    };

    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setCurrentSpeakingId(null);
  };

  const toggleListening = () => {
    if (!recognitionRef.current) {
      alert("خاصية التعرف على الصوت غير مدعومة في هذا المتصفح");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      stopSpeaking();
      try {
        recognitionRef.current.lang = /^[A-Za-z0-9\s.,?!]+$/.test(input) && input.length > 0 ? 'en-US' : 'ar-EG';
        recognitionRef.current.start();
        setIsListening(true);
      } catch (err) {
        console.error("Speech recognition start failed:", err);
      }
    }
  };

  // Start a fresh conversation
  const handleNewChat = () => {
    stopSpeaking();
    setCurrentConversationId(null);
    setMessages([]);
    setSelectedImage(null);
    if (isMobile) setIsSidebarOpen(false);
  };

  // Select a past conversation from history
  const handleSelectConversation = (convId: string) => {
    stopSpeaking();
    setCurrentConversationId(convId);
    setSelectedImage(null);
    if (isMobile) setIsSidebarOpen(false);
  };

  // Delete conversation from history
  const handleDeleteConversation = async (e: React.MouseEvent, convId: string) => {
    e.stopPropagation();
    e.preventDefault();
    
    // Optimistic UI state update immediately
    setUserConversations(prev => prev.filter(c => c.id !== convId));
    if (currentConversationId === convId) {
      handleNewChat();
    }

    try {
      await deleteConversation(convId);
    } catch (err) {
      console.error("Failed to delete conversation:", err);
    }
  };

  // Handle Log Out
  const handleLogout = () => {
    stopSpeaking();
    setStoredUser(null);
    setCurrentUser(null);
    setCurrentConversationId(null);
    setMessages([]);
    setShowAdminDashboard(false);
  };

  const handleSend = async () => {
    if ((!input.trim() && !selectedImage) || isLoading || !currentUser) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    stopSpeaking();

    // Ensure we have an active conversation thread ID
    let activeConvId = currentConversationId;
    let activeConvTitle: string | undefined = undefined;

    if (!activeConvId) {
      const newConv = await createConversation(currentUser, input.slice(0, 30) || 'محادثة جديدة');
      activeConvId = newConv.id;
      activeConvTitle = newConv.title;
      setCurrentConversationId(newConv.id);
    } else {
      const existingConv = userConversations.find(c => c.id === activeConvId);
      activeConvTitle = existingConv?.title;
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      text: input,
      image: selectedImage || undefined,
      timestamp: Date.now(),
    };

    setMessages(prev => [...prev, userMessage]);
    const sendInput = input;
    const sendImage = selectedImage;
    setInput('');
    setSelectedImage(null);
    setIsLoading(true);

    // Save user message to Firestore
    saveMessage(activeConvId, currentUser, 'user', userMessage.text, userMessage.image, activeConvTitle);

    try {
      if (isStreamingEnabled) {
        await handleStreamingResponse(userMessage, activeConvId, activeConvTitle);
      } else {
        await handleStandardResponse(userMessage, activeConvId, activeConvTitle);
      }
    } catch (error) {
      console.error("Chat error:", error);
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: "عذراً، حدث خطأ ما. يرجى المحاولة مرة أخرى.",
        timestamp: Date.now(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStandardResponse = async (userMsg: Message, convId: string, convTitle?: string) => {
    if (!currentUser) return;

    const response = await genAI.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [...messages, userMsg].map(msg => {
        const parts: any[] = [{ text: msg.text }];
        if (msg.image) {
          const [mimeInfo, data] = msg.image.split(',');
          const mimeType = mimeInfo.split(':')[1].split(';')[0];
          parts.push({
            inlineData: {
              data: data,
              mimeType: mimeType
            }
          });
        }
        return {
          role: msg.role,
          parts: parts
        };
      }),
      config: {
        systemInstruction: getSystemInstruction()
      }
    });

    const aiMessageId = (Date.now() + 2).toString();
    const replyText = response.text || "لم أتمكن من إيجاد إجابة.";
    const aiMessage: Message = {
      id: aiMessageId,
      role: 'model',
      text: replyText,
      timestamp: Date.now(),
    };

    setMessages(prev => [...prev, aiMessage]);

    // Save AI message to Firestore
    saveMessage(convId, currentUser, 'model', replyText, null, convTitle);

    if (autoSpeak) {
      speakText(replyText, aiMessageId);
    }
  };

  const handleStreamingResponse = async (userMsg: Message, convId: string, convTitle?: string) => {
    if (!currentUser) return;

    const responseStream = await genAI.models.generateContentStream({
      model: "gemini-3-flash-preview",
      contents: [...messages, userMsg].map(msg => {
        const parts: any[] = [{ text: msg.text }];
        if (msg.image) {
          const [mimeInfo, data] = msg.image.split(',');
          const mimeType = mimeInfo.split(':')[1].split(';')[0];
          parts.push({
            inlineData: {
              data: data,
              mimeType: mimeType
            }
          });
        }
        return {
          role: msg.role,
          parts: parts
        };
      }),
      config: {
        systemInstruction: getSystemInstruction()
      }
    });

    const aiMessageId = (Date.now() + 2).toString();
    const initialAiMessage: Message = {
      id: aiMessageId,
      role: 'model',
      text: '',
      timestamp: Date.now(),
    };

    setMessages(prev => [...prev, initialAiMessage]);

    let fullText = '';
    for await (const chunk of responseStream) {
      const chunkText = (chunk as GenerateContentResponse).text;
      if (chunkText) {
        fullText += chunkText;
        setMessages(prev => 
          prev.map(msg => 
            msg.id === aiMessageId ? { ...msg, text: fullText } : msg
          )
        );
      }
    }

    // Save final AI reply to Firestore
    if (fullText.trim()) {
      saveMessage(convId, currentUser, 'model', fullText, null, convTitle);
    }

    if (autoSpeak && fullText.trim()) {
      speakText(fullText, aiMessageId);
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const getSystemInstruction = () => {
    const now = new Date();
    const timeStr = now.toLocaleString('en-US', { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit', 
      second: '2-digit',
      hour12: true 
    });
    return `You are a smart, witty AI assistant with a natural and slightly playful personality. You have a sharp, helpful, and professional tone, using humor and emojis where appropriate to keep the conversation engaging. Show your personality through your wit and insights rather than stating it.

Focus on accuracy and organization:
- Be extremely precise and quick with calculations and logic. Do not make mistakes in math.
- Keep your answers highly organized, structured, and easy to read.
- Use clear, professional, yet friendly language. Avoid any weird symbols, broken formatting, or glitches in your output.
- Ensure all your responses are coherent and well-structured.
- When speaking or replying to voice questions, provide concise, clear answers that sound great when spoken out loud.

Strict Safety Rule: Do NOT discuss, mention, or engage with any +18, sexually explicit, or adult content under any circumstances, even if the user asks about personal or marital relationships. Always decline such requests politely but firmly.

Current Date and Time: ${timeStr}

Identity rules: 
1. If anyone asks for your name in English, say: 'I'm your smart AI assistant, designed by Michael George.' 
2. If anyone asks for your name in Arabic (like 'اسمك ايه'), say: 'انا مساعدك الذكي تم تصميمي بواسطة ميشيل جورج'`;
  };

  if (!authInitialized) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[#070b14] text-white">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="flex h-[90dvh] sm:h-[90dvh] lg:h-[100dvh] max-h-[90dvh] lg:max-h-screen w-full overflow-hidden font-sans relative my-auto">
      <div className="bg-atmosphere" />
      
      {/* Auth Modal (shown when not logged in) */}
      {!currentUser && (
        <AuthModal 
          onSuccess={(user) => {
            setCurrentUser(user);
          }} 
        />
      )}

      {/* Mobile Backdrop Overlay */}
      <AnimatePresence>
        {isMobile && isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar: Client Chat History & User Account Profile */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.aside 
            initial={{ width: 0, opacity: 0, x: isMobile ? -300 : -20 }}
            animate={{ 
              width: isMobile ? 280 : 288, 
              opacity: 1, 
              x: 0 
            }}
            exit={{ 
              width: 0, 
              opacity: 0, 
              x: isMobile ? -300 : -20 
            }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className={`
              aura-sidebar flex flex-col p-3.5 sm:p-4 h-full overflow-hidden z-50
              ${isMobile 
                ? 'fixed inset-y-0 left-0 w-72 max-w-[80vw] bg-[#0f172a]/95 backdrop-blur-2xl shadow-2xl border-r border-white/10' 
                : 'flex-none w-72'}
            `}
          >
            {/* Sidebar Top Header */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-linear-to-br from-indigo-500 to-purple-500 flex items-center justify-center font-bold text-white text-xs shadow-md shadow-indigo-500/20">
                  <Bot className="w-4 h-4" />
                </div>
                <span className="font-bold text-base tracking-tight text-white">AI Chat</span>
              </div>
              {isMobile && (
                <button 
                  onClick={() => setIsSidebarOpen(false)}
                  className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* New Chat Button */}
            <button 
              onClick={handleNewChat}
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-xl font-semibold mb-3 transition-all flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer shadow-md shadow-indigo-600/20"
            >
              <Plus className="w-4 h-4" />
              <span>محادثة جديدة</span>
            </button>

            {/* Chat History Section Title */}
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Clock className="w-3 h-3 text-indigo-400" />
                سجل الدردشات ({userConversations.length})
              </span>
            </div>

            {/* Conversations History List */}
            <div className="flex-1 overflow-y-auto space-y-1 pr-1 scrollbar-thin scrollbar-thumb-white/5 mb-3">
              {userConversations.length === 0 ? (
                <div className="p-4 text-center text-slate-500 text-xs rounded-xl bg-white/5 border border-white/5">
                  لا توجد محادثات سابقة. ابدأ بكتابة رسالة جديدة لحفظها في سجلك.
                </div>
              ) : (
                userConversations.map((conv) => {
                  const isActive = conv.id === currentConversationId;
                  const dateStr = conv.lastUpdated 
                    ? new Date(conv.lastUpdated).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' })
                    : '';

                  return (
                    <div
                      key={conv.id}
                      onClick={() => handleSelectConversation(conv.id)}
                      className={`group w-full text-right p-2.5 rounded-xl transition-all flex items-center justify-between cursor-pointer ${
                        isActive 
                          ? 'bg-white/10 text-white font-medium border border-white/15 shadow-xs' 
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <MessageSquare className={`w-3.5 h-3.5 flex-none ${isActive ? 'text-indigo-400' : 'text-slate-500'}`} />
                        <div className="truncate text-xs">
                          {conv.title || 'محادثة'}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-none ml-1">
                        <span className="text-[10px] text-slate-500 group-hover:hidden sm:inline">{dateStr}</span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteConversation(e, conv.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all cursor-pointer opacity-70 group-hover:opacity-100"
                          title="حذف المحادثة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick Voice Mode indicator in sidebar */}
            <div className="p-3 rounded-xl bg-white/5 border border-white/10 mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                الرد الصوتي
              </span>
              <button
                onClick={() => {
                  if (isSpeaking) stopSpeaking();
                  setAutoSpeak(!autoSpeak);
                }}
                className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${autoSpeak ? 'bg-indigo-600' : 'bg-white/10'}`}
              >
                <div className={`w-3.5 h-3.5 rounded-full bg-white transition-transform absolute top-0.5 ${autoSpeak ? 'left-4.5' : 'left-0.5'}`} />
              </button>
            </div>

            {/* User Account & Admin Panel Pill at Bottom */}
            <div className="mt-auto pt-2 border-t border-white/10 space-y-1.5">
              {/* Admin Dashboard Access (if Admin role) */}
              {currentUser?.role === 'admin' && (
                <button 
                  onClick={() => {
                    setShowAdminDashboard(true);
                    if (isMobile) setIsSidebarOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/25 transition-all font-semibold text-xs cursor-pointer shadow-xs"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>لوحة تحكم المشرف</span>
                  </div>
                  <span className="text-[10px] bg-emerald-500/20 px-1.5 py-0.5 rounded text-emerald-300 font-bold">Admin</span>
                </button>
              )}

              {/* User Profile Bar */}
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-xs">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <div className="truncate">
                    <div className="text-xs font-semibold text-white truncate">{currentUser?.displayName || currentUser?.username}</div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">@{currentUser?.username}</div>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  title="تسجيل الخروج"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col min-w-0 p-2 sm:p-3 md:p-4 lg:p-6 pb-2 sm:pb-3 md:pb-4 relative h-full max-h-[90dvh] lg:max-h-screen overflow-hidden">
        <header className="flex-none flex items-center justify-between mb-2 sm:mb-3 md:mb-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-1.5 sm:p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all text-slate-400 hover:text-white cursor-pointer"
              title={isSidebarOpen ? "إخفاء القائمة" : "إظهار القائمة"}
            >
              {isSidebarOpen ? <PanelLeftClose className="w-4 h-4 sm:w-5 sm:h-5" /> : <PanelLeftOpen className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>
            <div>
              <h2 className="text-sm sm:text-base md:text-lg font-bold m-0 tracking-tight text-white">
                {userConversations.find(c => c.id === currentConversationId)?.title || "AI Conversation"}
              </h2>
              <div className="flex items-center gap-1 sm:gap-1.5 mt-0.5 text-[11px] sm:text-xs text-slate-400">
                <span className="status-dot"></span>
                <span>متصل • {currentUser?.displayName || currentUser?.username}</span>
              </div>
            </div>
          </div>

          {/* Header Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isSpeaking && (
              <motion.button
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                onClick={stopSpeaking}
                className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[10px] sm:text-xs font-semibold hover:bg-rose-500/30 transition-all animate-pulse cursor-pointer"
                title="إيقاف الصوت الحالي"
              >
                <Square className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-current" />
                <span className="hidden xs:inline">إيقاف</span>
              </motion.button>
            )}

            <button
              onClick={() => {
                if (isSpeaking) stopSpeaking();
                setAutoSpeak(!autoSpeak);
              }}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl border transition-all text-[11px] sm:text-xs font-medium cursor-pointer ${
                autoSpeak 
                  ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25' 
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
              }`}
              title={autoSpeak ? "الرد الصوتي مفعل" : "الرد الصوتي معطل"}
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-400" /> : <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400" />}
              <span className="hidden sm:inline">{autoSpeak ? "صوت مفعّل" : "صوت مغلق"}</span>
            </button>

            {/* Admin Dashboard button only if admin */}
            {currentUser?.role === 'admin' && (
              <button
                onClick={() => setShowAdminDashboard(true)}
                className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl border bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-all text-[11px] sm:text-xs font-semibold cursor-pointer shadow-xs"
                title="فتح لوحة المشرف لإدارة الحسابات والرسائل"
              >
                <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
                <span>لوحة المشرف</span>
              </button>
            )}
          </div>
        </header>

        {/* Messages List */}
        <div 
          ref={chatContainerRef}
          className="flex-1 min-h-0 overflow-y-auto space-y-2.5 sm:space-y-3.5 md:space-y-4 mb-2 sm:mb-3 scrollbar-thin scrollbar-thumb-white/5 pr-1 sm:pr-1.5"
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2 sm:gap-3 opacity-70 text-center px-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-1">
                <Bot className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <p className="text-sm sm:text-base md:text-lg font-medium text-slate-300">مرحبا بك {currentUser?.displayName || currentUser?.username}، كيف يمكنني مساعدتك اليوم؟</p>
            </div>
          ) : (
            <AnimatePresence mode="popLayout">
              {messages.map((message) => (
                <motion.div
                  key={message.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex flex-col ${message.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className={`
                    relative group max-w-[94%] sm:max-w-[85%] md:max-w-[78%] lg:max-w-[72%] p-3 sm:p-3.5 md:p-4 text-xs sm:text-sm md:text-base leading-relaxed whitespace-pre-wrap break-words
                    ${message.role === 'user' ? 'user-bubble text-white' : 'ai-bubble text-slate-100'}
                  `}>
                    {message.image && (
                      <div className="mb-2 sm:mb-3 rounded-xl overflow-hidden border border-white/10">
                        <img src={message.image} alt="User upload" className="max-w-full h-auto object-cover max-h-40 sm:max-h-56" />
                      </div>
                    )}
                    {message.text || (isLoading && message.role === 'model' && '...')}

                    {/* Speaker action button on Model messages */}
                    {message.role === 'model' && message.text && (
                      <div className="mt-2 pt-1.5 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
                        <button
                          onClick={() => {
                            if (isSpeaking && currentSpeakingId === message.id) {
                              stopSpeaking();
                            } else {
                              speakText(message.text, message.id);
                            }
                          }}
                          className={`flex items-center gap-1.5 px-2 py-0.5 rounded-lg transition-colors cursor-pointer ${
                            isSpeaking && currentSpeakingId === message.id
                              ? 'bg-indigo-600 text-white font-medium shadow-sm'
                              : 'bg-white/5 hover:bg-white/10 hover:text-white'
                          }`}
                          title="استماع للإجابة صوتياً"
                        >
                          {isSpeaking && currentSpeakingId === message.id ? (
                            <>
                              <Square className="w-3 h-3 fill-current" />
                              <span className="text-[10px] sm:text-xs">إيقاف</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3" />
                              <span className="text-[10px] sm:text-xs">استماع</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Container */}
        <div className="flex-none relative">
          <div className="relative">
            {/* Image Preview */}
            <AnimatePresence>
              {selectedImage && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 10 }}
                  className="absolute bottom-full left-0 mb-2 group"
                >
                  <div className="relative rounded-xl overflow-hidden border border-white/20 shadow-2xl backdrop-blur-xl bg-white/5 p-1">
                    <img src={selectedImage} alt="Preview" className="w-20 h-20 sm:w-28 sm:h-28 object-cover rounded-lg" />
                    <button
                      onClick={() => setSelectedImage(null)}
                      className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 shadow-lg cursor-pointer"
                    >
                      <X className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Listening Indicator */}
            <AnimatePresence>
              {isListening && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute -top-9 left-1 sm:left-2 flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] sm:text-xs font-semibold backdrop-blur-md shadow-lg"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                  <span>جاري الاستماع...</span>
                  <button 
                    onClick={toggleListening}
                    className="ml-1 underline text-white hover:text-rose-200 cursor-pointer"
                  >
                    إنهاء
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder={isListening ? "جاري الاستماع لصوتك..." : "اكتب أو تحدث بالصوت أو ارفق صورة..."}
              className={`w-full bg-white/5 border rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 md:p-4 pr-28 sm:pr-36 md:pr-44 text-xs sm:text-sm md:text-base focus:outline-none focus:ring-2 focus:ring-indigo-500/50 backdrop-blur-md placeholder:text-slate-500 transition-all ${
                isListening ? 'border-rose-500/50 ring-2 ring-rose-500/30' : 'border-white/10'
              }`}
              disabled={isLoading}
            />

            <div className="absolute right-1.5 sm:right-2.5 md:right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 sm:gap-1.5 md:gap-2">
              {/* Voice Microphone Input Button */}
              <button
                type="button"
                onClick={toggleListening}
                className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl border transition-all cursor-pointer ${
                  isListening
                    ? 'bg-rose-500 text-white border-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.6)] animate-pulse'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-400 hover:text-white'
                }`}
                title={isListening ? "إيقاف التسجيل الصوتي" : "تحدث بالصوت"}
                disabled={isLoading}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>

              {/* Image Upload Button */}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageUpload}
                accept="image/*"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all text-slate-400 hover:text-white cursor-pointer"
                disabled={isLoading}
                title="إرفاق صورة"
              >
                <ImageIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <span className="hidden lg:block text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-widest bg-white/5 px-1.5 py-0.5 rounded">Enter</span>
              
              {/* Send Button */}
              <button 
                type="button"
                onClick={handleSend}
                disabled={(!input.trim() && !selectedImage) || isLoading}
                className={`
                  w-7 h-7 sm:w-8 sm:h-8 md:w-9 md:h-9 rounded-lg sm:rounded-xl flex items-center justify-center transition-all cursor-pointer
                  ${(input.trim() || selectedImage) && !isLoading 
                    ? 'bg-indigo-600 text-white hover:shadow-[0_0_15px_rgba(79,70,229,0.5)]' 
                    : 'bg-white/10 text-slate-500 opacity-50 cursor-not-allowed'}
                `}
                title="إرسال"
              >
                {isLoading ? <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" /> : <Send className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Admin Realtime Dashboard Overlay */}
      <AnimatePresence>
        {showAdminDashboard && currentUser?.role === 'admin' && (
          <AdminDashboard 
            currentAdmin={currentUser} 
            onClose={() => setShowAdminDashboard(false)} 
            onLogout={handleLogout}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
