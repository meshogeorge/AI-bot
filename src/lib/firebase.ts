import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy, 
  limit, 
  serverTimestamp 
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const db = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

export interface AppUser {
  id: string;
  username: string;
  password: string;
  displayName: string;
  role: 'admin' | 'client';
  createdAt: number;
  lastLoginAt?: number;
}

export interface ChatConversation {
  id: string;
  userId: string;
  userName: string;
  title: string;
  lastMessage: string;
  lastRole?: 'user' | 'model';
  lastUpdated: number;
  createdAt: number;
  messageCount?: number;
}

export interface ChatMessage {
  id?: string;
  conversationId: string;
  userId: string;
  userName?: string;
  role: 'user' | 'model';
  text: string;
  image?: string | null;
  timestamp: number;
}

// ----------------------------------------------------
// Authentication & User Management
// ----------------------------------------------------

const CURRENT_USER_STORAGE_KEY = 'aura_chat_logged_user';

export function getStoredUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(CURRENT_USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user: AppUser | null) {
  if (user) {
    localStorage.setItem(CURRENT_USER_STORAGE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
  }
}

// Initialize default admin if not existing
export async function seedAdminIfNotExist(): Promise<void> {
  try {
    const adminDocRef = doc(db, 'users', 'admin');
    const snap = await getDoc(adminDocRef);
    if (!snap.exists()) {
      const defaultAdmin: AppUser = {
        id: 'admin',
        username: 'admin',
        password: 'admin123', // Default admin password (can be changed anytime in admin panel)
        displayName: 'المشرف العام (Admin)',
        role: 'admin',
        createdAt: Date.now()
      };
      await setDoc(adminDocRef, defaultAdmin);
    }
  } catch (err) {
    console.error('Error seeding admin account:', err);
  }
}

// Register new client user
export async function registerUser(username: string, password: string, displayName: string): Promise<{ success: boolean; user?: AppUser; error?: string }> {
  try {
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password.trim()) {
      return { success: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور' };
    }

    const userDocRef = doc(db, 'users', cleanUsername);
    const existing = await getDoc(userDocRef);
    if (existing.exists()) {
      return { success: false, error: 'اسم المستخدم مسجل بالفعل، يرجى اختيار اسم آخر أو تسجيل الدخول' };
    }

    const newUser: AppUser = {
      id: cleanUsername,
      username: cleanUsername,
      password: password.trim(),
      displayName: displayName.trim() || cleanUsername,
      role: 'client',
      createdAt: Date.now(),
      lastLoginAt: Date.now()
    };

    await setDoc(userDocRef, newUser);
    setStoredUser(newUser);
    return { success: true, user: newUser };
  } catch (err: any) {
    console.error('Register error:', err);
    return { success: false, error: err.message || 'فشل إنشاء الحساب' };
  }
}

// Login user
export async function loginUser(username: string, password: string): Promise<{ success: boolean; user?: AppUser; error?: string }> {
  try {
    const cleanUsername = username.trim().toLowerCase();
    
    // Check for admin seed
    if (cleanUsername === 'admin') {
      await seedAdminIfNotExist();
    }

    const userDocRef = doc(db, 'users', cleanUsername);
    const snap = await getDoc(userDocRef);
    
    if (!snap.exists()) {
      return { success: false, error: 'اسم المستخدم غير موجود' };
    }

    const user = snap.data() as AppUser;
    if (user.password !== password.trim()) {
      return { success: false, error: 'كلمة المرور غير صحيحة' };
    }

    // Update last login
    const updatedUser = { ...user, lastLoginAt: Date.now() };
    await updateDoc(userDocRef, { lastLoginAt: Date.now() });

    setStoredUser(updatedUser);
    return { success: true, user: updatedUser };
  } catch (err: any) {
    console.error('Login error:', err);
    return { success: false, error: err.message || 'فشل تسجيل الدخول' };
  }
}

// Admin: Update user's password or info
export async function adminUpdateUserPassword(userId: string, newPassword: string, newDisplayName?: string): Promise<{ success: boolean; error?: string }> {
  try {
    const userDocRef = doc(db, 'users', userId);
    const updateData: any = { password: newPassword.trim() };
    if (newDisplayName) {
      updateData.displayName = newDisplayName.trim();
    }
    await updateDoc(userDocRef, updateData);
    return { success: true };
  } catch (err: any) {
    console.error('Admin update user error:', err);
    return { success: false, error: err.message };
  }
}

// Admin: Create custom user
export async function adminCreateUser(userData: Omit<AppUser, 'createdAt'>): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanUsername = userData.username.trim().toLowerCase();
    const userDocRef = doc(db, 'users', cleanUsername);
    const existing = await getDoc(userDocRef);
    if (existing.exists()) {
      return { success: false, error: 'اسم المستخدم مسجل مسبقاً' };
    }

    const newUser: AppUser = {
      ...userData,
      id: cleanUsername,
      username: cleanUsername,
      createdAt: Date.now()
    };
    await setDoc(userDocRef, newUser);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// Admin: Delete user and their chats
export async function adminDeleteUser(userId: string): Promise<boolean> {
  try {
    // 1. Delete user document
    await deleteDoc(doc(db, 'users', userId));

    // 2. Delete all user conversations
    const convQuery = query(collection(db, 'conversations'), where('userId', '==', userId));
    const convSnap = await getDocs(convQuery);
    const convDeletePromises = convSnap.docs.map(cDoc => deleteDoc(doc(db, 'conversations', cDoc.id)));
    await Promise.all(convDeletePromises);

    // 3. Delete all user messages
    const msgQuery = query(collection(db, 'messages'), where('userId', '==', userId));
    const msgSnap = await getDocs(msgQuery);
    const msgDeletePromises = msgSnap.docs.map(mDoc => deleteDoc(doc(db, 'messages', mDoc.id)));
    await Promise.all(msgDeletePromises);

    return true;
  } catch (err) {
    console.error('Delete user error:', err);
    return false;
  }
}

// Admin: Subscribe to all users list in real-time
export function subscribeToAllUsers(onUpdate: (users: AppUser[]) => void) {
  const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
  return onSnapshot(q, (snapshot) => {
    const users: AppUser[] = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as AppUser[];
    onUpdate(users);
  }, (err) => console.error('Error subscribing to users:', err));
}

// ----------------------------------------------------
// Conversations & Messages (Client & Admin)
// ----------------------------------------------------

// Create a new conversation thread for a client
export async function createConversation(user: AppUser, initialTitle: string = 'محادثة جديدة'): Promise<ChatConversation> {
  const conversationId = 'conv_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  const newConv: ChatConversation = {
    id: conversationId,
    userId: user.id,
    userName: user.displayName || user.username,
    title: initialTitle,
    lastMessage: '',
    createdAt: Date.now(),
    lastUpdated: Date.now(),
    messageCount: 0
  };

  await setDoc(doc(db, 'conversations', conversationId), newConv);
  return newConv;
}

// Subscribe to a client's conversations list (History)
export function subscribeToUserConversations(userId: string, onUpdate: (convs: ChatConversation[]) => void) {
  const q = query(
    collection(db, 'conversations'),
    where('userId', '==', userId),
    orderBy('lastUpdated', 'desc'),
    limit(50)
  );

  return onSnapshot(q, (snapshot) => {
    const convs = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as ChatConversation[];
    onUpdate(convs);
  }, (err) => console.error('User convs error:', err));
}

// Delete conversation and all its messages
export async function deleteConversation(conversationId: string): Promise<void> {
  try {
    // 1. Delete conversation document
    await deleteDoc(doc(db, 'conversations', conversationId));

    // 2. Delete all messages related to this conversation
    const messagesQuery = query(collection(db, 'messages'), where('conversationId', '==', conversationId));
    const messagesSnapshot = await getDocs(messagesQuery);
    const deletePromises = messagesSnapshot.docs.map(mDoc => deleteDoc(doc(db, 'messages', mDoc.id)));
    await Promise.all(deletePromises);
  } catch (err) {
    console.error('Delete conversation error:', err);
  }
}

// Save message and update conversation title & snippet
export async function saveMessage(
  conversationId: string,
  user: AppUser,
  role: 'user' | 'model',
  text: string,
  image?: string | null,
  currentConvTitle?: string
) {
  try {
    const timestamp = Date.now();

    // 1. Add message
    await addDoc(collection(db, 'messages'), {
      conversationId,
      userId: user.id,
      userName: user.displayName || user.username,
      role,
      text: text.slice(0, 15000),
      image: image ? image.slice(0, 500000) : null,
      timestamp,
      createdAt: serverTimestamp()
    });

    // 2. Update conversation info
    const convRef = doc(db, 'conversations', conversationId);
    const updatePayload: any = {
      lastMessage: text.slice(0, 120) || (image ? '📷 أرسل صورة' : ''),
      lastRole: role,
      lastUpdated: timestamp,
      userName: user.displayName || user.username
    };

    // Auto title from first user message if title is still default
    if (role === 'user' && (!currentConvTitle || currentConvTitle === 'محادثة جديدة')) {
      const generatedTitle = text.trim().slice(0, 30) || (image ? 'تحليل صورة' : 'محادثة جديدة');
      updatePayload.title = generatedTitle;
    }

    await setDoc(convRef, updatePayload, { merge: true });
  } catch (err) {
    console.error('Save message error:', err);
  }
}

// Subscribe to messages of a specific conversation
export function subscribeToConversationMessages(conversationId: string, onUpdate: (messages: ChatMessage[]) => void) {
  const q = query(
    collection(db, 'messages'),
    where('conversationId', '==', conversationId),
    orderBy('timestamp', 'asc'),
    limit(200)
  );

  return onSnapshot(q, (snapshot) => {
    const msgs = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as ChatMessage[];
    onUpdate(msgs);
  }, (err) => console.error('Messages sub error:', err));
}

// Admin: Subscribe to ALL conversations across all clients
export function subscribeToAllConversations(onUpdate: (convs: ChatConversation[]) => void) {
  const q = query(
    collection(db, 'conversations'),
    orderBy('lastUpdated', 'desc'),
    limit(100)
  );

  return onSnapshot(q, (snapshot) => {
    const convs = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as ChatConversation[];
    onUpdate(convs);
  }, (err) => console.error('All convs sub error:', err));
}

// Admin: Subscribe to live messages stream from all users
export function subscribeToAdminLiveMessages(onUpdate: (messages: ChatMessage[]) => void) {
  const q = query(
    collection(db, 'messages'),
    orderBy('timestamp', 'desc'),
    limit(100)
  );

  return onSnapshot(q, (snapshot) => {
    const msgs = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as ChatMessage[];
    onUpdate(msgs);
  }, (err) => console.error('Admin live messages error:', err));
}
