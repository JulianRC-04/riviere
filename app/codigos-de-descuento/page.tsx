import Link from "next/link";

export const metadata = {
  title: "Códigos de descuento — RIVIERE",
  description:
    "Cómo funcionan los códigos de descuento de RIVIERE y sus condiciones.",
};

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="space-y-3 text-sm leading-[1.8] text-riviere-smoke">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-[11px] h-1 w-1 shrink-0 rounded-full bg-riviere-smoke/50" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Section({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-riviere-ink/10 pt-8">
      <p className="mb-5 text-xs uppercase tracking-[0.22em] text-riviere-smoke">
        {eyebrow}
      </p>
      <h2 className="mb-4 text-base font-light uppercase tracking-[0.14em]">
        {title}
      </h2>
      {children}
    </section>
  );
}

const B = ({ children }: { children: React.ReactNode }) => (
  <strong className="font-medium text-riviere-ink">{children}</strong>
);

export default function CodigosDescuentoPage() {
  return (
    <main className="min-h-screen bg-white pt-20 text-[#111]">
      <div className="container py-12">
        <nav className="mb-12 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
          <Link href="/" className="transition-colors hover:text-riviere-ink">
            Inicio
          </Link>
          <span className="mx-2">/</span>
          <span className="text-riviere-ink">Códigos de descuento</span>
        </nav>

        <h1 className="mb-6 text-2xl font-light uppercase tracking-[0.22em]">
          Códigos de descuento
        </h1>
        <p className="mb-14 max-w-2xl text-sm leading-[1.8] text-riviere-smoke">
          Al aplicar un código de descuento en tu compra aceptas estas
          condiciones. Cada código puede tener además condiciones propias, que
          informamos al momento de publicarlo.
        </p>

        <div className="max-w-2xl space-y-12">
          <Section eyebrow="Uso" title="Cómo se aplica">
            <Bullets
              items={[
                <>
                  Escribe el código en el checkout y presiona <B>Aplicar</B>. No
                  importa si usas mayúsculas o minúsculas.
                </>,
                <>
                  Se permite <B>un código por pedido</B>; los códigos no son
                  acumulables entre sí.
                </>,
                <>
                  El descuento se calcula sobre el <B>valor de los productos</B>{" "}
                  en el carrito, con el precio vigente al momento de pagar.
                </>,
                <>
                  <B>No aplica al costo de envío.</B>
                </>,
                <>
                  <B>No se acumula con ofertas:</B> los productos que ya tienen
                  descuento no reciben el descuento del código. Si tu carrito
                  mezcla productos en oferta y sin oferta, el código se aplica
                  solo a los que no están en oferta, y el checkout te lo indica.
                </>,
                <>
                  Puede ser un porcentaje (por ejemplo, 10 %) o un valor fijo
                  (por ejemplo, $20.000). Un descuento de valor fijo nunca
                  supera el valor de los productos, y la diferencia no se
                  entrega en dinero ni como saldo a favor.
                </>,
                <>Verás el descuento y el total final antes de pagar.</>,
              ]}
            />
          </Section>

          <Section eyebrow="Condiciones" title="Restricciones de cada código">
            <p className="mb-4 text-sm leading-[1.8] text-riviere-smoke">
              Un código puede tener una o varias de estas condiciones:
            </p>
            <Bullets
              items={[
                <>
                  <B>Vigencia:</B> solo funciona entre una fecha de inicio y una
                  de finalización.
                </>,
                <>
                  <B>Usos totales:</B> un número limitado de pedidos puede
                  usarlo; cuando se agotan, deja de funcionar para todos.
                </>,
                <>
                  <B>Usos por cliente:</B> un número limitado de usos por
                  persona. Contamos tanto el <B>correo electrónico</B> como la{" "}
                  <B>dirección de entrega</B>: si cualquiera de los dos ya usó
                  el código, no se vuelve a aplicar.
                </>,
              ]}
            />
            <p className="mt-4 text-sm leading-[1.8] text-riviere-smoke">
              Si el código no cumple alguna condición, el checkout mostrará
              “Código no válido o no disponible” y no se aplicará.
            </p>
          </Section>

          <Section eyebrow="Pago" title="Cuándo cuenta un uso">
            <Bullets
              items={[
                <>
                  El código se valida al aplicarlo y otra vez al iniciar el
                  pago. Si en ese momento ya no aplica (por ejemplo, venció o se
                  agotó), te lo indicamos y podrás pagar el nuevo total o
                  quitarlo; nunca cobramos un valor distinto al que confirmas.
                </>,
                <>
                  El límite por cliente se verifica al iniciar el pago, cuando
                  ya conocemos tu correo y tu dirección de entrega.
                </>,
                <>
                  El uso se cuenta solo cuando el pago es <B>aprobado</B>. Un
                  pago rechazado o abandonado no consume el código.
                </>,
                <>
                  Si haces un cambio o una devolución, el valor de referencia es
                  el que efectivamente pagaste por cada producto, con el
                  descuento aplicado.
                </>,
                <>
                  Por seguridad, después de varios intentos con códigos
                  inválidos el checkout bloquea temporalmente nuevos intentos.
                </>,
              ]}
            />
          </Section>

          <Section
            eyebrow="Importante"
            title="Modificación y cancelación de códigos"
          >
            <div className="space-y-3 text-sm leading-[1.8] text-riviere-smoke">
              <p>
                RIVIERE puede{" "}
                <B>
                  modificar, pausar o cancelar cualquier código de descuento en
                  cualquier momento
                </B>
                , incluso antes de su fecha de finalización. Estos cambios
                aplican a los pedidos que se paguen después del cambio; los
                pedidos ya pagados conservan el descuento con el que se pagaron.
              </p>
              <p>
                No serán válidos, y podremos no aplicarlos, los códigos que:
              </p>
            </div>
            <div className="mt-3">
              <Bullets
                items={[
                  <>
                    se hayan publicado o configurado por un error evidente
                    nuestro;
                  </>,
                  <>
                    se hayan obtenido o usado de forma fraudulenta, automatizada
                    o contraria a sus condiciones (por ejemplo, varios correos o
                    direcciones para superar el límite por cliente);
                  </>,
                  <>
                    se hayan compartido públicamente cuando eran personales o
                    privados;
                  </>,
                  <>no correspondan a una promoción vigente de RIVIERE.</>,
                ]}
              />
            </div>
            <p className="mt-4 text-sm leading-[1.8] text-riviere-smoke">
              Si un pedido ya pagado usó un código en alguno de estos casos, te
              contactaremos antes de despacharlo para que elijas entre{" "}
              <B>pagar la diferencia</B> o{" "}
              <B>cancelar el pedido con reembolso total</B> del valor pagado. No
              haremos cobros adicionales sin tu autorización.
            </p>
          </Section>

          <Section eyebrow="Contacto" title="¿Dudas con un código?">
            <p className="text-sm leading-[1.8] text-riviere-smoke">
              Escríbenos por WhatsApp o al correo{" "}
              <a
                href="mailto:riviere.co14@gmail.com"
                className="text-riviere-ink underline underline-offset-4"
              >
                riviere.co14@gmail.com
              </a>{" "}
              con el código y la referencia de tu pedido.
            </p>
          </Section>
        </div>
      </div>
    </main>
  );
}
