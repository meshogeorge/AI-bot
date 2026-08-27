import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Users, 
  MessageSquare, 
  Radio, 
  ArrowLeft, 
  Search, 
  KeyRound, 
  Edit3, 
  Trash2, 
  Plus, 
  CheckCircle2, 
  Volume2, 
  VolumeX, 
  Sparkles, 
  User, 
  Lock, 
  Eye, 
  EyeOff, 
  X, 
  Save, 
  UserPlus, 
  Clock, 
  AlertTriangle 
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  subscribeToAllUsers, 
  subscribeToAllConversations, 
  subscribeToAdminLiveMessages, 
  adminUpdateUserPassword, 
  adminCreateUser, 
  adminDeleteUser, 
  deleteConversation,
  AppUser, 
  ChatConversation, 
  ChatMessage 
} from '../lib/firebase';

interface AdminDashboardProps {
  currentAdmin: AppUser;
  onClose: () => void;
  onLogout: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentAdmin, onClose, onLogout }) => {
  const [activeTab, setActiveTab] = useState<'users' | 'conversations' | 'live_feed'>('users');
  
  // Data states
  const [users, setUsers] = useState<AppUser[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  
  // Selection & Filters
  const [userSearch, setUserSearch] = useState('');
  const [convSearch, setConvSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  
  // Modals & Editing
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [showPasswordMap, setShowPasswordMap] = useState<Record<string, boolean>>({});
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [userToDelete, setUserToDelete] = useState<AppUser | null>(null);
  const [convToDelete, setConvToDelete] = useState<ChatConversation | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [createForm, setCreateForm] = useState({ username: '', password: '', displayName: '', role: 'client' as 'client' | 'admin' });
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);

  // Audio Alerts
  const [playNotificationSound, setPlayNotificationSound] = useState(true);
  const [lastMsgCount, setLastMsgCount] = useState(0);

  // Subscribe to Firestore Realtime Data
  useEffect(() => {
    const unsubUsers = subscribeToAllUsers((data) => {
      setUsers(data);
    });

    const unsubConvs = subscribeToAllConversations((data) => {
      setConversations(data);
      if (!selectedConvId && data.length > 0) {
        setSelectedConvId(data[0].id);
      }
    });

    const unsubMessages = subscribeToAdminLiveMessages((data) => {
      if (lastMsgCount > 0 && data.length > lastMsgCount) {
        const latest = data[0];
        if (latest?.role === 'user' && playNotificationSound) {
          try {
            const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.setValueAtTime(520, ctx.currentTime);
            osc.frequency.setValueAtTime(800, ctx.currentTime + 0.08);
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
            osc.start();
            osc.stop(ctx.currentTime + 0.25);
          } catch (e) {
            console.error(e);
          }
        }
      }
      setLastMsgCount(data.length);
      setLiveMessages(data);
    });

    return () => {
      unsubUsers();
      unsubConvs();
      unsubMessages();
    };
  }, [playNotificationSound, lastMsgCount, selectedConvId]);

  // Flash message helper
  const flashSuccess = (msg: string) => {
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(null), 3000);
  };

  // Admin: Save updated password
  const handleSaveUserPassword = async () => {
    if (!editingUser) return;
    if (!newPassword.trim()) {
      setActionErrorMsg('يرجى كتابة كلمة مرور صالحة');
      return;
    }

    const res = await adminUpdateUserPassword(editingUser.id, newPassword, newDisplayName);
    if (res.success) {
      flashSuccess(`تم تحديث كلمة المرور وبيانات ${editingUser.displayName || editingUser.username} بنجاح`);
      setEditingUser(null);
      setNewPassword('');
      setNewDisplayName('');
    } else {
      setActionErrorMsg(res.error || 'فشل التعديل');
    }
  };

  // Admin: Create new user
  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.username.trim() || !createForm.password.trim()) {
      setActionErrorMsg('يرجى ملء كافة الحقول');
      return;
    }

    const res = await adminCreateUser({
      id: createForm.username.trim().toLowerCase(),
      username: createForm.username.trim().toLowerCase(),
      password: createForm.password.trim(),
      displayName: createForm.displayName.trim() || createForm.username.trim(),
      role: createForm.role
    });

    if (res.success) {
      flashSuccess(`تم إنشاء الحساب ${createForm.username} بنجاح`);
      setShowAddUserModal(false);
      setCreateForm({ username: '', password: '', displayName: '', role: 'client' });
    } else {
      setActionErrorMsg(res.error || 'فشل إنشاء الحساب');
    }
  };

  // Admin: Delete user
  const handleDeleteUser = (user: AppUser) => {
    if (user.username === 'admin' || user.role === 'admin') {
      setActionErrorMsg('لا يمكن حذف حساب المشرف الرئيسي');
      setTimeout(() => setActionErrorMsg(null), 3000);
      return;
    }
    setUserToDelete(user);
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    const target = userToDelete;
    
    // Optimistic UI removal
    setUsers(prev => prev.filter(u => u.id !== target.id));
    setConversations(prev => prev.filter(c => c.userId !== target.id));
    if (selectedUserId === target.id) {
      setSelectedUserId(null);
    }
    
    const ok = await adminDeleteUser(target.id);
    setIsDeleting(false);
    setUserToDelete(null);
    
    if (ok) {
      flashSuccess(`تم حذف حساب ${target.displayName || target.username} وجميع بياناته بنجاح`);
    } else {
      setActionErrorMsg('حدث خطأ أثناء حذف الحساب');
      setTimeout(() => setActionErrorMsg(null), 3000);
    }
  };

  const handleConfirmDeleteConv = async () => {
    if (!convToDelete) return;
    setIsDeleting(true);
    const target = convToDelete;
    
    // Optimistic UI removal
    setConversations(prev => prev.filter(c => c.id !== target.id));
    if (selectedConvId === target.id) {
      setSelectedConvId(null);
    }

    await deleteConversation(target.id);
    setIsDeleting(false);
    setConvToDelete(null);
    flashSuccess(`تم حذف محادثة "${target.title}" بنجاح`);
  };

  // Filtered lists
  const filteredUsers = users.filter(u => 
    u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.displayName?.toLowerCase().includes(userSearch.toLowerCase())
  );

  const filteredConversations = conversations.filter(c => {
    const matchSearch = c.userName?.toLowerCase().includes(convSearch.toLowerCase()) ||
      c.title?.toLowerCase().includes(convSearch.toLowerCase()) ||
      c.lastMessage?.toLowerCase().includes(convSearch.toLowerCase());
    const matchUser = selectedUserId ? c.userId === selectedUserId : true;
    return matchSearch && matchUser;
  });

  const selectedConv = conversations.find(c => c.id === selectedConvId);
  const selectedConvMessages = liveMessages
    .filter(m => m.conversationId === selectedConvId)
    .sort((a, b) => a.timestamp - b.timestamp);

  const togglePasswordVisibility = (userId: string) => {
    setShowPasswordMap(prev => ({ ...prev, [userId]: !prev[userId] }));
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-[#070b14] text-slate-100 flex flex-col overflow-hidden font-sans"
    >
      {/* Top Navbar */}
      <header className="flex-none px-3 sm:px-6 py-2.5 sm:py-3 bg-slate-900/95 border-b border-white/10 backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center justify-between w-full sm:w-auto">
          <div className="flex items-center gap-2 sm:gap-3">
            <button 
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-xs">العودة</span>
            </button>
            
            <div className="h-4 w-px bg-white/10 mx-0.5" />

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="text-xs sm:text-base font-bold tracking-tight m-0">لوحة المشرف</h1>
                  <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[9px] sm:text-[10px] text-emerald-400 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    مباشر
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:hidden">
            <button
              onClick={() => setPlayNotificationSound(!playNotificationSound)}
              className={`p-1.5 rounded-xl border transition-all text-xs font-medium cursor-pointer ${
                playNotificationSound 
                  ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300' 
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
              title={playNotificationSound ? "صوت التنبيه مفعل" : "صوت التنبيه مغلق"}
            >
              {playNotificationSound ? <Volume2 className="w-4 h-4 text-indigo-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
          <div className="flex bg-white/5 p-1 rounded-xl border border-white/10 text-xs w-full sm:w-auto justify-between sm:justify-start gap-1">
            <button
              onClick={() => setActiveTab('users')}
              className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer font-semibold flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs ${
                activeTab === 'users' 
                  ? 'bg-emerald-600 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>العملاء ({users.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('conversations')}
              className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer font-semibold flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs ${
                activeTab === 'conversations' 
                  ? 'bg-indigo-600 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>المحادثات ({conversations.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('live_feed')}
              className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer font-semibold flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs ${
                activeTab === 'live_feed' 
                  ? 'bg-purple-600 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
              <span>البث الحي</span>
            </button>
          </div>

          <button
            onClick={() => setPlayNotificationSound(!playNotificationSound)}
            className={`hidden sm:flex p-2 rounded-xl border transition-all text-xs font-medium cursor-pointer items-center gap-1.5 ${
              playNotificationSound 
                ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300' 
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
            title={playNotificationSound ? "صوت التنبيه مفعل" : "صوت التنبيه مغلق"}
          >
            {playNotificationSound ? <Volume2 className="w-4 h-4 text-indigo-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            <span className="hidden lg:inline text-xs">تنبيه صوتي</span>
          </button>
        </div>
      </header>

      {/* Notifications Alert Banner */}
      {actionSuccessMsg && (
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-emerald-600/90 text-white text-xs py-2 px-4 text-center flex items-center justify-center gap-2 font-medium"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{actionSuccessMsg}</span>
        </motion.div>
      )}

      {actionErrorMsg && (
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-rose-600/90 text-white text-xs py-2 px-4 text-center flex items-center justify-center gap-2 font-medium"
        >
          <AlertTriangle className="w-4 h-4" />
          <span>{actionErrorMsg}</span>
          <button onClick={() => setActionErrorMsg(null)} className="underline mr-2">إغلاق</button>
        </motion.div>
      )}

      {/* Tab 1: Users & Password Management */}
      {activeTab === 'users' && (
        <div className="flex-1 flex flex-col min-h-0 p-4 sm:p-6 overflow-hidden">
          {/* Action & Search Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-4">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="بحث عن عميل أو اسم مستخدم..."
                className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              onClick={() => setShowAddUserModal(true)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20 transition-all"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة حساب عميل جديد</span>
            </button>
          </div>

          {/* Users Table / Mobile Cards */}
          <div className="flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/50 backdrop-blur-md">
            {/* Mobile Cards (shown on small screens) */}
            <div className="block md:hidden divide-y divide-white/5">
              {filteredUsers.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  لا يوجد مستخدمون مطابقون للبحث.
                </div>
              ) : (
                filteredUsers.map((user) => {
                  const isPasswordShown = showPasswordMap[user.id];
                  const isAdmin = user.role === 'admin';

                  return (
                    <div key={user.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs ${
                            isAdmin ? 'bg-emerald-500/20 text-emerald-300' : 'bg-indigo-500/20 text-indigo-300'
                          }`}>
                            {isAdmin ? <ShieldCheck className="w-4 h-4" /> : <User className="w-4 h-4" />}
                          </div>
                          <div>
                            <div className="font-semibold text-xs text-slate-100">{user.displayName || user.username}</div>
                            <div className="text-[10px] text-slate-400 font-mono">@{user.username}</div>
                          </div>
                        </div>

                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isAdmin 
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                            : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                        }`}>
                          {isAdmin ? 'مشرف' : 'عميل'}
                        </span>
                      </div>

                      {/* Password pill on Mobile */}
                      <div className="flex items-center justify-between bg-white/5 p-2 rounded-xl border border-white/5 text-xs">
                        <div className="flex items-center gap-1.5 font-mono">
                          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                          <span className="text-amber-200 text-xs font-semibold">
                            {isPasswordShown ? user.password : '••••••••'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePasswordVisibility(user.id)}
                          className="text-slate-400 hover:text-white p-1"
                        >
                          {isPasswordShown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      {/* Actions on Mobile */}
                      <div className="flex items-center justify-between gap-1.5 pt-1">
                        <button
                          onClick={() => {
                            setEditingUser(user);
                            setNewPassword(user.password || '');
                            setNewDisplayName(user.displayName || user.username);
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold flex items-center justify-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تعديل الباسورد</span>
                        </button>

                        <button
                          onClick={() => {
                            setSelectedUserId(user.id);
                            setActiveTab('conversations');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1"
                          title="مشاهدة المحادثات"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>المحادثات</span>
                        </button>

                        {!isAdmin && (
                          <button
                            onClick={() => handleDeleteUser(user)}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-400 hover:text-white transition-all"
                            title="حذف العميل"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop / Tablet Table */}
            <table className="hidden md:table w-full text-right text-xs sm:text-sm">
              <thead className="sticky top-0 bg-slate-900 border-b border-white/10 text-slate-400 font-semibold">
                <tr>
                  <th className="p-3.5">العميل / الاسم</th>
                  <th className="p-3.5">اسم المستخدم</th>
                  <th className="p-3.5">كلمة المرور (Password)</th>
                  <th className="p-3.5">الرتبة</th>
                  <th className="p-3.5">تاريخ الإنشاء</th>
                  <th className="p-3.5 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      لا يوجد مستخدمون مطابقون للبحث.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => {
                    const isPasswordShown = showPasswordMap[user.id];
                    const isAdmin = user.role === 'admin';

                    return (
                      <tr key={user.id} className="hover:bg-white/5 transition-colors">
                        <td className="p-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs ${
                              isAdmin ? 'bg-emerald-500/20 text-emerald-300' : 'bg-indigo-500/20 text-indigo-300'
                            }`}>
                              {isAdmin ? <ShieldCheck className="w-4 h-4" /> : <User className="w-4 h-4" />}
                            </div>
                            <span className="font-semibold text-slate-200">
                              {user.displayName || user.username}
                            </span>
                          </div>
                        </td>

                        <td className="p-3.5 font-mono text-xs text-slate-300">
                          {user.username}
                        </td>

                        <td className="p-3.5">
                          <div className="flex items-center gap-2 font-mono bg-white/5 px-2.5 py-1 rounded-lg border border-white/5 w-fit">
                            <KeyRound className="w-3.5 h-3.5 text-amber-400 flex-none" />
                            <span className="text-xs text-amber-200">
                              {isPasswordShown ? user.password : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => togglePasswordVisibility(user.id)}
                              className="text-slate-400 hover:text-white p-0.5 cursor-pointer ml-1"
                              title={isPasswordShown ? "إخفاء" : "إظهار"}
                            >
                              {isPasswordShown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>

                        <td className="p-3.5">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            isAdmin 
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                              : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                          }`}>
                            {isAdmin ? 'مشرف (Admin)' : 'عميل (Client)'}
                          </span>
                        </td>

                        <td className="p-3.5 text-xs text-slate-400">
                          {user.createdAt ? new Date(user.createdAt).toLocaleDateString('ar-EG') : '—'}
                        </td>

                        <td className="p-3.5">
                          <div className="flex items-center justify-center gap-2">
                            {/* Change password button */}
                            <button
                              onClick={() => {
                                setEditingUser(user);
                                setNewPassword(user.password || '');
                                setNewDisplayName(user.displayName || user.username);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 transition-all text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              title="تعديل كلمة المرور أو الاسم"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>تعديل الباسورد</span>
                            </button>

                            {/* View User Chats */}
                            <button
                              onClick={() => {
                                setSelectedUserId(user.id);
                                setActiveTab('conversations');
                              }}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
                              title="مشاهدة محادثات هذا العميل"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>

                            {/* Delete User */}
                            {!isAdmin && (
                              <button
                                onClick={() => handleDeleteUser(user)}
                                className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-400 hover:text-white transition-all cursor-pointer"
                                title="حذف العميل"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Client Conversations History */}
      {activeTab === 'conversations' && (
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {/* Conversations Sidebar List */}
          <div className={`
            w-full md:w-80 lg:w-96 flex-none border-r border-white/10 flex flex-col bg-slate-900/40
            ${selectedConvId ? 'hidden md:flex' : 'flex'}
          `}>
            {/* Search & Filter */}
            <div className="p-3 border-b border-white/10 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="بحث في سجل المحادثات..."
                  className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {selectedUserId && (
                <div className="flex items-center justify-between bg-indigo-500/15 border border-indigo-500/30 px-2.5 py-1 rounded-lg text-xs text-indigo-200">
                  <span>تصفية بحسب العميل: <b>{selectedUserId}</b></span>
                  <button onClick={() => setSelectedUserId(null)} className="text-indigo-400 hover:text-white font-bold">
                    إلغاء التصفية
                  </button>
                </div>
              )}
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto divide-y divide-white/5 scrollbar-thin">
              {filteredConversations.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  لا توجد محادثات مسجلة بعد.
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isSelected = conv.id === selectedConvId;
                  const dateStr = conv.lastUpdated 
                    ? new Date(conv.lastUpdated).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
                    : '';

                  return (
                    <button
                      key={conv.id}
                      onClick={() => setSelectedConvId(conv.id)}
                      className={`w-full text-right p-3.5 transition-all flex flex-col gap-1.5 cursor-pointer ${
                        isSelected 
                          ? 'bg-indigo-600/20 md:border-r-2 md:border-r-indigo-500' 
                          : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-xs">
                            <User className="w-3.5 h-3.5" />
                          </div>
                          <span className="font-semibold text-xs text-slate-200 truncate max-w-[130px]">
                            {conv.userName || conv.userId}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400">{dateStr}</span>
                      </div>

                      <div className="text-xs font-medium text-slate-200 truncate">
                        {conv.title || 'محادثة'}
                      </div>

                      <p className="text-xs text-slate-400 line-clamp-2 text-right m-0">
                        {conv.lastRole === 'user' ? '👤 ' : '🤖 '}
                        {conv.lastMessage || 'بدء محادثة'}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Conversation Detail Messages View */}
          <div className={`
            flex-1 flex flex-col min-w-0 bg-[#070b14] overflow-hidden
            ${!selectedConvId ? 'hidden md:flex' : 'flex'}
          `}>
            {selectedConv ? (
              <>
                {/* Header */}
                <div className="p-3 sm:p-3.5 border-b border-white/10 bg-slate-900/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    {/* Back to conversations list on mobile */}
                    <button
                      onClick={() => setSelectedConvId(null)}
                      className="md:hidden p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
                      title="العودة للقائمة"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-600/20 text-indigo-300 flex items-center justify-center font-bold flex-none">
                      <User className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <h2 className="font-bold text-xs sm:text-sm text-slate-100 m-0 truncate">
                          {selectedConv.userName} - {selectedConv.title}
                        </h2>
                      </div>
                      <p className="text-[10px] sm:text-[11px] text-slate-400 m-0 truncate">
                        {new Date(selectedConv.createdAt).toLocaleDateString('ar-EG')} • {new Date(selectedConv.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-none">
                    <button
                      onClick={() => setConvToDelete(selectedConv)}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
                      title="حذف المحادثة بالكامل"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">حذف المحادثة</span>
                    </button>
                  </div>
                </div>

                {/* Messages List */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 scrollbar-thin">
                  {selectedConvMessages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                      لا توجد رسائل مسجلة لهذه المحادثة.
                    </div>
                  ) : (
                    selectedConvMessages.map((msg, index) => {
                      const isUser = msg.role === 'user';
                      const time = new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

                      return (
                        <div 
                          key={msg.id || index}
                          className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-400">
                            <span>{isUser ? `👤 ${msg.userName || 'العميل'}` : '🤖 الذكاء الاصطناعي'}</span>
                            <span>•</span>
                            <span>{time}</span>
                          </div>

                          <div className={`
                            max-w-[85%] sm:max-w-[75%] p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words
                            ${isUser 
                              ? 'bg-indigo-600 text-white rounded-br-none shadow-md shadow-indigo-600/10' 
                              : 'bg-slate-800/90 text-slate-200 border border-white/10 rounded-bl-none'}
                          `}>
                            {msg.image && (
                              <div className="mb-3 rounded-xl overflow-hidden border border-white/15">
                                <img src={msg.image} alt="User upload" className="max-w-full h-auto object-cover max-h-60" />
                              </div>
                            )}
                            {msg.text}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs p-6 text-center">
                <MessageSquare className="w-10 h-10 text-slate-600 mb-2" />
                <p>اختر محادثة من القائمة لاستعراض تفاصيلها كاملة</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Live Feed */}
      {activeTab === 'live_feed' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-[#070b14]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Radio className="w-4 h-4 text-rose-500 animate-pulse" />
              سجل الرسائل الحية الواردة لحظة بلحظة
            </h2>
            <span className="text-xs text-slate-400">{liveMessages.length} رسالة مسجلة</span>
          </div>

          {liveMessages.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              في انتظار رسائل جديدة من المستخدمين...
            </div>
          ) : (
            liveMessages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const time = new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

              return (
                <div 
                  key={msg.id || idx}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isUser 
                      ? 'bg-indigo-950/40 border-indigo-500/30' 
                      : 'bg-slate-900/60 border-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        isUser ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300'
                      }`}>
                        {isUser ? 'رسالة عميل' : 'رد الذكاء الاصطناعي'}
                      </span>
                      <span className="font-semibold text-slate-300">{msg.userName || msg.userId}</span>
                    </div>
                    <span className="text-[10px] text-slate-400">{time}</span>
                  </div>

                  {msg.image && (
                    <div className="mb-2 rounded-lg overflow-hidden border border-white/10 w-24 h-24">
                      <img src={msg.image} alt="User upload" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <p className="text-xs text-slate-200 m-0 leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Edit Password Modal */}
      <AnimatePresence>
        {editingUser && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0f172a] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-indigo-400" />
                  <h3 className="font-bold text-base text-white">تعديل كلمة مرور العميل</h3>
                </div>
                <button onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-white p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs space-y-1">
                <div className="text-slate-400">اسم المستخدم: <b className="text-white font-mono">{editingUser.username}</b></div>
                <div className="text-slate-400">الرتبة: <b className="text-indigo-300">{editingUser.role === 'admin' ? 'مشرف' : 'عميل'}</b></div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">الاسم المعروض (Display Name)</label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">كلمة المرور الجديدة (New Password)</label>
                <input
                  type="text"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="اكتب كلمة المرور الجديدة..."
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSaveUserPassword}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-indigo-600/20"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ التعديلات</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add User Modal */}
      <AnimatePresence>
        {showAddUserModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0f172a] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-emerald-400" />
                  <h3 className="font-bold text-base text-white">إضافة حساب عميل جديد</h3>
                </div>
                <button onClick={() => setShowAddUserModal(false)} className="text-slate-400 hover:text-white p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateUserSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">الاسم / اللقب</label>
                  <input
                    type="text"
                    value={createForm.displayName}
                    onChange={(e) => setCreateForm({ ...createForm, displayName: e.target.value })}
                    placeholder="مثال: محمد سعيد"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">اسم المستخدم (Username)</label>
                  <input
                    type="text"
                    required
                    value={createForm.username}
                    onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                    placeholder="أدخل اسم المستخدم بالإنجليزية..."
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">كلمة المرور (Password)</label>
                  <input
                    type="text"
                    required
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    placeholder="أدخل كلمة المرور..."
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">نوع الحساب</label>
                  <select
                    value={createForm.role}
                    onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as any })}
                    className="w-full bg-[#1e293b] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="client">عميل (Client)</option>
                    <option value="admin">مشرف (Admin)</option>
                  </select>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-600/20"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>إنشاء الحساب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddUserModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirm Delete User Modal */}
      <AnimatePresence>
        {userToDelete && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-[#0f172a] border border-rose-500/30 rounded-3xl p-6 shadow-2xl space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h3 className="font-bold text-base text-white">حذف حساب العميل</h3>
                <p className="text-xs text-slate-300">
                  هل أنت متأكد من رغبتك في حذف حساب <span className="font-bold text-rose-300">"{userToDelete.displayName || userToDelete.username}"</span> نهائياً؟
                </p>
                <p className="text-[11px] text-rose-400/80 bg-rose-500/10 p-2 rounded-xl border border-rose-500/20">
                  ⚠️ سيتم مسح الحساب وجميع محادثاته ورسائله وسجلاته من النظام بالكامل.
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDeleteUser}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/30"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isDeleting ? 'جاري الحذف...' : 'نعم، حذف الحساب'}</span>
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setUserToDelete(null)}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirm Delete Conversation Modal */}
      <AnimatePresence>
        {convToDelete && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-[#0f172a] border border-rose-500/30 rounded-3xl p-6 shadow-2xl space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h3 className="font-bold text-base text-white">حذف المحادثة</h3>
                <p className="text-xs text-slate-300">
                  هل أنت متأكد من رغبتك في حذف محادثة <span className="font-bold text-rose-300">"{convToDelete.title}"</span> الخاصة بالعميل {convToDelete.userName}؟
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDeleteConv}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/30"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isDeleting ? 'جاري الحذف...' : 'نعم، حذف المحادثة'}</span>
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConvToDelete(null)}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
