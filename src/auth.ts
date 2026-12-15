import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

// Stateless JWT sessions: no database needed. Player id = "google:<sub>".
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: googleEnabled ? [Google] : [],
  session: { strategy: "jwt" },
  trustHost: true,
  callbacks: {
    jwt({ token, profile }) {
      if (profile?.sub) token.pid = `google:${profile.sub}`;
      return token;
    },
    session({ session, token }) {
      (session as unknown as { pid?: string }).pid = token.pid as string | undefined;
      return session;
    },
  },
});
