import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { clearLegacyUsersOnce, getUserRecord, upsertUser } from '@/lib/storage';

function resolveAuthSecret(): string {
  if (process.env.NEXTAUTH_SECRET) {
    return process.env.NEXTAUTH_SECRET;
  }
  const seed = process.env.REDIS_URL || process.env.VERCEL_PROJECT_ID || process.cwd();
  console.warn('NEXTAUTH_SECRET is not set; using derived fallback secret. Set NEXTAUTH_SECRET in production.');
  return crypto.createHash('sha256').update(`canary-secret:${seed}`).digest('hex');
}

export function getAdminUsername(): string {
  return (process.env.ADMIN_USERNAME || 'admin').toLowerCase().trim();
}

export async function ensureAdminProvisioned(): Promise<void> {
  await clearLegacyUsersOnce();
  const adminUsername = getAdminUsername();
  const existing = await getUserRecord(adminUsername);
  if (!existing) {
    const adminPassword = process.env.ADMIN_PASSWORD || 'Vishwak@Admin2026';
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    await upsertUser(adminUsername, passwordHash, 'admin');
  } else if (existing.role !== 'admin') {
    await upsertUser(adminUsername, existing.passwordHash, 'admin');
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const username = credentials?.username?.toLowerCase().trim() || '';
        const password = credentials?.password || '';
        if (!username || !password) {
          throw new Error('Missing username or password');
        }

        await ensureAdminProvisioned();

        const user = await getUserRecord(username);
        if (!user) {
          throw new Error('Invalid username or password');
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          throw new Error('Invalid username or password');
        }

        return { id: user.username, name: user.username, role: user.role };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 Days
  },
  secret: resolveAuthSecret(),
  pages: {
    signIn: '/',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: 'admin' | 'user' }).role || 'user';
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: unknown; role?: unknown }).id = token.id;
        (session.user as { id?: unknown; role?: unknown }).role = token.role || 'user';
      }
      return session;
    },
  },
};

export async function getAuthenticatedUser(): Promise<{ id: string; role: 'admin' | 'user' } | null> {
  const session = await getServerSession(authOptions);
  const user = session?.user as { id?: unknown; role?: unknown } | undefined;
  const id = typeof user?.id === 'string' && user.id.trim() ? user.id.trim() : null;
  if (!id) return null;
  const role = user?.role === 'admin' ? 'admin' : 'user';
  return { id, role };
}

/**
 * Returns the authenticated user ID from the verified NextAuth JWT session, or null.
 */
export async function getAuthenticatedUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user ? user.id : null;
}
