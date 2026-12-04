import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import DeleteAccountDialog from "@/components/DeleteAccountDialog";
import useAuthStore from "@/stores/authStore";
import { LEGAL } from "@/lib/legal";
import LegalPage, { Section } from "./LegalPage";

// URL pública de eliminación de cuenta que pide Google Play (se pone en Play Console).
// Se puede abrir sin la app instalada; para borrar hay que iniciar sesión (o escribirnos).
const DeleteAccount = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [open, setOpen] = useState(false);
  return (
    <LegalPage
      title="Eliminar tu cuenta de Finwat"
      intro="Puedes eliminar tu cuenta y todos tus datos cuando quieras. El borrado es inmediato y no se puede deshacer."
    >
      <Section title="Desde la app">
        <ul>
          <li><b>Android:</b> Perfil → Eliminar mi cuenta → escribe ELIMINAR → Eliminar mi cuenta.</li>
          <li><b>Web:</b> inicia sesión en finwat.com → Perfil → Eliminar mi cuenta.</li>
        </ul>
        <div className="pt-2">
          {isAuthenticated ? (
            <Button variant="destructive" className="h-11" onClick={() => setOpen(true)}>Eliminar mi cuenta ahora</Button>
          ) : (
            <Button asChild variant="outline" className="h-11">
              <Link to="/login?ingresar">Iniciar sesión para eliminarla</Link>
            </Button>
          )}
        </div>
      </Section>

      <Section title="Sin la app">
        <p>
          Escríbenos desde el correo de tu cuenta a{" "}
          <a className="font-medium underline" href={`mailto:${LEGAL.contactEmail}?subject=Eliminar%20mi%20cuenta`}>{LEGAL.contactEmail}</a>{" "}
          con el asunto «Eliminar mi cuenta». La eliminamos y te confirmamos por correo.
        </p>
      </Section>

      <Section title="Borrar solo algunos datos (sin eliminar tu cuenta)">
        <p>En la app de Android o en finwat.com, con tu sesión iniciada. El borrado es inmediato.</p>
        <ul>
          <li><b>Un movimiento</b> (también los registrados por WhatsApp): tócalo → Eliminar movimiento.</li>
          <li><b>Un préstamo</b>, con sus cuotas y pagos: ábrelo → Eliminar.</li>
          <li><b>Un recordatorio:</b> en Recordatorios, toca el ícono de eliminar.</li>
          <li><b>Un aporte o pago de una inversión</b>, con su comprobante: ábrelo → Eliminar aporte o Eliminar pago.</li>
          <li><b>Tu foto de perfil:</b> en la app, Perfil → foto → Quitar foto.</li>
          <li><b>Una categoría creada por ti:</b> Perfil → Categorías (en la web, Personalizar categorías) → ícono de eliminar.</li>
          <li>
            <b>Cualquier otro dato</b> (por ejemplo, los comentarios que nos enviaste): escríbenos desde el correo de tu cuenta a{" "}
            <a className="font-medium underline" href={`mailto:${LEGAL.contactEmail}?subject=Eliminar%20mis%20datos`}>{LEGAL.contactEmail}</a>{" "}
            con el asunto «Eliminar mis datos» e indica cuáles.
          </li>
        </ul>
      </Section>

      <Section title="Qué se elimina al borrar la cuenta">
        <ul>
          <li>Tu cuenta de acceso, perfil, nombre, correo, celular y foto.</li>
          <li>Tus movimientos, cuentas, tarjetas, metas y presupuestos.</li>
          <li>Tus recordatorios y préstamos, con sus cuotas, pagos y datos bancarios.</li>
          <li>Tus inversiones como inversionista, con aportes, pagos, historial y comprobantes.</li>
          <li>Los comentarios que nos enviaste.</li>
        </ul>
      </Section>

      <Section title="Qué se conserva">
        <p>
          Si eres gestor en la inversión de otra persona, esa línea pertenece a ella y se conserva, pero sin tus datos. Las
          copias de seguridad de nuestros proveedores pueden conservar datos por un tiempo limitado hasta que se renuevan.
        </p>
      </Section>

      <DeleteAccountDialog open={open} onOpenChange={setOpen} />
    </LegalPage>
  );
};

export default DeleteAccount;
