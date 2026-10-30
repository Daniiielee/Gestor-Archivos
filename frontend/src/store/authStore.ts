import { create } from 'zustand';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from '../config/firebase';

type Role = 'admin' | 'standard';

interface AuthState {
  user: User | null;
  role: Role | null;
  emailVerified: boolean;
  loading: boolean;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const useAuthStore = create<AuthState>(() => ({
  user: null,
  role: null,
  emailVerified: false,
  loading: true,
  logout: () => signOut(auth),
  refreshUser: async () => {
    const user = auth.currentUser;
    if (!user) return;
    await user.reload();
    const token = await user.getIdTokenResult(true);
    useAuthStore.setState({
      user,
      emailVerified: user.emailVerified,
      role: token.claims.admin === true ? 'admin' : 'standard',
    });
  },
}));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    useAuthStore.setState({ user: null, role: null, emailVerified: false, loading: false });
    return;
  }
  const token = await user.getIdTokenResult(true);
  useAuthStore.setState({
    user,
    emailVerified: user.emailVerified,
    role: token.claims.admin === true ? 'admin' : 'standard',
    loading: false,
  });
});