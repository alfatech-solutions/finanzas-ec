# Mis Finanzas EC

Una app web instalable (PWA) de finanzas personales para **asalariados en Ecuador**. Funciona sin internet y guarda tus datos **solo en tu teléfono**.

## Qué hace
- **Registro**: ingresos y egresos manuales en segundos, o importados desde **Google Drive** o desde el teléfono:
  - Facturas electrónicas del **SRI (XML)**: lectura exacta. Valida que la factura esté a tu cédula para que sea deducible.
  - Estados de cuenta de **tarjetas y ahorros (PDF o CSV)**: lectura heurística. Tú confirmas antes de guardar. Admite PDF con clave.
- **Análisis**: en qué gastas más, variación frente al mes anterior, gastos hormiga, pagos recurrentes y regla 50/30/20.
- **Mi rol e impuestos**: aporte IESS (9,45%), fondos de reserva (8,33% desde el mes 13), décimos tercero y cuarto, retención y proyección del impuesto a la renta (tabla SRI 2026) y rebaja por gastos personales según tus cargas familiares.
- **Plan**: cierre de mes, flujo de 12 meses con décimos y utilidades, y metas de ahorro.
- **Productos**: catálogo curado (bancos, cooperativas, BIESS, seguros y fondos de inversión) filtrado por tu provincia y priorizado según tu perfil.

La normativa vive en `js/rules-ec.js`. **Actualízala cada enero**: SBU, tabla del impuesto a la renta, canasta de enero y tasas del BIESS y el BCE.
El catálogo vive en `data/catalogo.json`.

## Publicar en Cloudflare Pages
1. Entra a dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Elige este repositorio (`finanzas-ec`), rama `main`.
3. Framework preset: **None** · Build command: *(vacío)* · Build output directory: `/`.
4. Deploy. Tendrás una URL tipo `https://finanzas-ec.pages.dev`.
5. En Android: abre la URL en Chrome → menú ⋮ → **Instalar app**.

## Conectar Google Drive (unos 10 minutos, una sola vez)
1. Entra a console.cloud.google.com → crea un proyecto llamado "Finanzas EC".
2. **APIs y servicios → Biblioteca** → busca **Google Drive API** → Habilitar.
3. **Pantalla de consentimiento de OAuth** → tipo *Externo* → completa el nombre de la app y tu correo → en **Usuarios de prueba** agrega tu propia cuenta de Gmail. Deja la app en modo *Prueba*: para uso personal no necesitas verificación de Google.
4. **Credenciales → Crear credenciales → ID de cliente de OAuth** → tipo **Aplicación web**.
   - *Orígenes de JavaScript autorizados*: `https://finanzas-ec.pages.dev` (tu URL de Cloudflare) y, para pruebas, `http://localhost:8765`.
5. Copia el **Client ID** (`…apps.googleusercontent.com`) → en la app: **Más → Ajustes → Google Drive** → pégalo y guarda.
6. En **Más → Importar** → Conectar → elige tu carpeta (por ejemplo `Finanzas/` con subcarpetas `Facturas/`, `Tarjetas/` y `Ahorros/`) → Sincronizar.

El acceso es de **solo lectura**, el permiso dura una hora y no se guarda. Los archivos ya importados no se vuelven a leer, salvo que cambien.

## Desarrollo local
```bash
python3 -m http.server 8765   # abre http://localhost:8765
```
No hay paso de compilación: es HTML, CSS y JavaScript (módulos ES). pdf.js 4.4.168 viene incluido en `vendor/` (licencia Apache 2.0).

## Privacidad (LOPDP)
- Sin servidor y sin analítica: los datos viven en IndexedDB, en tu teléfono.
- El respaldo es un JSON que exportas tú (Más → Ajustes → Respaldo).
- Los cálculos son referenciales y no reemplazan la asesoría de un contador ni la información oficial del SRI o el IESS.

## Hoja de ruta
- v1.1: lectores específicos por banco (Pichincha, Banco de Loja, JEP, Guayaquil) a partir de estados de cuenta reales.
- v1.2: un "share target" para compartir notificaciones bancarias o correos con la app.
- v2: app nativa Android que lea notificaciones, con respaldo cifrado en Drive.
