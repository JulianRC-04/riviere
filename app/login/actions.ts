"use server";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";

// El límite de intentos se aplica en authorize() (auth.ts), compartido entre
// instancias y también para llamadas directas a /api/auth/callback/credentials
export async function authenticate(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  try {
    await signIn("credentials", {
      username: formData.get("username"),
      password: formData.get("password"),
      redirectTo: "/admin",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      if ("code" in error && error.code === "rate_limited") {
        return "Demasiados intentos. Espera 15 minutos.";
      }
      return "Credenciales inválidas.";
    }
    throw error; // rethrow NEXT_REDIRECT
  }
}
