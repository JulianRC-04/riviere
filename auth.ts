import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "@/auth.config";
import { consumeRateLimit, getClientIp, LIMITS, resetRateLimit } from "@/src/lib/rate-limit";

export class RateLimitedSignin extends CredentialsSignin {
  code = "rate_limited";
}

// Hash de relleno: se compara igual cuando el usuario no existe, para que el
// tiempo de respuesta no revele si el usuario es correcto
const DUMMY_HASH = "$2b$10$bBB4HzmmvabDSMP1QcAZ9.mRXZadOItsERyeUbctBoZAGOYUT7JsG";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 }, // 8 horas
  providers: [
    Credentials({
      credentials: { username: {}, password: {} },
      // El límite vive aquí (y no en la server action) porque NextAuth también
      // expone /api/auth/callback/credentials directamente
      authorize: async (credentials, request) => {
        const username = typeof credentials.username === "string" ? credentials.username : "";
        const password = typeof credentials.password === "string" ? credentials.password : "";

        const ip = getClientIp(request.headers);
        const shortKey = `login:${ip}`;
        const [short, daily] = await Promise.all([
          consumeRateLimit(shortKey, LIMITS.loginIp.limit, LIMITS.loginIp.windowMs),
          consumeRateLimit(`login-day:${ip}`, LIMITS.loginIpDaily.limit, LIMITS.loginIpDaily.windowMs),
        ]);
        if (!short.ok || !daily.ok) throw new RateLimitedSignin();

        if (!username || !password || password.length > 128) return null;

        const expectedUser = process.env.ADMIN_USERNAME;
        const encodedHash = process.env.ADMIN_PASSWORD_HASH;
        if (!expectedUser || !encodedHash) {
          console.error("[auth] Faltan ADMIN_USERNAME o ADMIN_PASSWORD_HASH");
          return null;
        }

        // Decodificamos desde base64 para evitar que dotenv-expand corrompa el hash
        const hash = Buffer.from(encodedHash, "base64").toString("utf8");
        const userOk = username === expectedUser;
        const passOk = await bcrypt.compare(password, userOk ? hash : DUMMY_HASH);
        if (!userOk || !passOk) return null;

        await resetRateLimit(shortKey);
        return { id: "admin", name: username };
      },
    }),
  ],
});
