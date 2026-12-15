import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { emailEnabled, verifyAccount } from "@/lib/accounts";

export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
export const authEnabled = googleEnabled || emailEnabled;

// Stateless JWT sessions. Player id = "google:<sub>" or "email:<hash of email>".
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    ...(googleEnabled ? [Google] : []),
    ...(emailEnabled
      ? [
          Credentials({
            id: "email",
            name: "Email",
            credentials: { email: {}, password: {} },
            async authorize(c) {
              const a = await verifyAccount(String(c?.email ?? ""), String(c?.password ?? ""));
              return a ? { id: a.pid, name: a.name } : null;
            },
          }),
        ]
      : []),
  ],
  session: { strategy: "jwt" },
  trustHost: true,
  callbacks: {
    jwt({ token, profile, user, account }) {
      if (profile?.sub) token.pid = `google:${profile.sub}`;
      else if (account?.provider === "email" && user?.id) token.pid = user.id;
      return token;
    },
    session({ session, token }) {
      (session as unknown as { pid?: string }).pid = token.pid as string | undefined;
      return session;
    },
  },
});
