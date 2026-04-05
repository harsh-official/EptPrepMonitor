// Auth utility for EPT Preparation Monitor
import {
  auth, db, googleProvider,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, signInWithPopup,
  doc, getDoc, setDoc
} from '../firebase-config.js';
import { router } from '../router.js';
import { showToast } from './ui.js';

// Current user state
let currentUser = null;
let currentUserData = null;

export function getCurrentUser() {
  return currentUser;
}

export function getCurrentUserData() {
  return currentUserData;
}

export function setCurrentUserData(data) {
  currentUserData = data;
}

// Listen for auth state changes
export function initAuth() {
  return new Promise((resolve) => {
    onAuthStateChanged(auth, async (user) => {
      if (user) {
        currentUser = user;
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists()) {
            currentUserData = { id: user.uid, ...userDoc.data() };
          } else {
            // Create default user profile if none exists
            const defaultProfile = {
              name: user.displayName || user.email.split('@')[0],
              email: user.email,
              role: 'student',
              rollNo: '',
              enrollmentNo: '',
              createdAt: new Date().toISOString(),
              settings: {
                dailyStudyHours: 6,
                theme: 'dark',
                revisionReminder: true,
                dailyReminder: true,
                reminderTime: '08:00',
                streakAlert: true,
                weeklyReport: true
              },
              streak: {
                current: 0,
                longest: 0,
                lastActive: null
              }
            };
            await setDoc(doc(db, 'users', user.uid), defaultProfile);
            currentUserData = { id: user.uid, ...defaultProfile };
          }
        } catch (err) {
          console.error('Error loading user data:', err);
          // Use demo data if Firebase fails
          currentUserData = getDemoUserData(user);
        }
        resolve(user);
      } else {
        currentUser = null;
        currentUserData = null;
        resolve(null);
      }
    });
  });
}

// Login with email/password
export async function loginWithEmail(email, password) {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return { success: true, user: cred.user };
  } catch (error) {
    return { success: false, error: getAuthErrorMessage(error.code) };
  }
}

// Register with email/password
export async function registerWithEmail(email, password, name, role) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const profile = {
      name,
      email,
      role,
      rollNo: '',
      enrollmentNo: '',
      createdAt: new Date().toISOString(),
      settings: {
        dailyStudyHours: 6,
        theme: 'dark',
        revisionReminder: true,
        dailyReminder: true,
        reminderTime: '08:00',
        streakAlert: true,
        weeklyReport: true
      },
      streak: { current: 0, longest: 0, lastActive: null }
    };
    await setDoc(doc(db, 'users', cred.user.uid), profile);
    currentUserData = { id: cred.user.uid, ...profile };
    return { success: true, user: cred.user };
  } catch (error) {
    return { success: false, error: getAuthErrorMessage(error.code) };
  }
}

// Google Sign-In
export async function loginWithGoogle() {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return { success: true, user: cred.user };
  } catch (error) {
    return { success: false, error: getAuthErrorMessage(error.code) };
  }
}

// Sign out
export async function logout() {
  try {
    await signOut(auth);
    currentUser = null;
    currentUserData = null;
    router.navigate('/login');
  } catch (error) {
    showToast('Failed to sign out', 'error');
  }
}

// Auth guard - redirect to login if not authenticated
export function requireAuth() {
  if (!currentUser) {
    router.navigate('/login');
    return false;
  }
  return true;
}

// Check if user is faculty
export function isFaculty() {
  return currentUserData?.role === 'faculty';
}

// Demo user data for development without Firebase
function getDemoUserData(user) {
  return {
    id: user?.uid || 'demo-user',
    name: user?.displayName || 'Harsh Kumar',
    email: user?.email || 'harsh@example.com',
    role: 'student',
    rollNo: 'CS2024001',
    enrollmentNo: 'EPT12345',
    settings: {
      dailyStudyHours: 6,
      theme: 'dark',
      revisionReminder: true,
      dailyReminder: true,
      reminderTime: '08:00',
      streakAlert: true,
      weeklyReport: true
    },
    streak: { current: 12, longest: 21, lastActive: new Date().toISOString() }
  };
}

function getAuthErrorMessage(code) {
  const messages = {
    'auth/user-not-found': 'No account found with this email',
    'auth/wrong-password': 'Incorrect password',
    'auth/email-already-in-use': 'An account with this email already exists',
    'auth/weak-password': 'Password should be at least 6 characters',
    'auth/invalid-email': 'Please enter a valid email address',
    'auth/too-many-requests': 'Too many attempts. Please try again later',
    'auth/popup-closed-by-user': 'Sign-in popup was closed',
  };
  return messages[code] || 'An error occurred. Please try again.';
}
