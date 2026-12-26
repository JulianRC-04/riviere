import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { ProductCreateForm } from "@/components/admin/product-create-form";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const session = await auth();
  if (!session) redirect("/login");

  return (
    <main className="min-h-screen bg-riviere-bone pt-20 text-[#111]">
      <div className="container max-w-2xl py-10">
        <nav className="mb-8 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
          <Link href="/admin" className="transition-colors hover:text-riviere-ink">
            Admin
          </Link>
          <span className="mx-2">/</span>
          <Link href="/admin/productos" className="transition-colors hover:text-riviere-ink">
            Productos
          </Link>
          <span className="mx-2">/</span>
          <span className="text-riviere-ink">Nuevo</span>
        </nav>

        <h1 className="mb-8 text-2xl font-light uppercase tracking-[0.18em]">
          Nuevo producto
        </h1>

        <ProductCreateForm />
      </div>
    </main>
  );
}
