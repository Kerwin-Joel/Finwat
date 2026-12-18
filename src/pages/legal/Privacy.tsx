import { Link } from "react-router-dom";
import { LEGAL } from "@/lib/legal";
import LegalPage, { Section } from "./LegalPage";

// Política de privacidad. Describe SOLO lo que la app hace hoy (web, Android y bot de WhatsApp).
// Si cambia qué datos se recogen o con quién se comparten, actualizar esta página, la fecha
// (lib/legal.ts) y el formulario de Seguridad de los datos de Google Play.
const Privacy = () => (
  <LegalPage
    title="Política de privacidad"
    intro={`${LEGAL.controller} es una app de finanzas personales para registrar ingresos, gastos, recordatorios, préstamos e inversiones desde la web, Android y WhatsApp. Aquí explicamos qué datos usamos, para qué y qué puedes hacer con ellos.`}
  >
    <Section title="1. Responsable">
      <p>
        El responsable del tratamiento de tus datos es {LEGAL.controller}. Para cualquier consulta o para ejercer tus
        derechos escribe a <a className="font-medium underline" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>.
      </p>
    </Section>

    <Section title="2. Qué datos usamos">
      <ul>
        <li><b>Cuenta:</b> nombre, correo, número de celular (el de tu WhatsApp), fecha de nacimiento si la agregas y foto de perfil si la subes.</li>
        <li><b>Finanzas que registras:</b> movimientos (monto, categoría, descripción, fecha, origen), cuentas y tarjetas (nombre, tipo, banco, saldo y solo los últimos 4 dígitos de la tarjeta), metas y presupuestos.</li>
        <li><b>Recordatorios y préstamos:</b> títulos, montos, fechas, cuotas, pagos y, si los agregas, datos bancarios de la otra persona.</li>
        <li><b>Inversiones:</b> líneas con tus gestores, aportes, tasas, cuotas, pagos y las imágenes de comprobantes que subas.</li>
        <li><b>Mensajes al bot de WhatsApp:</b> el texto que envías para registrar movimientos, hacer consultas o confirmar recordatorios, y tu identificador de WhatsApp.</li>
        <li><b>Comprobantes que envías al bot (opcional):</b> fotos o PDF de constancias de Yape o Plin, boletas, facturas o tickets. De cada uno obtenemos el monto, la fecha, si fue ingreso o gasto, el nombre de la otra persona o del comercio y el número de operación o de comprobante (para no registrarlo dos veces). La imagen o el PDF no se guardan: se leen y se descartan.</li>
        <li><b>Cronogramas de préstamos (opcional):</b> si subes en la app o envías al bot el cronograma de un préstamo (foto o PDF), obtenemos el banco, el producto, las tasas (TEA y TCEA), el monto y cada cuota (fecha, capital, interés, seguro y saldo) para crear el préstamo. El archivo no se guarda: se lee y se descarta.</li>
        <li><b>Preguntas a la IA sobre tus préstamos (opcional):</b> el texto de tus preguntas y las respuestas. Para responder usamos los datos de ese préstamo y el promedio mensual de tus ingresos y gastos en Finwat (no la lista de tus movimientos). No guardamos la conversación; si reportas una respuesta, nos llega esa pregunta y esa respuesta.</li>
        <li><b>Asistente Finwat IA (opcional):</b> el texto que escribes o dictas para registrar movimientos o hacer preguntas. Para responder usamos tus totales, presupuestos, próximos pagos, tarjetas y movimientos recientes. No guardamos la conversación; quedan los movimientos registrados y, si reportas una respuesta, nos llega esa pregunta y esa respuesta.</li>
        <li><b>Micrófono (solo Android, opcional):</b> se usa únicamente cuando tocas el micrófono para dictar. El audio lo convierte en texto el servicio de reconocimiento de voz de tu teléfono (por ejemplo, el de Google); Finwat no recibe ni guarda el audio.</li>
        <li><b>Notas de voz que envías al bot (opcional):</b> las convertimos en texto para registrar tus movimientos. No guardamos el audio.</li>
        <li><b>Comprobantes que compartes desde Android (opcional):</b> cuando eliges «Registrar en Finwat» al compartir una foto o un PDF, obtenemos el monto, la fecha, las personas o el comercio, las cuentas mencionadas y el número de operación. El archivo no se guarda: se lee y se descarta.</li>
        <li><b>Detección de pagos (solo Android, opcional):</b> si activas el acceso a notificaciones, la app procesa únicamente los avisos de Yape y, de las apps de bancos compatibles, los de Plin y los de transferencias. Los avisos de compras con tarjeta y las promociones se descartan sin guardarse. De cada aviso obtiene el monto, si entró o salió dinero, el nombre de la otra persona y el código o la hora de la operación. Eso se guarda en tu teléfono hasta que lo registres o lo descartes; si un aviso no se entiende, se guarda su texto en tu teléfono para que lo revises. Solo se sube a tu cuenta lo que registras (o todo, si activas el registro automático). No leemos el contenido de las notificaciones de otras apps.</li>
        <li><b>Comentarios</b> que nos envías desde la app.</li>
        <li><b>Datos técnicos</b> necesarios para mantener tu sesión iniciada.</li>
      </ul>
      <p>No usamos publicidad ni herramientas de analítica o seguimiento, y no vendemos tus datos.</p>
    </Section>

    <Section title="3. Para qué los usamos">
      <ul>
        <li>Darte el servicio: guardar y mostrar tus finanzas, calcular saldos, cuotas e intereses.</li>
        <li>Registrar movimientos a partir de tus mensajes de WhatsApp, del asistente, de los comprobantes y de los pagos detectados, y enviarte los recordatorios que programas.</li>
        <li>Leer los cronogramas que subes, simular aportes a capital de tus préstamos y responder tus preguntas sobre ellos. Son simulaciones con tus datos, no asesoría financiera.</li>
        <li>Avisarte por WhatsApp un día antes de cada cuota, solo si activas un plan de aportes.</li>
        <li>Responder tus comentarios y solicitudes de soporte.</li>
        <li>Proteger tu cuenta: iniciar sesión, recuperar la contraseña y evitar que un mismo celular se use en dos cuentas.</li>
      </ul>
      <p>La base para usarlos es tu consentimiento al crear la cuenta y la ejecución del servicio que pides. Puedes retirarlo eliminando tu cuenta.</p>
    </Section>

    <Section title="4. Con quién se comparten">
      <p>Solo con proveedores que necesitamos para que Finwat funcione, que los tratan por encargo nuestro:</p>
      <ul>
        <li><b>Supabase</b>: base de datos, inicio de sesión y almacenamiento de comprobantes (servidores en Estados Unidos).</li>
        <li><b>Meta (WhatsApp Business Platform)</b>: envío y recepción de los mensajes del bot.</li>
        <li><b>Google (Gemini)</b>: interpreta el texto, las notas de voz, los comprobantes y los cronogramas que envías, y redacta las respuestas del asistente y sobre tus préstamos.</li>
        <li><b>Vercel</b> y <b>Render</b>: alojamiento de la web y del servidor del bot.</li>
      </ul>
      <p>Por eso tus datos se transfieren y guardan fuera del Perú. No los compartimos con nadie más, salvo que una autoridad lo exija por ley.</p>
    </Section>

    <Section title="5. Cuánto tiempo los guardamos">
      <p>
        Mientras tu cuenta exista. Si la eliminas, borramos de inmediato tu cuenta y todos sus datos (ver{" "}
        <Link className="font-medium underline" to={LEGAL.deletePath}>cómo eliminar tu cuenta</Link>). Las copias de seguridad
        de nuestros proveedores pueden conservar datos por un tiempo limitado hasta que se renuevan.
      </p>
    </Section>

    <Section title="6. Tus derechos">
      <p>
        Puedes acceder a tus datos, corregirlos, pedir que se eliminen u oponerte a su uso (derechos ARCO de la Ley N.º 29733 de
        Protección de Datos Personales del Perú). Puedes editarlos y eliminar tu cuenta desde la app, o escribirnos a{" "}
        <a className="font-medium underline" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>. Si no quedas
        conforme, puedes acudir a la Autoridad Nacional de Protección de Datos Personales.
      </p>
    </Section>

    <Section title="7. Seguridad">
      <p>
        Toda la comunicación viaja cifrada (HTTPS). Cada usuario solo puede leer y modificar sus propios datos, y los
        comprobantes de inversiones se guardan en un almacenamiento privado.
      </p>
    </Section>

    <Section title="8. Menores de edad">
      <p>Finwat está dirigido a mayores de 18 años. No creamos cuentas de menores a sabiendas.</p>
    </Section>

    <Section title="9. Cambios">
      <p>Si cambiamos esta política, actualizaremos la fecha de arriba y te avisaremos en la app cuando el cambio sea importante.</p>
    </Section>
  </LegalPage>
);

export default Privacy;
