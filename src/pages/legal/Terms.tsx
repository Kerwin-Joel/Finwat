import { Link } from "react-router-dom";
import { LEGAL } from "@/lib/legal";
import LegalPage, { Section } from "./LegalPage";

const Terms = () => (
  <LegalPage
    title="Términos y condiciones"
    intro={`Estos términos regulan el uso de ${LEGAL.controller} en la web, Android y WhatsApp. Al crear tu cuenta los aceptas.`}
  >
    <Section title="1. Qué es Finwat">
      <p>
        Una herramienta para organizar tus finanzas personales: registrar ingresos y gastos, programar recordatorios y llevar
        el control de préstamos e inversiones. Finwat <b>no es un banco ni una entidad financiera</b>: no recibe, guarda,
        presta ni mueve dinero, no ejecuta pagos y no ofrece asesoría financiera, de inversión ni legal.
      </p>
    </Section>

    <Section title="2. Tu cuenta">
      <ul>
        <li>Debes ser mayor de 18 años y dar datos verdaderos, en especial tu número de WhatsApp.</li>
        <li>Eres responsable de cuidar tu contraseña y de lo que se haga con tu cuenta.</li>
        <li>Puedes eliminar tu cuenta cuando quieras desde la app o desde <Link className="font-medium underline" to={LEGAL.deletePath}>esta página</Link>.</li>
      </ul>
    </Section>

    <Section title="3. Tus datos y cálculos">
      <p>
        La información la registras tú (o se interpreta de tus mensajes y de los avisos de Yape y Plin que decidas registrar).
        Los saldos, cuotas, intereses y reportes se calculan con esos datos y son referenciales: revísalos antes de tomar
        decisiones. El tratamiento de tus datos se explica en la <Link className="font-medium underline" to={LEGAL.privacyPath}>Política de privacidad</Link>.
      </p>
      <p>
        El análisis de préstamos simula aportes a capital con el cronograma que registras; el cronograma oficial y el monto
        exacto de un prepago o cancelación son los que te dé tu banco. Las respuestas de la IA se generan automáticamente,
        pueden tener errores y no son una recomendación: si una te parece incorrecta, repórtala desde la misma pantalla.
      </p>
    </Section>

    <Section title="4. Uso aceptable">
      <ul>
        <li>No uses Finwat para actividades ilegales ni para registrar datos de terceros sin derecho a hacerlo.</li>
        <li>No intentes acceder a cuentas ajenas, saturar el servicio ni alterar su funcionamiento.</li>
        <li>Podemos suspender cuentas que incumplan estos términos.</li>
      </ul>
    </Section>

    <Section title="5. Disponibilidad y responsabilidad">
      <p>
        Trabajamos para que Finwat funcione siempre, pero puede haber interrupciones o errores. En la medida que lo permita la
        ley, no somos responsables por pérdidas derivadas de decisiones tomadas con la información de la app.
      </p>
    </Section>

    <Section title="6. Marcas de terceros">
      <p>
        Yape, Plin, WhatsApp y los nombres de bancos pertenecen a sus dueños y se mencionan solo para indicar de dónde viene un
        movimiento. Finwat no está afiliado a ellos.
      </p>
    </Section>

    <Section title="7. Cambios y ley aplicable">
      <p>
        Podemos actualizar estos términos; la fecha de arriba indica la última versión. Se rigen por las leyes del Perú.
      </p>
    </Section>
  </LegalPage>
);

export default Terms;
