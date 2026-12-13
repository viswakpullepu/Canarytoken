import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { getUserPasswordHash, setUserPasswordHash } from '@/lib/storage';

function resolveAuthSecret(): string {
  if (process.env.NEXTAUTH_SECRET) {
    return process.env.NEXTAUTH_SECRET;
  }
  const seed = process.env.REDIS_URL || process.env.VERCEL_PROJECT_ID || process.cwd();
  console.warn('NEXTAUTH_SECRET is not set; using derived fallback secret. Set NEXTAUTH_SECRET in production.');
  return crypto.createHash('sha256').update(`canary-secret:${seed}`).digest('hex');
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

        const existingHash = await getUserPasswordHash(username);
        if (existingHash) {
          const isValid = await bcrypt.compare(password, existingHash);
          if (!isValid) throw new Error('Invalid username or password');
          return { id: username, name: username };
        }

        const passwordHash = await bcrypt.hash(password, 10);
        await setUserPasswordHash(username, passwordHash);
        return { id: username, name: username };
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
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: unknown }).id = token.id;
      }
      return session;
    },
  },
};

/**
 * Returns the authenticated user ID from the verified NextAuth JWT session, or null.
 */
export async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: unknown } | undefined)?.id;
  return typeof id === 'string' && id.trim() ? id.trim() : null;
}
